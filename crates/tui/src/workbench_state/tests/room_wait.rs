//! The panes the Server had no room to show live: the focused Area's panes take the room first,
//! and a pane that waits for room tries again once room may have freed.

use super::super::room_wait::RoomRetry;
use super::super::test_support::{
    context_id, geometry, panel_id, ready_with_cache, starting_at, tab, tab_id, terminal_id,
    two_docked_areas, worker_id,
};
use super::super::{CompanionLeaves, OperationDeadlines, PaneFault, PaneRef, WorkbenchClientState};
use crate::client_context::ClientContextLocation;
use crate::workbench_projection::project_native_context_tabs;
use orchbee_client_exchange::time::Instant;
use orchbee_client_server_protocol::Geometry;
use orchbee_workbench_protocol::{
    PanelNode, PanelOrientation, PanelSlot, PresentationBinding, Snapshot, WorkbenchPanelId,
    WorkbenchPanelSlotId, WorkbenchSplitId, WorkbenchSplitRatio,
};
use std::time::Duration;

/// Shows `node`'s terminal `terminal` on the machine every terminal of [`one_machine`] runs on.
fn bind(node: &mut PanelNode, terminal: u128) {
    let PanelNode::Panel(panel) = node else {
        unreachable!()
    };
    panel
        .sole_terminal_mut()
        .unwrap()
        .primary_presentation
        .binding = Some(PresentationBinding {
        terminal_id: terminal_id(terminal),
        worker_id: worker_id(1_003),
    });
}

/// [`two_docked_areas`] with every terminal on one machine: the focused Area shows its first Tab
/// split between its focus, Panel 1001, and Panel 1041, and the Area beside, context 30, shows
/// one Tab of Panels 1021 and 1031.
fn one_machine() -> Snapshot {
    let mut session = two_docked_areas();
    let mut second = tab(4).root;
    bind(&mut second, 1_044);
    let first = &mut session.terminal_contexts[0].tabs[0].root;
    let slots = [(first.clone(), 7_101), (second, 7_102)].map(|(node, seed)| PanelSlot {
        node,
        slot_id: WorkbenchPanelSlotId::parse(&super::super::test_support::id(seed)).unwrap(),
    });
    *first = PanelNode::Split {
        ratio: WorkbenchSplitRatio::HALF,
        children: Box::new(slots),
        orientation: PanelOrientation::Horizontal,
        split_id: WorkbenchSplitId::parse(&super::super::test_support::id(7_103)).unwrap(),
    };
    let PanelNode::Split { children, .. } = &mut session.terminal_contexts[1].tabs[0].root else {
        unreachable!()
    };
    bind(&mut children[0].node, 1_024);
    bind(&mut children[1].node, 1_034);
    session
}

fn location(session: &Snapshot, context: u128) -> ClientContextLocation {
    ClientContextLocation::Workspace {
        workspace_id: session.navigation.workspaces[0].workspace_id.clone(),
        terminal_context_id: context_id(context),
    }
}

fn leaves(panels: &[u128]) -> Vec<(WorkbenchPanelId, usize, Geometry)> {
    panels
        .iter()
        .enumerate()
        .map(|(index, panel)| (panel_id(*panel), index, geometry(40)))
        .collect()
}

/// The Area beside, as the window draws it.
fn beside(session: &Snapshot) -> [CompanionLeaves; 1] {
    [CompanionLeaves {
        location: location(session, 30),
        tab: tab_id(1_020),
        leaves: leaves(&[1_021, 1_031]),
    }]
}

fn named(state: &mut WorkbenchClientState, now: Instant) -> Option<Vec<PaneRef>> {
    let reconcile = state.companion_reconcile(now)?;
    let named: Vec<PaneRef> = reconcile
        .targets
        .iter()
        .map(|target| target.pane_ref().clone())
        .collect();
    state.note_companions_admitted(named.clone());
    Some(named)
}

