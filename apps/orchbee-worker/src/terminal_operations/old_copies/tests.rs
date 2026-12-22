//! Both rules against one terminal in two Hosts, which answer as `export.zig` and `import.zig` of
//! the Terminal Host do. Whatever the rules ask and whenever the Keeper is lost, a terminal the new
//! Host runs is never read by the old one too, since two readers would split its output.

use std::convert::Infallible;

use orchbee_terminal_protocol::{
    DiscardOutcome, DiscardTarget, HandoverControl, ResumeOutcome, TerminalId, TerminalResumed,
};

use super::{Answer, OldCopy, Side, Undone, end, undo};
use crate::session_keeper::Refused;

/// What the old Host holds of the terminal.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Copy {
    Stopped,
    Moved,
    Reads,
    Gone,
}

struct OldHost {
    copy: Copy,
    /// Whether the Keeper that holds the mark answers.
    keeper: bool,
    /// Whether another Host claimed the terminal.
    claimed: bool,
    /// Whether that Keeper forgot the claim, since the terminal ended in the new Host.
    forgotten: bool,
    /// Whether this Host reads the Keeper's answer for a forgotten claim as none.
    older: bool,
}

impl OldHost {
    fn answer(&mut self, control: &HandoverControl) -> Answer {
        match control {
            HandoverControl::DropTerminal(terminal) => match self.copy {
                Copy::Gone => Err(Refused::Failed("missing-resource")),
                Copy::Reads => Err(Refused::Failed("invalid-phase")),
                Copy::Stopped if self.keeper => Err(Refused::MOVING),
                Copy::Stopped | Copy::Moved => {
                    self.copy = Copy::Gone;
                    Ok(HandoverControl::TerminalDropped(*terminal))
                }
            },
            HandoverControl::ResumeTerminal(terminal) => {
                self.copy = match self.copy {
                    Copy::Gone => return Err(Refused::Failed("missing-resource")),
                    Copy::Stopped if self.keeper && self.forgotten && self.older => {
                        return Err(Refused::Failed("unknown-holding"));
                    }
                    Copy::Stopped | Copy::Moved if self.keeper && self.claimed => Copy::Moved,
                    Copy::Stopped | Copy::Moved | Copy::Reads => Copy::Reads,
                };
                Ok(HandoverControl::TerminalResumed(TerminalResumed {
                    terminal_id: *terminal,
                    outcome: if self.copy == Copy::Moved {
                        ResumeOutcome::ClaimedElsewhere
                    } else {
                        ResumeOutcome::Resumed
                    },
                }))
            }
            other => panic!("the old Host was asked {other:?}"),
        }
    }
}

fn terminal(value: u8) -> TerminalId {
    TerminalId::from_bytes([value; 16]).unwrap()
}

/// Production: a terminal that ended in its new Host before the old one learned of the claim left
/// its old copy for good, and with it every other terminal of that Host.
#[test]
fn an_old_copy_ends_once_its_host_learns_of_the_claim_or_loses_its_keeper() {
    for (older, forgotten) in [(true, true), (true, false), (false, true), (false, false)] {
        // The turn before which the Keeper is lost; the last one never comes.
        for lost in 0..=3 {
            let mut old = OldHost {
                copy: Copy::Stopped,
                keeper: true,
                claimed: true,
                forgotten,
                older,
            };
            let mut stranded = false;
            for turn in 0..3 {
                old.keeper = turn < lost;
                let ended = end(terminal(5), stranded, &mut |control| {
                    Ok::<_, Infallible>(old.answer(control))
                })
                .unwrap();
                assert_ne!(old.copy, Copy::Reads, "two Hosts read the terminal");
                if let OldCopy::Left {
                    stranded: forgot, ..
                } = ended
                {
                    stranded = forgot;
                }
            }
            let kept = older && forgotten && lost == 3;
            assert_eq!(old.copy == Copy::Gone, !kept, "{older} {forgotten} {lost}");
            assert_eq!(stranded, older && forgotten && lost > 0);
        }
    }
}

#[test]
fn a_move_is_undone_only_once_the_new_host_gave_the_terminal_up() {
    let restored = Some(DiscardTarget::Terminal(terminal(6)));
    let discarded = |outcome| Ok(HandoverControl::ImportDiscarded(outcome));
    let refused = Undone::Refused {
        step: "discard",
        refused: Refused::MOVING,
    };
    for (imported, new, undone, copy) in [
        (None, None, Undone::Whole, Copy::Reads),
        (
            restored,
            Some(discarded(DiscardOutcome::Discarded)),
            Undone::Whole,
            Copy::Reads,
        ),
        (
            restored,
            Some(discarded(DiscardOutcome::Claimed)),
            Undone::Claimed(Some(terminal(6))),
            Copy::Stopped,
        ),
        (restored, Some(Err(Refused::MOVING)), refused, Copy::Stopped),
    ] {
        for keeper in [true, false] {
            let mut old = OldHost {
                copy: Copy::Stopped,
                keeper,
                claimed: false,
                forgotten: false,
                older: false,
            };
            let mut new = new.clone();
            let came = undo(terminal(5), imported, &mut |side, control| {
                Ok::<_, Infallible>(match side {
                    Side::Old => old.answer(control),
                    Side::New => new.take().expect("one request to the new Host"),
                })
            })
            .unwrap();
            assert_eq!(came, undone);
            assert_eq!(old.copy, copy);
        }
    }
}
