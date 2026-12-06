use super::*;
use crate::machine_agents::test_support::{fixture, target};

#[test]
fn agent_placements_respect_membership_and_row_capacity() {
    let mut snapshot = fixture();
    assert_eq!(placements(&snapshot).unwrap().len(), 4);
    snapshot.terminal_contexts[0].tabs.truncate(1);
    snapshot.terminal_contexts[0].tabs[0].automatic_label = true;
    assert!(
        placements(&snapshot)
            .unwrap()
            .iter()
            .all(|p| p.tab_label.is_none())
    );
    snapshot.terminal_contexts[0].tabs[0].automatic_label = false;
    snapshot.terminal_contexts[0].tabs[0].label = "Manual".into();
    assert!(
        placements(&snapshot)
            .unwrap()
            .iter()
            .all(|p| p.tab_label.as_deref() == Some("Manual"))
    );
    snapshot.terminal_contexts.clear();
    assert!(placements(&snapshot).is_err());
    let snapshot = fixture();
    let mut rows = Vec::new();
    for _ in 0..MAXIMUM_ROWS / 2 {
        collect(
            &snapshot.terminal_contexts[0].tabs[0].root,
            &target().context,
            (&target().tab, "", &WorkbenchPlacement::Local),
            &mut rows,
        )
        .unwrap();
    }
    assert_eq!(rows.len(), MAXIMUM_ROWS);
    assert!(
        collect(
            &snapshot.terminal_contexts[0].tabs[0].root,
            &target().context,
            (&target().tab, "", &WorkbenchPlacement::Local),
            &mut rows
        )
        .is_err()
    );
}