/// A pane of the focused Area the Server had no room for takes the viewer of the last pane of
/// the Area beside on its machine; that one says why it shows nothing, and attaches again once the
/// focused Area no longer claims the room. Every waiting pane tries again once a viewer of this
/// window left.
#[test]
fn the_focused_area_takes_the_room_of_the_area_beside() {
    let session = one_machine();
    let (focused, beside_location) = (location(&session, 2), location(&session, 30));
    let mut state = ready_with_cache(project_native_context_tabs(&session, &focused).unwrap());
    let now = Instant::now();
    state.sync_companions(&beside(&session), 1, now);
    let companions = named(&mut state, now).unwrap();
    assert_eq!(companions.len(), 2);
    for companion in &companions {
        state.settle_companion_attached(companion);
    }

    // The focused Tab's second Panel attaches meanwhile: the Area beside keeps its viewers.
    state.sync_pane_set(&leaves(&[1_001, 1_041]), now);
    let (_, targets, _) = state.reconcile_targets(now).unwrap();
    let sibling = targets
        .iter()
        .map(|target| target.pane_ref().clone())
        .find(|pane| pane.pane().panel() == &panel_id(1_041))
        .unwrap();
    assert_eq!(named(&mut state, now), None);

    // The Server has no room for it: the Area beside lets its last pane's viewer go.
    assert!(state.settle_pane_fault(&sibling, PaneFault::NoRoom));
    assert!(state.pane_waits_for_room(&panel_id(1_041)));
    assert_eq!(named(&mut state, now), Some(companions[..1].to_vec()));
    state.settle_companion_detached(&companions[1]);
    assert!(state.companion_waits_for_room(&beside_location, &tab_id(1_020), &panel_id(1_031)));

    // That viewer leaving lets the waiting pane try again at once; the pane beside waits behind it.
    assert_eq!(
        state.probe_room(now).unwrap(),
        RoomRetry {
            panes: true,
            focus: false
        }
    );
    let (_, targets, _) = state.reconcile_targets(now).unwrap();
    assert!(targets.iter().any(|target| target.pane_ref() == &sibling));
    assert_eq!(named(&mut state, now), None);
    assert!(state.companion_waits_for_room(&beside_location, &tab_id(1_020), &panel_id(1_031)));

    // It attaches; then the pane beside attaches again, and the reason goes with its wait.
    assert!(state.settle_attached_event(&sibling).is_some());
    assert!(!state.pane_waits_for_room(&panel_id(1_041)));
    assert_eq!(named(&mut state, now), Some(companions.clone()));
    state.settle_companion_attached(&companions[1]);
    assert!(!state.companion_waits_for_room(&beside_location, &tab_id(1_020), &panel_id(1_031)));
}

/// A focus the Server had no room for waits parked, shown as not live, with the panes beside on
/// its machine waiting behind it; once the probe is due it tries again through the same-Tab
/// switch a reselection takes.
#[test]
fn a_focus_without_room_tries_again_through_a_switch_once_the_probe_is_due() {
    let session = one_machine();
    let (focused, beside_location) = (location(&session, 2), location(&session, 30));
    let mut state = starting_at(
        project_native_context_tabs(&session, &focused).unwrap(),
        None,
    );
    let focus = state.focus_pane_ref().unwrap();
    let provenance = state.focus_record().unwrap().provenance().clone();
    assert!(
        state
            .settle_unattached_setup(&focus, 0, &provenance)
            .is_some()
    );
    state.note_focus_without_room(&focus);
    assert!(state.pane_waits_for_room(&panel_id(1_001)));

    let now = Instant::now();
    state.sync_companions(&beside(&session), 1, now);
    assert_eq!(named(&mut state, now), None);
    assert!(state.companion_waits_for_room(&beside_location, &tab_id(1_020), &panel_id(1_021)));

    assert_eq!(state.probe_room(now).unwrap(), RoomRetry::default());
    let due = now + Duration::from_secs(1);
    assert_eq!(
        state.probe_room(due).unwrap(),
        RoomRetry {
            panes: false,
            focus: true
        }
    );
    let target = state
        .target_for_room_reattach(2, OperationDeadlines::from_sample(due).unwrap())
        .unwrap();
    assert_eq!(target.selected().key().panel(), &panel_id(1_001));
}
