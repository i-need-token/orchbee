//! A reconnect to the same Session after its Server started again: the window starts on the
//! floating Area and the Tab it showed, the focused Panel shows again the file it showed, the first
//! Area beneath keeps the Tab it showed there, and the Areas it does not focus keep what they last
//! drew, each pane over the terminal its Panel runs in the restarted Session.
use super::super::*;
use crate::read_only_view::target::ReadOnlyTarget;
use crate::startup_preference::{Position, resolve};
use crate::workbench_projection::{
    ClientContextLocation, ClientMemberTarget, project_native_context_tabs,
};
use crate::workbench_state::test_support::{
    context_id, id, panel_id, presentation_id, ready_at, session_id, snapshot, tab, tab_id,
    terminal_id, worker_id,
};
use orchbee_workbench_protocol::{
    AreaNode, FloatingArea, PanelNode, Snapshot, TerminalContext, WorkbenchWorkspaceId,
    WorkspaceLayout,
};

/// The Workspace's first Area of Tabs, and the one Area it floats.
const DOCKED: u128 = 2;
const FLOATING: u128 = 20;

/// A first Area of two Tabs and a floating Area of a third; once `restarted`, the Session has a
/// new identity and its terminals run anew.
fn session(restarted: bool) -> Snapshot {
    let mut session = snapshot(2, 1, None);
    session.terminal_contexts.push(TerminalContext {
        groups: Vec::new(),
        tabs: vec![tab(2)],
        terminal_context_id: context_id(FLOATING),
    });
    session.navigation.workspaces[0].layout = Some(WorkspaceLayout {
        floating: vec![FloatingArea::Tabs {
            terminal_context_id: context_id(FLOATING),
        }],
        root: AreaNode::Tabs {
            terminal_context_id: context_id(DOCKED),
        },
    });
    if restarted {
        session.session_id = session_id(9);
        let tabs = session
            .terminal_contexts
            .iter_mut()
            .flat_map(|context| &mut context.tabs);
        for (index, tab) in tabs.enumerate() {
            let PanelNode::Panel(panel) = &mut tab.root else {
                unreachable!()
            };
            let binding = panel
                .sole_terminal_mut()
                .and_then(|terminal| terminal.primary_presentation.binding.as_mut())
                .unwrap();
            let seed = 9_000 + u128::try_from(index).unwrap() * 10;
            binding.worker_id = worker_id(seed + 3);
            binding.terminal_id = terminal_id(seed + 4);
        }
    }
    session
}

fn location(area: u128) -> ClientContextLocation {
    ClientContextLocation::Workspace {
        workspace_id: WorkbenchWorkspaceId::parse(&id(DOCKED)).unwrap(),
        terminal_context_id: context_id(area),
    }
}

/// A window over `session` showing the Area `area`, at `member` there when one is given.
fn showing(
    session: &Snapshot,
    area: u128,
    member: Option<&ClientMemberTarget>,
) -> WorkbenchClientUi {
    let (mut ui, _, _, _) = super::ready::ready_ui();
    let cache = project_native_context_tabs(session, &location(area)).unwrap();
    ui.state = Some(ready_at(cache, member));
    ui
}

/// The one Panel of the fixture Tab at `index`, at its main terminal.
fn member(index: u128) -> ClientMemberTarget {
    let seed = 1_000 + index * 10;
    ClientMemberTarget {
        tab: tab_id(seed),
        panel: panel_id(seed + 1),
        presentation: presentation_id(seed + 2),
    }
}

/// The terminal the fixture Tab at `index` runs, as a read-only view reads it.
fn terminal(index: u128, restarted: bool) -> ReadOnlyTarget {
    let (session, seed) = if restarted { (9, 9_000) } else { (1, 1_000) };
    let seed = seed + index * 10;
    ReadOnlyTarget {
        session: session_id(session),
        worker: worker_id(seed + 3),
        terminal: terminal_id(seed + 4),
    }
}

#[test]
fn a_reconnect_starts_on_the_floating_area_this_window_showed() {
    let mut old = showing(&session(false), FLOATING, None);
    old.retire(CarrierFailure::Transport);
    let (target, _) = old.view().rejoin_position().unwrap();
    let start = |session: &Snapshot| {
        let position = Position {
            location: target.location.clone(),
            member: None,
        };
        resolve(session, &position).unwrap().0.location().clone()
    };
    let mut restarted = session(true);
    assert_eq!(start(&restarted), location(FLOATING));
    restarted.navigation.workspaces[0]
        .layout
        .as_mut()
        .unwrap()
        .floating
        .clear();
    restarted.terminal_contexts.pop();
    assert_eq!(
        start(&restarted),
        location(DOCKED),
        "one that stopped floating meanwhile leaves its Workspace's first Area to show"
    );
}

