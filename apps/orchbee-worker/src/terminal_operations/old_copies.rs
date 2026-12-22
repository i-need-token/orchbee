//! The rules that settle a terminal two Hosts may hold after a move: ending the old copy once
//! another Host runs the terminal, undoing a move that did not commit, and taking back a terminal
//! that both Hosts gave up (`proposals/platform/host-handover.md`, The steps of a move). The move
//! turns, an adoption and a stop ask their Hosts through them, each within its own budget and with
//! its own account of a lost exchange. No rule starts a move, rebinds a terminal or ends a program.
//!
//! Every step may be asked again: a Host answers a drop, a discard or a resume of what it no longer
//! holds or already reads without changing anything.

use std::{error::Error, time::Duration};

use orchbee_local_ipc::LocalStream;
use orchbee_terminal_protocol::{
    DiscardOutcome, DiscardTarget, HandoverControl, HandoverProcess, ResumeOutcome, TerminalId,
};

use crate::{
    host_connection::HostBrokerConnection,
    session_keeper::{Refused, Serving, classify, request},
};

/// One answer to a request of these rules: what the Host answered or why it refused.
pub(super) type Answer = Result<HandoverControl, Refused>;

/// What the old Host made of ending its copy of a terminal another Host runs.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum OldCopy {
    /// It holds the copy no more.
    Gone,
    /// It knows that the terminal moved, so it takes a drop.
    Moved,
    /// It reads the terminal, which contradicts the Host that runs it.
    Reads,
    /// It refused `step`. A `stranded` copy is one whose claim the Keeper that holds its mark
    /// forgot, so this Host takes a drop only once that Keeper is gone.
    Left {
        step: &'static str,
        refused: Refused,
        stranded: bool,
    },
}

/// What undoing a move came to.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Undone {
    /// The old Host reads the terminal again, and nothing of the move is left on the new one.
    Whole,
    /// Another Host claimed the terminal: the new Host, as the terminal named when it had restored
    /// one and still holds it.
    Claimed(Option<TerminalId>),
    /// The Keeper gave the terminal to the new Host, which holds nothing of it: the claim reached
    /// the Keeper, but its answer came too late for that Host. No Host reads the terminal until the
    /// old one is told to [`take_back`] it.
    Unclaimed,
    /// `step` was refused, which leaves the terminal stopped in the old Host.
    Refused {
        step: &'static str,
        refused: Refused,
    },
}

/// The Host of a move a request goes to.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Side {
    Old,
    New,
}

/// Has the old Host learn that another Host runs `terminal`. It asks for the drop first: a Host whose
/// Keeper is gone would read the terminal again on a resume, and takes the drop instead. While that
/// Keeper answers, the Host refuses the drop as moving until it saw the claim itself, which its
/// resume through that Keeper then shows it. A `stranded` copy is only ever asked for its drop.
pub(super) fn learn<E>(
    terminal: TerminalId,
    stranded: bool,
    ask: &mut impl FnMut(&HandoverControl) -> Result<Answer, E>,
) -> Result<OldCopy, E> {
    match drop_copy(terminal, stranded, ask)? {
        OldCopy::Left {
            refused: Refused::MOVING,
            ..
        } if !stranded => {}
        ended => return Ok(ended),
    }
    let left = |refused: Refused| OldCopy::Left {
        step: "resume",
        refused,
        stranded: refused.claim_forgotten(),
    };
    Ok(match ask(&HandoverControl::ResumeTerminal(terminal))? {
        Ok(HandoverControl::TerminalResumed(resumed)) if resumed.terminal_id == terminal => {
            match resumed.outcome {
                ResumeOutcome::ClaimedElsewhere => OldCopy::Moved,
                ResumeOutcome::Resumed => OldCopy::Reads,
            }
        }
        Ok(_) => left(Refused::UNEXPECTED),
        Err(refused) => left(refused),
    })
}

/// Ends the old Host's copy of `terminal`, which another Host runs, once it learned of that; the
/// program is not touched.
pub(super) fn end<E>(
    terminal: TerminalId,
    stranded: bool,
    ask: &mut impl FnMut(&HandoverControl) -> Result<Answer, E>,
) -> Result<OldCopy, E> {
    match learn(terminal, stranded, ask)? {
        OldCopy::Moved => drop_copy(terminal, stranded, ask),
        ended => Ok(ended),
    }
}

fn drop_copy<E>(
    terminal: TerminalId,
    stranded: bool,
    ask: &mut impl FnMut(&HandoverControl) -> Result<Answer, E>,
) -> Result<OldCopy, E> {
    let left = |refused| OldCopy::Left {
        step: "drop",
        refused,
        stranded,
    };
    Ok(match ask(&HandoverControl::DropTerminal(terminal))? {
        Ok(HandoverControl::TerminalDropped(dropped)) if dropped == terminal => OldCopy::Gone,
        Ok(_) => left(Refused::UNEXPECTED),
        Err(Refused::Failed("missing-resource")) => OldCopy::Gone,
        Err(refused) => left(refused),
    })
}

