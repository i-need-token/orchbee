//! The machines the Session saves, by the names a person gave them. The catalog that saves them is
//! on the Session's own computer. A command in a terminal on another machine has none, so there
//! the Session's Server names them in its `query` answer, with their states and the home folder on
//! each. A Server of an earlier release names none, which leaves such a command only `local`.

use super::{Failure, FailureKind, agent_name, server_query};
use crate::{
    local_activation,
    machines::{Error, Store, named},
    session_control,
};
use orchbee_connection_handshake::QueryResult;
use orchbee_machine_protocol::hub::MachineStateName;
use orchbee_workbench_protocol::{
    Snapshot, WorkbenchDirectoryPath, WorkbenchMachineId, WorkbenchPlacement,
};
use serde::Deserialize;
use std::{
    collections::BTreeMap,
    sync::{Mutex, PoisonError},
    time::{Duration, Instant},
};

/// How long the Server's answer, which crosses two computers, may take.
const ANSWERS: Duration = Duration::from_secs(5);
/// How long that answer stands: a list asks once for all its rows, and a command that waits learns
/// what has changed since.
const STANDS: Duration = Duration::from_secs(1);
/// The `query` member that names the machines.
const SAVED_MACHINES: &str = "saved-machines";

/// What the Session's Server says of the machines it saves.
#[derive(Debug, Default, Deserialize)]
pub(super) struct SessionMachines {
    /// The home folder on the Session's own computer.
    home: Option<String>,
    machines: Vec<SessionMachine>,
}

/// One of them.
#[derive(Clone, Debug, Deserialize)]
pub(super) struct SessionMachine {
    pub(super) machine: WorkbenchMachineId,
    pub(super) label: String,
    state: Option<String>,
    home: Option<String>,
    /// Whether the Session reaches none of its terminals there now. A machine that has just come
    /// back is online a moment before they are reached again.
    #[serde(skip)]
    apart: bool,
}

/// Where a machine's home folder is, as far as the Server knows.
pub(super) enum Home {
    Folder(WorkbenchDirectoryPath),
    NotOnline,
    Unknown,
}

/// Why they are not known.
pub(super) enum Unread {
    Catalog(Error),
    /// The Session's Server did not answer.
    Unanswered,
}

/// The machines the Session saves, as far as this command can know them: the catalog on the
/// Session's own computer tells which cannot be used, and leaves every other state and the home
/// folders to the machine hub.
pub(super) fn saved() -> Result<SessionMachines, Unread> {
    if local_activation::in_remote_node() {
        return elsewhere();
    }
    let catalog = Store::configured()
        .and_then(|store| store.read())
        .map_err(Unread::Catalog)?;
    let machines = catalog.profiles.into_iter().filter_map(|profile| {
        let unusable = if !profile.enabled {
            Some(MachineStateName::Disabled)
        } else if !profile.draft.connection.supported() {
            Some(MachineStateName::Unsupported)
        } else {
            None
        };
        Some(SessionMachine {
            machine: WorkbenchMachineId::parse(profile.id.as_str()).ok()?,
            label: profile.draft.label,
            state: unusable.map(|state| state.as_str().to_owned()),
            home: None,
            apart: false,
        })
    });
    Ok(SessionMachines {
        home: None,
        machines: machines.collect(),
    })
}

/// The machines as the Session's Server names them.
pub(super) fn elsewhere() -> Result<SessionMachines, Unread> {
    server_query::selected(Instant::now() + ANSWERS)
        .map(|answer| SessionMachines::of(&answer))
        .ok_or(Unread::Unanswered)
}

/// The name of each machine the Session saves, by its ID; none when they cannot be read, so a
/// message names a machine by its ID.
pub(super) fn labels() -> BTreeMap<String, String> {
    saved()
        .map(|saved| saved.machines)
        .unwrap_or_default()
        .into_iter()
        .map(|saved| (saved.machine.as_str().to_owned(), saved.label))
        .collect()
}

/// What the Session's Server says of `machine`.
fn said(machine: &WorkbenchMachineId) -> Option<SessionMachine> {
    static SAID: Mutex<Option<(SessionMachines, Instant)>> = Mutex::new(None);
    let mut said = SAID.lock().unwrap_or_else(PoisonError::into_inner);
    let stands = said.take().filter(|(_, at)| at.elapsed() < STANDS);
    let (answer, _) =
        said.insert(stands.unwrap_or_else(|| (elsewhere().unwrap_or_default(), Instant::now())));
    (answer.machines.iter())
        .find(|saved| saved.machine == *machine)
        .cloned()
}

