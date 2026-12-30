//! `content.file.open` and `content.file.update`: the same view opens nothing, a new Tab takes a
//! new file content at its boundary among the Area's Tabs, a new Panel stands on the side named of
//! one its Tab holds, a floating Area mints its own identities, and an update that changes nothing
//! commits nothing.

use super::*;
use crate::test_support::WorkbenchFixture;
use crate::workbench_authority::{WorkbenchGrant, WorkbenchReadOrNavigationRequest};
use orchbee_workbench_protocol::{
    PanelOrientation, PresentationBinding, ProtocolVersion, SessionId, TerminalId, WorkbenchAction,
    WorkbenchCommand, WorkbenchMachineId, WorkbenchPanelSplitDirection, WorkbenchRequest,
    WorkbenchRequestId, WorkbenchResponse, WorkbenchTabInsertIndex, WorkerId,
};

fn execute(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    id: u128,
    action: WorkbenchAction,
) -> WorkbenchCommandOutcome {
    let command = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(id)).unwrap(),
        session_id: authority.session_id().clone(),
        expected_revision: authority.projection.snapshot().revision,
        action,
    };
    let request =
        WorkbenchReadOrNavigationRequest::try_from(WorkbenchRequest::Command(command)).unwrap();
    let WorkbenchResponse::Command(result) = authority.execute(Some(grant), request) else {
        panic!("a command result")
    };
    result.outcome
}

fn open(
    workspace_id: &WorkbenchWorkspaceId,
    machine: WorkbenchPlacement,
    label: &str,
    destination: WorkbenchFileOpenDestination,
) -> WorkbenchAction {
    WorkbenchAction::FileContentOpen {
        workspace_id: workspace_id.clone(),
        machine,
        label: WorkbenchLabel::parse(label).unwrap(),
        editor: FileContentEditor::parse(r#"{"resource":"notes.md"}"#).unwrap(),
        path: None,
        destination,
    }
}

#[test]
fn the_same_view_opens_nothing_and_an_update_changes_only_what_it_names() {
    let mut authority =
        WorkbenchAuthority::workspace_fixture(SessionId::parse(&identity(100)).unwrap()).unwrap();
    authority
        .append_fixture_tab(PresentationBinding {
            worker_id: WorkerId::parse(&identity(2000)).unwrap(),
            terminal_id: TerminalId::parse(&identity(700)).unwrap(),
        })
        .unwrap();
    let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone());
    let snapshot = authority.projection.snapshot();
    let workspace_id = snapshot.navigation.workspaces[0].workspace_id.clone();
    assert!(snapshot.navigation.workspaces[0].layout.is_none());
    let context = &snapshot.terminal_contexts[0];
    let context_id = context.terminal_context_id.clone();
    let terminal = context.tabs[0].root.panels()[0]
        .content
        .identity()
        .to_owned();
    let at = |index| WorkbenchFileOpenDestination::NewTab {
        terminal_context_id: context_id.clone(),
        index: Some(WorkbenchTabInsertIndex::new(index).unwrap()),
    };

    let past_end = open(&workspace_id, WorkbenchPlacement::Local, "notes.md", at(2));
    assert!(matches!(
        execute(&mut authority, &grant, 10, past_end),
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::TabUnavailable,
            ..
        }
    ));
    let cursor = authority.last_identity;
    let outcome = execute(
        &mut authority,
        &grant,
        11,
        open(&workspace_id, WorkbenchPlacement::Local, "notes.md", at(1)),
    );
    let WorkbenchCommandOutcome::FileContentOpened {
        content_id,
        tab_id: opened_tab,
        existing: false,
        ..
    } = outcome
    else {
        panic!("expected a new file content: {outcome:?}")
    };
    assert_eq!(authority.last_identity, cursor + 3);
    let snapshot = authority.projection.snapshot();
    let tabs: Vec<_> = snapshot.terminal_contexts[0]
        .tabs
        .iter()
        .map(|tab| (tab.tab_id.clone(), tab.root.panels()[0].content.identity()))
        .collect();
    assert_eq!(tabs.len(), 2);
    assert_eq!(tabs[1], (opened_tab, content_id.as_str()));

    // The same editor text on the same machine is the open view, wherever the request points.
    let revision = snapshot.revision;
    let again = open(
        &workspace_id,
        WorkbenchPlacement::Local,
        "again",
        WorkbenchFileOpenDestination::Float {},
    );
    let outcome = execute(&mut authority, &grant, 12, again);
    assert!(matches!(
        &outcome,
        WorkbenchCommandOutcome::FileContentOpened { content_id: named, existing: true, revision: at, .. }
            if named == &content_id && *at == revision
    ));
    assert_eq!(authority.last_identity, cursor + 3);

    // On another machine it is another view, here in a new floating Area that first gives the
    // Workspace the layout it shows.
    let machine = WorkbenchPlacement::Machine(WorkbenchMachineId::parse(&identity(7)).unwrap());
    let outcome = execute(
        &mut authority,
        &grant,
        13,
        open(
            &workspace_id,
            machine,
            "remote",
            WorkbenchFileOpenDestination::Float {},
        ),
    );
    let WorkbenchCommandOutcome::FileContentOpened {
        terminal_context_id: floating,
        existing: false,
        ..
    } = outcome
    else {
        panic!("expected a floating file content: {outcome:?}")
    };
    assert_eq!(authority.last_identity, cursor + 3 + 8);
    let workspace = &authority.projection.snapshot().navigation.workspaces[0];
    assert!(workspace.floats(&floating));

    let update = |label: &str, content_id: &str| WorkbenchAction::FileContentUpdate {
        content_id: WorkbenchContentId::parse(content_id).unwrap(),
        label: Some(WorkbenchLabel::parse(label).unwrap()),
        path: None,
        editor: None,
    };
    assert!(matches!(
        execute(
            &mut authority,
            &grant,
            14,
            update("notes.md", content_id.as_str())
        ),
        WorkbenchCommandOutcome::Unchanged { .. }
    ));
    let before = authority.projection.snapshot().revision;
    assert!(matches!(
        execute(&mut authority, &grant, 15, update("renamed.md", content_id.as_str())),
        WorkbenchCommandOutcome::FileContentUpdated { revision } if revision > before
    ));
    assert!(matches!(
        execute(&mut authority, &grant, 16, update("renamed.md", &terminal)),
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::ContentUnavailable,
            ..
        }
    ));
}

