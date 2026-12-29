//! Change machine: the list it opens and what a change asks. The list shows This computer, then the
//! saved machines in bands, usable ones with room first, then usable ones low on something, ones
//! that need a login, and ones that cannot take a Workspace now; inside a band by name in natural
//! order. Its order is taken once, when it opens. Each level changes its machine within the
//! Session. A terminal's change asks before it restarts a terminal that runs a program, and a
//! Workspace's asks whether what is open in it goes along. The terminals the Session's moves left on
//! older Terminal Hosts restart through the same change, from the list the Client hands the machine
//! picker.
//! Drawing-free: the action menu lays the rows out, the Client runs a change, and `localization`
//! words both. `apps/orchbee/docs/machines.md#change-machine` owns the rules.

// module-layer: values

use crate::machine_settings::{Machine, State, natural_order};
use orchbee_machine_protocol::capacity::Capacity;
use orchbee_workbench_protocol::WorkbenchPlacement;
use std::collections::HashMap;

/// What the list is built from, as the machine manager hands it over.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Facts {
    /// What this computer has free; `None` until read.
    pub local: Option<Capacity>,
    /// Every saved machine.
    pub machines: Vec<Machine>,
}

/// How a machine can take a Workspace now, in the order the list shows the bands.
#[derive(Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd)]
pub enum Band {
    Room,
    /// Connected, with an amber number.
    Low,
    /// The move asks for the login where Orchbee asks for one.
    Login,
    /// Not connected, connecting, or of another version.
    Unusable,
}

impl Band {
    fn of(machine: &Machine) -> Self {
        match machine.state {
            State::Online
                if machine.capacity.as_ref().is_some_and(|capacity| {
                    crate::machine_capacity::parts(capacity)
                        .iter()
                        .any(|part| part.low)
                }) =>
            {
                Self::Low
            }
            State::Online => Self::Room,
            State::NeedsLogin => Self::Login,
            State::Connecting
            | State::Reconnecting
            | State::Offline
            | State::Disabled
            | State::NeedsUpdate
            | State::LocalNeedsUpdate
            | State::Other(_) => Self::Unusable,
        }
    }
}

/// One row of the list.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Row {
    /// The saved machine; `None` for this computer.
    pub machine: Option<Machine>,
    /// What this computer has free, on its own row.
    pub local: Option<Capacity>,
    /// The level the list changes runs there now.
    pub current: bool,
    pub band: Band,
    /// How many of the Session's terminals run there, in a level's list; `None` in a list of no
    /// level.
    pub terminals: Option<usize>,
}

impl Row {
    /// The saved machine's identity; `None` for this computer.
    #[must_use]
    pub fn id(&self) -> Option<&str> {
        self.machine.as_ref().map(|machine| machine.id.as_str())
    }

    /// Where a level placed on this row runs; `None` for a saved machine whose identity no
    /// Session names.
    #[must_use]
    pub fn placement(&self) -> Option<WorkbenchPlacement> {
        match &self.machine {
            None => Some(WorkbenchPlacement::Local),
            Some(machine) => WorkbenchPlacement::parse(&machine.id).ok(),
        }
    }

    /// What it has free, for a row that shows numbers rather than its state word.
    #[must_use]
    pub fn capacity(&self) -> Option<&Capacity> {
        match &self.machine {
            None => self.local.as_ref(),
            Some(machine) => machine.capacity.as_ref(),
        }
    }

    /// Whether `query` names it: any part of its name, or of a saved machine's address, without
    /// regard to case. `here` is this computer's name in the interface language.
    #[must_use]
    pub fn matches(&self, query: &str, here: &str) -> bool {
        match &self.machine {
            Some(machine) => machine.matches(query),
            None => {
                let query = query.trim().to_lowercase();
                query.is_empty() || here.to_lowercase().contains(&query)
            }
        }
    }

    /// Takes the facts of `newer` that change while the list is open, keeping its place.
    pub fn refresh(&mut self, facts: &Facts) {
        match &mut self.machine {
            None => self.local.clone_from(&facts.local),
            Some(machine) => {
                if let Some(newer) = facts.machines.iter().find(|newer| newer.id == machine.id) {
                    machine.clone_from(newer);
                    self.band = Band::of(machine);
                } else {
                    // A machine removed while the list is open cannot take a Workspace.
                    self.band = Band::Unusable;
                }
            }
        }
    }
}

/// The list: This computer, then every saved machine by band and name.
#[must_use]
pub fn rows(facts: &Facts) -> Vec<Row> {
    let mut machines: Vec<Row> = facts
        .machines
        .iter()
        .map(|machine| Row {
            machine: Some(machine.clone()),
            local: None,
            current: false,
            band: Band::of(machine),
            terminals: None,
        })
        .collect();
    machines.sort_by(|left, right| {
        let (Some(a), Some(b)) = (&left.machine, &right.machine) else {
            return std::cmp::Ordering::Equal;
        };
        left.band
            .cmp(&right.band)
            .then_with(|| natural_order(&a.label, &b.label))
            .then_with(|| a.id.cmp(&b.id))
    });
    let mut rows = vec![Row {
        machine: None,
        local: facts.local.clone(),
        current: true,
        band: Band::Room,
        terminals: None,
    }];
    rows.extend(machines);
    rows
}

