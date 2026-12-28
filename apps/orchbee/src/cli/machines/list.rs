//! `machine list`: the Session's own computer first, then each saved machine, with its state and
//! what it has free. States and the other machines' capacity come from the machine hub serving the
//! data root now, through one attachment that watches and holds nothing; the command starts,
//! replaces and waits for no hub, and connects nothing. Without a hub nothing carries a saved
//! machine, which reads as its record says, and this computer's memory and disk are read here: its
//! processor share needs readings seconds apart, which only a running hub keeps. A hub that cannot
//! be read leaves every state and other machine's capacity unknown. Each machine also shows how
//! many of the selected Session's terminals run there, as that Session's Server counts them; a
//! Session that does not answer, as one that is not running, leaves every count unknown.
//!
//! In a terminal on another machine there is neither the catalog nor the hub: the Session's Server
//! names the machines and their states, the machine the command runs on is marked, and only that
//! one's memory and disk are read.

use super::{Context, Error, Report, capacity, connect};
use crate::{
    cli::{caller_context, query, server_query, session_machines::SessionMachines},
    cli_text::{CliText, escape::escape},
    localization::Locale,
    machines::{Catalog, LOCAL, Profile},
};
use orchbee_connection_handshake::{ProcessRole, QueryResult};
use orchbee_machine_hub_client::{HubClient, Notice};
use orchbee_machine_protocol::{
    MachineId, Time,
    capacity::{Bytes, Capacity},
    hub::{CapacityOutcome, Catalog as HubCatalog, Event, MachineStateName, Reply, Request},
};
use orchbee_workbench_client::application::{machine_address, machine_capacity};
use orchbee_workbench_protocol::WorkbenchPlacement;
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    sync::Arc,
    thread,
    time::{Duration, Instant},
};

/// How long the hub's catalog and Machine states may take to arrive.
const STATES: Duration = Duration::from_millis(1_500);
/// How long a `capacity` answer may take; the hub waits up to 2 seconds for a Machine's.
const CAPACITY: Duration = Duration::from_millis(2_500);
/// How long the selected Session's Server may take to count its terminals.
const TERMINALS: Duration = Duration::from_secs(2);

/// How long the Session's Server may take to name the machines to a command on another of them,
/// and its workbench to say which of them that is.
const ELSEWHERE: Duration = Duration::from_secs(4);

/// One listed machine.
pub(super) struct Listed {
    which: Which,
    /// Whether the command runs on it.
    here: bool,
    /// The machine's state; `None` when it could not be read. The Session's own computer has none.
    state: Option<MachineStateName>,
    /// What the machine has free and when that was read; `None` when it could not be read.
    capacity: Option<(Capacity, Time)>,
    terminals: Terminals,
}

enum Which {
    /// The computer that runs the Session, which `local` names.
    Own,
    /// A saved machine, as the catalog on that computer says.
    Saved(Box<Profile>),
    /// A saved machine, as the Session's Server names it elsewhere.
    Named { id: String, label: String },
}

/// How many of the selected Session's terminals run on a machine.
#[derive(Clone, Copy)]
enum Terminals {
    /// The Session did not say.
    Unknown,
    Counted(u32),
}

/// What the hub serving the data root reported.
pub(super) enum Hub {
    /// No hub serves the data root.
    Absent,
    /// A hub serves it and could not be read.
    Unreadable,
    Read {
        states: BTreeMap<String, MachineStateName>,
        /// By Machine id; `None` is this computer.
        capacities: BTreeMap<Option<String>, (Capacity, Time)>,
    },
}

/// Reads every Machine's state and what this computer and each `online` Machine have free from the
/// hub serving the data root now, within the command's deadline. Only an interrupt is an error.
pub(super) fn read(context: &mut Context) -> Result<Hub, Error> {
    match connect::watch_present(context) {
        Ok(Some(client)) => {
            let observed = connect::wait(context, {
                let client = Arc::clone(&client);
                move |deadline| observe(&client, deadline)
            });
            connect::close(client);
            match observed {
                Ok(hub) => Ok(hub),
                Err(Error::Cancelled) => Err(Error::Cancelled),
                Err(_) => Ok(Hub::Unreadable),
            }
        }
        Ok(None) => Ok(Hub::Absent),
        Err(Error::Cancelled) => Err(Error::Cancelled),
        Err(_) => Ok(Hub::Unreadable),
    }
}

