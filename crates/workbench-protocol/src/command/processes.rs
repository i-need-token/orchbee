//! What runs in the Session's terminals on every machine: the services that listen on a port, the
//! processes of each terminal and, when asked, the programs outside them that hold a port. A
//! Client opens `watch` as a State stream, which the Server keeps up to date while the stream
//! stays open; `read` answers once, from readings taken after it was asked. The other actions end
//! one service or process, or forward a machine's port to this computer. A process is always named
//! by its identifier and the time it was created, so an end never reaches a later process that was
//! given the same identifier.

use std::num::NonZeroU16;

use serde::{Deserialize, Serialize};

use super::json_fields::{deserialize_nullable, deserialize_present};
use crate::{
    ContractError, ProcessesView, ProtocolVersion, SessionId, TerminalPresentationId,
    TerminalRuntimeMachineState, WorkbenchMachineId, WorkbenchPlacement, WorkbenchRequestId,
};

/// The most machines a report names: a Session's catalog holds no more, and this computer.
pub const MAXIMUM_PROCESSES_MACHINES: usize = 65;
/// The most services a report lists.
pub const MAXIMUM_LISTED_SERVICES: usize = 1024;
/// The most holders of a port outside the services a report lists.
pub const MAXIMUM_LISTED_PORT_HOLDERS: usize = 2048;
/// The most processes a report lists, over all its terminals.
pub const MAXIMUM_LISTED_PROCESSES: usize = 4096;
/// The most ports a Session forwards at a time.
pub const MAXIMUM_PORT_FORWARDS: usize = 64;
/// The most addresses a service or holder names.
pub const MAXIMUM_LISTENING_ADDRESSES: usize = 8;
/// The most ports one listed process names.
pub const MAXIMUM_PROCESS_PORTS: usize = 32;
/// The most UTF-8 bytes of a program's name.
pub const MAXIMUM_PROCESS_PROGRAM_BYTES: usize = 128;
/// The most UTF-8 bytes of a process's command.
pub const MAXIMUM_PROCESS_COMMAND_BYTES: usize = 512;
/// A bound above the longest `workbench.processes.result`: [`MAXIMUM_LISTED_PROCESSES`] processes,
/// each with its program and command at their longest encoding.
pub const MAXIMUM_ENCODED_PROCESSES_RESULT_BYTES: usize = 8 * 1024 * 1024;

const MAXIMUM_SAFE_INTEGER: u64 = 9_007_199_254_740_991;

/// One process: its identifier and when it was created, in the units of its machine, which
/// together name no other process.
#[derive(Clone, Copy, Debug, Eq, Hash, Ord, PartialEq, PartialOrd, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProcessReference {
    pub pid: u32,
    /// Canonical decimal text.
    #[serde(with = "decimal")]
    pub created: u64,
}

mod decimal {
    use serde::{Deserialize, Deserializer, Serializer, de};

    pub(super) fn serialize<S: Serializer>(value: &u64, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(value)
    }

