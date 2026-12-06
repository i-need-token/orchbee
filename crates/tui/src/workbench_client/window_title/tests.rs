use super::*;
use orchbee_workbench_protocol::WorkbenchRevision;

#[test]
fn title_handoff_republishes_on_promotion_and_suppresses_unchanged_values() {
    let listener = Subscription {
        source: None,
        state: Mutex::default(),
    };
    let snapshot = WindowTitleSnapshot {
        revision: WorkbenchRevision::new(1),
        title: None,
    };
    listener
        .state
        .lock()
        .unwrap()
        .receive(Some(snapshot.clone()));
    assert_eq!(
        listener.poll(false, Default::default()),
        Some(snapshot.clone())
    );
    listener
        .state
        .lock()
        .unwrap()
        .receive(Some(snapshot.clone()));
    assert_eq!(listener.poll(false, Default::default()), None);
    assert_eq!(listener.poll(true, Default::default()), None);
    listener
        .state
        .lock()
        .unwrap()
        .receive(Some(snapshot.clone()));
    assert_eq!(listener.poll(true, Default::default()), Some(snapshot));
}
