//! `agent start --wait-ready`: after a start passes its early check, the terminal it started in is
//! watched inside the start's own deadline and signal span until its Agent takes a prompt. While
//! no Agent runs there, the watch also looks for how the start ended without one: the Server's own
//! finding about a start it delivered, or the shell back at its prompt.
use super::{Failure, FailureKind, admit, failure, report};
use crate::agent_runtime::startup::{binding::Binding, typed_command};
use crate::agent_start::{Failure as StartError, StartFailure, shell_is_idle, step_deadline};
use crate::cli::agent_wait::{agent_wait_armed, wait_backoff};
use crate::cli::command_interrupt::ArmedSignals;
use crate::cli::processes::interpret;
use crate::cli::query::{self, AgentQueryError};
use crate::cli::results::{PanelProcessInfoDoc, Projection};
use crate::cli::stale_retry::stale;
use crate::invocation::{AgentTarget, AgentWaitCondition, Target};
use crate::local_client::LocalClient;
use orchbee_agent_observation_protocol::AgentRunToken;
use orchbee_client_server_protocol::{SendPromptState, TerminalId};
use orchbee_workbench_protocol::{AgentStartFailureReason, Panel, Snapshot};
use serde_json::Value;
use std::time::{Duration, Instant};

/// The pause between two looks at a terminal no Agent runs in.
const LOOK_PAUSE: Duration = Duration::from_millis(250);
/// How long the shell stays idle before the start's command counts as ended, as long as the early
/// check waits: a script that runs one program after another is idle between them.
const PROMPT_HELD: Duration = Duration::from_secs(3);

/// The start whose Agent is waited for.
pub(super) struct Start<'a> {
    /// The Agent as `agent wait` names it.
    pub(super) agent: AgentTarget,
    pub(super) provider: &'a str,
    pub(super) terminal: &'a TerminalId,
    /// The Server gives the new shell its command; otherwise this start typed it.
    pub(super) delivered: bool,
    /// The mark of the line this start typed, where its shell takes one.
    pub(super) run_token: Option<&'a AgentRunToken>,
}

/// What the looks at the start's terminal have shown.
#[derive(Default)]
struct Seen {
    /// A process of the provider ran there.
    agent: bool,
    /// When the looks began to find the shell idle.
    idle: Option<Instant>,
}

/// Wait until the Agent is idle, or done with a first turn its arguments asked for. A blocked
/// Agent is refused as `agent-blocked`. A start that ended without a ready Agent fails with the
/// early check's reasons, `agent-exited` when the Agent ran and `command-not-found` when it did
/// not, or with the Server's. An Agent not ready by the deadline is `start-deadline`, whichever
/// step the deadline cut short. A wake surfaces as `internal-failure`, which the span's owner
/// arbitrates.
pub(super) fn wait(
    start: &Start<'_>,
    deadline: Instant,
    armed: &mut ArmedSignals,
) -> Result<(), Failure> {
    let mut seen = Seen::default();
    loop {
        let ready = appears(start, &mut seen, deadline, armed)
            .and_then(|()| takes_prompt(&start.agent, deadline, armed));
        match ready {
            Ok(true) => return Ok(()),
            // The Agent left first; the next looks tell whether its command ended.
            Ok(false) => pause(deadline, armed)?,
            Err(error) if Instant::now() >= deadline && !answered(&error) => {
                return Err(failure(FailureKind::Timeout, "start-deadline"));
            }
            Err(error) => return Err(error),
        }
    }
}

/// Look at the start's terminal until the Server shows an Agent there.
fn appears(
    start: &Start<'_>,
    seen: &mut Seen,
    deadline: Instant,
    armed: &ArmedSignals,
) -> Result<(), Failure> {
    let mut held: Option<LocalClient> = None;
    loop {
        let wake = armed.poll_fd();
        let step = step_deadline(deadline).map_err(report::domain_failure)?;
        let view = match held.take() {
            Some(mut client) => query::read_agent_snapshot(&mut client, step, wake)
                .map(|snapshot| (client, snapshot)),
            None => admit(deadline, wake),
        };
        let looked = view.and_then(|(mut client, snapshot)| {
            look(&mut client, &snapshot, start, seen, deadline, wake).map(|shown| (client, shown))
        });
        match looked {
            Ok((_, true)) => return Ok(()),
            Ok((client, false)) => held = Some(client),
            // A step that ran out of its own time ended its connection; the next one opens another.
            Err(error) if error.kind == FailureKind::Timeout => {}
            Err(error) => return Err(error),
        }
        pause(deadline, armed)?;
    }
}

