//! One exact request, with transport handoff retained for report uncertainty.
use super::metadata_exchange::{MetadataExchangeError, MetadataExchangeReason};
use crate::local_client::{Exchange, Exchanges};
use orchbee_workbench_protocol::{
    WorkbenchRequest, WorkbenchResponse, WorkspaceMetadataRequest, WorkspaceMetadataResult,
    read_workbench_response, write_workbench_request,
};
use std::time::Instant;
impl<X: Exchange> Exchanges<X> {
    pub fn workspace_metadata(
        &mut self,
        request: WorkspaceMetadataRequest,
        deadline: Instant,
    ) -> Result<WorkspaceMetadataResult, MetadataExchangeError> {
        let before = |reason| MetadataExchangeError {
            submitted: false,
            reason,
        };
        let mut frame = Vec::new();
        write_workbench_request(
            &mut frame,
            &WorkbenchRequest::WorkspaceMetadata(request.clone()),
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
            WorkbenchResponse::WorkspaceMetadata(result) if result.answers(&request) => {
                Some(result)
            }
            _ => None,
        })
    }
}
