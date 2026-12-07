//! One checkpoint feed over the page's Session, scheduled as the native Client's observation
//! collector schedules its one source: a read at first, after each change the Session publishes,
//! after a failure's backoff, and once a sampling cooldown ends while the feed samples facts that no
//! change announces. A sampled checkpoint stays shown through failed refreshes until it ages out.

use crate::machine_observation::outcome::Observation;
use crate::machine_observation::schedule::{FRESH_FOR, retry_after, sample_cooldown};
use orchbee_client_exchange::time::Instant;
use std::{sync::Arc, time::Duration};

/// The page answers on the thread that draws, so reads that changes ask for start at most this
/// often; the native Client's reads run on threads of their own instead.
const SPACING: Duration = Duration::from_millis(200);

/// Which read a feed starts.
pub(super) enum Read<E> {
    /// A read that refreshes the sampled facts too, and restarts their cooldown.
    Sampled,
    /// A read of the canonical facts alone, after a change, while the sampled facts keep their
    /// cooldown.
    Canonical,
    /// The read that was asked for ahead of the cooldown.
    Expedited(E),
}

/// The checkpoints of one kind that the sidebar shows, and when the next read is due.
pub(super) struct Feed<T, E> {
    observation: Observation<T>,
    /// When the read of the Ready checkpoint ended.
    observed: Option<Instant>,
    /// When the next sampled read is due.
    next: Option<Instant>,
    /// The Session published a change since the last read started.
    changed: bool,
    /// The read asked for ahead of the cooldown.
    expedited: Option<E>,
    /// When the last read started.
    started: Option<Instant>,
    failures: u8,
    /// The feed samples facts that no change announces.
    sample_external: bool,
}

impl<T, E> Feed<T, E> {
    /// A feed that reads at once, sampling facts that no change announces when `sample_external`.
    pub(super) const fn new(sample_external: bool, now: Instant) -> Self {
        Self {
            observation: Observation::Loading,
            observed: None,
            next: Some(now),
            changed: false,
            expedited: None,
            started: None,
            failures: 0,
            sample_external,
        }
    }

    /// The Session published a change: the feed reads again.
    pub(super) fn changed(&mut self) {
        self.changed = true;
    }

    /// Asks for `read` ahead of the cooldown; a sampled read that is due covers it instead.
    pub(super) fn expedite(&mut self, read: E) {
        self.expedited = Some(read);
    }

    /// The Session's changes can no longer be followed: a sampled checkpoint stays until it ages
    /// out, and any other is no longer known.
    pub(super) fn withdraw(&mut self) {
        if !self.sample_external || !matches!(self.observation, Observation::Ready(_)) {
            self.observed = None;
            self.observation = Observation::Unavailable;
        }
    }

    /// Starts the read due at `now`, if any, through `read`, which `split` lets keep the sampled
    /// facts out of a read that a change asked for, and settles its outcome; `clock` reads the time
    /// the read ended.
    pub(super) fn tick(
        &mut self,
        now: Instant,
        split: bool,
        clock: impl Fn() -> Instant,
        read: impl FnOnce(Read<E>) -> Result<Arc<T>, ()>,
    ) {
        let due = self.next.is_some_and(|next| now >= next);
        let wanted = due || self.changed || self.expedited.is_some();
        let spaced = self
            .started
            .is_none_or(|started| now.saturating_duration_since(started) >= SPACING);
        if !wanted || !spaced {
            return;
        }
        self.changed = false;
        let expedited = self.expedited.take().filter(|_| !due);
        // Only a sampled read consumes the cooldown; a split canonical read and an expedited one
        // leave it armed.
        let sampling = due || !split && expedited.is_none();
        if sampling {
            self.next = None;
        }
        self.started = Some(now);
        let outcome = read(match expedited {
            Some(expedited) => Read::Expedited(expedited),
            None if sampling => Read::Sampled,
            None => Read::Canonical,
        });
        let ended = clock();
        match outcome {
            Ok(checkpoint) => {
                self.failures = 0;
                self.observed = Some(ended);
                if sampling {
                    let cooldown = sample_cooldown(ended.saturating_duration_since(now));
                    self.next = self.sample_external.then(|| ended + cooldown);
                }
                self.observation = Observation::Ready(checkpoint);
            }
            Err(()) => {
                self.next = Some(ended + retry_after(&mut self.failures));
                self.withdraw();
            }
        }
    }

    /// What the sidebar shows at `now`: a sampled checkpoint that aged out is no longer known.
    pub(super) fn presented(&self, now: Instant) -> Observation<T> {
        match &self.observation {
            Observation::Ready(checkpoint)
                if !(self.sample_external
                    && self
                        .observed
                        .is_some_and(|at| now.saturating_duration_since(at) > FRESH_FOR)) =>
            {
                Observation::Ready(Arc::clone(checkpoint))
            }
            Observation::Ready(_) | Observation::Unavailable => Observation::Unavailable,
            Observation::Loading => Observation::Loading,
        }
    }
}
