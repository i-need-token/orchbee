//! The page's Session as a bounded read reaches it, for the machine sidebar's checkpoints and the
//! Client's Agent reads: their Workbench requests go to the page, which answers before they return,
//! and their identities come from the lanes' count. The page plays no Agent runtime, so the host
//! answers the Agent name list as a Session without one answers it.

use super::page::Page;
use crate::machine_observation::port::ObservationPort;
use crate::machine_observation::schedule::READ_TIMEOUT;
use crate::time::Clock;
use orchbee_agent_observation_protocol::{
    AGENT_MAGIC, AgentNamesListOutcome, AgentNamesListOutcomeEnvelope, AgentNamesRequest,
    AgentNamesResult, AgentRequest, AgentResult, AgentUnavailableReason, read_agent_request,
    write_agent_result,
};
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::{Exchange, ExchangeAttempt, Exchanges, Response, SubmissionDeadline};
use orchbee_workbench_protocol::{WORKBENCH_MAGIC, WorkbenchRequestId};
use std::{cell::Cell, io, num::NonZeroU64, time::Duration};

/// The page's Session, for one read.
pub(super) struct PageObservation<'a> {
    pub(super) page: &'a dyn Page,
    pub(super) clock: &'a Clock,
    /// The lanes' count, which numbers the read's requests.
    pub(super) minted: &'a Cell<u128>,
}

impl ObservationPort for PageObservation<'_> {
    fn exchanges(&mut self) -> Exchanges<impl Exchange + '_> {
        Exchanges::new(PageExchange {
            page: self.page,
            clock: self.clock,
            retired: false,
        })
    }

    fn request_id(&mut self) -> Result<WorkbenchRequestId, ()> {
        super::mint(self.minted)
    }

    fn check(&self, deadline: Instant) -> Result<(), ()> {
        if self.clock.now() >= deadline {
            Err(())
        } else {
            Ok(())
        }
    }
}

/// One request of a read, carried to the page.
struct PageExchange<'a> {
    page: &'a dyn Page,
    clock: &'a Clock,
    retired: bool,
}

impl Exchange for PageExchange<'_> {
    fn now(&self) -> Instant {
        self.clock.now()
    }

    fn request_timeout(&self) -> Duration {
        READ_TIMEOUT
    }

    fn submission_ceiling(&self) -> Option<Instant> {
        None
    }

    fn is_connected(&self) -> bool {
        !self.retired
    }

    fn reply_generation(&self) -> Option<NonZeroU64> {
        (!self.retired).then_some(NonZeroU64::MIN)
    }

    fn exchange_once<ResultType, ReadError>(
        &mut self,
        deadline: SubmissionDeadline,
        frame: &[u8],
        read: impl FnOnce(&mut Response<'_>) -> Result<ResultType, ReadError>,
    ) -> ExchangeAttempt<ResultType, ReadError> {
        if self.retired {
            return ExchangeAttempt::NotSubmitted(io::ErrorKind::NotConnected.into());
        }
        let page = self.page;
        super::exchange_with_page(self.clock, deadline, || answer(page, frame), read)
    }

    fn keeps_connection_after(&self, _write_error: &io::Error) -> bool {
        false
    }

    fn retire(&mut self) {
        self.retired = true;
    }
}

/// The answer to the request `frame` carries, framed as a Server frames it. `Err` before anything
/// saw the request.
fn answer(page: &dyn Page, frame: &[u8]) -> io::Result<Vec<u8>> {
    if frame.starts_with(&WORKBENCH_MAGIC) {
        return super::answer_workbench(page, frame);
    }
    if frame.starts_with(&AGENT_MAGIC)
        && let AgentRequest::Names(AgentNamesRequest::NamesList { request_id }) =
            read_agent_request(&mut &*frame).map_err(io::Error::other)?
    {
        let mut answer = Vec::new();
        write_agent_result(
            &mut answer,
            &AgentResult::Names(AgentNamesResult::NamesList {
                request_id,
                result: AgentNamesListOutcomeEnvelope {
                    outcome: AgentNamesListOutcome::Unavailable {
                        reason: AgentUnavailableReason::RuntimeUnavailable,
                    },
                },
            }),
        )
        .map_err(io::Error::other)?;
        return Ok(answer);
    }
    Err(io::ErrorKind::Unsupported.into())
}
