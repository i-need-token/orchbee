//! One question to a machine of a Session about what the Agents there used. It changes nothing, so
//! a lost answer is simply asked for again.
use super::metadata_exchange::{MetadataExchangeError, MetadataExchangeReason};
use crate::time::Instant;
use crate::{Exchange, Exchanges};
use orchbee_workbench_protocol::{
    UsageRequest, UsageResult, WorkbenchRequest, WorkbenchResponse, read_workbench_response,
    write_workbench_request,
};

impl<X: Exchange> Exchanges<X> {
    /// Asks once, before `deadline`. Send it only to a Session whose handshake answer listed
    /// `workbench-usage`; the machine has ten seconds to answer, and 110 where the question has an
    /// Agent's own command run, so `deadline` leaves it that long.
    pub fn usage(
        &mut self,
        request: UsageRequest,
        deadline: Instant,
    ) -> Result<UsageResult, MetadataExchangeError> {
        let before = |reason| MetadataExchangeError {
            submitted: false,
            reason,
        };
        let mut frame = Vec::new();
        write_workbench_request(&mut frame, &WorkbenchRequest::Usage(request.clone()))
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
            WorkbenchResponse::Usage(result) if result.answers(&request) => Some(result),
            _ => None,
        })
    }
}
