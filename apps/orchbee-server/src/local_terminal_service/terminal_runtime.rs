//! The `workbench.terminal-runtime` read: it answers from the Session's terminal-runtime state and
//! the Presentations the Workbench keeps whose terminal a machine stopped, and its State stream
//! follows their own changes, never commits or terminal output. A change wakes every watching
//! Client connection, whose dispatcher reads the state once and sends a frame only when its bytes
//! changed, so a slow Client receives the latest state rather than a backlog. The answer names the
//! machines whose remote node serves no terminal and the stopped Presentations; the Client
//! connection leaves each out for a Client whose handshake answer does not list
//! `terminal-runtime-machines` or `terminal-runtime-stops`, and names a machine's update state, or
//! the older Session that keeps the hub, `reconnecting` for one that does not list
//! `terminal-runtime-machine-updates`, and an Orchbee running as administrator that keeps it
//! `reconnecting` for one that does not list `terminal-runtime-hub-elevated`.
use super::LocalTerminalService;
use crate::terminal_runtime::{MachineRuntimeState, TerminalRuntimeState as State};
use orchbee_server::SessionChangeSignal;
use orchbee_workbench_protocol::{
    ProtocolVersion, TerminalRuntimeFailure as Failure, TerminalRuntimeMachine,
    TerminalRuntimeMachineState, TerminalRuntimeOutcome as Outcome, TerminalRuntimeRequest,
    TerminalRuntimeResult, TerminalRuntimeState, WorkbenchRevision, WorkbenchTerminalRuntime,
};
use std::sync::Arc;

impl LocalTerminalService {
    /// Wakes `signal` after every change of the terminal-runtime state.
    pub(crate) fn watch_terminal_runtime(&self, signal: &Arc<SessionChangeSignal>) {
        self.terminal_runtime.watch(signal);
    }

    pub(crate) fn execute_terminal_runtime(
        &self,
        request: TerminalRuntimeRequest,
    ) -> TerminalRuntimeResult {
        let outcome = match self.workbench_session_matches(&request.session_id) {
            Some(true) => {
                let current = self.terminal_runtime.current();
                let stops = self
                    .coordinator
                    .lock()
                    .map(|coordinator| coordinator.machine_stops())
                    .unwrap_or_default();
                Outcome::Current {
                    runtime: WorkbenchTerminalRuntime {
                        revision: WorkbenchRevision::new(current.revision.get()),
                        state: match current.state {
                            State::Serving => TerminalRuntimeState::Serving,
                            State::Reconnecting => TerminalRuntimeState::Reconnecting,
                            State::GivenUp => TerminalRuntimeState::GivenUp,
                        },
                        machines: Some(
                            current
                                .machines
                                .into_iter()
                                .map(|(machine, state)| TerminalRuntimeMachine {
                                    machine,
                                    holder: match &state {
                                        MachineRuntimeState::HeldBySession(holder) => {
                                            Some(holder.clone())
                                        }
                                        _ => None,
                                    },
                                    state: match state {
                                        MachineRuntimeState::Reconnecting => {
                                            TerminalRuntimeMachineState::Reconnecting
                                        }
                                        MachineRuntimeState::Disconnected => {
                                            TerminalRuntimeMachineState::Disconnected
                                        }
                                        MachineRuntimeState::GivenUp => {
                                            TerminalRuntimeMachineState::GivenUp
                                        }
                                        MachineRuntimeState::Updating => {
                                            TerminalRuntimeMachineState::Updating
                                        }
                                        MachineRuntimeState::NeedsUpdate => {
                                            TerminalRuntimeMachineState::NeedsUpdate
                                        }
                                        MachineRuntimeState::LocalNeedsUpdate => {
                                            TerminalRuntimeMachineState::LocalNeedsUpdate
                                        }
                                        MachineRuntimeState::HeldBySession(_) => {
                                            TerminalRuntimeMachineState::HeldBySession
                                        }
                                        MachineRuntimeState::HubElevated => {
                                            TerminalRuntimeMachineState::HubElevated
                                        }
                                    },
                                })
                                .collect(),
                        ),
                        stops: Some(stops),
                    },
                }
            }
            Some(false) => Outcome::Failed {
                reason: Failure::Denied,
            },
            None => Outcome::Failed {
                reason: Failure::Unavailable,
            },
        };
        TerminalRuntimeResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome,
        }
    }
}
