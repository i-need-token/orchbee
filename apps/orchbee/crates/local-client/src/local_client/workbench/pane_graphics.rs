//! One correlated graphics exchange; submitted uncertainty closes the connection and is never replayed.
use super::metadata_exchange::{MetadataExchangeError, MetadataExchangeReason};
use crate::local_client::{Exchange, Exchanges};
use orchbee_workbench_protocol::{
    PaneGraphicsRequest, PaneGraphicsResult, WorkbenchRequest, WorkbenchResponse,
    read_workbench_response, write_workbench_request,
};
use std::time::Instant;
impl<X: Exchange> Exchanges<X> {
    pub fn pane_graphics(
        &mut self,
        request: &PaneGraphicsRequest,
        deadline: Instant,
    ) -> Result<PaneGraphicsResult, MetadataExchangeError> {
        let before = |reason| MetadataExchangeError {
            submitted: false,
            reason,
        };
        request
            .validate()
            .map_err(|_| before(MetadataExchangeReason::Encoding))?;
        let mut frame = Vec::new();
        write_workbench_request(&mut frame, &WorkbenchRequest::PaneGraphics(request.clone()))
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
            WorkbenchResponse::PaneGraphics(result) if result.answers(request) => Some(result),
            _ => None,
        })
    }
}
