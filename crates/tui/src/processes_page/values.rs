//! What the Ports & Processes page lists: the names this window has for the Workspaces and terminals
//! a report speaks of, the rows, notes and statements the page makes of it, and what a person can do
//! with a row.

// module-layer: values

use std::collections::HashMap;
use std::num::NonZeroU16;

use orchbee_workbench_protocol::{
    PortHolderKind, ProcessReference, ProcessesFailure, ProcessesReport, ProcessesView,
    TerminalPresentationId, TerminalRuntimeMachineState, WorkbenchMachineId, WorkbenchPlacement,
    WorkbenchWorkspaceId,
};

/// A Workspace as the sidebar names it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct NamedWorkspace {
    pub(crate) id: WorkbenchWorkspaceId,
    pub(crate) name: String,
    pub(crate) machine: WorkbenchPlacement,
}

/// A terminal as its Tab or the sidebar names it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct NamedTerminal {
    /// Its Workspace's place in [`Names::workspaces`].
    pub(crate) workspace: usize,
    pub(crate) name: String,
    /// The product name of the Agent that runs in it.
    pub(crate) agent: Option<String>,
}

/// What this window calls the Workspaces, terminals and machines a report names.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Names {
    /// In the sidebar's order.
    pub(crate) workspaces: Vec<NamedWorkspace>,
    pub(crate) terminals: HashMap<TerminalPresentationId, NamedTerminal>,
    /// The saved machines.
    pub(crate) machines: HashMap<WorkbenchMachineId, String>,
}

/// What a row is about. It stays the same while the list around the row changes.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub(crate) enum RowKey {
    /// The empty line above the heading it names.
    Gap(Box<Self>),
    Workspace(WorkbenchWorkspaceId),
    Service {
        machine: WorkbenchPlacement,
        port: NonZeroU16,
        process: ProcessReference,
    },
    Forwards,
    Forward {
        machine: WorkbenchMachineId,
        port: NonZeroU16,
    },
    Others,
    NoOthers,
    Other {
        machine: WorkbenchPlacement,
        port: NonZeroU16,
        pid: Option<u32>,
        address: String,
    },
    Terminal(TerminalPresentationId),
    Process {
        machine: WorkbenchPlacement,
        process: ProcessReference,
    },
    /// A line below the row it names, and part of it.
    Below(Box<Self>, Below),
}

/// What a line below a row says of it.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub(crate) enum Below {
    Forwarded,
    Outcome,
}

impl RowKey {
    /// Whether the cursor stops on it: a heading, an empty line and what stands below a row are
    /// only read.
    pub(crate) const fn selectable(&self) -> bool {
        !matches!(
            self,
            Self::Gap(_) | Self::Workspace(_) | Self::Forwards | Self::NoOthers | Self::Below(..)
        )
    }

    /// The row this line is part of: itself, or the one it stands below.
    pub(crate) fn owner(&self) -> &Self {
        match self {
            Self::Below(owner, _) => owner,
            row => row,
        }
    }
}

/// How long something has run, in the one unit that says it best.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Running {
    /// Less than a minute.
    JustStarted,
    Minutes(u64),
    Hours(u64),
    Days(u64),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Service {
    pub(crate) machine: WorkbenchPlacement,
    pub(crate) port: NonZeroU16,
    pub(crate) process: ProcessReference,
    pub(crate) terminal: TerminalPresentationId,
    pub(crate) program: String,
    /// The whole command, as the Server names it.
    pub(crate) command: String,
    /// What the row says of the command after the program: nothing where the terminal's title says
    /// it, as a shell's does while a command runs in it.
    pub(crate) typed: String,
    /// What the terminal it runs in goes by.
    pub(crate) title: String,
    pub(crate) running: Option<Running>,
    /// Its machine, when that is not its Workspace's.
    pub(crate) mark: Option<WorkbenchPlacement>,
    /// The port of this computer it is forwarded to.
    pub(crate) forwarded: Option<NonZeroU16>,
    /// The only address it listens on, when that is one `localhost` does not reach.
    pub(crate) only_at: Option<String>,
    pub(crate) ends_terminal: bool,
}

