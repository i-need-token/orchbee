//! The Session's live pages and one operation on a page, each one exact request with its transport
//! handoff retained for report uncertainty. A page operation that may have reached the page is
//! never sent again here.
use super::metadata_exchange::{MetadataExchangeError, MetadataExchangeReason};
use crate::time::Instant;
use crate::{Exchange, Exchanges};
use orchbee_workbench_protocol::{
    PageOperationRequest, PageOperationResult, PagesRequest, PagesResult, WorkbenchRequest,
    WorkbenchResponse, read_workbench_response, write_workbench_request,
};

impl<X: Exchange> Exchanges<X> {
    /// Reads the Session's page registry once.
    pub fn pages(
        &mut self,
        request: PagesRequest,
        deadline: Instant,
    ) -> Result<PagesResult, MetadataExchangeError> {
        self.page_exchange(
            &WorkbenchRequest::Pages(request.clone()),
            deadline,
            |response| match response {
                WorkbenchResponse::Pages(result) if result.answers(&request) => Some(result),
                _ => None,
            },
        )
    }

    /// Sends one operation to one page and reads its outcome.
    pub fn page_operation(
        &mut self,
        request: PageOperationRequest,
        deadline: Instant,
    ) -> Result<PageOperationResult, MetadataExchangeError> {
        self.page_exchange(
            &WorkbenchRequest::PageOperation(request.clone()),
            deadline,
            |response| match response {
                WorkbenchResponse::PageOperation(result) if result.answers(&request) => {
                    Some(result)
                }
                _ => None,
            },
        )
    }

    fn page_exchange<Value>(
        &mut self,
        request: &WorkbenchRequest,
        deadline: Instant,
        accept: impl FnOnce(WorkbenchResponse) -> Option<Value>,
    ) -> Result<Value, MetadataExchangeError> {
        let before = |reason| MetadataExchangeError {
            submitted: false,
            reason,
        };
        let mut frame = Vec::new();
        write_workbench_request(&mut frame, request)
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
        self.finish_metadata_exchange(attempt, accept)
    }
}
