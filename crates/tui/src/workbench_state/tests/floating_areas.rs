//! Floating Areas as this window shows them: one shown in place of the layout names its own Tabs
//! and Panel, `Ctrl+b F` walks the first Area and each floating Area, every floating Area not
//! shown is a picture-in-picture, and a Workspace shows again on the Area this window focused
//! there.
use super::*;
use crate::workbench_projection::{ClientContextLocation, project_native_context_tabs};
use orchbee_workbench_protocol::{AreaNode, FloatingArea, WorkbenchWorkspaceId, WorkspaceLayout};

/// The fixture Workspace's first Area of Tabs, and the two Areas it floats, oldest first.
const DOCKED: u128 = 2;
const FLOATING: [u128; 2] = [20, 30];

/// Floats a new Area of Tabs `context` holding `tab` in the fixture's one Workspace, after the
/// floating Areas it already has.
pub(super) fn float_area(snapshot: &mut Snapshot, context: WorkbenchTerminalContextId, tab: Tab) {
    snapshot.terminal_contexts.push(TerminalContext {
        groups: Vec::new(),
        tabs: vec![tab],
        terminal_context_id: context.clone(),
    });
    let workspace = &mut snapshot.navigation.workspaces[0];
    let first = workspace.terminal_context_id.clone();
    workspace
        .layout
        .get_or_insert_with(|| WorkspaceLayout {
            floating: Vec::new(),
            root: AreaNode::Tabs {
                terminal_context_id: first,
            },
        })
        .floating
        .push(FloatingArea::Tabs {
            terminal_context_id: context,
            raised: false,
        });
}

/// One Workspace whose first Area of Tabs holds `docked` Tabs and which floats two Areas of one
/// Tab each, named `logs` and `build`.
fn floating_snapshot(docked: usize) -> Snapshot {
    let mut snapshot = snapshot(docked, 1, None);
    for (index, (context, name)) in FLOATING.into_iter().zip(["logs", "build"]).enumerate() {
        let mut floating = tab(10 + index);
        floating.label = name.into();
        float_area(&mut snapshot, context_id(context), floating);
    }
    snapshot
}

fn location(context: u128) -> ClientContextLocation {
    ClientContextLocation::Workspace {
        workspace_id: WorkbenchWorkspaceId::parse(&id(DOCKED)).unwrap(),
        terminal_context_id: context_id(context),
    }
}

/// This window over `snapshot`, showing the Area of Tabs `context`.
fn showing(snapshot: &Snapshot, context: u128) -> WorkbenchClientState {
    let cache = project_native_context_tabs(snapshot, &location(context)).unwrap();
    if cache.tabs().is_empty() {
        WorkbenchClientState::bootstrap(cache, 1, geometry(80))
            .unwrap()
            .0
    } else {
        ready_with_cache(cache)
    }
}

#[test]
fn a_floating_area_shown_names_its_own_tabs_and_panel() {
    let state = showing(&floating_snapshot(1), FLOATING[0]);
    assert!(state.cache().shows_floating_area());
    assert_eq!(
        state.cache().terminal_context_id(),
        Some(&context_id(FLOATING[0])),
        "the view record names the floating Area's Terminal Context"
    );
    assert_eq!(state.tab(0).unwrap().tab_id(), &tab(10).tab_id);
    assert_eq!(state.focus_panel_id(), Some(&panel_id(1_101)));
}

#[test]
fn next_area_walks_each_floating_area_and_back_to_the_layout() {
    let snapshot = floating_snapshot(1);
    assert_eq!(
        showing(&snapshot, DOCKED).next_area_location(),
        Some(location(FLOATING[0])),
        "the layout leads to the oldest floating Area"
    );
    assert_eq!(
        showing(&snapshot, FLOATING[0]).next_area_location(),
        Some(location(FLOATING[1]))
    );
    assert_eq!(
        showing(&snapshot, FLOATING[1]).next_area_location(),
        Some(location(DOCKED)),
        "the newest leads back to the layout"
    );
    assert_eq!(
        showing(&floating_snapshot(0), DOCKED).next_area_location(),
        Some(location(FLOATING[0])),
        "with no Tab in the first Area, a picture-in-picture is still a key away"
    );
    assert_eq!(
        ready(1).next_area_location(),
        None,
        "a Workspace without floating Areas has no other Area"
    );
}

#[test]
fn every_floating_area_not_shown_is_a_picture_in_picture() {
    let snapshot = floating_snapshot(1);
    let names = |state: &WorkbenchClientState| {
        state
            .pictures_in_picture()
            .into_iter()
            .map(|picture| (picture.terminal_context_id, picture.name, picture.contents))
            .collect::<Vec<_>>()
    };
    assert_eq!(
        names(&showing(&snapshot, DOCKED)),
        [
            (context_id(FLOATING[0]), "logs".to_owned(), 1),
            (context_id(FLOATING[1]), "build".to_owned(), 1),
        ]
    );
    let shown = showing(&snapshot, FLOATING[0]);
    assert_eq!(
        names(&shown),
        [(context_id(FLOATING[1]), "build".to_owned(), 1)],
        "the floating Area shown in place of the layout is no picture"
    );
    assert_eq!(
        shown.docked_area().map(|area| area.name),
        Some("1".to_owned()),
        "a merge names the Tab the first Area shows"
    );
}

#[test]
fn a_workspace_shows_again_on_the_floating_area_this_window_focused_there() {
    let mut snapshot = super::context_selection::contexts(1, 1);
    float_area(&mut snapshot, context_id(FLOATING[0]), tab(20));
    let mut state = showing(&snapshot, FLOATING[0]);
    state.observe_floating_windows();
    let deadlines = || OperationDeadlines::from_sample(Instant::now()).unwrap();
    assert!(state.start_context_selection(1, true, deadlines()));
    super::context_selection::finish_selection(&mut state, snapshot.clone(), 1);
    assert_eq!(state.cache().terminal_context_id(), Some(&context_id(72)));
    assert!(state.start_context_selection(2, false, deadlines()));
    super::context_selection::finish_selection(&mut state, snapshot.clone(), 2);
    assert_eq!(
        state.cache().location(),
        &location(FLOATING[0]),
        "the floating Area this window left the Workspace on shows again"
    );
    assert!(state.start_context_selection(3, true, deadlines()));
    super::context_selection::finish_selection(&mut state, snapshot.clone(), 3);
    // Another window closes the floating Area before this one hears of it.
    snapshot.revision = WorkbenchRevision::new(2);
    snapshot.navigation.workspaces[0]
        .layout
        .as_mut()
        .unwrap()
        .floating
        .clear();
    snapshot
        .terminal_contexts
        .retain(|context| context.terminal_context_id != context_id(FLOATING[0]));
    assert!(state.start_context_selection(4, false, deadlines()));
    super::context_selection::finish_selection(&mut state, snapshot, 4);
    assert_eq!(
        state.cache().location(),
        &location(DOCKED),
        "once that Area no longer floats, the Workspace shows its first Area"
    );
}
