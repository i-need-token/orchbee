//! One Agent catalog read or refresh, answered once with the catalog as it stands; neither changes
//! the Session, so a lost answer is simply asked again.
use super::metadata_exchange::{MetadataExchangeError, MetadataExchangeReason};
use crate::time::Instant;
use crate::{Exchange, Exchanges};
use orchbee_workbench_protocol::{
    AgentCatalogRequest, AgentCatalogResult, WorkbenchRequest, WorkbenchResponse,
    read_workbench_response, write_workbench_request,
};
impl<X: Exchange> Exchanges<X> {
    /// One correlated `workbench.agent-catalog` exchange.
    pub fn agent_catalog(
        &mut self,
        request: AgentCatalogRequest,
        deadline: Instant,
    ) -> Result<AgentCatalogResult, MetadataExchangeError> {
        let before = |reason| MetadataExchangeError {
            submitted: false,
            reason,
        };
        let mut frame = Vec::new();
        write_workbench_request(&mut frame, &WorkbenchRequest::AgentCatalog(request.clone()))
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
            WorkbenchResponse::AgentCatalog(result) if result.answers(&request) => Some(result),
            _ => None,
        })
    }
}