/// Lists the Session's machines into `report` for a command on another machine than the
/// Session's own computer.
pub(super) fn elsewhere(context: &mut Context, report: &mut Report) -> Result<(), Error> {
    let deadline = context.deadline.min(Instant::now() + ELSEWHERE);
    let answer = server_query::selected(deadline).ok_or(Error::Timeout)?;
    let here = query::stream_snapshot(deadline, None)
        .map(|(_, snapshot)| caller_context::machine(&snapshot))
        .ok();
    let counts = terminals(&answer);
    let row = |which, placement: WorkbenchPlacement, state| {
        let here = here.as_ref() == Some(&placement);
        Listed {
            which,
            here,
            state,
            capacity: here
                .then(capacity::once)
                .flatten()
                .map(|sample| (sample.capacity, sample.sampled_at)),
            terminals: Terminals::on(placement.machine().map(|id| id.as_str()), counts.as_ref()),
        }
    };
    let mut machines = vec![row(Which::Own, WorkbenchPlacement::Local, None)];
    machines.extend(SessionMachines::of(&answer).all().iter().map(|saved| {
        let which = Which::Named {
            id: saved.machine.as_str().to_owned(),
            label: saved.label.clone(),
        };
        let placement = WorkbenchPlacement::Machine(saved.machine.clone());
        row(which, placement, saved.state())
    }));
    report.machines = Some(machines);
    context.check()
}

/// Lists this computer and every machine of `store`'s catalog into `report`.
pub(super) fn list(
    catalog: Catalog,
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    let hub = read(context)?;
    let here = match &hub {
        Hub::Read { capacities, .. } => capacities.get(&None).cloned(),
        Hub::Absent | Hub::Unreadable => None,
    }
    .or_else(|| capacity::once().map(|sample| (sample.capacity, sample.sampled_at)));
    // The command starts no Session.
    let counts =
        server_query::selected(Instant::now() + TERMINALS).and_then(|answer| terminals(&answer));
    let mut machines = vec![Listed {
        which: Which::Own,
        here: true,
        state: None,
        capacity: here,
        terminals: Terminals::on(None, counts.as_ref()),
    }];
    for profile in &catalog.profiles {
        let (state, capacity) = match &hub {
            Hub::Absent => (Some(recorded(profile)), None),
            Hub::Unreadable => (None, None),
            Hub::Read { states, capacities } => (
                states.get(profile.id.as_str()).copied(),
                capacities
                    .get(&Some(profile.id.as_str().to_owned()))
                    .cloned(),
            ),
        };
        machines.push(Listed {
            which: Which::Saved(Box::new(profile.clone())),
            here: false,
            state,
            capacity,
            terminals: Terminals::on(Some(profile.id.as_str()), counts.as_ref()),
        });
    }
    report.catalog = Some(catalog);
    report.machines = Some(machines);
    context.check()
}

/// How many of the Session's terminals run on each machine, by Machine id and `None` for the
/// Session's own computer.
type Counts = BTreeMap<Option<String>, u32>;

impl Terminals {
    fn on(machine: Option<&str>, counts: Option<&Counts>) -> Self {
        counts.map_or(Self::Unknown, |counts| {
            let count = counts.get(&machine.map(str::to_owned));
            Self::Counted(count.copied().unwrap_or(0))
        })
    }
}

/// How the Session's Server counts its terminals in `result`; `None` where it does not say.
fn terminals(result: &QueryResult) -> Option<Counts> {
    let total = result
        .processes()
        .iter()
        .find(|process| process.role == ProcessRole::Server)?
        .terminals;
    let mut counts = BTreeMap::new();
    let mut elsewhere = 0_u32;
    for machine in crate::session_control::machines(result)? {
        elsewhere = elsewhere.saturating_add(machine.terminals);
        counts.insert(Some(machine.machine), machine.terminals);
    }
    counts.insert(None, total.saturating_sub(elsewhere));
    Some(counts)
}

/// The state of a saved machine that nothing carries.
fn recorded(profile: &Profile) -> MachineStateName {
    if !profile.draft.connection.supported() {
        MachineStateName::Unsupported
    } else if !profile.enabled {
        MachineStateName::Disabled
    } else {
        MachineStateName::Offline
    }
}

/// Reads the catalog and every Machine's state, then asks for this computer's capacity and every
/// `online` Machine's at once, each within its bound and the command's `deadline`.
fn observe(client: &Arc<HubClient>, deadline: Instant) -> Hub {
    let states = states(client, deadline.min(Instant::now() + STATES));
    let mut asked = vec![None];
    asked.extend(
        states
            .iter()
            .filter(|(_, state)| **state == MachineStateName::Online)
            .filter_map(|(id, _)| MachineId::new(id.as_str()).ok())
            .map(Some),
    );
    let until = deadline.min(Instant::now() + CAPACITY);
    let answers: Vec<_> = asked
        .into_iter()
        .map(|machine| {
            let key = machine.as_ref().map(|id| id.as_str().to_owned());
            let client = Arc::clone(client);
            let answer = thread::Builder::new()
                .name("machine-capacity".to_owned())
                .spawn(move || client.request(Request::Capacity { machine }, until));
            (key, answer)
        })
        .collect();
    let mut capacities = BTreeMap::new();
    for (key, answer) in answers {
        let Ok(answer) = answer else { continue };
        if let Ok(Ok(Reply::Capacity(CapacityOutcome::Sampled {
            capacity,
            sampled_at,
        }))) = answer.join()
        {
            capacities.insert(key, (capacity, sampled_at));
        }
    }
    Hub::Read { states, capacities }
}

