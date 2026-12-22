//! Associates retained close records with exact physical lifecycle steps and settles matching
//! admission, completion, and local cleanup reports; every call that can park a record renews it
//! within its automatic allowance. It updates canonical close state without performing Worker
//! requests or directly publishing topology removal.

use std::{collections::BTreeSet, num::NonZeroU64, time::Instant};

use orchbee_capability_node_protocol::{
    TERMINAL_LIFECYCLE_CAPABILITY_VERSION, TerminalLifecycleRequest, WorkerGeneration, WorkerId,
};
use orchbee_workbench_protocol::WorkbenchRequestId;

use super::super::{RetainedRequest, WorkbenchAuthority};
use super::continuation::{
    CloseContinuationNext, CloseStepObservation, CloseStepPrequeueFailure, CloseStepToken,
    CloseStepTokenMismatch,
};
use super::{
    CloseContinuation, WorkbenchTabCloseRuntimeTarget, WorkbenchTabCloseStepTarget,
    WorkbenchTabCloseTarget,
};

impl WorkbenchAuthority {
    pub(in crate::workbench_authority) fn terminal_close_captured_members(
        &self,
        close: &WorkbenchRequestId,
    ) -> Option<Vec<super::super::WorkbenchTerminalTab>> {
        self.close_record(close)
            .map(|record| record.members().cloned().collect())
    }
    pub(in crate::workbench_authority) fn terminal_close_matches_workspace(
        &self,
        close: &WorkbenchRequestId,
        workspace: &orchbee_workbench_protocol::WorkbenchWorkspaceId,
    ) -> bool {
        self.close_record(close)
            .is_some_and(|record| !record.is_finished() && record.matches_context_scope(workspace))
    }
    /// Whether every terminal this Close removes has ended, those of the Closes inside it included.
    pub(in crate::workbench_authority) fn terminal_close_publication_ready(
        &self,
        close: &WorkbenchRequestId,
    ) -> bool {
        self.close_record(close).is_some_and(|record| {
            !record.is_finished()
                && record.publication_ready()
                && !self.close_is_open_inside(record)
        })
    }
    pub(in crate::workbench_authority) fn retain_quiescent_workspace(
        &mut self,
        close: &WorkbenchRequestId,
    ) -> bool {
        if !self.terminal_close_publication_ready(close) {
            return false;
        }
        let Some(record) = self
            .close_record_mut(close)
            .filter(|record| matches!(record.scope, super::CloseScope::Context { .. }))
        else {
            return false;
        };
        record.publication_failed(
            orchbee_workbench_protocol::WorkbenchTabClosePublicationReason::WorkspaceRetained,
        );
        record.workspace_retained = true;
        true
    }

    /// Whether a Close not yet [settled](Self::settle_ended_closes) names `binding` as a member.
    #[must_use]
    pub fn has_terminal_tab_close(
        &self,
        binding: &orchbee_workbench_protocol::PresentationBinding,
    ) -> bool {
        self.terminal_tab_close_request_for_binding(binding)
            .is_some()
    }

    /// The Close not yet [settled](Self::settle_ended_closes) that names `binding` as a member.
    #[must_use]
    pub fn terminal_tab_close_request_for_binding(
        &self,
        binding: &orchbee_workbench_protocol::PresentationBinding,
    ) -> Option<&WorkbenchRequestId> {
        self.ledger
            .in_flight()
            .find_map(|(request_id, entry)| match entry {
                RetainedRequest::TabClose(record)
                    if record.target_index_for_binding(binding).is_some() =>
                {
                    Some(request_id)
                }
                _ => None,
            })
    }

    #[must_use]
    pub fn terminal_tab_close_status(
        &self,
        close_request_id: &WorkbenchRequestId,
    ) -> Option<orchbee_workbench_protocol::WorkbenchTabCloseStatus> {
        self.close_record(close_request_id)
            .map(|record| self.shown_close_status(record))
    }

    pub fn terminal_tab_close_operations(&self) -> impl Iterator<Item = &WorkbenchRequestId> {
        self.ledger
            .in_flight()
            .filter_map(|(request_id, entry)| match entry {
                RetainedRequest::TabClose(record) if !record.is_finished() => Some(request_id),
                _ => None,
            })
    }

    #[must_use]
    pub fn terminal_tab_close_target(
        &self,
        close_request_id: &WorkbenchRequestId,
    ) -> Option<&WorkbenchTabCloseTarget> {
        self.close_record(close_request_id)
            .and_then(|record| record.targets().next())
    }

    #[must_use]
    pub fn terminal_tab_close_target_for_binding(
        &self,
        close_request_id: &WorkbenchRequestId,
        binding: &orchbee_workbench_protocol::PresentationBinding,
    ) -> Option<&WorkbenchTabCloseTarget> {
        self.close_record(close_request_id)
            .and_then(|record| record.target_for_binding(binding))
    }

    #[must_use]
    pub fn terminal_tab_close_target_status(
        &self,
        close_request_id: &WorkbenchRequestId,
        runtime: WorkbenchTabCloseRuntimeTarget,
    ) -> Option<orchbee_workbench_protocol::WorkbenchTabCloseStatus> {
        let record = self.close_record(close_request_id)?;
        let index = record.target_index_for_runtime(runtime)?;
        record.continuation(index).map(CloseContinuation::status)
    }

