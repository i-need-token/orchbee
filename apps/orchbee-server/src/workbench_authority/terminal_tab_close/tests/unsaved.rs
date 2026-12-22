//! A file content some Client holds unsaved changes for refuses every close over it before any
//! effect, while closing a terminal of another Tab and moving it go ahead, until its Client lets it
//! go.

use super::*;
use crate::workbench_authority::WorkbenchReadOrNavigationRequest;
use orchbee_workbench_protocol::{
    FileContentEditor, TabSetCloseAction, TabSetCloseCondition, TabSetCloseOutcome,
    TabSetCloseUnavailable, UnsavedContents, WorkbenchClientId, WorkbenchContentId,
    WorkbenchContentMoveDestination, WorkbenchFileOpenDestination, WorkbenchPlacement,
    WorkbenchTabSetCloseRequest,
};

fn execute(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    id: u128,
    action: WorkbenchAction,
) -> WorkbenchCommandOutcome {
    let request = WorkbenchReadOrNavigationRequest::try_from(WorkbenchRequest::Command(command(
        authority, id, action,
    )))
    .unwrap();
    let WorkbenchResponse::Command(result) = authority.execute(Some(grant), request) else {
        panic!("a command result")
    };
    result.outcome
}

fn refused(outcome: &WorkbenchCommandOutcome) -> bool {
    matches!(
        outcome,
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::ContentUnsaved,
            ..
        }
    )
}