/// A program that holds a port and is no service.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Other {
    pub(crate) port: NonZeroU16,
    pub(crate) program: Option<String>,
    pub(crate) kind: PortHolderKind,
    pub(crate) pid: Option<u32>,
    /// Its machine, when that is not this computer.
    pub(crate) mark: Option<WorkbenchPlacement>,
    /// The Session's terminal it runs in, and what that goes by.
    pub(crate) terminal: Option<(TerminalPresentationId, String)>,
    /// What it runs, for one outside the terminals. The others say why they hold their port.
    pub(crate) typed: String,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Terminal {
    pub(crate) id: TerminalPresentationId,
    pub(crate) name: String,
    pub(crate) agent: Option<String>,
    pub(crate) workspace: String,
    /// Its machine, when that is not this computer.
    pub(crate) mark: Option<WorkbenchPlacement>,
    /// The one command its shell runs, where its name does not say it.
    pub(crate) runs: String,
    /// Tenths of a percent of one core; `None` until two readings saw a process of it.
    pub(crate) processor: Option<u32>,
    pub(crate) memory: u64,
    pub(crate) running: Option<Running>,
    pub(crate) open: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Process {
    pub(crate) machine: WorkbenchPlacement,
    pub(crate) process: ProcessReference,
    pub(crate) terminal: TerminalPresentationId,
    pub(crate) program: String,
    pub(crate) command: String,
    /// What the row says of the command after the program.
    pub(crate) typed: String,
    pub(crate) processor: Option<u32>,
    pub(crate) memory: u64,
    pub(crate) running: Option<Running>,
    pub(crate) ports: Vec<NonZeroU16>,
    pub(crate) agent: bool,
    pub(crate) ends_terminal: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Body {
    /// An empty line between two groups.
    Gap,
    Workspace {
        name: String,
        /// Its machine, when that is not this computer.
        mark: Option<WorkbenchPlacement>,
        /// That machine cannot be reached.
        away: bool,
    },
    Service(Box<Service>),
    /// The heading over the forwards whose service is not listed.
    Forwards,
    Forward {
        machine: WorkbenchPlacement,
        port: NonZeroU16,
        local: NonZeroU16,
    },
    /// The heading over the other programs, which folds them.
    Others {
        open: bool,
    },
    /// The open fold of other programs holds none.
    NoOthers,
    Other(Other),
    Terminal(Terminal),
    Process(Box<Process>),
    /// Below a service: where this computer reaches it.
    Forwarded {
        port: NonZeroU16,
        local: NonZeroU16,
    },
    /// Below any row: what became of the last action on it.
    Outcome {
        outcome: Outcome,
        machine: WorkbenchPlacement,
    },
}

/// What became of an action, where that is worth saying.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Outcome {
    /// Its machine had the time to end it, and it is still there.
    StillRunning,
    Failed(Act, ProcessesFailure),
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Row {
    pub(crate) key: RowKey,
    pub(crate) body: Body,
    /// Told to end by this action, and still listed.
    pub(crate) ending: Option<Act>,
    /// Its machine cannot be reached: the row is from before, and what needs the machine waits.
    pub(crate) stale: bool,
}

/// What is worth knowing about one machine's part of the list.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Note {
    pub(crate) machine: WorkbenchPlacement,
    pub(crate) kind: NoteKind,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum NoteKind {
    /// Its first reading is taking long.
    Reading,
    Unreachable {
        reason: TerminalRuntimeMachineState,
        /// What ran there before is listed.
        listed: bool,
    },
    /// Its Orchbee is too old to say what runs there.
    Unsupported,
    /// Some of its terminals are left out.
    Partial,
}

/// What stands in the list's place when it has nothing to show.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Statement {
    NoServices,
    NoTerminals,
    NoMatches,
    /// The filter is a whole port number that nobody holds.
    FreePort(NonZeroU16),
}

/// What the page shows of a report.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Listed {
    pub(crate) notes: Vec<Note>,
    pub(crate) statement: Option<Statement>,
    pub(crate) rows: Vec<Row>,
    /// The rows about ports there would be without the filter, while there is one.
    pub(crate) unfiltered: Vec<Row>,
}

impl Listed {
    /// The rows about ports the columns are laid out for: all there are, so that no column moves
    /// while a filter is typed.
    pub(crate) fn measured(&self) -> &[Row] {
        if self.unfiltered.is_empty() {
            &self.rows
        } else {
            &self.unfiltered
        }
    }

    /// Whether a machine cannot be reached.
    pub(crate) fn unreachable(&self) -> bool {
        self.notes
            .iter()
            .any(|note| matches!(note.kind, NoteKind::Unreachable { .. }))
    }
}

/// What the terminals and their processes are ordered by, each at first in the direction that
/// answers its question: names from A, and the largest or longest first.
#[derive(Clone, Copy, Debug, Default, Eq, Hash, PartialEq)]
pub(crate) enum Sort {
    Name,
    Processor,
    #[default]
    Memory,
    Running,
}

impl Sort {
    pub(crate) const fn next(self) -> Self {
        match self {
            Self::Name => Self::Processor,
            Self::Processor => Self::Memory,
            Self::Memory => Self::Running,
            Self::Running => Self::Name,
        }
    }

    /// Whether the order goes down from the largest, `reversed` or as it is at first.
    pub(crate) const fn descends(self, reversed: bool) -> bool {
        matches!(self, Self::Name) == reversed
    }
}

/// What a person can do with a row, in the order every client offers it.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Act {
    Open,
    OpenInSystemBrowser,
    CopyAddress,
    GoToTerminal,
    Forward,
    StopForwarding,
    CopyCommand,
    Stop,
    EndProcess,
}