    /// Every target of a Close not yet [settled](Self::settle_ended_closes) whose terminal has
    /// ended, with the member binding that named it: the exact runtime once its continuation knows
    /// that terminal Disposed, or no runtime for an uncreated member once its Close is published.
    pub fn ended_terminal_tab_close_targets(
        &self,
    ) -> impl Iterator<
        Item = (
            &orchbee_workbench_protocol::PresentationBinding,
            Option<WorkbenchTabCloseRuntimeTarget>,
        ),
    > {
        self.ledger
            .in_flight()
            .filter_map(|(_, entry)| match entry {
                RetainedRequest::TabClose(record) => Some(record),
                _ => None,
            })
            .flat_map(|record| {
                (0..record.target_count()).filter_map(move |index| {
                    let target = record.target(index)?;
                    let ended = match target.runtime() {
                        Some(_) => record.continuation(index).is_some_and(|continuation| {
                            matches!(
                                continuation.status(),
                                orchbee_workbench_protocol::WorkbenchTabCloseStatus::DisposedAwaitingPublication { .. }
                                    | orchbee_workbench_protocol::WorkbenchTabCloseStatus::Closed { .. }
                            )
                        }),
                        None => record.is_closed(),
                    };
                    ended.then(|| (target.member().binding(), target.runtime()))
                })
            })
    }

    /// Settles the finished Closes, whose records may then give way to newer requests, but those
    /// that are still the evidence for a member's binding the caller `holds`: that a Close ended
    /// its terminal. One Close is evidence enough for a binding, the last one asked for.
    pub fn settle_ended_closes(
        &mut self,
        holds: impl Fn(&orchbee_workbench_protocol::PresentationBinding) -> bool,
    ) {
        let mut finished: Vec<_> = self
            .ledger
            .in_flight()
            .filter_map(|(_, entry)| match entry {
                RetainedRequest::TabClose(record) if record.is_finished() => Some(&**record),
                _ => None,
            })
            .collect();
        finished.sort_by_key(|record| std::cmp::Reverse(record.command.expected_revision));
        let mut evidenced = BTreeSet::new();
        let mut ended = Vec::new();
        for record in finished {
            let mut evidence = false;
            for member in record.members() {
                let binding = member.binding();
                evidence |=
                    holds(binding) && evidenced.insert((&binding.terminal_id, &binding.worker_id));
            }
            if !evidence {
                ended.push(record.command.request_id.clone());
            }
        }
        for request_id in &ended {
            self.ledger.settle(request_id);
        }
    }

    /// The attempt the next step to one terminal of the Close belongs to. It is the terminal's own,
    /// as a renewal continues only the terminals that stopped, and never passes the generation of
    /// the Close, which each renewal advances.
    #[must_use]
    pub fn terminal_tab_close_target_attempt(
        &self,
        close_request_id: &WorkbenchRequestId,
        runtime: WorkbenchTabCloseRuntimeTarget,
    ) -> Option<NonZeroU64> {
        let record = self.close_record(close_request_id)?;
        let index = record.target_index_for_runtime(runtime)?;
        record.continuation(index).map(CloseContinuation::attempt)
    }

    #[cfg(test)]
    pub(in crate::workbench_authority) fn terminal_tab_close_generation(
        &self,
        close_request_id: &WorkbenchRequestId,
    ) -> Option<orchbee_workbench_protocol::WorkbenchTabCloseAttemptGeneration> {
        self.close_record(close_request_id)
            .map(|record| record.generation)
    }

    pub fn next_terminal_tab_close_step(
        &mut self,
        close_request_id: &WorkbenchRequestId,
        now: Instant,
    ) -> Result<CloseContinuationNext, CloseStepTokenMismatch> {
        self.next_terminal_tab_close_step_target(close_request_id, now)
            .map(|step| step.next())
    }

    pub fn next_terminal_tab_close_step_target(
        &mut self,
        close_request_id: &WorkbenchRequestId,
        now: Instant,
    ) -> Result<WorkbenchTabCloseStepTarget, CloseStepTokenMismatch> {
        self.next_terminal_tab_close_step_beside(close_request_id, &[], now)
    }

    /// The next step of a Close whose Workers in `held` still hold a step, of any Close: one of
    /// theirs waits like an outstanding one, and the terminals of the others go on.
    pub fn next_terminal_tab_close_step_beside(
        &mut self,
        close_request_id: &WorkbenchRequestId,
        held: &[(WorkerId, WorkerGeneration)],
        now: Instant,
    ) -> Result<WorkbenchTabCloseStepTarget, CloseStepTokenMismatch> {
        let waits = self.close_waits(close_request_id);
        let record = self
            .close_record_mut(close_request_id)
            .ok_or(CloseStepTokenMismatch)?;
        let next = record.step(waits, held, now);
        // A renewed attempt has its next step at once.
        Ok(if record.renew_if_parked(now) {
            record.step(waits, held, now)
        } else {
            next
        })
    }

