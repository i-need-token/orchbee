//! The rule that frees the slot of a Host that ended on its own instead of failing the adoption
//! (`host-gone` or `host-unreachable`). A wrong answer either fails every restart after an empty
//! Host ended with the Worker before, or drops terminals a Keeper still keeps.
use std::num::{NonZeroU32, NonZeroU64};

use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptBindingState, AdoptHostProcess, HostCreationId, HostEpoch, HostTerminalId,
    HostTerminalIdentity, TerminalFence, TerminalId,
};
use orchbee_local_runtime::{
    HeldTerminal, Holding, HoldingState, KeeperProcess, KeeperStatus, ProgramHolding,
};

use super::held_nothing;

type TestResult<T = ()> = Result<T, Box<dyn std::error::Error>>;

const ENDED: u8 = 4;
const SERVING: u8 = 5;

fn epoch(value: u8) -> TestResult<HostEpoch> {
    Ok(HostEpoch::from_bytes([value; 16])?)
}

fn binding(terminal: u8, host: u8) -> TestResult<AdoptBinding> {
    Ok(AdoptBinding {
        terminal_id: TerminalId::from_bytes([terminal; 16])?,
        identity: HostTerminalIdentity::new(
            HostCreationId::from_bytes([terminal + 100; 16])?,
            epoch(host)?,
            HostTerminalId::from_bytes([terminal + 200; 16])?,
        ),
        state: AdoptBindingState::Started,
        fence: TerminalFence::new(NonZeroU64::MIN),
        close: None,
    })
}

fn process(pid: u32) -> AdoptHostProcess {
    AdoptHostProcess {
        process_id: NonZeroU32::new(pid).unwrap_or(NonZeroU32::MIN),
        creation_time: NonZeroU64::new(u64::from(pid) * 10).unwrap_or(NonZeroU64::MIN),
    }
}

fn owner(pid: u32) -> KeeperProcess {
    KeeperProcess {
        pid,
        created: u64::from(pid) * 10,
    }
}

fn holding(host: u8, by: u32, state: HoldingState) -> Holding {
    Holding {
        holding: [host; 16],
        owner: owner(by),
        state,
        terminal: HeldTerminal {
            creation_id: [1; 16],
            host_epoch: [host; 16],
            terminal_id: [2; 16],
        },
        program: owner(900),
        console: None,
        device: None,
        journal: false,
    }
}

fn program(by: u32, state: HoldingState) -> ProgramHolding {
    ProgramHolding {
        holding: [9; 16],
        owner: owner(by),
        state,
        process: owner(901),
        program_id: [8; 16],
    }
}

#[test]
fn a_host_that_ended_holding_nothing_frees_its_slot() -> TestResult {
    let bindings = [binding(1, SERVING)?];
    let ended = Some(epoch(ENDED)?);
    assert!(held_nothing(ended, Some(process(40)), &bindings, None));
    let keeper = KeeperStatus {
        holdings: vec![holding(SERVING, 50, HoldingState::Held)],
        programs: vec![program(50, HoldingState::Held)],
        hosts: Vec::new(),
    };
    assert!(held_nothing(
        ended,
        Some(process(40)),
        &bindings,
        Some(&keeper)
    ));
    // A recovery slot names no process: the epoch alone attributes holdings to it.
    assert!(held_nothing(ended, None, &bindings, Some(&keeper)));
    Ok(())
}

#[test]
fn a_host_a_binding_names_is_never_freed() -> TestResult {
    let bindings = [binding(1, SERVING)?, binding(2, ENDED)?];
    assert!(!held_nothing(
        Some(epoch(ENDED)?),
        Some(process(40)),
        &bindings,
        None
    ));
    // Without its epoch any binding may be its.
    assert!(!held_nothing(None, Some(process(40)), &bindings[..1], None));
    assert!(held_nothing(None, Some(process(40)), &[], None));
    Ok(())
}

#[test]
fn a_host_whose_keeper_keeps_anything_of_it_is_never_freed() -> TestResult {
    let ended = Some(epoch(ENDED)?);
    let kept = |holdings, programs| KeeperStatus {
        holdings,
        programs,
        hosts: Vec::new(),
    };
    for keeper in [
        kept(vec![holding(ENDED, 40, HoldingState::Held)], Vec::new()),
        kept(vec![holding(ENDED, 60, HoldingState::Orphaned)], Vec::new()),
        kept(vec![holding(SERVING, 40, HoldingState::Held)], Vec::new()),
        kept(Vec::new(), vec![program(40, HoldingState::Held)]),
        kept(Vec::new(), vec![program(60, HoldingState::Orphaned)]),
    ] {
        assert!(
            !held_nothing(ended, Some(process(40)), &[], Some(&keeper)),
            "{keeper:?}"
        );
    }
    let orphan = kept(
        vec![holding(SERVING, 60, HoldingState::Orphaned)],
        Vec::new(),
    );
    assert!(!held_nothing(None, None, &[], Some(&orphan)));
    Ok(())
}
