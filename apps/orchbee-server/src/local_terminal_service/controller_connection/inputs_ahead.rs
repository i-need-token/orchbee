//! The Inputs a remote node's Worker still owes one controller an answer for after the Server
//! answered them itself, and the first refusal among those answers, which the controller's next
//! request receives as its own.
use super::{
    ControlRejection, Outcome, Unavailable, WorkerOperationResult, WorkerOutcome,
    WorkerRequestError, rejected, unavailable, worker_rejection,
};
use crate::worker_obcn_carrier::CompletionEffect;
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::time::Instant;

/// How many Inputs one controller may have answered ahead of a remote node's Worker. Their round
/// trips overlap on the link, so a typing burst of 25 keys a second goes out key by key over a
/// 200 ms link; one more waits for the oldest answer, as every Input did before, so on a slower
/// link the Client gathers the keys typed meanwhile. The node wire keeps at least this many places
/// beside the low lanes' share, so these Inputs wait for a place only while other high-lane
/// requests hold some.
pub(super) const INPUTS_AHEAD: usize = 8;

#[derive(Debug, Default)]
pub(super) struct InputsAhead {
    state: Mutex<Owed>,
    settled: Condvar,
}

#[derive(Debug, Default)]
struct Owed {
    answers: usize,
    refusal: Option<Refusal>,
}

/// How a remote node's Worker answered an Input the Server had already accepted.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Refusal {
    Rejected(ControlRejection),
    /// The Input may have reached the Host, or the Worker answered it with another action's
    /// outcome.
    Unknown,
    /// The wire to the Worker failed before the Input was written whole.
    Unavailable,
}

impl Refusal {
    /// Whether the Worker holds no grant for the controller any more, so its lease goes, as it
    /// does when the Worker refuses an Input the Server waited for.
    pub(super) const fn ends_grant(self) -> bool {
        match self {
            Self::Rejected(reason) => matches!(
                reason,
                ControlRejection::NotController | ControlRejection::ViewerUnavailable
            ),
            Self::Unknown | Self::Unavailable => true,
        }
    }

    pub(super) fn outcome(self) -> Outcome {
        match self {
            Self::Rejected(reason) => rejected(worker_rejection(reason)),
            Self::Unknown => Outcome::OutcomeUnknown {},
            Self::Unavailable => unavailable(Unavailable::TerminalRuntimeUnavailable),
        }
    }

    fn of(result: &Result<WorkerOperationResult, WorkerRequestError>) -> Option<Self> {
        match result {
            Ok(WorkerOperationResult::Control(result)) => match result.outcome {
                WorkerOutcome::InputAccepted => None,
                WorkerOutcome::Rejected(reason) => Some(Self::Rejected(reason)),
                _ => Some(Self::Unknown),
            },
            Err(WorkerRequestError::PostDeliveryOutcomeUnknown(_)) => Some(Self::Unknown),
            _ => Some(Self::Unavailable),
        }
    }
}

impl InputsAhead {
    /// Takes the refusal an Input answered ahead met, which the current request answers instead of
    /// going to the Worker.
    pub(super) fn take_refusal(&self) -> Option<Refusal> {
        self.owed().refusal.take()
    }

    /// Waits until the controller may have one more Input ahead, or `deadline`, which yields
    /// nothing.
    pub(super) fn reserve(self: &Arc<Self>, deadline: Instant) -> Option<Reserved> {
        let mut owed = self.owed();
        while owed.answers >= INPUTS_AHEAD {
            let now = Instant::now();
            if now >= deadline {
                return None;
            }
            owed = self
                .settled
                .wait_timeout(owed, deadline - now)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
        owed.answers += 1;
        Some(Reserved(Some(Arc::clone(self))))
    }

    fn owed(&self) -> MutexGuard<'_, Owed> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn settle(&self, refusal: Option<Refusal>) {
        let mut owed = self.owed();
        owed.answers -= 1;
        // The first refusal is kept unless a later one ends the grant and it did not.
        if let Some(refusal) = refusal
            && owed
                .refusal
                .is_none_or(|kept| !kept.ends_grant() && refusal.ends_grant())
        {
            owed.refusal = Some(refusal);
        }
        drop(owed);
        self.settled.notify_all();
    }
}

/// One Input's place ahead; dropped unsent, it frees the place.
pub(super) struct Reserved(Option<Arc<InputsAhead>>);

impl Reserved {
    /// What settles the place when the Worker answers, or frees it when the request never goes.
    pub(super) fn effect(self) -> CompletionEffect {
        let mut place = self;
        CompletionEffect::new(move |result| {
            if let Some(ahead) = place.0.take() {
                ahead.settle(Refusal::of(result));
            }
        })
    }
}

impl Drop for Reserved {
    fn drop(&mut self) {
        if let Some(ahead) = self.0.take() {
            ahead.settle(None);
        }
    }
}