    pub fn reserve_terminal_tab_close_step(
        &mut self,
        close_request_id: &WorkbenchRequestId,
        now: Instant,
        request: TerminalLifecycleRequest,
    ) -> Result<CloseStepToken, CloseStepTokenMismatch> {
        let record = self
            .close_record_mut(close_request_id)
            .ok_or(CloseStepTokenMismatch)?;
        let index = record
            .target_index_for_request(&request)
            .ok_or(CloseStepTokenMismatch)?;
        let runtime = record
            .target(index)
            .ok_or(CloseStepTokenMismatch)?
            .runtime()
            .ok_or(CloseStepTokenMismatch)?;
        let canonical_id = u128::from_str_radix(record.command.request_id.as_str(), 16)
            .map_err(|_error| CloseStepTokenMismatch)?
            .to_be_bytes();
        if request.close_operation_id.as_bytes() != canonical_id
            || request.authorization.capability_version != TERMINAL_LIFECYCLE_CAPABILITY_VERSION
            || request.authorization.worker_id != runtime.worker_id
            || request.authorization.worker_generation != runtime.worker_generation
            || request.authorization.terminal_id != runtime.terminal_id
            || request.authorization.binding_fence != runtime.fence
            || request.target != runtime.host_identity
        {
            return Err(CloseStepTokenMismatch);
        }
        let reserved = record
            .continuation_mut(index)
            .ok_or(CloseStepTokenMismatch)?
            .reserve_step(now, request);
        record.renew_if_parked(now);
        reserved
    }

    pub fn confirm_terminal_tab_close_step_admitted(
        &mut self,
        close_request_id: &WorkbenchRequestId,
        token: &CloseStepToken,
        admitted_at: Instant,
    ) -> Result<(), CloseStepTokenMismatch> {
        let record = self
            .close_record_mut(close_request_id)
            .ok_or(CloseStepTokenMismatch)?;
        let index = record
            .target_index_for_request(&token.request())
            .ok_or(CloseStepTokenMismatch)?;
        record
            .continuation_mut(index)
            .ok_or(CloseStepTokenMismatch)?
            .confirm_admitted(token, admitted_at)
    }

    pub fn reject_terminal_tab_close_step_prequeue(
        &mut self,
        close_request_id: &WorkbenchRequestId,
        token: CloseStepToken,
        now: Instant,
        failure: CloseStepPrequeueFailure,
    ) -> Result<(), CloseStepTokenMismatch> {
        let record = self
            .close_record_mut(close_request_id)
            .ok_or(CloseStepTokenMismatch)?;
        let index = record
            .target_index_for_request(&token.request())
            .ok_or(CloseStepTokenMismatch)?;
        record
            .continuation_mut(index)
            .ok_or(CloseStepTokenMismatch)?
            .reject_prequeue(token, now, failure)?;
        record.renew_if_parked(now);
        Ok(())
    }

    pub fn settle_terminal_tab_close_step(
        &mut self,
        close_request_id: &WorkbenchRequestId,
        token: CloseStepToken,
        now: Instant,
        observation: CloseStepObservation<'_>,
    ) -> Result<(), CloseStepTokenMismatch> {
        let record = self
            .close_record_mut(close_request_id)
            .ok_or(CloseStepTokenMismatch)?;
        let index = record
            .target_index_for_request(&token.request())
            .ok_or(CloseStepTokenMismatch)?;
        record
            .continuation_mut(index)
            .ok_or(CloseStepTokenMismatch)?
            .settle_step(token, now, observation)?;
        record.renew_if_parked(now);
        Ok(())
    }

    /// The Server controller owner supplies its completed exact-target local cleanup.
    pub fn complete_terminal_tab_close_target_cleanup(
        &mut self,
        close_request_id: &WorkbenchRequestId,
        runtime: WorkbenchTabCloseRuntimeTarget,
    ) -> Result<(), CloseStepTokenMismatch> {
        let record = self
            .close_record_mut(close_request_id)
            .ok_or(CloseStepTokenMismatch)?;
        let index = record
            .target_index_for_runtime(runtime)
            .ok_or(CloseStepTokenMismatch)?;
        if !record
            .continuation_mut(index)
            .ok_or(CloseStepTokenMismatch)?
            .target_cleanup_complete()
        {
            return Err(CloseStepTokenMismatch);
        }
        Ok(())
    }

    pub fn park_terminal_tab_close_target_cleanup(
        &mut self,
        close_request_id: &WorkbenchRequestId,
        runtime: WorkbenchTabCloseRuntimeTarget,
        now: Instant,
    ) -> Result<(), CloseStepTokenMismatch> {
        let record = self
            .close_record_mut(close_request_id)
            .ok_or(CloseStepTokenMismatch)?;
        let index = record
            .target_index_for_runtime(runtime)
            .ok_or(CloseStepTokenMismatch)?;
        if !record
            .continuation_mut(index)
            .ok_or(CloseStepTokenMismatch)?
            .target_cleanup_failed()
        {
            return Err(CloseStepTokenMismatch);
        }
        record.renew_if_parked(now);
        Ok(())
    }
}
