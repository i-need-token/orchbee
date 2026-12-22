//! Carries the terminal Closes a lost Worker left in flight over to the replacement Worker that
//! adopted their Host: what each Close issued, so the replacement refuses a resend of a step the
//! lost Worker may have run, and the retained runtime targets moved into the replacement's
//! generation, so a Close continues on it. A terminal found gone leaves its Close only the
//! publication; it changes no other Close's progress or attempt.

use std::{num::NonZeroU64, time::Instant};

use orchbee_capability_node_protocol::{
    LifecycleStepOrdinal, OperationId, TerminalId, WorkerGeneration, WorkerId,
};

use super::super::{RetainedRequest, WorkbenchAuthority};

/// The last step a Close issued for one terminal that its Worker may hold.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WorkbenchTabCloseInFlight {
    pub close_operation_id: OperationId,
    pub attempt_generation: NonZeroU64,
    pub step_ordinal: LifecycleStepOrdinal,
    /// Whether a step may have reached the Host without a known result.
    pub step_effect_unknown: bool,
}

impl WorkbenchAuthority {
    /// The Close that issued a step to terminal `terminal_id` of Worker `worker_id` in
    /// `generation`.
    #[must_use]
    pub fn terminal_tab_close_in_flight(
        &self,
        worker_id: WorkerId,
        generation: WorkerGeneration,
        terminal_id: TerminalId,
    ) -> Option<WorkbenchTabCloseInFlight> {
        self.ledger.in_flight().find_map(|(_, entry)| {
            let RetainedRequest::TabClose(record) = entry else {
                return None;
            };
            if record.is_finished() {
                return None;
            }
            let index = record.targets.iter().position(|target| {
                target.runtime.is_some_and(|runtime| {
                    runtime.worker_id == worker_id
                        && runtime.worker_generation == generation
                        && runtime.terminal_id == terminal_id
                })
            })?;
            let (step, step_effect_unknown) = record.continuation(index)?.issued()?;
            let operation = u128::from_str_radix(record.command.request_id.as_str(), 16).ok()?;
            Some(WorkbenchTabCloseInFlight {
                close_operation_id: OperationId::from_bytes(operation.to_be_bytes()).ok()?,
                attempt_generation: step.attempt,
                step_ordinal: step.ordinal,
                step_effect_unknown,
            })
        })
    }

    /// Every terminal a Close issued a step to, with the last one it issued, in one pass over the
    /// retained requests, as the binding record keeps them.
    #[must_use]
    pub fn terminal_tab_closes_in_flight(
        &self,
    ) -> Vec<(
        WorkerId,
        WorkerGeneration,
        TerminalId,
        WorkbenchTabCloseInFlight,
    )> {
        let mut closes = Vec::new();
        for (_, entry) in self.ledger.in_flight() {
            let RetainedRequest::TabClose(record) = entry else {
                continue;
            };
            if record.is_finished() {
                continue;
            }
            let Some(operation) = u128::from_str_radix(record.command.request_id.as_str(), 16)
                .ok()
                .and_then(|operation| OperationId::from_bytes(operation.to_be_bytes()).ok())
            else {
                continue;
            };
            for (index, target) in record.targets.iter().enumerate() {
                let Some(runtime) = target.runtime else {
                    continue;
                };
                let Some((step, step_effect_unknown)) = record
                    .continuation(index)
                    .and_then(|continuation| continuation.issued())
                else {
                    continue;
                };
                closes.push((
                    runtime.worker_id,
                    runtime.worker_generation,
                    runtime.terminal_id,
                    WorkbenchTabCloseInFlight {
                        close_operation_id: operation,
                        attempt_generation: step.attempt,
                        step_ordinal: step.ordinal,
                        step_effect_unknown,
                    },
                ));
            }
        }
        closes
    }

    /// Moves each retained runtime target of Worker `worker_id` in generation `lost` whose terminal
    /// `imported` names into generation `replacement`, once the replacement adopted that terminal.
    pub fn move_terminal_tab_close_targets(
        &mut self,
        worker_id: WorkerId,
        lost: WorkerGeneration,
        replacement: WorkerGeneration,
        imported: &[TerminalId],
    ) {
        for entry in self.ledger.in_flight_mut() {
            let RetainedRequest::TabClose(record) = entry else {
                continue;
            };
            for target in &mut record.targets {
                if let Some(runtime) = target.runtime.as_mut()
                    && runtime.worker_id == worker_id
                    && runtime.worker_generation == lost
                    && imported.contains(&runtime.terminal_id)
                {
                    runtime.worker_generation = replacement;
                }
            }
        }
    }

    /// Has each Close of a terminal of Worker `worker_id` in generation `lost` that `gone` names,
    /// which its Host no longer runs, go on to its publication: no Worker can answer another step
    /// for it.
    pub fn pass_gone_terminal_tab_close_targets(
        &mut self,
        worker_id: WorkerId,
        lost: WorkerGeneration,
        gone: &[TerminalId],
        now: Instant,
    ) {
        for entry in self.ledger.in_flight_mut() {
            let RetainedRequest::TabClose(record) = entry else {
                continue;
            };
            for (target, continuation) in record.targets.iter().zip(&mut record.continuations) {
                if target.runtime.is_some_and(|runtime| {
                    runtime.worker_id == worker_id
                        && runtime.worker_generation == lost
                        && gone.contains(&runtime.terminal_id)
                }) {
                    continuation.terminal_gone(now);
                }
            }
        }
    }
}
