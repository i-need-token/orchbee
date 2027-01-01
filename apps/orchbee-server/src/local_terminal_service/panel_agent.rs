//! Explicit Agent reports resolve retained generations while holding the Session commit gate.
use super::LocalTerminalService;
use orchbee_workbench_protocol::{
    PanelAgentFailure, PanelAgentOutcome, PanelAgentRequest, PanelAgentResult, ProtocolVersion,
};
mod explanation;
mod orchestration;
mod presentation_titles;
mod titles;
mod typed_start;
impl LocalTerminalService {
    pub(crate) fn execute_panel_agent(&self, request: PanelAgentRequest) -> PanelAgentResult {
        if matches!(
            request.action,
            orchbee_workbench_protocol::PanelAgentAction::Explain { .. }
        ) {
            return self.explain_panel_agent(&request);
        }
        if matches!(
            request.action,
            orchbee_workbench_protocol::PanelAgentAction::Titles { .. }
        ) {
            return self.read_panel_titles(&request);
        }
        if let orchbee_workbench_protocol::PanelAgentAction::PresentationTitles {
            presentation_ids,
        } = &request.action
        {
            return self.read_presentation_titles(&request, presentation_ids);
        }
        if matches!(
            request.action,
            orchbee_workbench_protocol::PanelAgentAction::Confirmations { .. }
                | orchbee_workbench_protocol::PanelAgentAction::ConfirmationChoose { .. }
                | orchbee_workbench_protocol::PanelAgentAction::ConfirmationDecline { .. }
        ) {
            return self.execute_agent_confirmation(&request);
        }
        if matches!(
            request.action,
            orchbee_workbench_protocol::PanelAgentAction::QuotaResumes { .. }
                | orchbee_workbench_protocol::PanelAgentAction::QuotaResumeChoose { .. }
        ) {
            return self.execute_quota_resume(&request);
        }
        if matches!(
            request.action,
            orchbee_workbench_protocol::PanelAgentAction::InterfaceAct { .. }
        ) {
            return self.execute_agent_interface(&request);
        }
        if matches!(
            request.action,
            orchbee_workbench_protocol::PanelAgentAction::StartedBy { .. }
                | orchbee_workbench_protocol::PanelAgentAction::LastAnswer { .. }
                | orchbee_workbench_protocol::PanelAgentAction::MessageArrived { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Directories { .. }
        ) {
            return self.execute_agent_orchestration(&request);
        }
        if let orchbee_workbench_protocol::PanelAgentAction::TypedStart {
            presentation_id,
            expected_binding,
            provider_id,
        } = &request.action
        {
            return self.execute_typed_agent_start(
                &request,
                presentation_id,
                expected_binding,
                *provider_id,
            );
        }
        if matches!(
            request.action,
            orchbee_workbench_protocol::PanelAgentAction::Identify { .. }
        ) {
            let outcome = self.coordinator.lock().map_or(
                PanelAgentOutcome::Failed {
                    reason: PanelAgentFailure::Unavailable,
                },
                |mut coordinator| {
                    coordinator.identify_presentation(&request, std::time::Instant::now())
                },
            );
            return PanelAgentResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id,
                session_id: request.session_id,
                outcome,
            };
        }
        let unavailable = PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome: PanelAgentOutcome::Failed {
                reason: PanelAgentFailure::Unavailable,
            },
        };
        if matches!(
            &request.action,
            orchbee_workbench_protocol::PanelAgentAction::Observe { .. }
                | orchbee_workbench_protocol::PanelAgentAction::States { .. }
        ) {
            let Ok(workers) = self.workers.lock() else {
                return unavailable;
            };
            if !workers.request_handle().is_some_and(|h| h.is_active()) {
                return unavailable;
            }
            let Ok(mut coordinator) = self.coordinator.lock() else {
                return unavailable;
            };
            let Ok(facts) = coordinator.agent_registration_snapshot() else {
                return unavailable;
            };
            // Each fact names the generation that serves its terminal's own Worker now, on
            // whichever node it runs. A terminal no Worker serves now, as one on a machine that is
            // disconnected or was removed, has no current physical observation: observing it is
            // refused, and a state read answers null for it while the other rows stand.
            let unserved: Vec<String> = match &request.action {
                orchbee_workbench_protocol::PanelAgentAction::Observe { binding, .. } => {
                    if !facts.iter().any(|fact| {
                        fact.presentation_id().as_str() == binding.presentation_id.as_str()
                            && workers.serves(fact.worker_id(), fact.worker_generation())
                    }) {
                        return unavailable;
                    }
                    Vec::new()
                }
                orchbee_workbench_protocol::PanelAgentAction::States { presentation_ids } => facts
                    .iter()
                    .filter(|fact| {
                        !workers.serves(fact.worker_id(), fact.worker_generation())
                            && presentation_ids
                                .iter()
                                .any(|id| id.as_str() == fact.presentation_id().as_str())
                    })
                    .map(|fact| fact.presentation_id().as_str().to_owned())
                    .collect(),
                orchbee_workbench_protocol::PanelAgentAction::Titles { .. }
                | orchbee_workbench_protocol::PanelAgentAction::PresentationTitles { .. }
                | orchbee_workbench_protocol::PanelAgentAction::ReadPresentations { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Explain { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Identify { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Read { .. }
                | orchbee_workbench_protocol::PanelAgentAction::ReportPresentation { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Report { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Confirmations { .. }
                | orchbee_workbench_protocol::PanelAgentAction::ConfirmationChoose { .. }
                | orchbee_workbench_protocol::PanelAgentAction::ConfirmationDecline { .. }
                | orchbee_workbench_protocol::PanelAgentAction::QuotaResumes { .. }
                | orchbee_workbench_protocol::PanelAgentAction::QuotaResumeChoose { .. }
                | orchbee_workbench_protocol::PanelAgentAction::CompletionAcknowledge { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Conversation { .. }
                | orchbee_workbench_protocol::PanelAgentAction::InterfaceAct { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Interface { .. }
                | orchbee_workbench_protocol::PanelAgentAction::StartedBy { .. }
                | orchbee_workbench_protocol::PanelAgentAction::LastAnswer { .. }
                | orchbee_workbench_protocol::PanelAgentAction::MessageArrived { .. }
                | orchbee_workbench_protocol::PanelAgentAction::Directories { .. }
                | orchbee_workbench_protocol::PanelAgentAction::TypedStart { .. } => {
                    return unavailable;
                }
            };
            let mut result = coordinator
                .panel_agent(request, std::time::Instant::now())
                .unwrap_or(unavailable);
            if let PanelAgentOutcome::States { presentations, .. } = &mut result.outcome {
                for row in presentations
                    .iter_mut()
                    .filter(|row| unserved.iter().any(|id| id == row.presentation_id.as_str()))
                {
                    row.snapshot = None;
                }
            }
            return result;
        }
        self.coordinator
            .lock()
            .ok()
            .and_then(|mut coordinator| coordinator.panel_agent(request, std::time::Instant::now()))
            .unwrap_or(unavailable)
    }
}

impl LocalTerminalService {
    pub(super) fn observe_host_process(
        &self,
        handle: &crate::worker_obcn_carrier::WorkerRequestHandle,
        target: crate::terminal_coordinator::BindingViewerTarget,
        sample: &orchbee_terminal_protocol::TerminalProcessInfo,
        screen: Option<crate::agent_screen::Detection>,
        directory: Option<orchbee_workbench_protocol::WorkbenchDirectoryPath>,
        started: std::time::Instant,
    ) {
        let Ok(workers) = self.workers.lock() else {
            return;
        };
        if !handle.is_active()
            || !workers.serves(target.worker.worker_id, target.worker.generation)
            || super::placement(Some(handle)) != Some(target.worker)
        {
            return;
        }
        let Ok(mut coordinator) = self.coordinator.lock() else {
            return;
        };
        coordinator.observe_host_screen_with_directory(
            target,
            sample,
            screen,
            directory,
            started,
            std::time::Instant::now(),
        );
    }

    /// Names the Agent run each process sample of `target`'s Terminal shows, placed against the
    /// Terminal's settled run as the Session's identity state places its own; screen capture counts
    /// only between two samples it names alike.
    pub(super) fn agent_run_identifier(
        &self,
        target: crate::terminal_coordinator::BindingViewerTarget,
    ) -> impl Fn(
        &orchbee_terminal_protocol::TerminalProcessInfo,
    ) -> Option<crate::session_coordinator::HostAgentRun>
    + use<> {
        let settled = self
            .coordinator
            .lock()
            .ok()
            .and_then(|coordinator| coordinator.settled_host_agent_run(target));
        move |sample| crate::session_coordinator::identify_host_agent(sample, settled.as_ref())
    }

    pub(super) fn observe_host_process_failure(
        &self,
        handle: &crate::worker_obcn_carrier::WorkerRequestHandle,
        target: crate::terminal_coordinator::BindingViewerTarget,
        started: std::time::Instant,
    ) {
        let Ok(workers) = self.workers.lock() else {
            return;
        };
        if !handle.is_active()
            || !workers.serves(target.worker.worker_id, target.worker.generation)
            || super::placement(Some(handle)) != Some(target.worker)
        {
            return;
        }
        if let Ok(mut coordinator) = self.coordinator.lock() {
            coordinator.observe_host_process_failure(target, started, std::time::Instant::now());
        }
    }
}

#[cfg(test)]
mod tests;
