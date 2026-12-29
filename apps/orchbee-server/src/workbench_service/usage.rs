//! The `workbench.usage` requests of one Client connection. An answer takes as long as the machine
//! asked does, so a multiplexed connection hands each request to a thread of its own: a slow
//! machine then holds up neither the answer of another nor any other request.

use super::{WorkbenchClientConnection, unavailable_or_denied};
use crate::local_terminal_service::LocalTerminalService;
use orchbee_workbench_protocol::{
    ProtocolVersion, UsageRequest, UsageResult, WorkbenchRequest, WorkbenchResponse,
};
use std::{
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
        mpsc,
    },
    thread,
};

/// How many threads of the Session wait for a machine's answer at once. A request past them is
/// answered `unavailable`.
const MAXIMUM_ASKS: usize = 32;

/// Takes the one answer to a request, from whichever thread learns it.
pub(crate) type LateResponse = Box<dyn FnOnce(WorkbenchResponse) + Send>;

/// The Session's threads that wait for a machine's answer.
#[derive(Default)]
pub(super) struct UsageAsks(Arc<AtomicUsize>);

/// One of those threads, counted until it is dropped.
struct UsageAsk(Arc<AtomicUsize>);

impl UsageAsks {
    fn admit(&self) -> Option<UsageAsk> {
        self.0
            .fetch_update(Ordering::AcqRel, Ordering::Acquire, |asks| {
                (asks < MAXIMUM_ASKS).then_some(asks + 1)
            })
            .ok()
            .map(|_| UsageAsk(Arc::clone(&self.0)))
    }
}

impl Drop for UsageAsk {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::AcqRel);
    }
}

impl WorkbenchClientConnection<'_> {
    /// Answers `request`, waiting for the machine it asks.
    pub(super) fn usage(&self, request: UsageRequest) -> WorkbenchResponse {
        match self.refused_usage(&request) {
            Some(refused) => refused,
            None => answered(&self.service.terminals, request),
        }
    }

    /// Gives the answer to `request` to `answer`, from a thread of its own when it waits for a
    /// machine.
    pub(crate) fn ask_usage(&self, request: UsageRequest, answer: LateResponse) {
        if let Some(refused) = self.refused_usage(&request) {
            return answer(refused);
        }
        let terminals = Arc::clone(&self.service.terminals);
        // The thread takes the request once it runs, so one that does not start loses no answer.
        let (hand, handed) = mpsc::channel::<(UsageRequest, LateResponse)>();
        let started = self.service.usage_asks.admit().is_some_and(|ask| {
            thread::Builder::new()
                .name("orchbee-usage-ask".into())
                .spawn(move || {
                    let _ask = ask;
                    if let Ok((request, answer)) = handed.recv() {
                        answer(answered(&terminals, request));
                    }
                })
                .is_ok()
        });
        if started {
            let _ = hand.send((request, answer));
        } else {
            answer(unavailable_or_denied(
                WorkbenchRequest::Usage(request),
                false,
            ));
        }
    }

    /// The answer that refuses `request` before any machine is asked.
    fn refused_usage(&self, request: &UsageRequest) -> Option<WorkbenchResponse> {
        let refused = |denied| {
            Some(unavailable_or_denied(
                WorkbenchRequest::Usage(request.clone()),
                denied,
            ))
        };
        if !self.named.workbench_usage || !self.service.policy.read {
            return refused(true);
        }
        match self
            .service
            .terminals
            .workbench_session_matches(&request.session_id)
        {
            Some(true) => None,
            Some(false) => refused(true),
            None => refused(false),
        }
    }
}

/// The answer to `request` once its machine gave one, or why it did not.
fn answered(terminals: &LocalTerminalService, request: UsageRequest) -> WorkbenchResponse {
    WorkbenchResponse::Usage(UsageResult {
        protocol_version: ProtocolVersion,
        outcome: terminals.execute_usage(&request.action),
        request_id: request.request_id,
        session_id: request.session_id,
    })
}