#[test]
fn a_reconnect_starts_on_the_tab_this_window_showed_while_it_remains() {
    let mut old = showing(&session(false), DOCKED, Some(&member(1)));
    old.retire(CarrierFailure::Transport);
    let (target, shown) = old.view().rejoin_position().unwrap();
    let start = |session: &Snapshot| {
        let position = Position {
            location: target.location.clone(),
            member: shown.clone(),
        };
        let (cache, member, _) = resolve(session, &position).unwrap();
        (cache.location().clone(), member)
    };
    let mut restarted = session(true);
    assert_eq!(start(&restarted), (location(DOCKED), Some(member(1))));
    restarted.terminal_contexts[0].tabs.pop();
    assert_eq!(
        start(&restarted),
        (location(DOCKED), Some(member(0))),
        "a Tab closed meanwhile leaves the first Tab to show"
    );
}

#[test]
fn a_reconnect_keeps_the_tab_the_first_area_showed_beneath_the_floating_one() {
    let beneath = |restarted: &Snapshot| {
        let mut old = showing(&session(false), FLOATING, None);
        // What leaving the first Area at its second Tab for the floating one remembered.
        let left = member(1);
        old.state
            .as_mut()
            .unwrap()
            .prefer_panel(&location(DOCKED), &left.tab, &left.panel);
        old.retire(CarrierFailure::Transport);
        let mut fresh = showing(restarted, FLOATING, None);
        fresh.inherit_retained_frame_bank(old.retained_frame_bank());
        let docked = fresh.state.as_ref().unwrap().docked_area().unwrap();
        (docked.tab_id, docked.terminal)
    };
    let mut restarted = session(true);
    assert_eq!(
        beneath(&restarted),
        (member(1).tab, Some(terminal(1, true)))
    );
    restarted.terminal_contexts[0].tabs.pop();
    assert_eq!(
        beneath(&restarted),
        (member(0).tab, Some(terminal(0, true))),
        "a Tab closed meanwhile leaves the first Tab to show"
    );
}

/// `session` with a file as a second content of the first Tab's Panel.
fn with_file(mut session: Snapshot, file: &str) -> Snapshot {
    let PanelNode::Panel(panel) = &mut session.terminal_contexts[0].tabs[0].root else {
        unreachable!()
    };
    panel.contents.push(
        serde_json::from_value(serde_json::json!({
            "kind": "file",
            "contentId": file,
            "editor": "{\"kind\":\"text\"}",
            "label": "notes.md",
            "machine": "local",
        }))
        .unwrap(),
    );
    session
}

#[test]
fn a_reconnect_shows_again_the_file_the_focused_panel_showed() {
    let file = id(0x0a);
    let mut old = showing(&with_file(session(false), &file), DOCKED, Some(&member(0)));
    let state = old.state.as_mut().unwrap();
    let deadlines = crate::workbench_state::OperationDeadlines::from_sample(
        orchbee_client_exchange::time::Instant::now(),
    )
    .unwrap();
    let target = state
        .target_for_file(0, &member(0).panel, &file, 1_000, deadlines)
        .unwrap();
    assert!(state.begin_file_switch(target, &file));
    old.retire(CarrierFailure::Transport);
    // The start names the Panel's terminal alone.
    let (_, shown) = old.view().rejoin_position().unwrap();
    let restarted = with_file(session(true), &file);
    let bank = old.retained_frame_bank();
    assert_eq!(
        showing(&restarted, DOCKED, shown.as_ref())
            .state
            .as_mut()
            .unwrap()
            .inherit_navigation_memory(bank.navigation.clone()),
        Some((0, member(0).panel, file))
    );
    let mut fresh = showing(&restarted, DOCKED, shown.as_ref());
    fresh.inherit_retained_frame_bank(bank);
    assert_eq!(
        fresh.state.as_ref().unwrap().phase_kind(),
        ClientPhaseKind::Switching,
        "the window switches the Panel to that file"
    );
}
