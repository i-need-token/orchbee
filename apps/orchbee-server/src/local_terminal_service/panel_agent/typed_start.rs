//! A person's typed start of an Agent in a terminal that already runs. The request only hands the
//! start to the start delivery, which owns whether and when a line is typed: the answer says the
//! start was taken, and a start that types nothing, or whose Agent does not run, is told by the
//! Presentation's `agentStartFailure` as a creation's is.

use super::LocalTerminalService;
use orchbee_workbench_protocol::{
    AgentStartSelector, PanelAgentFailure as Failure, PanelAgentOutcome as Outcome,
    PanelAgentRequest, PanelAgentResult, PresentationBinding, ProtocolVersion,
    TerminalPresentationId,
};

impl LocalTerminalService {
    pub(super) fn execute_typed_agent_start(
        &self,
        request: &PanelAgentRequest,
        presentation_id: &TerminalPresentationId,
        expected_binding: &PresentationBinding,
        provider: AgentStartSelector,
    ) -> PanelAgentResult {
        let taken = match self.workbench_session_matches(&request.session_id) {
            None => Err(Failure::Unavailable),
            Some(false) => Err(Failure::SessionMismatch),
            Some(true) => self.take_typed_agent_start(presentation_id, expected_binding, provider),
        };
        PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome: match taken {
                Ok(()) => Outcome::TypedStartAccepted {
                    presentation_id: presentation_id.clone(),
                    binding: expected_binding.clone(),
                },
                Err(reason) => Outcome::Failed { reason },
            },
        }
    }
}
