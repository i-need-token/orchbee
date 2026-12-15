//! A reconnect to the same Session after its Server started again: the window starts on the
//! floating Area it showed.
use super::super::*;
use crate::startup_preference::{Position, resolve};
use crate::workbench_projection::{ClientContextLocation, project_native_context_tabs};
use crate::workbench_state::test_support::{
    context_id, id, ready_with_cache, session_id, snapshot, tab, terminal_id, worker_id,
};
use orchbee_workbench_protocol::{
    AreaNode, FloatingArea, PanelNode, Snapshot, TerminalContext, WorkbenchWorkspaceId,
    WorkspaceLayout,
};

/// The Workspace's first Area of Tabs, and the one Area it floats.
const DOCKED: u128 = 2;
const FLOATING: u128 = 20;

/// A first Area of one Tab and a floating Area of another; once `restarted`, the Session has a
/// new identity and its terminals run anew.
fn session(restarted: bool) -> Snapshot {
    let mut session = snapshot(1, 1, None);
    session.terminal_contexts.push(TerminalContext {
        groups: Vec::new(),
        tabs: vec![tab(1)],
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

/// A window over `session` showing the floating Area.
fn showing_floating_area(session: &Snapshot) -> WorkbenchClientUi {
    let (mut ui, _, _, _) = super::ready::ready_ui();
    let cache = project_native_context_tabs(session, &location(FLOATING)).unwrap();
    ui.state = Some(ready_with_cache(cache));
    ui
}

#[test]
fn a_reconnect_starts_on_the_floating_area_this_window_showed() {
    let target = showing_floating_area(&session(false))
        .view()
        .rejoin_context_target()
        .unwrap();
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
