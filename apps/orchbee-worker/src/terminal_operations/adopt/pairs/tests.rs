//! Which copy a terminal that moves left in more than one Host is bound to. A wrong answer binds a
//! person's terminal to a copy nothing reads, or has two Hosts read one terminal.

use std::num::{NonZeroU32, NonZeroU64};

use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptBindingState, HostCreationId, HostEpoch, HostTerminalId,
    HostTerminalIdentity, TerminalFence, TerminalId as ProductTerminalId,
};
use orchbee_terminal_protocol::{
    DiscardOutcome, HandoverControl, HandoverProcess, HandoverState, ResumeOutcome, TerminalId,
    TerminalResumed,
};

use super::{Paired, settle};
use crate::{
    host_adoption::Failed, host_connection::Standing, session_keeper::Refused,
    terminal_authorization::InventoryTerminal, terminal_operations::old_copies::Answer,
};

const OLD: u8 = 1;
const NEW: u8 = 2;

/// The copy of the terminal in the Host `host`, whose terminal there is `host` too.
fn copy(host: u8, handover: Option<HandoverState>) -> InventoryTerminal {
    InventoryTerminal {
        identity: HostTerminalIdentity::new(
            HostCreationId::from_bytes([9; 16]).unwrap(),
            HostEpoch::from_bytes([host; 16]).unwrap(),
            HostTerminalId::from_bytes([host; 16]).unwrap(),
        ),
        started: true,
        handover,
    }
}

fn binding(to: InventoryTerminal) -> AdoptBinding {
    AdoptBinding {
        terminal_id: ProductTerminalId::from_bytes([7; 16]).unwrap(),
        identity: to.identity,
        state: AdoptBindingState::Started,
        fence: TerminalFence::new(NonZeroU64::MIN),
        close: None,
    }
}

fn dropped() -> Answer {
    Ok(HandoverControl::TerminalDropped(old_terminal()))
}

fn resumed(outcome: ResumeOutcome) -> Answer {
    Ok(HandoverControl::TerminalResumed(TerminalResumed {
        terminal_id: old_terminal(),
        outcome,
    }))
}

fn old_terminal() -> TerminalId {
    TerminalId::from_bytes([OLD; 16]).unwrap()
}

fn keeper() -> HandoverProcess {
    HandoverProcess {
        pid: NonZeroU32::MIN,
        creation_time: 1,
    }
}

/// Pairs what the old and the new Host list, where the old one answers a resume with `resume` until
/// it is told to detach the Keeper and its drops with `drops` in turn, and the new one discards
/// what it imported.
fn paired(
    old: InventoryTerminal,
    new: Option<InventoryTerminal>,
    bindings: &[AdoptBinding],
    keeper: Option<HandoverProcess>,
    resume: &Answer,
    drops: &[Answer],
) -> Result<Paired, Failed> {
    let mut drops = drops.iter().cloned();
    let mut attached = true;
    let new = new.map_or_else(Vec::new, |new| vec![new]);
    settle(&[&[old], &new], bindings, keeper, &mut |index, control| {
        Ok(match (index, control) {
            (0, HandoverControl::ResumeTerminal(_)) if attached => resume.clone(),
            (0, HandoverControl::ResumeTerminal(_)) => resumed(ResumeOutcome::Resumed),
            (0, HandoverControl::DropTerminal(_)) => drops.next().expect("a drop too many"),
            (0, HandoverControl::DetachKeeper(_)) => {
                attached = false;
                Ok(HandoverControl::KeeperDetached)
            }
            (1, HandoverControl::DiscardImport(_)) => {
                Ok(HandoverControl::ImportDiscarded(DiscardOutcome::Discarded))
            }
            other => panic!("a Host was asked {other:?}"),
        })
    })
}

