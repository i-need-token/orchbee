//! Reads whether the Session's terminals are served, the Server is replacing a lost Worker, or it
//! gave up. The read changes no Workbench state; a Client opens it as a State stream, whose first
//! frame is the current state and which sends one frame per later revision. To a Client that
//! negotiated it, the runtime also names each machine whose remote node serves none of the
//! Session's terminals there now, and, under a capability of its own, each Presentation whose
//! terminal a machine stopped for good.
use crate::{
    ProtocolVersion, SessionId, TerminalPresentationId, WorkbenchMachineId, WorkbenchRequestId,
    WorkbenchRevision,
};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalRuntimeRequest {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalRuntimeState {
    /// A Worker serves the terminals.
    Serving,
    /// The Server is replacing a lost Worker; programs keep running and input is refused.
    Reconnecting,
    /// The Server stopped replacing the Worker until the Session stops; programs keep running but
    /// no Client can reach them.
    GivenUp,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkbenchTerminalRuntime {
    /// Starts at 1 and advances on each change of the state.
    pub revision: WorkbenchRevision,
    pub state: TerminalRuntimeState,
    /// Each machine whose remote node serves none of the Session's terminals there now, at most
    /// [`TERMINAL_RUNTIME_MACHINES_MAX`] and each once. Sent only to a Client whose handshake
    /// answer lists `terminal-runtime-machines`. A change of them alone keeps the revision, so a
    /// State stream frame with the revision already read can carry new machines.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub machines: Option<Vec<TerminalRuntimeMachine>>,
    /// Each Presentation whose terminal a machine stopped for good, at most
    /// [`TERMINAL_RUNTIME_STOPS_MAX`] and each once. Sent only to a Client whose handshake answer
    /// lists `terminal-runtime-stops`. A change of them alone keeps the revision.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stops: Option<Vec<TerminalRuntimeStop>>,
}

/// The most machines a runtime names: a Session's catalog holds no more.
pub const TERMINAL_RUNTIME_MACHINES_MAX: usize = 64;

/// The most stopped Presentations a runtime names: a Session holds no more terminals.
pub const TERMINAL_RUNTIME_STOPS_MAX: usize = 1024;

/// Exact encoded bound of a `workbench.terminal-runtime.result` document: the envelope at its
/// longest spelling with [`TERMINAL_RUNTIME_MACHINES_MAX`] machines, each `local-needs-update`, and
/// [`TERMINAL_RUNTIME_STOPS_MAX`] stops. A test builds that document and compares its length with
/// this constant. A Client without `terminal-runtime-machine-updates` never reads those states, so
/// its answers stay within the bound its own release declared.
pub const MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES: usize = 128_023;

/// A Presentation whose terminal a machine stopped for good: its program ended there, or runs on
/// where the Session no longer reaches it, the Presentation keeps what it last showed, input to it
/// is dropped, and nothing starts it again. It is named until it closes.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalRuntimeStop {
    pub presentation_id: TerminalPresentationId,
    /// The machine whose remote node ran the terminal.
    pub machine: WorkbenchMachineId,
    pub reason: TerminalRuntimeStopReason,
}

/// Why a machine stopped a Presentation's terminal.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalRuntimeStopReason {
    /// The machine's person reclaimed the remote node that ran it.
    Reclaimed,
    /// A person removed the machine from the Session: the node ended the terminal while it served,
    /// and the Session reaches the machine no more.
    Removed,
}

/// A machine whose remote node serves none of the Session's terminals there now.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalRuntimeMachine {
    pub machine: WorkbenchMachineId,
    pub state: TerminalRuntimeMachineState,
}

/// Why a machine's remote node serves none of its terminals. Its programs keep running there in
/// each, and input to them is refused. `updating`, `needs-update` and `local-needs-update` are sent
/// only to a Client whose handshake answer lists `terminal-runtime-machine-updates`; any other
/// reads `reconnecting` for them.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalRuntimeMachineState {
    /// The node's link ended, and the Server is reaching the node again.
    Reconnecting,
    /// A person disconnected the machine, and nothing connects it until someone does.
    Disconnected,
    /// The Server stopped reaching the node; a terminal created there next tries again.
    GivenUp,
    /// Orchbee is being installed on the machine, after which the Server reaches the node again.
    Updating,
    /// The machine's Orchbee is older than this computer's, and nothing installs it there by
    /// itself: a person updates it.
    NeedsUpdate,
    /// The machine's Orchbee is newer than this computer's: a person updates this computer.
    LocalNeedsUpdate,
}

impl TerminalRuntimeMachineState {
    /// The state a Client without `terminal-runtime-machine-updates` reads: `reconnecting` for
    /// `updating`, `needs-update` and `local-needs-update`, every other state as it is.
    #[must_use]
    pub const fn without_updates(self) -> Self {
        match self {
            Self::Updating | Self::NeedsUpdate | Self::LocalNeedsUpdate => Self::Reconnecting,
            state => state,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalRuntimeFailure {
    Denied,
    /// The Session's Workbench is unavailable.
    Unavailable,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum TerminalRuntimeOutcome {
    Current { runtime: WorkbenchTerminalRuntime },
    Failed { reason: TerminalRuntimeFailure },
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalRuntimeResult {
    pub protocol_version: ProtocolVersion,
    pub request_id: WorkbenchRequestId,
    pub session_id: SessionId,
    pub outcome: TerminalRuntimeOutcome,
}

impl TerminalRuntimeResult {
    pub fn answers(&self, request: &TerminalRuntimeRequest) -> bool {
        self.protocol_version == request.protocol_version
            && self.request_id == request.request_id
            && self.session_id == request.session_id
    }

    pub fn validate(&self) -> Result<(), crate::ContractError> {
        match &self.outcome {
            TerminalRuntimeOutcome::Current { runtime } if runtime.revision.value() == 0 => {
                Err(crate::ContractError::InvalidDocument)
            }
            TerminalRuntimeOutcome::Current {
                runtime:
                    WorkbenchTerminalRuntime {
                        machines: Some(machines),
                        ..
                    },
            } if machines.len() > TERMINAL_RUNTIME_MACHINES_MAX || !distinct(machines) => {
                Err(crate::ContractError::InvalidDocument)
            }
            TerminalRuntimeOutcome::Current {
                runtime:
                    WorkbenchTerminalRuntime {
                        stops: Some(stops), ..
                    },
            } if stops.len() > TERMINAL_RUNTIME_STOPS_MAX || !distinct_stops(stops) => {
                Err(crate::ContractError::InvalidDocument)
            }
            TerminalRuntimeOutcome::Current { .. } | TerminalRuntimeOutcome::Failed { .. } => {
                Ok(())
            }
        }
    }
}

/// Whether no machine is named twice.
fn distinct(machines: &[TerminalRuntimeMachine]) -> bool {
    let mut seen = std::collections::BTreeSet::new();
    machines
        .iter()
        .all(|machine| seen.insert(machine.machine.as_str()))
}

/// Whether no Presentation is named twice.
fn distinct_stops(stops: &[TerminalRuntimeStop]) -> bool {
    let mut seen = std::collections::BTreeSet::new();
    stops.iter().all(|stop| seen.insert(&stop.presentation_id))
}