/// Takes notices until the catalog and one state per Machine arrived, or `deadline`; a
/// re-attachment starts over with the new hub.
fn states(client: &HubClient, deadline: Instant) -> BTreeMap<String, MachineStateName> {
    let mut catalog: Option<HubCatalog> = None;
    let mut states = BTreeMap::new();
    loop {
        if let Some(catalog) = &catalog
            && catalog
                .machines()
                .iter()
                .all(|id| states.contains_key(id.as_str()))
        {
            return states;
        }
        match client.next(deadline) {
            Some(Notice::Event(Event::Catalog(next))) => catalog = Some(next),
            Some(Notice::Event(Event::Machine(machine))) => {
                states.insert(machine.machine.as_str().to_owned(), machine.state.name());
            }
            Some(Notice::Event(_)) => {}
            Some(Notice::Reattached(_)) => {
                catalog = None;
                states.clear();
            }
            Some(Notice::Ended(_)) | None => return states,
        }
    }
}

impl Listed {
    /// The machine's entry in `machines`: `null` where the source has none, `"unknown"` where it
    /// cannot say.
    pub(super) fn json(&self) -> Value {
        let (id, label, color) = match &self.which {
            Which::Own => (None, None, None),
            Which::Saved(profile) => (
                Some(profile.id.as_str()),
                Some(profile.draft.label.as_str()),
                Some(profile.color.to_string()),
            ),
            Which::Named { id, label } => (Some(id.as_str()), Some(label.as_str()), None),
        };
        let state = id.map(|_| self.state.unwrap_or(MachineStateName::Unknown).as_str());
        let mut entry = json!({
            "local": id.is_none(),
            "here": self.here,
            "id": id,
            "label": label,
            "color": color,
            "state": state,
            "capacity": self.capacity.as_ref().map_or_else(|| json!("unknown"), capacity_json),
        });
        match self.terminals {
            Terminals::Unknown => entry["terminals"] = json!("unknown"),
            Terminals::Counted(count) => entry["terminals"] = json!(count),
        }
        entry
    }
}

fn capacity_json((capacity, sampled_at): &(Capacity, Time)) -> Value {
    let bytes = |bytes: Bytes| json!({"totalBytes": bytes.total(), "freeBytes": bytes.free()});
    json!({
        "cpu": capacity.cpu.map_or_else(|| json!("unknown"), |cpu| json!({
            "logical": cpu.logical(),
            "freePercent": cpu.free_percent(),
        })),
        "memory": capacity.memory.map_or_else(|| json!("unknown"), bytes),
        "disk": capacity.disk.as_ref().map_or_else(|| json!("unknown"), |disk| json!({
            "path": disk.path.as_str(),
            "totalBytes": disk.bytes.total(),
            "freeBytes": disk.bytes.free(),
        })),
        "sampledAt": sampled_at.get(),
    })
}

/// The text table: the Session's own computer as `local`, then each saved machine. A command on
/// another machine is not told their colors and addresses, which its table leaves out.
pub(super) fn text(machines: &[Listed], locale: Locale) -> String {
    let words = CliText::new(locale);
    let elsewhere = !machines
        .iter()
        .any(|listed| listed.here && matches!(listed.which, Which::Own));
    let rows: Vec<Vec<String>> = machines
        .iter()
        .map(|listed| {
            let free =
                machine_capacity::summary(listed.capacity.as_ref().map(|(capacity, _)| capacity));
            let state = || words.cli_machine_hub_machine_state(listed.state).to_owned();
            let mut row = match &listed.which {
                Which::Own if elsewhere => vec![
                    LOCAL.to_owned(),
                    words.cli_machine_session_computer().to_owned(),
                    String::new(),
                    free,
                ],
                Which::Own => vec![
                    LOCAL.to_owned(),
                    words.cli_machine_this_computer().to_owned(),
                    String::new(),
                    String::new(),
                    String::new(),
                    free,
                ],
                Which::Named { id, label } => vec![
                    id.clone(),
                    if listed.here {
                        words.cli_machine_here(&escape(label))
                    } else {
                        escape(label)
                    },
                    state(),
                    free,
                ],
                Which::Saved(profile) => vec![
                    profile.id.as_str().to_owned(),
                    escape(&profile.draft.label),
                    profile.color.to_string(),
                    escape(
                        profile
                            .draft
                            .ssh_target()
                            .map(machine_address::shown)
                            .unwrap_or_else(|| words.cli_machine_message("unsupported")),
                    ),
                    state(),
                    free,
                ],
            };
            match listed.terminals {
                Terminals::Unknown => row.push(machine_capacity::UNKNOWN.to_owned()),
                Terminals::Counted(count) => row.push(count.to_string()),
            }
            row
        })
        .collect();
    let mut headers = words.cli_machine_list_headers().to_vec();
    if elsewhere {
        headers.drain(2..4);
    }
    super::super::present::columns(&headers, &rows)
}
