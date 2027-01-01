//! Tab set Close transport and its retained submitter. An if-idle Start reads every member's
//! terminals once, outside the gates; reads never start the submitter.
use super::{
    LocalTerminalService, serving_placements,
    tab_close::{
        evidence::CloseFacts,
        idle::{WORKSPACE_EVIDENCE_BUDGET, proven_quiet},
    },
    worker_identity,
};
use crate::page_registry::LeaveGate;
use crate::session_coordinator::{
    ProcessObservationTarget, TabSetCloseStart, tab_set_page_unsaved,
};
use orchbee_workbench_protocol::{
    ProtocolVersion, TabSetCloseAction as Action, TabSetCloseCondition,
    TabSetCloseOutcome as Outcome, TabSetCloseUnavailable as Unavailable, WorkbenchRequest,
    WorkbenchTabSetCloseRequest, WorkbenchTabSetCloseResult,
};
use std::io;
use std::{
    sync::{Arc, atomic::AtomicBool},
    time::{Duration, Instant},
};
mod driver;

/// How long one set may run its members' Closes before it stops.
const SET_DEADLINE: Duration = Duration::from_secs(120);

/// What the evidence read of a conditional Close returns: one entry per live target, in order.
pub(super) type CloseFactsRead<'a> =
    dyn Fn(Vec<ProcessObservationTarget>, Instant) -> Vec<CloseFacts> + 'a;

impl LocalTerminalService {
    /// Answers a set request; an if-idle Start is a confirmed one while the person wants no
    /// question. With `leave`, a Start first meets the leave gate of its members' pages, under the
    /// same Session gate as its admission.
    pub(crate) fn execute_tab_set_close(
        self: &Arc<Self>,
        mut request: WorkbenchTabSetCloseRequest,
        leave: Option<&mut LeaveGate>,
    ) -> WorkbenchTabSetCloseResult {
        let start = matches!(request.action, Action::Start { .. });
        if start && self.tab_set_maintenance.ensure(self).is_err() {
            return unavailable(&request);
        }
        if let Action::Start { condition, .. } = &mut request.action
            && !self.asks_before_closing()
        {
            *condition = TabSetCloseCondition::Confirmed;
        }
        let result = self.start_tab_set_close(
            request,
            self.tab_set_maintenance.available(),
            &|targets, deadline| self.request_close_facts(targets, deadline),
            leave,
        );
        if start {
            self.tab_set_maintenance.notify();
        }
        result
    }

    /// Answers a set request. An if-idle Start reads every member's terminals within one budget and
    /// is admitted only when final admission finds each exact runtime proven quiet or never created.
    /// With `leave`, the members' pages meet their leave gate as a confirmed Start is admitted, and
    /// for an if-idle one once its terminals are proven quiet.
    pub(super) fn start_tab_set_close(
        &self,
        mut request: WorkbenchTabSetCloseRequest,
        owner_available: bool,
        read: &CloseFactsRead<'_>,
        mut leave: Option<&mut LeaveGate>,
    ) -> WorkbenchTabSetCloseResult {
        let confirmed = matches!(
            request.action,
            Action::Start {
                condition: TabSetCloseCondition::Confirmed,
                ..
            }
        );
        let Some(deadline) = Instant::now().checked_add(WORKSPACE_EVIDENCE_BUDGET) else {
            return unavailable(&request);
        };
        let (members, handles) = {
            let workers = self.workers.lock().ok();
            let handle = workers
                .as_ref()
                .and_then(|workers| workers.request_handle());
            let handles = workers
                .as_deref()
                .map(crate::worker_registry::WorkerRegistry::serving_handles)
                .unwrap_or_default();
            let serving = workers
                .as_deref()
                .map(serving_placements)
                .unwrap_or_default();
            let Ok(mut coordinator) = self.coordinator.lock() else {
                return unavailable(&request);
            };
            if let Some(leave) = leave.as_deref_mut() {
                coordinator.continue_tab_set(&mut request, leave);
                if confirmed
                    && !coordinator.leaves(&WorkbenchRequest::TabSetClose(request.clone()), leave)
                    && let Some(revision) = coordinator.workbench_revision()
                {
                    return tab_set_page_unsaved(&request, revision);
                }
            }
            match coordinator.start_tab_set_close(
                request.clone(),
                &serving,
                worker_identity(handle.as_ref()),
                owner_available,
            ) {
                Some(TabSetCloseStart::Answered(result)) => return result,
                Some(TabSetCloseStart::Read(members)) => (members, handles),
                None => return unavailable(&request),
            }
        };
        let proof = self.idle_proof(
            request.action.operation_id(),
            members,
            &handles,
            deadline,
            read,
        );
        let workers = self.workers.lock().ok();
        let handle = workers
            .as_ref()
            .and_then(|workers| workers.request_handle());
        let serving = workers
            .as_deref()
            .map(serving_placements)
            .unwrap_or_default();
        let Ok(mut coordinator) = self.coordinator.lock() else {
            return unavailable(&request);
        };
        if let Some(leave) = leave {
            coordinator.continue_tab_set(&mut request, leave);
            if proven_quiet(&proof)
                && !coordinator.leaves(&WorkbenchRequest::TabSetClose(request.clone()), leave)
                && let Some(revision) = coordinator.workbench_revision()
            {
                return tab_set_page_unsaved(&request, revision);
            }
        }
        coordinator
            .finish_tab_set_close_if_idle(
                request.clone(),
                &serving,
                worker_identity(handle.as_ref()),
                owner_available,
                &proof,
            )
            .unwrap_or_else(|| unavailable(&request))
    }

    pub(crate) fn stop_tab_sets_before(&self, deadline: Instant) -> io::Result<()> {
        self.tab_set_maintenance.stop_before(deadline)
    }

    pub(super) fn tab_set_close_turn(&self, stop: &AtomicBool) {
        self.run_tab_sets(stop, SET_DEADLINE, &|targets, deadline| {
            self.request_close_facts(targets, deadline)
        });
    }

    /// Runs every pending set in admission order, each for at most `budget`, and publishes how it
    /// ended. A stopping Session fails every set it reaches.
    pub(super) fn run_tab_sets(
        &self,
        stop: &AtomicBool,
        budget: Duration,
        read: &CloseFactsRead<'_>,
    ) {
        loop {
            let plan = self.coordinator.lock().ok().and_then(|mut coordinator| {
                coordinator.worktree_authority()?.claim_tab_set_close()
            });
            let Some(mut plan) = plan else {
                return;
            };
            let status = driver::run(self, &mut plan, stop, Instant::now() + budget, read);
            if let Ok(mut coordinator) = self.coordinator.lock()
                && let Some(authority) = coordinator.worktree_authority()
                && !authority.publish_tab_set_close(&plan, status)
            {
                authority.abandon_tab_set_close(&plan.operation_id);
            }
        }
    }
}

fn unavailable(request: &WorkbenchTabSetCloseRequest) -> WorkbenchTabSetCloseResult {
    WorkbenchTabSetCloseResult {
        protocol_version: ProtocolVersion,
        request_id: request.request_id.clone(),
        operation_id: request.action.operation_id().clone(),
        outcome: Outcome::Unavailable {
            reason: Unavailable::ServiceUnavailable,
        },
    }
}