/// The list of a level: the rows [`rows`] gives, with the level's own machine, `current`, as the
/// current row, and how many of `terminals` run on each machine.
#[must_use]
pub fn level_rows(
    facts: &Facts,
    current: &WorkbenchPlacement,
    terminals: &HashMap<WorkbenchPlacement, usize>,
) -> Vec<Row> {
    let mut rows = rows(facts);
    for row in &mut rows {
        let placement = row.placement();
        row.current = placement.as_ref() == Some(current);
        row.terminals = Some(
            placement
                .and_then(|placement| terminals.get(&placement).copied())
                .unwrap_or(0),
        );
    }
    rows
}

/// What a change asks before it goes on.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Question {
    /// Whether a terminal that runs a program restarts on another machine, which stops that program.
    Restart {
        /// Where it goes: that machine's name, empty for this computer.
        to: String,
        /// The program, as its terminal is named; `None` where nothing names it.
        name: Option<Name>,
    },
    /// Whether what is open in a Workspace goes along to its new machine.
    Workspace(WorkspaceMove),
}

/// A Workspace's change of machine, as its question tells it: names as the person finds them.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkspaceMove {
    pub workspace: String,
    /// Where it goes: that machine's name, empty for this computer.
    pub to: String,
    /// The web pages that can go along.
    pub pages: Vec<String>,
    pub terminals: MovedTerminals,
}

/// The terminals on the machine a Workspace leaves, as far as the Session tells of them.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum MovedTerminals {
    /// It still reads what runs in them.
    Reading,
    /// It does not tell, so each is asked as its turn comes.
    Untold,
    Told {
        /// They run nothing or have ended, so they can go along.
        idle: Vec<String>,
        /// They run something and stay.
        running: Vec<String>,
        /// It could not tell about them in time, so they stay.
        unknown: Vec<String>,
    },
}

impl WorkspaceMove {
    /// Whether anything can go along, so that the question has something to offer.
    #[must_use]
    pub fn offers(&self) -> bool {
        match &self.terminals {
            MovedTerminals::Reading | MovedTerminals::Untold => true,
            MovedTerminals::Told { idle, .. } => !idle.is_empty() || !self.pages.is_empty(),
        }
    }
}

/// The person's answer to a [`Question`].
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Answer {
    Cancel,
    Confirm {
        /// What is open in the Workspace goes along; a terminal's restart takes nothing along.
        along: bool,
    },
}

/// The terminals the Session's moves left on older Terminal Hosts, as the Client hands them to the
/// machine picker's list while it shows: in the sidebar's order, by the names the sidebar shows.
/// Only a person's choice in the list restarts one.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LeftList {
    pub rows: Vec<LeftRow>,
}

/// One terminal left on an older Terminal Host.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LeftRow {
    /// The terminal as the Workbench binds it; a restarted terminal has another.
    pub terminal: orchbee_workbench_protocol::TerminalId,
    /// The name the sidebar shows for it: an Agent's title, else its Agent; else the terminal's
    /// own name.
    pub name: String,
    /// The name of its Workspace.
    pub workspace: String,
    /// The Agent it runs, as the sidebar shows it; `None` for a terminal that runs none.
    pub agent: Option<LeftAgent>,
    pub restart: LeftRestart,
}

/// The Agent a left terminal runs: its name and state, worded and marked as the sidebar does.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LeftAgent {
    pub name: String,
    pub state: orchbee_workbench_protocol::MetadataState,
    pub state_label: String,
}

/// Where a left terminal's restart stands.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum LeftRestart {
    /// None was asked for.
    Idle,
    /// It restarts now or waits its turn.
    Restarting,
    /// The last restart did not restart it; it keeps running on its older Host.
    Failed,
}

/// What a person chose in the list of the terminals left.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum LeftIntent {
    /// Close the list and show that terminal, as its sidebar row does.
    GoTo(orchbee_workbench_protocol::TerminalId),
    /// Restart that terminal now, after any restart already asked for, without asking again.
    Restart(orchbee_workbench_protocol::TerminalId),
    /// Restart every terminal the list shows that is not restarting yet, one at a time.
    RestartAll,
    /// Close the list; restarts already asked for go on.
    Close,
}

/// How a terminal that may run a program is named, as `workspace set-machine` names it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Name {
    /// The Agent it runs.
    Agent(String),
    /// Its title, which names it only when it names a program Orchbee knows.
    Title(String),
    /// The name its Panel shows, as written.
    Shown(String),
}