#[test]
fn a_file_opens_in_a_new_panel_beside_one_its_tab_holds() {
    let mut authority =
        WorkbenchAuthority::workspace_fixture(SessionId::parse(&identity(100)).unwrap()).unwrap();
    authority
        .append_fixture_tab(PresentationBinding {
            worker_id: WorkerId::parse(&identity(2000)).unwrap(),
            terminal_id: TerminalId::parse(&identity(700)).unwrap(),
        })
        .unwrap();
    let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone());
    let snapshot = authority.projection.snapshot();
    let workspace_id = snapshot.navigation.workspaces[0].workspace_id.clone();
    let context = &snapshot.terminal_contexts[0];
    let tab_id = context.tabs[0].tab_id.clone();
    let source = context.tabs[0].root.panels()[0].panel_id.clone();
    let beside = |panel_id: &WorkbenchPanelId| {
        open(
            &workspace_id,
            WorkbenchPlacement::Local,
            "notes.md",
            WorkbenchFileOpenDestination::Split {
                terminal_context_id: context.terminal_context_id.clone(),
                tab_id: tab_id.clone(),
                panel_id: panel_id.clone(),
                direction: WorkbenchPanelSplitDirection::Right,
            },
        )
    };
    let elsewhere = beside(&WorkbenchPanelId::parse(&identity(999)).unwrap());
    let request = beside(&source);

    let cursor = authority.last_identity;
    assert!(matches!(
        execute(&mut authority, &grant, 10, elsewhere),
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::PanelUnavailable,
            ..
        }
    ));
    assert_eq!(authority.last_identity, cursor);

    let outcome = execute(&mut authority, &grant, 11, request);
    let WorkbenchCommandOutcome::FileContentOpened {
        tab_id: opened_tab,
        panel_id,
        existing: false,
        ..
    } = outcome
    else {
        panic!("expected a new file content: {outcome:?}")
    };
    assert_eq!(opened_tab, tab_id);
    assert_eq!(authority.last_identity, cursor + 5);
    let context = &authority.projection.snapshot().terminal_contexts[0];
    assert_eq!(context.tabs.len(), 1);
    let PanelNode::Split {
        children,
        orientation,
        ..
    } = &context.tabs[0].root
    else {
        panic!("expected a split")
    };
    assert_eq!(*orientation, PanelOrientation::Horizontal);
    let sides = children
        .each_ref()
        .map(|slot| slot.node.panels()[0].panel_id.clone());
    assert_eq!(sides, [source, panel_id]);
}
