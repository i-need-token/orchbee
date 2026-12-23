//! The Session's terminals on one Worker as its process readings name them: by the Host's own
//! terminal, by the identity their programs inherit, and with the Agent that runs in each.

use super::SessionCoordinator;
use crate::session_processes::SessionTerminal;
use orchbee_capability_node_protocol::WorkerId;
use orchbee_server::TerminalAgentBinding;
use orchbee_terminal_protocol::{ProcessIdentity, TerminalId};

impl SessionCoordinator {
    /// The terminals `worker` runs for the Session's Presentations, in the Workbench's order; none
    /// while their generations cannot be read.
    pub(crate) fn process_terminals(&self, worker: WorkerId) -> Option<Vec<SessionTerminal>> {
        let facts = self.agent_registration_snapshot().ok()?;
        Some(
            facts
                .into_iter()
                .filter(|fact| fact.worker_id() == worker)
                .filter_map(|fact| {
                    let identity = fact.identity();
                    let run = self.published_run(&TerminalAgentBinding {
                        binding: fact.binding().clone(),
                        worker_generation: fact.worker_generation(),
                        identity,
                    });
                    Some(SessionTerminal {
                        presentation: fact.presentation_id().clone(),
                        inherited: u128::from_str_radix(fact.binding().terminal_id.as_str(), 16)
                            .ok()?
                            .to_be_bytes(),
                        host: identity.host_epoch(),
                        terminal: TerminalId::from_bytes(identity.terminal_id().as_bytes()).ok()?,
                        agent: run.map(|run| ProcessIdentity {
                            pid: run.pid(),
                            creation_time: run.created(),
                        }),
                    })
                })
                .collect(),
        )
    }
}
