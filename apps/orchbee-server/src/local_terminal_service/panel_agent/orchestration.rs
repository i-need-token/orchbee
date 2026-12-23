//! What Agents that work with each other ask: who started an Agent, its last answer for the Agent
//! that did, whether a message came to one that waits, and the folders Agents work in. The
//! Session's record of starts decides who is given an answer; the `orchbee-files` process of the
//! Agent's machine reads it there while the request waits, with no lock held here, and the answer
//! passes through this Server without being kept or logged.

use super::LocalTerminalService;
use orchbee_files_protocol::{RunAnswer, WorkspaceId};
use orchbee_workbench_protocol::{
    AgentLastAnswer, AgentLastAnswerAbsence as Absence, PanelAgentAction as Action,
    PanelAgentFailure as Failure, PanelAgentOutcome as Outcome, PanelAgentRequest,
    PanelAgentResult, ProtocolVersion, TerminalPresentationId,
};
use std::time::{Duration, Instant};

/// How long an answer may take: a machine that starts `orchbee-files` for it needs most of that.
const ANSWERS_WITHIN: Duration = Duration::from_secs(10);

impl LocalTerminalService {
    pub(super) fn execute_agent_orchestration(
        &self,
        request: &PanelAgentRequest,
    ) -> PanelAgentResult {
        let outcome = match self.workbench_session_matches(&request.session_id) {
            None => Err(Failure::Unavailable),
            Some(false) => Err(Failure::SessionMismatch),
            Some(true) => self.orchestration_outcome(&request.action),
        };
        PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome: outcome.unwrap_or_else(|reason| Outcome::Failed { reason }),
        }
    }

    fn orchestration_outcome(&self, action: &Action) -> Result<Outcome, Failure> {
        match action {
            Action::StartedBy {
                presentation_id,
                expected_binding,
                starter_presentation_id,
            } => {
                self.coordinator
                    .lock()
                    .map_err(|_| Failure::Unavailable)?
                    .record_agent_starter(
                        presentation_id,
                        expected_binding,
                        starter_presentation_id,
                        Instant::now(),
                    )?;
                Ok(Outcome::StartRecorded {
                    presentation_id: presentation_id.clone(),
                    binding: expected_binding.clone(),
                })
            }
            Action::LastAnswer {
                presentation_id,
                starter_presentation_id,
            } => Ok(Outcome::LastAnswer {
                presentation_id: presentation_id.clone(),
                answer: self
                    .last_answer(presentation_id, starter_presentation_id)?
                    .unwrap_or_else(|reason| AgentLastAnswer::Absent { reason }),
            }),
            Action::MessageArrived { presentation_id } => Ok(Outcome::MessageArrived {
                presentation_id: presentation_id.clone(),
                arrived: self
                    .coordinator
                    .lock()
                    .map_err(|_| Failure::Unavailable)?
                    .agent_message_arrived(presentation_id, Instant::now())?,
            }),
            Action::Directories { presentation_ids } => Ok(Outcome::Directories {
                presentations: self
                    .coordinator
                    .lock()
                    .map_err(|_| Failure::Unavailable)?
                    .presentation_directories(presentation_ids),
            }),
            _ => Err(Failure::InvalidRequest),
        }
    }

    fn last_answer(
        &self,
        presentation: &TerminalPresentationId,
        starter: &TerminalPresentationId,
    ) -> Result<Result<AgentLastAnswer, Absence>, Failure> {
        let deadline = Instant::now() + ANSWERS_WITHIN;
        let run = self
            .coordinator
            .lock()
            .map_err(|_| Failure::Unavailable)?
            .started_agent_run(presentation, starter);
        let run = match run {
            Ok(run) => run,
            Err(reason) => return Ok(Err(reason)),
        };
        let terminal =
            WorkspaceId::parse(presentation.as_str()).map_err(|_| Failure::InvalidRequest)?;
        let answer = self
            .file_bar()
            .and_then(|bars| bars.last_answer(terminal, run, deadline));
        Ok(match answer {
            Some(RunAnswer::Given { text, omitted }) if !text.is_empty() => {
                Ok(AgentLastAnswer::Given {
                    text,
                    omitted_bytes: omitted,
                })
            }
            Some(RunAnswer::Given { .. } | RunAnswer::NotFound) => Err(Absence::NotFound),
            Some(RunAnswer::Unfinished) => Err(Absence::Unfinished),
            None => Err(Absence::Unreachable),
        })
    }
}
