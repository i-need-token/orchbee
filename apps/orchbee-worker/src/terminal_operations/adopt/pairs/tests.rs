//! Which copy a terminal that moves left in more than one Host is bound to. A wrong answer binds a
//! person's terminal to a copy nothing reads, or has two Hosts read one terminal.

use std::num::NonZeroU64;

use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptBindingState, HostCreationId, HostEpoch, HostTerminalId,
    HostTerminalIdentity, TerminalFence, TerminalId as ProductTerminalId,
};
use orchbee_terminal_protocol::{
    HandoverControl, HandoverState, ResumeOutcome, TerminalId, TerminalResumed,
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

/// Pairs what the old and the new Host list, where the old one answers a resume with `resume` and
/// its drops with `drops` in turn.
fn paired(
    old: InventoryTerminal,
    new: Option<InventoryTerminal>,
    bindings: &[AdoptBinding],
    resume: &Answer,
    drops: &[Answer],
) -> Result<Paired, Failed> {
    let mut drops = drops.iter().cloned();
    let new = new.map_or_else(Vec::new, |new| vec![new]);
    settle(&[&[old], &new], bindings, &mut |index, control| {
        assert_eq!(index, 0, "only the old Host is asked: {control:?}");
        Ok(match control {
            HandoverControl::ResumeTerminal(_) => resume.clone(),
            HandoverControl::DropTerminal(_) => drops.next().expect("a drop too many"),
            other => panic!("the old Host was asked {other:?}"),
        })
    })
}

/// Production: a terminal that ended right after its move was bound, at the next adoption, to the
/// copy its old Host had stopped, which nothing reads.
#[test]
fn a_stopped_copy_owns_its_terminal_only_while_no_host_claimed_it() {
    let old = copy(OLD, Some(HandoverState::Quiesced));
    let moved = Some(Standing::Moved { settled: false });
    for (resume, owns, left) in [
        (resumed(ResumeOutcome::Resumed), true, None),
        (
            Err(Refused::Failed("unanswered")),
            true,
            Some(Standing::Stopped { imported: None }),
        ),
        (resumed(ResumeOutcome::ClaimedElsewhere), false, moved),
        (Err(Refused::Failed("unknown-holding")), false, moved),
    ] {
        for bindings in [vec![binding(old)], Vec::new()] {
            let paired = paired(old, None, &bindings, &resume, &[])
                .map_err(|_| ())
                .unwrap();
            assert_eq!(paired.bindings, bindings);
            assert!(paired.moved.is_empty());
            assert!(paired.ended.is_empty());
            // The import finds a binding's copy only while the inventory lists it.
            assert_eq!(paired.left().next().is_none(), owns, "{resume:?}");
            assert_eq!(paired.left.first().map(|(_, left)| left.standing), left);
        }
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
            let paired = paired(old, Some(new), &bindings, &resume, &drops)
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
        &resumed(ResumeOutcome::Resumed),
        &[moving()],
    );
    assert!(both_read.is_err(), "two Hosts read one terminal");
}
