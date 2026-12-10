use super::{KeeperEvents, KeeperIdentity};

const KEEPER_LOST: u16 = 92;
const KEEPER_UNRESPONSIVE: u16 = 93;
const REPLACED: KeeperIdentity = (4100, 133_900_000_000_000_001);
const CURRENT: KeeperIdentity = (4200, 133_900_000_000_000_002);

/// A Keeper event's payload as a Host writes it.
fn naming(keeper: KeeperIdentity) -> Vec<u8> {
    let (pid, created) = keeper;
    format!(r#"{{"keeper":{{"creationTime":"{created}","pid":{pid}}}}}"#).into_bytes()
}

/// The Host reports the Keeper the Worker ended when it replaced it after the new one started, so
/// that report must not have the new Keeper replaced in turn, and so on every 30 seconds.
#[test]
fn a_late_report_about_a_replaced_keeper_leaves_the_current_one_alone() {
    let mut events = KeeperEvents::default();
    events.record(KEEPER_LOST, &naming(REPLACED)).unwrap();
    events
        .record(KEEPER_UNRESPONSIVE, &naming(REPLACED))
        .unwrap();
    assert!(!events.lost(CURRENT));
    assert!(!events.unresponsive(CURRENT));
    assert!(events.lost(REPLACED));

    events.record(KEEPER_LOST, &naming(CURRENT)).unwrap();
    assert!(events.lost(CURRENT));
    assert!(!events.unresponsive(CURRENT));
}
