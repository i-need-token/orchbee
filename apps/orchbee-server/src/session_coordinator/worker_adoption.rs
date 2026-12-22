//! Hands the bindings of a lost Worker to the replacement Worker that adopts its Host, each with
//! the Close in flight on it, moves them and those Closes into the replacement's generation once it
//! adopted, and rebinds a terminal the replacement moved to another Host. In both cases the
//! terminal's program ran on, so what this Session observed of the terminal follows it. It sends
//! nothing to a Worker.

use std::time::Instant;

use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptCloseInFlight, HostTerminalIdentity, TerminalId,
};
use orchbee_server::TerminalAgentBinding;

use super::SessionCoordinator;
use crate::terminal_coordinator::{AdoptionImport, WorkerPlacement};

impl SessionCoordinator {
    /// What a replacement of `lost` is asked to adopt: each settled binding of `lost`, with the
    /// Close that issued a step to it.
    pub(crate) fn adoption_bindings(&self, lost: WorkerPlacement) -> Vec<AdoptBinding> {
        let mut bindings = self.terminals.adoption_bindings(lost);
        if let Some(authority) = self.workbench.as_ref() {
            for binding in &mut bindings {
                binding.close = authority
                    .terminal_tab_close_in_flight(
                        lost.worker_id,
                        lost.generation,
                        binding.terminal_id,
                    )
                    .map(|close| AdoptCloseInFlight {
                        close_operation_id: close.close_operation_id,
                        attempt_generation: close.attempt_generation,
                        step_ordinal: close.step_ordinal,
                        step_effect_unknown: close.step_effect_unknown,
                    });
            }
        }
        bindings
    }

    /// Moves the bindings of `lost` that `sent` names into `replacement`'s generation once
    /// `replacement` adopted them, and the Closes retained on them; a binding `missing` names
    /// becomes unavailable instead, and its Close publishes.
    pub(crate) fn import_adopted(
        &mut self,
        lost: WorkerPlacement,
        replacement: WorkerPlacement,
        sent: &[TerminalId],
        missing: &[TerminalId],
    ) -> AdoptionImport {
        let import = self
            .terminals
            .import_adopted(lost, replacement, sent, missing);
        let imported: Vec<TerminalId> = sent
            .iter()
            .filter(|terminal| !missing.contains(terminal))
            .copied()
            .collect();
        if let Some(authority) = self.workbench.as_mut() {
            authority.move_terminal_tab_close_targets(
                lost.worker_id,
                lost.generation,
                replacement.generation,
                &imported,
            );
            authority.pass_gone_terminal_tab_close_targets(
                lost.worker_id,
                lost.generation,
                missing,
                Instant::now(),
            );
        }
        let worker = hex(lost.worker_id.as_bytes());
        let imported: Vec<String> = imported
            .iter()
            .map(|terminal| hex(terminal.as_bytes()))
            .collect();
        self.follow_terminals(|physical| {
            (physical.worker_generation == lost.generation
                && physical.binding.worker_id.as_str() == worker
                && imported
                    .iter()
                    .any(|terminal| terminal == physical.binding.terminal_id.as_str()))
            .then(|| TerminalAgentBinding {
                worker_generation: replacement.generation,
                ..physical.clone()
            })
        });
        import
    }

    /// Rebinds the binding of `terminal` that `worker` holds from `from` to `to`, the Host terminal
    /// that Worker moved it to; whether one still named `from`. A Close in flight on it keeps the
    /// identity it began with, which the Worker still serves.
    pub(crate) fn rebind_moved(
        &mut self,
        worker: WorkerPlacement,
        terminal: TerminalId,
        from: HostTerminalIdentity,
        to: HostTerminalIdentity,
    ) -> bool {
        let moved = self.terminals.rebind_moved(worker, terminal, from, to);
        if moved {
            self.follow_terminals(|physical| {
                (physical.worker_generation == worker.generation && physical.identity == from).then(
                    || TerminalAgentBinding {
                        identity: to,
                        ..physical.clone()
                    },
                )
            });
        }
        moved
    }

    /// Has what this Session observed of each terminal that runs on under another physical
    /// identity follow it, where `renamed` gives that identity: its process samples, its semantic
    /// observations, the Agent session it was resumed with, and its Agent's reports. So its Agent
    /// stays recognised, with its state and history, and no Client sees it end and start again.
    fn follow_terminals(
        &mut self,
        renamed: impl Fn(&TerminalAgentBinding) -> Option<TerminalAgentBinding>,
    ) {
        let held = self
            .process_samples
            .values_mut()
            .map(|sample| &mut sample.target)
            .chain(
                self.terminal_observations
                    .values_mut()
                    .map(|observed| &mut observed.physical),
            )
            .chain(
                self.carried_agent_sessions
                    .values_mut()
                    .map(|(physical, _)| physical),
            );
        for physical in held {
            if let Some(followed) = renamed(physical) {
                *physical = followed;
            }
        }
        if let Some(workbench) = self.workbench.as_mut() {
            workbench.follow_terminal_agents(renamed);
        }
    }
}

/// An identity as the Workbench names it.
fn hex(bytes: [u8; 16]) -> String {
    format!("{:032x}", u128::from_be_bytes(bytes))
}
