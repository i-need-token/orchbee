use super::*;
use crate::workbench_authority::WorkbenchReadOrNavigationRequest;
use orchbee_workbench_protocol::{
    AreaNode, FloatingArea, Snapshot, TabConfiguration, TerminalContext, WorkbenchPanelTransfer,
    WorkbenchRequest, WorkbenchResponse,
};

fn context<'a>(snapshot: &'a Snapshot, id: &WorkbenchTerminalContextId) -> &'a TerminalContext {
    snapshot
        .terminal_contexts
        .iter()
        .find(|context| &context.terminal_context_id == id)
        .unwrap()
}

/// Floats the only Panel of `tab_id` in `source`; answers the new floating Area and the transfer.
fn float(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    id: u128,
    source: &WorkbenchTerminalContextId,
    tab_id: &WorkbenchTabId,
) -> WorkbenchPanelTransfer {
    let root = &context(authority.projection.snapshot(), source)
        .tabs
        .iter()
        .find(|tab| &tab.tab_id == tab_id)
        .unwrap()
        .root;
    let request = command(
        authority,
        id,
        WorkbenchAction::PanelRelocate {
            terminal_context_id: source.clone(),
            tab_id: tab_id.clone(),
            panel_id: leaf_panel_id(root),
            destination: WorkbenchPanelRelocateDestination::Float {},
        },
    );
    let WorkbenchCommandOutcome::PanelRelocatedToNewTab {
        transfer: Some(transfer),
        ..
    } = submit(authority, grant, request).outcome
    else {
        panic!("expected a floated Panel")
    };
    transfer
}

fn navigate(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    id: u128,
    action: WorkbenchAction,
) -> WorkbenchCommandOutcome {
    let request = WorkbenchReadOrNavigationRequest::try_from(WorkbenchRequest::Command(command(
        authority, id, action,
    )))
    .unwrap_or_else(|_| panic!("a navigation command"));
    let WorkbenchResponse::Command(result) = authority.execute(Some(grant), request) else {
        panic!("a command result")
    };
    result.outcome
}

fn merge(
    source: &WorkbenchTerminalContextId,
    target: &WorkbenchTerminalContextId,
) -> WorkbenchAction {
    WorkbenchAction::AreaMerge {
        terminal_context_id: source.clone(),
        target_terminal_context_id: target.clone(),
    }
}

/// Floating a Workspace's only Panel keeps the Workspace, its first Area left empty, and makes its
/// implicit layout explicit; that Panel has nowhere else to float, and the next one to float joins
/// its window; merging the window back returns the Tabs and, with nothing floating, the implicit
/// layout.
#[test]
fn a_floated_panel_keeps_its_workspace_and_merges_back() {
    let (mut authority, grant) = authority();
    let docked = initial_workspace_context(&authority);
    let snapshot = authority.projection.snapshot();
    let workspace_id = snapshot.navigation.workspaces[0].workspace_id.clone();
    let source_tab = context(snapshot, &docked).tabs[0].clone();
    let cursor = authority.last_identity;

    let transfer = float(&mut authority, &grant, 10, &docked, &source_tab.tab_id);
    assert!(transfer.closed_source_tab);
    assert_eq!(transfer.closed_source_workspace_id, None);
    let first = transfer.target_terminal_context_id;
    assert_eq!(authority.last_identity, cursor + 6);
    let snapshot = authority.projection.snapshot();
    let layout = snapshot
        .navigation
        .workspace(&workspace_id)
        .unwrap()
        .layout
        .clone()
        .unwrap();
    assert_eq!(
        layout.floating,
        vec![FloatingArea::Tabs {
            terminal_context_id: first.clone(),
            raised: false,
        }]
    );
    assert!(matches!(
        &layout.root,
        AreaNode::Split { children, .. }
            if children[0].node == AreaNode::Tabs { terminal_context_id: docked.clone() }
                && matches!(children[1].node, AreaNode::FileBar { .. })
    ));
    assert!(context(snapshot, &docked).tabs.is_empty());
    let floated = &context(snapshot, &first).tabs[0];
    assert!(floated.automatic_label);
    assert_eq!(floated.root, source_tab.root);

    let again = WorkbenchAction::PanelRelocate {
        terminal_context_id: first.clone(),
        tab_id: floated.tab_id.clone(),
        panel_id: leaf_panel_id(&floated.root),
        destination: WorkbenchPanelRelocateDestination::Float {},
    };
    let request = command(&authority, 11, again);
    assert!(matches!(
        submit(&mut authority, &grant, request).outcome,
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::AreaUnavailable,
            ..
        }
    ));
    assert_eq!(authority.last_identity, cursor + 6);

    let next_tab = create_tab(&mut authority, &grant, 12, "next", 701);
    let joined = float(&mut authority, &grant, 13, &docked, &next_tab);
    assert_eq!(joined.target_terminal_context_id, first);
    let snapshot = authority.projection.snapshot();
    assert_eq!(context(snapshot, &first).tabs.len(), 2);

    assert!(matches!(
        navigate(&mut authority, &grant, 14, merge(&first, &docked)),
        WorkbenchCommandOutcome::AreaMerged { ref target_terminal_context_id, .. }
            if *target_terminal_context_id == docked
    ));
    let snapshot = authority.projection.snapshot();
    assert_eq!(
        snapshot.navigation.workspace(&workspace_id).unwrap().layout,
        None
    );
    assert_eq!(context(snapshot, &docked).tabs[0].root, source_tab.root);
    assert!(
        snapshot
            .terminal_contexts
            .iter()
            .all(|context| context.terminal_context_id != first)
    );
    assert!(!authority.retired);
}

/// A merged floating Area's pinned Tab joins the end of the target's pinned Tabs, ahead of its
/// unpinned ones.
#[test]
fn a_merged_pinned_tab_joins_the_pinned_ones() {
    let (mut authority, grant) = authority();
    let docked = initial_workspace_context(&authority);
    let floated_tab = context(authority.projection.snapshot(), &docked).tabs[0]
        .tab_id
        .clone();
    let pinned = create_tab(&mut authority, &grant, 20, "pinned", 701);
    let unpinned = create_tab(&mut authority, &grant, 21, "unpinned", 702);
    let pin = |context: &WorkbenchTerminalContextId, tab_id: &WorkbenchTabId| {
        WorkbenchAction::TabsConfigure {
            terminal_context_id: context.clone(),
            operation: TabConfiguration::SetPinned {
                tab_id: tab_id.clone(),
                pinned: true,
            },
        }
    };
    navigate(&mut authority, &grant, 22, pin(&docked, &pinned));
    let floating =
        float(&mut authority, &grant, 23, &docked, &floated_tab).target_terminal_context_id;
    let moved = context(authority.projection.snapshot(), &floating).tabs[0]
        .tab_id
        .clone();
    navigate(&mut authority, &grant, 24, pin(&floating, &moved));

    assert!(matches!(
        navigate(&mut authority, &grant, 25, merge(&floating, &docked)),
        WorkbenchCommandOutcome::AreaMerged { .. }
    ));
    let order = context(authority.projection.snapshot(), &docked)
        .tabs
        .iter()
        .map(|tab| (tab.tab_id.clone(), tab.pinned))
        .collect::<Vec<_>>();
    assert_eq!(
        order,
        vec![(pinned, true), (moved, true), (unpinned, false)]
    );
    assert!(!authority.retired);
}