    pub(super) fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<u64, D::Error> {
        let text = String::deserialize(deserializer)?;
        text.parse::<u64>()
            .ok()
            .filter(|value| value.to_string() == text)
            .ok_or_else(|| de::Error::custom("a creation time is canonical decimal text"))
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ProcessesAction {
    /// The current report of `view`, kept up to date while the stream stays open; `others` adds
    /// the holders of a port that are no service of the Session. Only a State stream asks it.
    Watch { view: ProcessesView, others: bool },
    /// The report of `view` from readings taken after this request. Only a one-shot request asks
    /// it.
    Read { view: ProcessesView, others: bool },
    /// Stops the service that `process` serves on `port`: that process, what it was started with
    /// only to run it, and everything under it. The terminal and its Agent carry on. A service
    /// that is its terminal's first program is refused as `ends-terminal` unless `end_terminal`.
    StopService {
        machine: WorkbenchPlacement,
        port: NonZeroU16,
        process: ProcessReference,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        end_terminal: bool,
    },
    /// Ends `process` alone. A terminal's first program is refused as `ends-terminal` unless
    /// `end_terminal`.
    EndProcess {
        machine: WorkbenchPlacement,
        process: ProcessReference,
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        end_terminal: bool,
    },
    /// Forwards `port` of `machine` to this computer: the same port here, or the next free one.
    /// Asking again answers with the forward that is there.
    Forward {
        machine: WorkbenchMachineId,
        port: NonZeroU16,
    },
    /// Ends the forward of `port` of `machine`.
    Unforward {
        machine: WorkbenchMachineId,
        port: NonZeroU16,
    },
}

impl ProcessesAction {
    /// Whether it only reads.
    #[must_use]
    pub const fn reads(&self) -> bool {
        matches!(self, Self::Watch { .. } | Self::Read { .. })
    }
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProcessesRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub action: ProcessesAction,
}

/// How a machine's part of a report stands.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ProcessesMachineState {
    /// The reading that was asked for has not come yet; what is listed is of an earlier one.
    Reading {},
    /// What is listed runs there now.
    Current {},
    /// The machine cannot be reached; what is listed ran there when it last was.
    Unreachable { reason: TerminalRuntimeMachineState },
    /// The Orchbee on the machine is too old to say what runs there.
    Unsupported {},
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProcessesMachine {
    pub machine: WorkbenchPlacement,
    pub state: ProcessesMachineState,
    /// Some of what runs there is left out: a terminal an older Orchbee still holds, or more than
    /// a report lists.
    #[serde(default, skip_serializing_if = "crate::model::is_false")]
    pub partial: bool,
}

/// Who started a service.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ServiceStarter {
    /// A person, in the terminal.
    Terminal,
    /// The Agent that runs in the terminal.
    Agent,
}

/// A service in one of the Session's terminals: a program that listens on a port.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListedService {
    pub machine: WorkbenchPlacement,
    /// The terminal it runs in.
    pub presentation_id: TerminalPresentationId,
    pub starter: ServiceStarter,
    pub port: NonZeroU16,
    /// The addresses it listens on, each once.
    pub addresses: Vec<String>,
    /// The process a stop names.
    pub process: ProcessReference,
    /// Its short name, such as `vite`.
    pub program: String,
    /// What was started, such as `npm run dev`.
    pub command: String,
    /// When it started: Unix milliseconds by this computer's clock.
    pub started_at: u64,
    /// It is its terminal's first program, so stopping it ends the terminal.
    #[serde(default, skip_serializing_if = "crate::model::is_false")]
    pub ends_terminal: bool,
}

/// What holds a port that is no service of the Session.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum PortHolderKind {
    /// A program outside the Session's terminals.
    Outside,
    /// An Agent, or a tool it runs for itself.
    Agent,
    /// A browser a program drives.
    Browser,
    /// The inspector a debugger attaches to.
    Debugger,
    /// Orchbee itself, a forwarded port included.
    Orchbee,
    /// A private port of a program that also serves another.
    Private,
}

/// A program that holds a port and is no service of the Session. It can be looked at, never
/// stopped.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListedPortHolder {
    pub machine: WorkbenchPlacement,
    pub kind: PortHolderKind,
    pub port: NonZeroU16,
    pub addresses: Vec<String>,
    /// Null where the machine does not say whose it is.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub pid: Option<u32>,
    /// Null where the machine does not name it.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub program: Option<String>,
    /// The program and its arguments, null as `program` is. For one outside the terminals its script
    /// comes with the folder, which alone says whose it is.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub command: Option<String>,
    /// The Session's terminal it runs in, for one that does.
    #[serde(
        default,
        skip_serializing_if = "Option::is_none",
        deserialize_with = "deserialize_present"
    )]
    pub presentation_id: Option<TerminalPresentationId>,
}

/// A machine's port that this computer serves as one of its own.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PortForward {
    pub machine: WorkbenchMachineId,
    pub port: NonZeroU16,
    /// The port of this computer, on `127.0.0.1`.
    pub local_port: NonZeroU16,
}

/// The processes of one of the Session's terminals.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalProcesses {
    pub machine: WorkbenchPlacement,
    pub presentation_id: TerminalPresentationId,
    /// Oldest first.
    pub processes: Vec<ListedProcess>,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ListedProcess {
    pub process: ProcessReference,
    /// The process of this list that started it; null when that one ended or is not of the
    /// terminal.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub parent: Option<u32>,
    pub program: String,
    pub command: String,
    /// The processor time it used lately, in tenths of a percent of one core; null until two
    /// readings saw it.
    #[serde(deserialize_with = "deserialize_nullable")]
    pub processor: Option<u32>,
    /// The bytes of memory it alone holds.
    pub memory: u64,
    /// When it started: Unix milliseconds by this computer's clock.
    pub started_at: u64,
    /// The ports it listens on, lowest first.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ports: Vec<NonZeroU16>,
    /// The Agent of the terminal.
    #[serde(default, skip_serializing_if = "crate::model::is_false")]
    pub agent: bool,
    /// The terminal's first program, with which the terminal ends.
    #[serde(default, skip_serializing_if = "crate::model::is_false")]
    pub ends_terminal: bool,
}