impl Act {
    pub(crate) const fn ends(self) -> bool {
        matches!(self, Self::Stop | Self::EndProcess)
    }

    /// The part of a row's menu it stands in: what opens or copies an address, what reaches the
    /// terminal or this computer, and what ends something.
    pub(crate) const fn group(self) -> u8 {
        match self {
            Self::Open | Self::OpenInSystemBrowser | Self::CopyAddress => 0,
            Self::GoToTerminal | Self::Forward | Self::StopForwarding | Self::CopyCommand => 1,
            Self::Stop | Self::EndProcess => 2,
        }
    }
}

/// What some of a row's actions wait for.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Waits {
    Nothing,
    /// Its machine, which cannot be reached.
    Machine,
    /// Its program, which was told to end.
    End,
}

impl Waits {
    /// Whether `act` can be done all the same. A program told to end is neither opened nor ended
    /// again; what the page itself knows, or this computer holds, waits for nothing.
    pub(crate) const fn allow(self, act: Act) -> bool {
        match act {
            Act::Open | Act::OpenInSystemBrowser | Act::Forward | Act::Stop | Act::EndProcess => {
                matches!(self, Self::Nothing)
            }
            Act::CopyAddress | Act::GoToTerminal | Act::StopForwarding | Act::CopyCommand => true,
        }
    }
}

impl Row {
    pub(crate) const fn waits(&self) -> Waits {
        if self.stale {
            Waits::Machine
        } else if self.ending.is_some() {
            Waits::End
        } else {
            Waits::Nothing
        }
    }

    /// Whether a press on the row does more than put the cursor there.
    pub(crate) fn presses(&self) -> bool {
        match &self.body {
            Body::Service(_) => self.waits().allow(Act::Open),
            Body::Other(other) => other.terminal.is_some(),
            Body::Others { .. } | Body::Terminal(_) | Body::Process(_) | Body::Forward { .. } => {
                true
            }
            _ => false,
        }
    }
}

/// What a hint says its keys do.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum HintLabel {
    Act(Act),
    Expand,
    Collapse,
    Actions,
    Filter,
    Sort,
    Reverse,
    Category(ProcessesView),
    KeepFilter,
    ClearFilter,
}

/// What the row offers, in the order every client offers it, and whether it can be done now.
pub(crate) fn offers(row: &Row) -> Vec<(Act, bool)> {
    let acts: &[Act] = match &row.body {
        Body::Service(service) => match (service.machine.machine(), service.forwarded) {
            (None, _) => &[
                Act::Open,
                Act::OpenInSystemBrowser,
                Act::CopyAddress,
                Act::GoToTerminal,
                Act::Stop,
            ],
            (Some(_), None) => &[
                Act::Open,
                Act::OpenInSystemBrowser,
                Act::CopyAddress,
                Act::GoToTerminal,
                Act::Forward,
                Act::Stop,
            ],
            (Some(_), Some(_)) => &[
                Act::Open,
                Act::OpenInSystemBrowser,
                Act::CopyAddress,
                Act::GoToTerminal,
                Act::StopForwarding,
                Act::Stop,
            ],
        },
        Body::Forward { .. } => &[Act::StopForwarding],
        Body::Other(Other {
            terminal: Some(_), ..
        })
        | Body::Terminal(_) => &[Act::GoToTerminal],
        Body::Process(_) => &[Act::GoToTerminal, Act::CopyCommand, Act::EndProcess],
        _ => &[],
    };
    let waits = row.waits();
    acts.iter().map(|act| (*act, waits.allow(*act))).collect()
}

/// Whether `report` names what the row `key` stands for.
pub(crate) fn lists(report: &ProcessesReport, key: &RowKey) -> bool {
    match (report, key) {
        (
            ProcessesReport::Ports { services, .. },
            RowKey::Service {
                machine,
                port,
                process,
            },
        ) => services.iter().any(|service| {
            service.machine == *machine && service.port == *port && service.process == *process
        }),
        (ProcessesReport::Processes { terminals, .. }, RowKey::Process { machine, process }) => {
            terminals.iter().any(|terminal| {
                terminal.machine == *machine
                    && terminal
                        .processes
                        .iter()
                        .any(|listed| listed.process == *process)
            })
        }
        _ => false,
    }
}

/// The address of `service` on the machine it runs on, which opens there.
pub(crate) fn service_address(service: &Service) -> String {
    let Some(address) = &service.only_at else {
        return local_address(service.port);
    };
    if address.contains(':') {
        format!("http://[{address}]:{}", service.port)
    } else {
        format!("http://{address}:{}", service.port)
    }
}

/// The address of `port` on the computer that opens it.
pub(crate) fn local_address(port: NonZeroU16) -> String {
    format!("http://localhost:{port}")
}
