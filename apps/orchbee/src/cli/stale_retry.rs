//! The bounded retry after a stale view (ORC-413). When the authority refuses a submission only
//! because the view it was resolved from has gone stale, or a source read is outrun before
//! anything is submitted, the command reads a fresh snapshot and resolves every target again under
//! its original deadline: at most `RETRIES` times, or until that deadline for a submission the
//! Workbench revision fences. It submits again only when every target resolves to the identity it
//! submitted before, and never after an unknown or partial outcome. A command that only reads does
//! so again until its deadline ([`until_still`]).

use super::{Failure, FailureKind};
use std::time::Instant;

/// Fresh reads after the first attempt, whatever caused each one, where a count bounds them.
pub(super) const RETRIES: u8 = 3;

/// How one attempt ended, as far as the retry is concerned.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Ended {
    /// A source read was outrun before anything was submitted.
    Changed,
    /// The authority refused the submission before applying anything because its view was stale.
    Stale,
    /// Anything else: success, another refusal, an unknown outcome or a partial effect.
    Settled,
}

impl Ended {
    /// A failed target resolution: changed only when a source read was outrun.
    pub(super) fn resolution(failure: &Failure) -> Self {
        if stale(failure) {
            Self::Changed
        } else {
            Self::Settled
        }
    }

    /// A failed submission: stale only for a definite refusal that applied nothing.
    pub(super) fn submission(failure: &Failure) -> Self {
        if stale(failure) {
            Self::Stale
        } else {
            Self::Settled
        }
    }
}

/// The marker counts only on a definite refusal; an unknown outcome is never a refusal.
pub(super) fn stale(failure: &Failure) -> bool {
    failure.kind == FailureKind::Rejected && failure.stale_view
}

/// What `read` gives once the workbench holds still under it: it reads again from a fresh view as
/// long as a change outruns it, until `deadline`. Agents that work side by side change the workbench
/// all the time, so no count bounds the reads. `read` must have no effect.
pub(super) fn until_still<T>(
    deadline: Instant,
    mut read: impl FnMut() -> Result<T, Failure>,
) -> Result<T, Failure> {
    loop {
        match read() {
            Err(failure) if stale(&failure) && Instant::now() < deadline => {}
            settled => return settled,
        }
    }
}

/// One command's retry state: the fresh reads left and the identity it submitted first.
pub(super) struct StaleRetry<I> {
    /// None where only the command's deadline bounds them, which every fresh read keeps to.
    left: Option<u8>,
    submitted: Option<I>,
    resubmit: bool,
}

impl<I: PartialEq> StaleRetry<I> {
    /// `resubmit` is false when the submission identity is the caller's own: a resubmission needs a
    /// fresh identity, which would leave the caller's handle naming only the refusal.
    pub(super) const fn new(resubmit: bool) -> Self {
        Self {
            left: Some(RETRIES),
            submitted: None,
            resubmit,
        }
    }

    /// The retry of a submission fenced by the Workbench revision. A refusal then means that
    /// another commit took its turn, so commands started together each get theirs, however many
    /// they are, and only the deadline ends the retries.
    pub(super) const fn until_deadline() -> Self {
        Self {
            left: None,
            submitted: None,
            resubmit: true,
        }
    }

    /// Whether to read a fresh snapshot and resolve again after an attempt that ended so.
    pub(super) fn reread(&mut self, ended: Ended) -> bool {
        let eligible = match ended {
            Ended::Changed => true,
            Ended::Stale => self.resubmit,
            Ended::Settled => false,
        };
        match &mut self.left {
            _ if !eligible => false,
            None => true,
            Some(0) => false,
            Some(left) => {
                *left -= 1;
                true
            }
        }
    }

    /// Whether to submit `identity`: the first submission always, a later one only when every
    /// target resolved to the identity submitted before.
    pub(super) fn submit(&mut self, identity: I) -> bool {
        match &self.submitted {
            Some(submitted) => *submitted == identity,
            None => {
                self.submitted = Some(identity);
                true
            }
        }
    }
}

#[cfg(test)]
mod tests;