#[test]
fn an_unsaved_file_content_refuses_every_close_over_it_until_its_client_lets_it_go() {
    let (mut authority, grant) = fixture(1);
    let snapshot = authority.snapshot();
    let workspace_id = snapshot.navigation.workspaces[0].workspace_id.clone();
    let context_id = snapshot.terminal_contexts[0].terminal_context_id.clone();
    let terminal_tab = snapshot.terminal_contexts[0].tabs[0].tab_id.clone();
    let panel = snapshot.terminal_contexts[0].tabs[0].root.panels()[0];
    let terminal_panel = panel.panel_id.clone();
    let terminal = WorkbenchContentId::parse(panel.content.identity()).unwrap();
    let opened = execute(
        &mut authority,
        &grant,
        10,
        WorkbenchAction::FileContentOpen {
            workspace_id: workspace_id.clone(),
            machine: WorkbenchPlacement::Local,
            label: WorkbenchLabel::parse("notes.md").unwrap(),
            editor: FileContentEditor::parse(r#"{"resource":"notes.md"}"#).unwrap(),
            path: None,
            destination: WorkbenchFileOpenDestination::NewTab {
                terminal_context_id: context_id.clone(),
                index: None,
            },
        },
    );
    let WorkbenchCommandOutcome::FileContentOpened {
        content_id,
        tab_id,
        panel_id,
        ..
    } = opened
    else {
        panic!("a file content: {opened:?}")
    };
    let client = WorkbenchClientId::parse(&identity(60)).unwrap();
    let unsaved = authority.unsaved_edits();
    unsaved.keep(
        &client,
        Some(UnsavedContents::new(vec![content_id.clone()]).unwrap()),
    );
    let revision = authority.snapshot().revision;

    let content_close =
        |tab_id: &WorkbenchTabId, panel_id: &WorkbenchPanelId, content_id: &WorkbenchContentId| {
            WorkbenchAction::ContentClose {
                terminal_context_id: context_id.clone(),
                tab_id: tab_id.clone(),
                panel_id: panel_id.clone(),
                content_id: content_id.clone(),
                leave_confirmed: false,
            }
        };
    for (id, action) in [
        (11, content_close(&tab_id, &panel_id, &content_id)),
        (
            12,
            WorkbenchAction::PanelCloseIfIdle {
                terminal_context_id: context_id.clone(),
                tab_id: tab_id.clone(),
                panel_id: panel_id.clone(),
                presentation_id: None,
                leave_confirmed: false,
            },
        ),
        (
            13,
            WorkbenchAction::TabClose {
                terminal_context_id: context_id.clone(),
                tab_id: tab_id.clone(),
                leave_confirmed: false,
            },
        ),
    ] {
        let close = command(&authority, id, action);
        let WorkbenchTabCloseBegin::Admitted(admission) =
            authority.begin_terminal_tab_close(Some(&grant), close)
        else {
            panic!("Close admission")
        };
        let WorkbenchTabCloseResolution::Ready(result) = admission.resolve_after_composition()
        else {
            panic!("a refused Close")
        };
        assert!(refused(&result.outcome), "{:?}", result.outcome);
    }
    let close = command(
        &authority,
        14,
        WorkbenchAction::WorkspaceClose {
            workspace_id: workspace_id.clone(),
            leave_confirmed: false,
        },
    );
    let WorkbenchWorkspaceCloseBegin::Admitted(admission) =
        authority.begin_workspace_close(Some(&grant), close)
    else {
        panic!("Workspace Close admission")
    };
    let WorkbenchTabCloseResolution::Ready(result) = admission.resolve_after_composition() else {
        panic!("a refused Workspace Close")
    };
    assert!(refused(&result.outcome), "{:?}", result.outcome);
    let set = WorkbenchTabSetCloseRequest {
        protocol_version: ProtocolVersion,
        request_id: request_id(15),
        session_id: authority.session_id().clone(),
        action: TabSetCloseAction::Start {
            operation_id: request_id(16),
            terminal_context_id: context_id.clone(),
            tab_ids: vec![tab_id.clone()],
            expected_revision: revision,
            condition: TabSetCloseCondition::Confirmed,
            leave_confirmed: false,
        },
    };
    let worker = (
        orchbee_workbench_protocol::WorkerId::parse(&identity(2000)).unwrap(),
        NonZeroU64::MIN,
    );
    let crate::TabSetCloseBegin::Ready(result) =
        authority.begin_tab_set_close(Some(&grant), set, Some(worker), true)
    else {
        panic!("a refused Tab set")
    };
    assert_eq!(
        result.outcome,
        TabSetCloseOutcome::Unavailable {
            reason: TabSetCloseUnavailable::Busy
        }
    );
    assert_eq!(authority.snapshot().revision, revision);

    // The terminal of the other Tab closes as before.
    let close = command(
        &authority,
        17,
        content_close(&terminal_tab, &terminal_panel, &terminal),
    );
    let WorkbenchTabCloseBegin::Admitted(admission) =
        authority.begin_terminal_tab_close(Some(&grant), close)
    else {
        panic!("Close admission")
    };
    assert!(matches!(
        admission.resolve_after_composition(),
        WorkbenchTabCloseResolution::Primary(_)
    ));
    // A move keeps the content, so it goes ahead.
    let moved = execute(
        &mut authority,
        &grant,
        18,
        WorkbenchAction::ContentMove {
            terminal_context_id: context_id.clone(),
            tab_id: tab_id.clone(),
            panel_id: panel_id.clone(),
            content_id: content_id.clone(),
            destination: WorkbenchContentMoveDestination::NewTab {
                terminal_context_id: None,
                label: None,
                index: None,
            },
        },
    );
    let WorkbenchCommandOutcome::ContentMoved {
        tab_id: moved_tab,
        panel_id: moved_panel,
        ..
    } = moved
    else {
        panic!("a move: {moved:?}")
    };
    // Once its Client's view leaves it out, it closes.
    unsaved.keep(&client, None);
    let close = command(
        &authority,
        19,
        WorkbenchAction::ContentClose {
            terminal_context_id: context_id,
            tab_id: moved_tab,
            panel_id: moved_panel,
            content_id,
            leave_confirmed: false,
        },
    );
    let WorkbenchTabCloseBegin::Admitted(admission) =
        authority.begin_terminal_tab_close(Some(&grant), close)
    else {
        panic!("Close admission")
    };
    let WorkbenchTabCloseResolution::Ready(result) = admission.resolve_after_composition() else {
        panic!("a file content closes at once")
    };
    assert!(matches!(
        result.outcome,
        WorkbenchCommandOutcome::ContentClosed { .. }
    ));
}
