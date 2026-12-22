//! A Host's refusal of a handover request as the Worker acts on it: its class, and its reason as one
//! of the tokens a diagnostic record may carry.

use std::error::Error;

use super::HostRefusal;
use crate::host_connection::{HostFailure, NotStarted};

/// Why a Host did not take a step of a move.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Refused {
    /// The terminal cannot move, whatever is tried again.
    Ineligible(&'static str),
    /// A later try may pass.
    Passing(&'static str),
    /// The step failed.
    Failed(&'static str),
}

impl Refused {
    /// The terminal still moves: the Host waits for its Keeper to settle the mark.
    pub(crate) const MOVING: Self = Self::Passing("moving");
    /// The Host's link to its Keeper failed earlier, so nothing of the step reached the Keeper.
    pub(crate) const NO_KEEPER: Self = Self::Failed("no-keeper");
    /// An answer arrived whole but out of contract.
    pub(crate) const UNEXPECTED: Self = Self::Failed("unexpected");
    /// The Keeper applied a claim only after the Host that made it had given the terminal up.
    pub(crate) const CLAIMED_LATE: Self = Self::Failed("claimed-late");

    pub(crate) const fn class(self) -> &'static str {
        match self {
            Self::Ineligible(_) => "ineligible",
            Self::Passing(_) => "passing",
            Self::Failed(_) => "failed",
        }
    }

    pub(crate) const fn reason(self) -> &'static str {
        match self {
            Self::Ineligible(reason) | Self::Passing(reason) | Self::Failed(reason) => reason,
        }
    }

    /// Whether a refused `ResumeTerminal` says that the Keeper no longer knows the marked holding
    /// for the Host it asked. Only a claim takes a marked holding from its owner, so another Host
    /// took the terminal over and has released it since: it ended there, or that Host detached the
    /// Keeper. An older Host relays the Keeper's refusal; a current one answers `claimed-elsewhere`.
    pub(crate) fn claim_forgotten(self) -> bool {
        matches!(self, Self::Failed("unknown-holding" | "not-owner"))
    }
}

/// The class of a handover request's error, or the error itself when the exchange was lost, which
/// ends the Worker as any lost Host exchange does.
pub(crate) fn classify(error: Box<dyn Error>) -> Result<Refused, Box<dyn Error>> {
    if HostFailure::find(error.as_ref()).is_some() {
        return Err(error);
    }
    if NotStarted::is(error.as_ref()) {
        return Ok(Refused::Passing("no-room"));
    }
    let Some(HostRefusal(refusal)) = error.downcast_ref::<HostRefusal>() else {
        return Ok(Refused::UNEXPECTED);
    };
    let reason = token(refusal.reason.as_deref().unwrap_or(refusal.code.as_str()));
    Ok(match refusal.code.as_str() {
        "move-ineligible" => Refused::Ineligible(reason),
        "move-passing" => Refused::Passing(reason),
        _ => Refused::Failed(reason),
    })
}

/// A refusal's reason or code as one of the tokens a diagnostic record may carry: the Host's move
/// refusals, its codes for a move, an end or a disposal, and the Keeper refusals a `move-failed`
/// relays.
pub(crate) fn token(value: &str) -> &'static str {
    const KNOWN: [&str; 53] = [
        "not-running",
        "unheld",
        "system-console",
        "unknown-console-build",
        "holds-image",
        "too-large",
        "two-keepers",
        "input-pending",
        "signal-pending",
        "mid-sequence",
        "moving",
        "invalid-phase",
        "missing-resource",
        "invalid-field",
        "host-draining",
        "resource-exhausted",
        "terminal-quiesced",
        "claim-check",
        "invalid-record",
        "no-keeper",
        "handle-failed",
        "unrepresentable",
        "unsupported",
        "unanswered",
        "not-registered",
        "wrong-role",
        "not-owner",
        "not-target",
        "unknown-holding",
        "holding-exists",
        "marked",
        "stale-mark",
        "identity-mismatch",
        "capacity",
        "draining",
        "not-orphaned",
        "spawn-failed",
        "running",
        "orphaned",
        "busy",
        "check-failed",
        "exec-failed",
        "unknown",
        "move-failed",
        "move-ineligible",
        "move-passing",
        "outcome-publication-pending",
        "keeper-release-pending",
        "cleanup-incomplete",
        "cleanup-contain-process",
        "cleanup-release-output",
        "cleanup-release-process-identity",
        "internal-error",
    ];
    KNOWN
        .into_iter()
        .find(|known| *known == value)
        .unwrap_or("other")
}