/// Production: a terminal that ended right after its move was bound, at the next adoption, to the
/// copy its old Host had stopped, which nothing reads. A Keeper that applied a claim seconds late
/// leaves such a copy of a terminal that still runs.
#[test]
fn a_bound_terminal_no_host_runs_is_read_again_by_its_old_host() {
    let stopped = Some(Standing::Stopped { imported: None });
    let claimed = resumed(ResumeOutcome::ClaimedElsewhere);
    for state in [HandoverState::Quiesced, HandoverState::Moved] {
        let old = copy(OLD, Some(state));
        for new in [None, Some(copy(NEW, Some(HandoverState::Restored)))] {
            for bound in std::iter::once(old).chain(new) {
                for (resume, keeper, left, detached) in [
                    (resumed(ResumeOutcome::Resumed), Some(keeper()), None, false),
                    (
                        Err(Refused::Failed("unanswered")),
                        Some(keeper()),
                        stopped,
                        false,
                    ),
                    (claimed.clone(), Some(keeper()), None, true),
                    (claimed.clone(), None, stopped, false),
                ] {
                    let paired = paired(old, new, &[binding(bound)], keeper, &resume, &[])
                        .map_err(|_| ())
                        .unwrap();
                    assert_eq!(paired.bindings, [binding(old)]);
                    assert_eq!(paired.moved.len(), usize::from(bound != old));
                    assert_eq!(paired.ended.len(), usize::from(new.is_some()));
                    // The import finds a binding's copy only while the inventory lists it.
                    assert!(paired.left().next().is_none());
                    assert_eq!(paired.left.first().map(|(_, left)| left.standing), left);
                    assert_eq!(!paired.detached.is_empty(), detached);
                }
            }
        }
    }
}

/// A copy that nobody can reach goes, and so does one whose terminal ended in the Host that claimed
/// it, which released it at the Keeper.
#[test]
fn a_claimed_terminal_without_a_binding_or_that_ended_leaves_only_its_old_copy() {
    let old = copy(OLD, Some(HandoverState::Quiesced));
    for (bindings, resume) in [
        (Vec::new(), resumed(ResumeOutcome::ClaimedElsewhere)),
        (Vec::new(), Err(Refused::Failed("unknown-holding"))),
        (vec![binding(old)], Err(Refused::Failed("unknown-holding"))),
    ] {
        let paired = paired(old, None, &bindings, Some(keeper()), &resume, &[])
            .map_err(|_| ())
            .unwrap();
        assert_eq!(paired.left().next(), Some(old.identity));
        assert!(paired.detached.is_empty());
    }
}

/// Production: the copy an old Host could not drop, since the Keeper had forgotten the claim, stayed
/// there for good and kept every other terminal of that Host from moving.
#[test]
fn beside_the_running_copy_the_old_one_ends_or_is_left_to_the_turns() {
    let new = copy(NEW, None);
    let moving = || Err(Refused::MOVING);
    let forgotten = Err(Refused::Failed("unknown-holding"));
    let claimed = || resumed(ResumeOutcome::ClaimedElsewhere);
    for (state, resume, drops, left) in [
        (HandoverState::Moved, claimed(), vec![dropped()], None),
        (
            HandoverState::Moved,
            claimed(),
            vec![Err(Refused::Failed("invalid-phase"))],
            Some(Standing::Moved { settled: false }),
        ),
        (
            HandoverState::Quiesced,
            claimed(),
            vec![moving(), dropped()],
            None,
        ),
        (
            HandoverState::Quiesced,
            forgotten,
            vec![moving()],
            Some(Standing::Stranded),
        ),
    ] {
        let old = copy(OLD, Some(state));
        for bindings in [vec![binding(old)], vec![binding(new)], Vec::new()] {
            let paired = paired(old, Some(new), &bindings, Some(keeper()), &resume, &drops)
                .map_err(|_| ())
                .unwrap();
            assert!(
                paired
                    .bindings
                    .iter()
                    .all(|binding| binding.identity == new.identity)
            );
            assert_eq!(
                paired.moved.len(),
                usize::from(bindings.first() == Some(&binding(old)))
            );
            assert_eq!(paired.ended.contains(&old.identity), left.is_none());
            assert_eq!(paired.left.first().map(|(_, left)| left.standing), left);
        }
    }
    let both_read = paired(
        copy(OLD, Some(HandoverState::Quiesced)),
        Some(new),
        &[],
        Some(keeper()),
        &resumed(ResumeOutcome::Resumed),
        &[moving()],
    );
    assert!(both_read.is_err(), "two Hosts read one terminal");
}