/// Has the new Host discard what it may hold of a move, which it answers as claimed when it claimed
/// the terminal after all.
pub(super) fn discard<E>(
    imported: DiscardTarget,
    ask: &mut impl FnMut(&HandoverControl) -> Result<Answer, E>,
) -> Result<Result<DiscardOutcome, Refused>, E> {
    Ok(match ask(&HandoverControl::DiscardImport(imported))? {
        Ok(HandoverControl::ImportDiscarded(outcome)) => Ok(outcome),
        Ok(_) => Err(Refused::UNEXPECTED),
        Err(refused) => Err(refused),
    })
}

/// Undoes a move of `terminal` that did not commit: the new Host discards what it may hold of it,
/// `imported`, and only then does the old Host resume it, since an old Host whose Keeper is gone
/// reads the terminal again without asking anyone. A claim the new Host's answer shows is the
/// move's commit instead.
pub(super) fn undo<E>(
    terminal: TerminalId,
    imported: Option<DiscardTarget>,
    ask: &mut impl FnMut(Side, &HandoverControl) -> Result<Answer, E>,
) -> Result<Undone, E> {
    if let Some(target) = imported {
        match discard(target, &mut |control| ask(Side::New, control))? {
            Ok(DiscardOutcome::Discarded) => {}
            Ok(DiscardOutcome::Claimed) => {
                return Ok(Undone::Claimed(match target {
                    DiscardTarget::Terminal(restored) => Some(restored),
                    DiscardTarget::Import(_) => None,
                }));
            }
            Err(refused) => {
                return Ok(Undone::Refused {
                    step: "discard",
                    refused,
                });
            }
        }
    }
    let refused = |refused| Undone::Refused {
        step: "resume",
        refused,
    };
    Ok(
        match ask(Side::Old, &HandoverControl::ResumeTerminal(terminal))? {
            Ok(HandoverControl::TerminalResumed(resumed)) if resumed.terminal_id == terminal => {
                match resumed.outcome {
                    ResumeOutcome::Resumed => Undone::Whole,
                    ResumeOutcome::ClaimedElsewhere => Undone::Unclaimed,
                }
            }
            Ok(_) => refused(Refused::UNEXPECTED),
            Err(reason) if reason.claim_forgotten() => Undone::Claimed(None),
            Err(reason) => refused(reason),
        },
    )
}

/// Has the old Host read `terminal` again, which the Keeper counts as claimed while no Host runs it.
/// Without `keeper` that Host resumes any terminal it stopped, so it detaches it first, which ends
/// every hold it has there: the caller has it attach `keeper` again, whatever came of this, and the
/// Keeper then gives it this terminal back too. The error is the refused step.
pub(super) fn take_back<E>(
    terminal: TerminalId,
    keeper: HandoverProcess,
    ask: &mut impl FnMut(&HandoverControl) -> Result<Answer, E>,
) -> Result<Result<(), (&'static str, Refused)>, E> {
    match ask(&HandoverControl::DetachKeeper(keeper))? {
        Ok(HandoverControl::KeeperDetached) => {}
        Ok(_) => return Ok(Err(("detach", Refused::UNEXPECTED))),
        Err(refused) => return Ok(Err(("detach", refused))),
    }
    Ok(match ask(&HandoverControl::ResumeTerminal(terminal))? {
        Ok(HandoverControl::TerminalResumed(resumed))
            if resumed.terminal_id == terminal && resumed.outcome == ResumeOutcome::Resumed =>
        {
            Ok(())
        }
        Ok(_) => Err(("resume", Refused::UNEXPECTED)),
        Err(refused) => Err(("resume", refused)),
    })
}

/// Asks `host` one request of these rules inside the Server request read from `server`, within
/// `budget`. Only a lost exchange is the error.
pub(super) fn ask(
    host: &HostBrokerConnection,
    server: &LocalStream,
    budget: Duration,
    control: &HandoverControl,
) -> Result<Answer, Box<dyn Error>> {
    match request(host, Serving::Within(server, budget), control) {
        Ok(answer) => Ok(Ok(answer)),
        Err(error) => classify(error).map(Err),
    }
}

/// Two Hosts gave answers about one terminal that cannot both hold, which ends the Worker: the
/// adoption that follows reads where each copy stands.
pub(super) fn contradiction() -> Box<dyn Error> {
    std::io::Error::new(
        std::io::ErrorKind::InvalidData,
        "the two Hosts disagree on whether a terminal moved",
    )
    .into()
}

#[cfg(test)]
mod tests;