/// The state of `machine`, where the Session's Server says one: also while it is online, it is
/// still reconnecting for as long as the Session reaches none of its terminals there.
pub(super) fn state(machine: &WorkbenchMachineId) -> Option<MachineStateName> {
    let saved = said(machine)?;
    match saved.state() {
        Some(MachineStateName::Online) if saved.apart => Some(MachineStateName::Reconnecting),
        state => state,
    }
}

/// Whether nothing reaches a machine in `state` now. Its terminals go on there.
pub(super) fn is_away(state: MachineStateName) -> bool {
    use MachineStateName::{Installing, Online, Unknown};
    !matches!(state, Online | Installing | Unknown)
}

/// The name of `machine`, where nothing reaches it now.
pub(super) fn away(machine: &WorkbenchPlacement) -> Option<String> {
    let saved = said(machine.machine()?)?;
    (saved.apart || is_away(saved.state()?)).then_some(saved.label)
}

/// [`SessionMachines::holding`] of the terminal `presentation`, as the Session's Server says now.
pub(super) fn holding(snapshot: &Snapshot, presentation: &str) -> Option<String> {
    said(&of(snapshot, presentation)?)?.holds()
}

/// The machine the terminal `presentation` runs on, unless that is the Session's own computer.
pub(super) fn of(snapshot: &Snapshot, presentation: &str) -> Option<WorkbenchMachineId> {
    agent_name::machine(snapshot, presentation)?
        .machine()
        .cloned()
}

/// `failure` of a request to the terminal `presentation`, with the name of its machine where that
/// one did not answer. A link that stands still counts as online for some seconds more, so there
/// an answer that did not come in time tells it.
pub(super) fn blame(failure: Failure, snapshot: &Snapshot, presentation: &str) -> Failure {
    let machine = || agent_name::machine(snapshot, presentation);
    let silent = match failure.kind {
        FailureKind::ServiceUnavailable => machine().and_then(|machine| away(&machine)),
        FailureKind::Timeout | FailureKind::OutcomeUnknown => machine()
            .and_then(|machine| said(machine.machine()?))
            .map(|saved| saved.label),
        _ => None,
    };
    match silent {
        Some(machine) => failure.machine_silent(machine, presentation),
        None => failure,
    }
}

impl SessionMachines {
    /// What `answer` says of them; none from a Server that does not name them.
    pub(super) fn of(answer: &QueryResult) -> Self {
        let mut named = answer
            .extensions()
            .get(SAVED_MACHINES)
            .and_then(|member| Self::deserialize(member).ok())
            .unwrap_or_default();
        for counted in session_control::machines(answer).unwrap_or_default() {
            let mut saved = named.machines.iter_mut();
            if let Some(saved) = saved.find(|saved| saved.machine.as_str() == counted.machine) {
                saved.apart = !counted.reachable;
            }
        }
        named
    }

    /// The name of `machine`, where nothing serves its terminals because the Session does not reach
    /// it: they go on there. On a machine the Session reaches, or saves no more, they are served
    /// again in a moment or have ended.
    pub(super) fn holding(&self, machine: &WorkbenchMachineId) -> Option<String> {
        let saved = self.machines.iter().find(|saved| saved.machine == *machine);
        saved?.holds()
    }

    /// In the catalog's order.
    pub(super) fn all(&self) -> &[SessionMachine] {
        &self.machines
    }

    /// The machine `selector` names, by the catalog's one `<id|label>` rule.
    pub(super) fn resolve(&self, selector: &str) -> Result<&SessionMachine, Error> {
        named(&self.machines, selector, |saved| {
            (saved.machine.as_str(), &saved.label)
        })
    }

    /// The home folder on `machine`.
    pub(super) fn home(&self, machine: &WorkbenchPlacement) -> Home {
        let home = match machine.machine() {
            None => self.home.as_deref(),
            Some(id) => match self.machines.iter().find(|saved| saved.machine == *id) {
                Some(saved) if saved.state() == Some(MachineStateName::Online) => {
                    saved.home.as_deref()
                }
                _ => return Home::NotOnline,
            },
        };
        home.and_then(|home| WorkbenchDirectoryPath::parse(home).ok())
            .map_or(Home::Unknown, Home::Folder)
    }
}

impl SessionMachine {
    /// Its state as the machine hub last reported it; none when it did not, or by a name this
    /// release does not know.
    pub(super) fn state(&self) -> Option<MachineStateName> {
        self.state.as_deref().and_then(MachineStateName::from_name)
    }

    /// Its name, where a terminal there that nothing serves goes on.
    fn holds(&self) -> Option<String> {
        let reached = !self.apart && self.state() == Some(MachineStateName::Online);
        (!reached).then(|| self.label.clone())
    }
}
