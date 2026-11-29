//! Reads whether the Session's terminals are served, the Server is replacing a lost Worker, or it
//! gave up. The read changes no Workbench state; a Client opens it as a State stream, whose first
//! frame is the current state and which sends one frame per later revision. To a Client that
//! negotiated it, the runtime also names each machine whose remote node serves none of the
//! Session's terminals there now.
use crate::{
    ProtocolVersion, SessionId, WorkbenchMachineId, WorkbenchRequestId, WorkbenchRevision,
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
}

/// The most machines a runtime names: a Session's catalog holds no more.
pub const TERMINAL_RUNTIME_MACHINES_MAX: usize = 64;

/// A machine whose remote node serves none of the Session's terminals there now.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TerminalRuntimeMachine {
    pub machine: WorkbenchMachineId,
    pub state: TerminalRuntimeMachineState,
}

/// Why a machine's remote node serves none of its terminals. Its programs keep running there in
/// each, and input to them is refused.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalRuntimeMachineState {
    /// The node's link ended, and the Server is reaching the node again.
    Reconnecting,
    /// A person disconnected the machine, and nothing connects it until someone does.
    Disconnected,
    /// The Server stopped reaching the node; a terminal created there next tries again.
    GivenUp,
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
