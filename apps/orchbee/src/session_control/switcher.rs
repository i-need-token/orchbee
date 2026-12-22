//! What a Session switcher reads and changes: every Session with the one state word a switcher
//! shows, and one create, rename, stop or delete carried out to its outcome. Each client renders
//! and words the results itself.

use super::{SessionEnd, StopWatch};
use crate::cli_outcome::SessionState;
use orchbee_local_runtime::{
    NamedSessionDeleteOutcome, NamedSessionDeleteReason as DeleteReason, SessionCatalog,
    SessionChangeFailure, SessionLabel, SessionName,
};
use std::time::{Duration, Instant};

/// How long one reading of the list may take.
const READ: Duration = Duration::from_secs(3);
/// How long a stop may take, as long as `server stop` waits by default and then some.
const STOP: Duration = Duration::from_secs(65);
/// How long a deletion may take, as `session delete` allows.
const DELETE: Duration = Duration::from_secs(5);

/// The state a switcher names. A Session this read cannot place reads as stopped, since switching
/// to it starts it and says what stops it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum RowState {
    Running,
    Starting,
    Stopping,
    Stopped,
}

impl RowState {
    pub(crate) const fn word(self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Starting => "starting",
            Self::Stopping => "stopping",
            Self::Stopped => "stopped",
        }
    }
}

/// One Session as a switcher shows it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Row {
    pub(crate) name: String,
    pub(crate) label: Option<String>,
    pub(crate) state: RowState,
    /// Whether it reads as stopped because its Server ended without a stop, while its programs run
    /// on.
    pub(crate) interrupted: bool,
    /// The terminals its Server runs, while one answers.
    pub(crate) terminals: Option<u32>,
    /// The Agents its Server lists, while one answers and lists them.
    pub(crate) agents: Option<Vec<super::SessionAgent>>,
    /// Its terminals on each remote machine, while its Server answers and says; for a stopped
    /// Session, those its binding record says still run there, none of them reachable.
    pub(crate) machines: Option<Vec<super::SessionMachine>>,
}

/// One change a switcher asks for.
pub(crate) enum Intent {
    Create {
        name: SessionName,
        label: Option<SessionLabel>,
        copy: Option<SessionName>,
    },
    Rename {
        name: SessionName,
        label: Option<SessionLabel>,
    },
    Stop(SessionName),
    Delete(SessionName),
}

impl Intent {
    /// The Session the change is about.
    pub(crate) const fn name(&self) -> &SessionName {
        match self {
            Self::Create { name, .. } | Self::Rename { name, .. } => name,
            Self::Stop(name) | Self::Delete(name) => name,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Outcome {
    Done,
    /// The Session or the catalog refused it, as `reason` says; nothing changed.
    Refused,
    /// It could not run, or did not finish, as `reason` says.
    Failed,
}

impl Outcome {
    pub(crate) const fn word(self) -> &'static str {
        match self {
            Self::Done => "done",
            Self::Refused => "refused",
            Self::Failed => "failed",
        }
    }
}

/// How a change ended, with the reason a refusal or failure names: a `session` command's reason
/// code or the stage that failed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Answer {
    pub(crate) outcome: Outcome,
    pub(crate) reason: Option<&'static str>,
}

impl Answer {
    const DONE: Self = Self {
        outcome: Outcome::Done,
        reason: None,
    };

    const fn refused(reason: &'static str) -> Self {
        Self {
            outcome: Outcome::Refused,
            reason: Some(reason),
        }
    }

