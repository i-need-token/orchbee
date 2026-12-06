//! One correlated `workbench.agent-integration` exchange: it starts, polls or cancels the
//! Server-authorized Agent integration job on the selected Worker. Running a job to its report is
//! the caller's; this exchange neither inspects provider configuration nor renders reports.
use super::metadata_exchange::{MetadataExchangeError, MetadataExchangeReason};
use crate::local_client::{Exchange, Exchanges};
use orchbee_workbench_protocol::{
    AgentIntegrationRequest, AgentIntegrationResult, WorkbenchRequest, WorkbenchResponse,
    read_workbench_response, write_workbench_request,
};
use std::time::Instant;

impl<X: Exchange> Exchanges<X> {
    /// One correlated `workbench.agent-integration` exchange.
    pub fn agent_integration(
        &mut self,
        request: AgentIntegrationRequest,
        deadline: Instant,
    ) -> Result<AgentIntegrationResult, MetadataExchangeError> {
        let before = |reason| MetadataExchangeError {
            submitted: false,
            reason,
        };
        let mut frame = Vec::new();
        write_workbench_request(
            &mut frame,
            &WorkbenchRequest::AgentIntegration(request.clone()),
        )
        .map_err(|_| before(MetadataExchangeReason::Encoding))?;
        let deadline = self
            .submission_deadline_before(deadline)
            .map_err(|_| before(MetadataExchangeReason::Deadline))?;
        if !self.connection.is_connected() {
            return Err(before(MetadataExchangeReason::ConnectionUnavailable));
        }
        let attempt = self
            .connection
            .exchange_once(deadline, &frame, |io| read_workbench_response(io));
        self.finish_metadata_exchange(attempt, |response| match response {
            WorkbenchResponse::AgentIntegration(result) if result.answers(&request) => Some(result),
            _ => None,
        })
    }
}
