//! `content.file.open` and `content.file.update`: the same view opens nothing, a Panel takes a new
//! file content at its boundary, a floating Area mints its own identities, and an update that
//! changes nothing commits nothing.

use super::*;
use crate::test_support::WorkbenchFixture;
use crate::workbench_authority::{WorkbenchGrant, WorkbenchReadOrNavigationRequest};
use orchbee_workbench_protocol::{
    PresentationBinding, ProtocolVersion, SessionId, TerminalId, WorkbenchAction, WorkbenchCommand,
    WorkbenchContentIndex, WorkbenchMachineId, WorkbenchRequest, WorkbenchRequestId,
    WorkbenchResponse, WorkerId,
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
    let (context_id, tab_id) = (
        context.terminal_context_id.clone(),
        context.tabs[0].tab_id.clone(),
    );
    let panel = context.tabs[0].root.panels()[0];
    let (panel_id, terminal) = (
        panel.panel_id.clone(),
        panel.contents[0].identity().to_owned(),
    );
    let in_panel = |index| WorkbenchFileOpenDestination::Panel {
        terminal_context_id: context_id.clone(),
        tab_id: tab_id.clone(),
        panel_id: panel_id.clone(),
        index: Some(WorkbenchContentIndex::new(index).unwrap()),
    };

    let past_end = open(
        &workspace_id,
        WorkbenchPlacement::Local,
        "notes.md",
        in_panel(2),
    );
    assert!(matches!(
        execute(&mut authority, &grant, 10, past_end),
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::ContentUnavailable,
            ..
        }
    ));
    let cursor = authority.last_identity;
    let outcome = execute(
        &mut authority,
        &grant,
        11,
        open(
            &workspace_id,
            WorkbenchPlacement::Local,
            "notes.md",
            in_panel(0),
        ),
    );
    let WorkbenchCommandOutcome::FileContentOpened {
        content_id,
        panel_id: opened_in,
        existing: false,
        ..
    } = outcome
    else {
        panic!("expected a new file content: {outcome:?}")
    };
    assert_eq!(
        (opened_in, authority.last_identity),
        (panel_id.clone(), cursor + 1)
    );
    let snapshot = authority.projection.snapshot();
    let order: Vec<_> = snapshot.terminal_contexts[0].tabs[0].root.panels()[0]
        .contents
        .iter()
        .map(PanelContent::identity)
        .collect();
    assert_eq!(order, [content_id.as_str(), terminal.as_str()]);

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
    assert_eq!(authority.last_identity, cursor + 1);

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
    assert_eq!(authority.last_identity, cursor + 1 + 8);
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