    const fn failed(reason: &'static str) -> Self {
        Self {
            outcome: Outcome::Failed,
            reason: Some(reason),
        }
    }
}

/// Every Session but one being deleted, `default` first and the rest in the order they were made;
/// none when the list cannot be read.
pub(crate) fn rows() -> Vec<Row> {
    let deadline = Instant::now() + READ;
    let Ok(entries) = super::entries(deadline) else {
        return Vec::new();
    };
    entries
        .iter()
        .filter(|entry| !entry.deleting)
        .map(|entry| {
            let observed = super::observe(entry, deadline, None).ok();
            let observed_state = observed.as_ref().map(|observed| observed.state);
            let state = match observed_state {
                Some(SessionState::Running) => RowState::Running,
                Some(SessionState::Starting) => RowState::Starting,
                Some(SessionState::Stopping | SessionState::Deleting) => RowState::Stopping,
                _ => RowState::Stopped,
            };
            let (terminals, agents, mut machines) = observed
                .map_or((None, None, None), |observed| {
                    (observed.terminals, observed.agents, observed.machines)
                });
            let interrupted = observed_state == Some(SessionState::RecoveryRequired)
                && super::data_root().is_ok_and(|root| {
                    orchbee_local_runtime::session_interrupted(&root, &entry.runtime)
                        .unwrap_or(false)
                });
            // What a deletion leaves running on other machines.
            if observed_state == Some(SessionState::Stopped) {
                machines = super::kept_machines(entry);
            }
            Row {
                name: entry.name.as_str().to_owned(),
                label: entry.label.clone(),
                state,
                interrupted,
                terminals,
                agents,
                machines,
            }
        })
        .collect()
}

/// Carries out one change to its end; `watch` can end a stop's wait early.
pub(crate) fn carry(intent: Intent, watch: &mut impl StopWatch) -> Answer {
    match intent {
        Intent::Create { name, label, copy } => change(|catalog| {
            catalog
                .create(&name, label.as_ref(), copy.as_ref(), &|variable| {
                    std::env::var_os(variable)
                })
                .map(|()| true)
        }),
        Intent::Rename { name, label } => {
            change(|catalog| catalog.set_label(&name, label.as_ref()))
        }
        Intent::Stop(name) => stop(&name, watch),
        Intent::Delete(name) => delete(&name),
    }
}

fn change(effect: impl FnOnce(&SessionCatalog) -> Result<bool, SessionChangeFailure>) -> Answer {
    match super::change(effect) {
        Ok(Ok(_)) => Answer::DONE,
        Ok(Err(failure)) => Answer::refused(change_reason(&failure)),
        Err(failed) => Answer::failed(failed.stage),
    }
}

/// Stops the Session `name`, wherever its runtime folder is; one that is not running is done.
fn stop(name: &SessionName, watch: &mut impl StopWatch) -> Answer {
    let deadline = Instant::now() + STOP;
    let entries = match super::entries(deadline) {
        Ok(entries) => entries,
        Err(failed) => return Answer::failed(failed.stage),
    };
    let Some(entry) = entries.iter().find(|entry| entry.name == *name) else {
        return Answer::refused("not-found");
    };
    match super::observe(entry, deadline, None).map(|observed| observed.state) {
        Ok(SessionState::Running | SessionState::Stopping | SessionState::Starting) => {}
        Ok(_) => return Answer::DONE,
        Err(failed) => return Answer::failed(failed.stage),
    }
    match super::stop_session(&entry.runtime, deadline, watch) {
        SessionEnd::Stopped => Answer::DONE,
        SessionEnd::Failed(reason) => Answer::failed(reason),
    }
}

fn delete(name: &SessionName) -> Answer {
    match super::delete(name, Instant::now() + DELETE, || Ok(false)) {
        Ok(Ok(NamedSessionDeleteOutcome::Deleted | NamedSessionDeleteOutcome::Absent)) => {
            Answer::DONE
        }
        Ok(Err(failure)) => {
            let reason = delete_reason(failure.reason);
            if matches!(
                failure.reason,
                DeleteReason::Filesystem | DeleteReason::TimedOut
            ) || failure.pending
            {
                Answer::failed(reason)
            } else {
                Answer::refused(reason)
            }
        }
        Err(failed) => Answer::failed(failed.stage),
    }
}

/// The reason code `session create` and `session rename` name a refusal by.
pub(crate) const fn change_reason(failure: &SessionChangeFailure) -> &'static str {
    match failure {
        SessionChangeFailure::Exists => "exists",
        SessionChangeFailure::NotFound => "not-found",
        SessionChangeFailure::Deleting => "deleting",
        SessionChangeFailure::InUse => "in-use",
        SessionChangeFailure::Unreadable => "unreadable",
        SessionChangeFailure::Settings(_) => "settings",
        SessionChangeFailure::Filesystem => "filesystem",
    }
}

/// The reason code `session delete` names a refusal or failure by.
pub(crate) const fn delete_reason(reason: DeleteReason) -> &'static str {
    match reason {
        DeleteReason::DefaultSession => "default-session",
        DeleteReason::InUse => "in-use",
        DeleteReason::RecoveryRequired => "recovery-required",
        DeleteReason::Filesystem => "filesystem",
        DeleteReason::TimedOut => "timed-out",
        DeleteReason::Interrupted => "interrupted",
        DeleteReason::Unsupported => "unsupported-platform",
    }
}
