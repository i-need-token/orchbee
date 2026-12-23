//! The rule for a Host slot the Session record shows gone when a Session generation adopts its
//! Hosts. A wrong answer either fails every restart after an empty Host ended with the Worker
//! before (`host-gone`, `host-unreachable`), or frees a slot whose terminals a Keeper still keeps.
use std::num::{NonZeroU32, NonZeroU64};

use orchbee_capability_node_protocol::{AdoptHostKind, AdoptHostProcess, AdoptHostSlot, HostEpoch};
use orchbee_local_runtime::{HostPresence, HostSlot, HostSlotPresence};

use super::{Found, GoneHost, KeeperSeen, found, gone_host, served_one};

type TestResult = Result<(), Box<dyn std::error::Error>>;

#[test]
fn a_gone_host_no_binding_names_is_freed_unless_a_windows_keeper_may_keep_its_programs()
-> TestResult {
    let others = [
        HostEpoch::from_bytes([4; 16])?,
        HostEpoch::from_bytes([5; 16])?,
    ];
    let hosts = slots([(HostPresence::Gone, Some(3)), (HostPresence::Gone, Some(4))]);
    let bound = served_one(&hosts[0], &hosts, &others);
    assert!(!bound);
    assert_eq!(gone_host(bound, false), GoneHost::Free);
    let with_keeper = if cfg!(windows) {
        GoneHost::Recover
    } else {
        GoneHost::Free
    };
    assert_eq!(gone_host(bound, true), with_keeper);
    Ok(())
}

#[test]
fn a_gone_host_a_binding_names_is_never_freed() -> TestResult {
    let bindings = [
        HostEpoch::from_bytes([4; 16])?,
        HostEpoch::from_bytes([3; 16])?,
    ];
    let hosts = slots([(HostPresence::Gone, Some(3)), (HostPresence::Gone, None)]);
    let bound = served_one(&hosts[0], &hosts, &bindings);
    assert!(bound);
    assert_eq!(gone_host(bound, false), GoneHost::Lost);
    assert_eq!(gone_host(bound, true), GoneHost::Recover);
    // A Host whose epoch was never recorded may own any binding of an epoch no other Host served.
    assert!(served_one(&hosts[1], &hosts, &bindings));
    assert!(!served_one(&hosts[1], &hosts, &bindings[1..]));
    Ok(())
}

fn process(pid: u32) -> AdoptHostProcess {
    AdoptHostProcess {
        process_id: NonZeroU32::new(pid).unwrap(),
        creation_time: NonZeroU64::MIN,
    }
}

/// The first two slots of a Session record, each as `(what it shows, the epoch it recorded)`.
fn slots(shown: [(HostPresence, Option<u8>); 2]) -> Vec<HostSlotPresence> {
    HostSlot::ALL
        .into_iter()
        .zip(shown)
        .map(|(slot, (presence, epoch))| HostSlotPresence {
            slot,
            presence,
            epoch: epoch.map(|epoch| [epoch; 16]),
        })
        .collect()
}

/// One Host's end must cost no other Host its terminals, and its own programs are recovered wherever
/// a Keeper may still hold them, also when the Worker before this one was already starting the
/// Host that would have taken them.
#[test]
fn each_host_is_adopted_or_recovered_whatever_became_of_the_others() {
    let epoch = |epoch: u8| HostEpoch::from_bytes([epoch; 16]).unwrap();
    let running = |slot| AdoptHostSlot {
        slot,
        kind: AdoptHostKind::Host {
            process: Some(process(20)),
        },
        epoch: Some(epoch(2)),
    };
    let recovery = |slot| AdoptHostSlot {
        slot,
        kind: AdoptHostKind::Recovery,
        epoch: Some(epoch(1)),
    };
    let bound = [epoch(1), epoch(2)];
    let live = HostPresence::Running(Some((20, 1)));
    let keeper = KeeperSeen::Running(process(30));

    let gone = slots([(HostPresence::Gone, Some(1)), (live, Some(2))]);
    assert_eq!(
        found(&gone, &bound, keeper),
        Some(Found {
            slots: vec![recovery(0), running(1)],
            keeper: Some(process(30)),
            ended: Vec::new(),
            lost: false,
        })
    );
    assert_eq!(
        found(&gone, &bound, KeeperSeen::None),
        Some(Found {
            slots: vec![running(1)],
            keeper: None,
            ended: vec![HostSlot::FIRST],
            lost: true,
        })
    );
    assert_eq!(found(&gone, &bound, KeeperSeen::Unknown), None);

    for unnamed in [HostPresence::Spawning, HostPresence::NotStarted] {
        assert_eq!(
            found(&slots([(unnamed, None), (live, Some(2))]), &bound, keeper),
            Some(Found {
                slots: vec![recovery(0), running(1)],
                keeper: Some(process(30)),
                ended: Vec::new(),
                lost: false,
            })
        );
    }
}
