//! The requests that wait for a machine: what its Agents used, and what one of them offers. An answer
//! takes as long as the machine asked does, so a multiplexed connection hands each request to a
//! thread of its own: a slow machine then holds up neither the answer of another nor any other
//! request.

use super::{WorkbenchClientConnection, unavailable_or_denied};
use orchbee_workbench_protocol::{WorkbenchRequest, WorkbenchResponse};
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
const MAXIMUM_WAITS: usize = 32;

/// Takes the one answer to a request, from whichever thread learns it.
pub(crate) type LateResponse = Box<dyn FnOnce(WorkbenchResponse) + Send>;

/// Makes the answer to a request, waiting for its machine.
pub(super) type Work = Box<dyn FnOnce() -> WorkbenchResponse + Send>;

/// What makes the answer to a request, or the answer that refuses it before any machine is asked.
pub(super) type Admitted = Result<Work, Box<WorkbenchResponse>>;

/// The Session's threads that wait for a machine's answer.
#[derive(Default)]
pub(super) struct Waits(Arc<AtomicUsize>);

/// One of those threads, counted until it is dropped.
struct Wait(Arc<AtomicUsize>);

impl Waits {
    fn admit(&self) -> Option<Wait> {
        self.0
            .fetch_update(Ordering::AcqRel, Ordering::Acquire, |waits| {
                (waits < MAXIMUM_WAITS).then_some(waits + 1)
            })
            .ok()
            .map(|_| Wait(Arc::clone(&self.0)))
    }
}

impl Drop for Wait {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::AcqRel);
    }
}

impl WorkbenchClientConnection<'_> {
    /// Gives the answer to `request`, one that waits for a machine, to `answer`, from a thread of its
    /// own where it does wait.
    pub(crate) fn answer_later(&self, request: WorkbenchRequest, answer: LateResponse) {
        let work = match &request {
            WorkbenchRequest::Usage(usage) => self.usage_work(usage),
            WorkbenchRequest::AgentLookup(lookup) => self.agent_lookup_work(lookup),
            _ => Err(Box::new(unavailable_or_denied(request.clone(), false))),
        };
        let work = match work {
            Ok(work) => work,
            Err(refused) => return answer(*refused),
        };
        // The thread takes the work once it runs, so one that does not start loses no answer.
        let (hand, handed) = mpsc::channel::<(Work, LateResponse)>();
        let started = self.service.waits.admit().is_some_and(|wait| {
            thread::Builder::new()
                .name("orchbee-machine-ask".into())
                .spawn(move || {
                    let _wait = wait;
                    if let Ok((work, answer)) = handed.recv() {
                        answer(work());
                    }
                })
                .is_ok()
        });
        if started {
            let _ = hand.send((work, answer));
        } else {
            answer(unavailable_or_denied(request, false));
        }
    }
}