/// What one view asked for.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "view",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ProcessesReport {
    Ports {
        /// This computer first, then each machine that runs a terminal of the Session.
        machines: Vec<ProcessesMachine>,
        /// By machine as `machines` names them, then by port.
        services: Vec<ListedService>,
        forwards: Vec<PortForward>,
        /// Present exactly when the request asked for `others`; by machine, then by port.
        #[serde(
            default,
            skip_serializing_if = "Option::is_none",
            deserialize_with = "deserialize_present"
        )]
        others: Option<Vec<ListedPortHolder>>,
    },
    Processes {
        machines: Vec<ProcessesMachine>,
        terminals: Vec<TerminalProcesses>,
    },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ProcessesFailure {
    Denied,
    /// The Session's Workbench is unavailable.
    Unavailable,
    /// The machine cannot be reached now.
    MachineUnreachable,
    /// The Orchbee on the machine is too old for this.
    Unsupported,
    /// No such process runs any more, or the service left its port.
    Gone,
    /// Nothing of the Session's terminals holds it, or a port of an Agent, a browser or Orchbee
    /// does, which no request ends.
    NotStoppable,
    /// The machine's operating system did not let Orchbee end it.
    Refused,
    /// It is its terminal's first program, and the request does not say that the terminal may end.
    EndsTerminal,
    /// The Session forwards [`MAXIMUM_PORT_FORWARDS`] ports, or this computer has none free.
    NoPortFree,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum ProcessesOutcome {
    Current {
        report: ProcessesReport,
    },
    /// What the request named ended, or, with `ending`, was told to end and has a few seconds
    /// left to do so before it is made to.
    Ended {
        #[serde(default, skip_serializing_if = "crate::model::is_false")]
        ending: bool,
    },
    Forwarded {
        forward: PortForward,
    },
    /// No forward of that port is left.
    Unforwarded {},
    Failed {
        reason: ProcessesFailure,
    },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProcessesResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub outcome: ProcessesOutcome,
}

/// A text without control characters, of at most `maximum` UTF-8 bytes.
fn text(value: &str, maximum: usize) -> bool {
    value.len() <= maximum && !value.chars().any(char::is_control)
}

fn addresses(values: &[String]) -> bool {
    !values.is_empty()
        && values.len() <= MAXIMUM_LISTENING_ADDRESSES
        && values
            .iter()
            .all(|value| value.parse::<std::net::IpAddr>().is_ok())
}

const fn time(milliseconds: u64) -> bool {
    milliseconds > 0 && milliseconds <= MAXIMUM_SAFE_INTEGER
}

impl ListedService {
    fn valid(&self) -> bool {
        self.process.pid > 0
            && addresses(&self.addresses)
            && !self.program.is_empty()
            && text(&self.program, MAXIMUM_PROCESS_PROGRAM_BYTES)
            && text(&self.command, MAXIMUM_PROCESS_COMMAND_BYTES)
            && time(self.started_at)
    }
}

impl ListedPortHolder {
    fn valid(&self) -> bool {
        addresses(&self.addresses)
            && self
                .program
                .as_deref()
                .is_none_or(|program| text(program, MAXIMUM_PROCESS_PROGRAM_BYTES))
            && self
                .command
                .as_deref()
                .is_none_or(|command| text(command, MAXIMUM_PROCESS_COMMAND_BYTES))
            && self.program.is_some() == self.command.is_some()
            && (self.presentation_id.is_none() || self.kind != PortHolderKind::Outside)
    }
}

impl ListedProcess {
    fn valid(&self) -> bool {
        self.process.pid > 0
            && !self.program.is_empty()
            && text(&self.program, MAXIMUM_PROCESS_PROGRAM_BYTES)
            && text(&self.command, MAXIMUM_PROCESS_COMMAND_BYTES)
            && self.memory <= MAXIMUM_SAFE_INTEGER
            && time(self.started_at)
            && self.ports.len() <= MAXIMUM_PROCESS_PORTS
    }
}

impl ProcessesReport {
    #[must_use]
    pub const fn view(&self) -> ProcessesView {
        match self {
            Self::Ports { .. } => ProcessesView::Ports,
            Self::Processes { .. } => ProcessesView::Processes,
        }
    }

    #[must_use]
    pub fn machines(&self) -> &[ProcessesMachine] {
        match self {
            Self::Ports { machines, .. } | Self::Processes { machines, .. } => machines,
        }
    }

    fn valid(&self) -> bool {
        let machines = self.machines();
        machines.len() <= MAXIMUM_PROCESSES_MACHINES
            && match self {
                Self::Ports {
                    services,
                    forwards,
                    others,
                    ..
                } => {
                    services.len() <= MAXIMUM_LISTED_SERVICES
                        && services.iter().all(ListedService::valid)
                        && forwards.len() <= MAXIMUM_PORT_FORWARDS
                        && others.as_ref().is_none_or(|others| {
                            others.len() <= MAXIMUM_LISTED_PORT_HOLDERS
                                && others.iter().all(ListedPortHolder::valid)
                        })
                }
                Self::Processes { terminals, .. } => {
                    terminals
                        .iter()
                        .map(|terminal| terminal.processes.len())
                        .sum::<usize>()
                        <= MAXIMUM_LISTED_PROCESSES
                        && terminals
                            .iter()
                            .flat_map(|terminal| &terminal.processes)
                            .all(ListedProcess::valid)
                }
            }
    }
}

impl ProcessesRequest {
    pub fn validate(&self) -> Result<(), ContractError> {
        match &self.action {
            ProcessesAction::StopService { process, .. }
            | ProcessesAction::EndProcess { process, .. }
                if process.pid == 0 =>
            {
                Err(ContractError::InvalidDocument)
            }
            _ => Ok(()),
        }
    }
}

impl ProcessesResult {
    /// Whether this result answers `request`: the same request, and an outcome its action has.
    #[must_use]
    pub fn answers(&self, request: &ProcessesRequest) -> bool {
        self.protocol_version == request.protocol_version
            && self.request_id == request.request_id
            && self.session_id == request.session_id
            && match (&request.action, &self.outcome) {
                (_, ProcessesOutcome::Failed { .. })
                | (
                    ProcessesAction::StopService { .. } | ProcessesAction::EndProcess { .. },
                    ProcessesOutcome::Ended { .. },
                )
                | (ProcessesAction::Unforward { .. }, ProcessesOutcome::Unforwarded {}) => true,
                (
                    ProcessesAction::Watch { view, others }
                    | ProcessesAction::Read { view, others },
                    ProcessesOutcome::Current { report },
                ) => {
                    report.view() == *view
                        && match report {
                            ProcessesReport::Ports { others: listed, .. } => {
                                listed.is_some() == *others
                            }
                            ProcessesReport::Processes { .. } => true,
                        }
                }
                (
                    ProcessesAction::Forward { machine, port },
                    ProcessesOutcome::Forwarded { forward },
                ) => forward.machine == *machine && forward.port == *port,
                _ => false,
            }
    }

    pub fn validate(&self) -> Result<(), ContractError> {
        match &self.outcome {
            ProcessesOutcome::Current { report } if !report.valid() => {
                Err(ContractError::InvalidDocument)
            }
            _ => Ok(()),
        }
    }
}

impl super::WorkbenchAction {
    /// Whether the action is one of the page of ports and processes, which only a Client whose
    /// handshake answer lists `workbench-processes` sends.
    #[must_use]
    pub fn names_processes(&self) -> bool {
        match self {
            Self::ProcessesContentOpen { .. } | Self::ProcessesContentUpdate { .. } => true,
            Self::TabCreateLayout { layout, .. } => layout.root().holds_processes(),
            Self::WorkspaceReplaceLayout { layout, .. } => layout.holds_processes(),
            _ => false,
        }
    }
}

impl super::WorkbenchRequest {
    /// Whether only a Client whose handshake answer lists `workbench-processes` sends the request.
    #[must_use]
    pub fn names_processes(&self) -> bool {
        match self {
            Self::Processes(_) => true,
            Self::Command(command) => command.action.names_processes(),
            _ => false,
        }
    }
}