/// Whether `snapshot`'s Server shows an Agent in the start's terminal. Fails once the start's
/// command has ended without one.
fn look(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    start: &Start<'_>,
    seen: &mut Seen,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<bool, Failure> {
    if start.delivered
        && let Some(reason) = refusal(snapshot, start.terminal)
    {
        return Err(ended(reason));
    }
    let step = step_deadline(deadline).map_err(report::domain_failure)?;
    let terminal = Target::Id(start.terminal.as_str().to_owned());
    let read = query::read_terminal_processes_cancellable(client, step, snapshot, &terminal, wake);
    let processes = match read {
        Ok((_, processes)) => processes,
        // The view changed under the reads, or the terminal gave no sample this time.
        Err(error) if stale(&error) || error.kind == FailureKind::ServiceUnavailable => {
            return Ok(false);
        }
        Err(error) if error.kind == FailureKind::NotFound => {
            return Err(ended(StartFailure::BindingChanged));
        }
        Err(error) => return Err(error),
    };
    let shown = processes.server.anchor.is_some();
    seen.agent |= shown
        || interpret(&processes.info)
            .iter()
            .any(|process| process.provider == Some(start.provider));
    if shown || !shell_is_idle(&processes.info) {
        seen.idle = None;
        return Ok(shown);
    }
    let idle = seen.idle.get_or_insert_with(Instant::now).elapsed();
    // The Server may not have given a new shell its command yet, so an idle one that never showed
    // the Agent says nothing; the Server tells when that start did not happen.
    if idle >= PROMPT_HELD && (seen.agent || !start.delivered) {
        // A shell that runs a function or looks for a program has no process of its own to show.
        if still_runs(
            client,
            snapshot.session_id.as_str(),
            &processes,
            start,
            deadline,
            wake,
        )? {
            seen.idle = None;
            return Ok(false);
        }
        return Err(ended(if seen.agent {
            StartFailure::AgentExited
        } else {
            StartFailure::CommandNotFound
        }));
    }
    Ok(false)
}

/// Whether the shell marks its commands and has not reported the end of the one the start typed.
fn still_runs(
    client: &mut LocalClient,
    session: &str,
    processes: &PanelProcessInfoDoc,
    start: &Start<'_>,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<bool, Failure> {
    let Some(token) = start.run_token else {
        return Ok(false);
    };
    let row = &processes.terminal;
    let binding = Binding::parse(session, &row.worker_id, &row.terminal_id)
        .map_err(|_| Failure::new(FailureKind::InternalFailure))?;
    let step = step_deadline(deadline).map_err(report::domain_failure)?;
    Ok(typed_command::ended(client, &binding, token, step, wake) == Some(false))
}

/// Why the start the Server gave the shell of `terminal` did not happen, once the Server found so.
fn refusal(snapshot: &Snapshot, terminal: &TerminalId) -> Option<StartFailure> {
    let reason = snapshot
        .terminal_contexts
        .iter()
        .flat_map(|context| &context.tabs)
        .flat_map(|tab| tab.root.panels())
        .flat_map(Panel::presentations)
        .find(|presentation| {
            presentation
                .binding
                .as_ref()
                .is_some_and(|binding| binding.terminal_id.as_str() == terminal.as_str())
        })?
        .agent_start_failure
        .as_ref()?
        .reason;
    Some(match reason {
        AgentStartFailureReason::NotFound => StartFailure::CommandNotFound,
        AgentStartFailureReason::Exited => StartFailure::AgentExited,
        AgentStartFailureReason::UnsupportedShell => StartFailure::TerminalNotIdle,
        AgentStartFailureReason::PromptUnconfirmed => {
            StartFailure::PromptUnconfirmed(SendPromptState::NotAtPrompt)
        }
        AgentStartFailureReason::TerminalTooOld => StartFailure::TerminalTooOld,
    })
}

/// Whether the Agent the Server shows came to take a prompt, or left first.
fn takes_prompt(
    agent: &AgentTarget,
    deadline: Instant,
    armed: &mut ArmedSignals,
) -> Result<bool, Failure> {
    let until = [
        AgentWaitCondition::Idle,
        AgentWaitCondition::Done,
        AgentWaitCondition::Blocked,
    ];
    let remaining = deadline.saturating_duration_since(Instant::now());
    let Some(timeout_ms) = u32::try_from(remaining.as_millis())
        .ok()
        .filter(|ms| *ms > 0)
    else {
        return Err(failure(FailureKind::Timeout, "start-deadline"));
    };
    let matched = match agent_wait_armed(agent, &until, timeout_ms, armed) {
        Ok((_, Projection::AgentWait(doc))) => doc.matched,
        Ok((_, Projection::AgentTerminalWait(doc))) => doc.conditions,
        Ok(_) | Err(AgentQueryError::Cancelled(_)) => {
            return Err(Failure::new(FailureKind::InternalFailure));
        }
        Err(AgentQueryError::Admission(read) | AgentQueryError::Read(read)) => {
            // Besides the deadline, a step of the wait can run out of its own time.
            return if matches!(read.kind, FailureKind::NotFound | FailureKind::Timeout) {
                Ok(false)
            } else {
                Err(read)
            };
        }
    };
    if matched.contains(&AgentWaitCondition::Blocked) {
        Err(failure(FailureKind::Rejected, "agent-blocked"))
    } else {
        Ok(true)
    }
}

fn pause(deadline: Instant, armed: &ArmedSignals) -> Result<(), Failure> {
    let remaining = deadline.saturating_duration_since(Instant::now());
    if wait_backoff(armed.poll_fd(), LOOK_PAUSE.min(remaining)) {
        Err(Failure::new(FailureKind::InternalFailure))
    } else {
        Ok(())
    }
}

fn ended(reason: StartFailure) -> Failure {
    report::domain_failure(StartError::Start(reason))
}

/// Whether `error` is this watch's own answer about the start rather than a step that failed.
fn answered(error: &Failure) -> bool {
    error
        .details
        .as_ref()
        .and_then(|details| details.get("stage"))
        .and_then(Value::as_str)
        == Some("agent-start")
}
