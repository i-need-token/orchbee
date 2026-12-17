//! A content Close in a split: a file content closes at once with its Panel, and a terminal
//! content's Close is its Panel's Close.
use super::*;
use orchbee_workbench_protocol::{
    CloseOperationOutcome, CloseOperationRead, CloseOperationTarget, FileContent,
    FileContentEditor, PanelContent, WorkbenchContentId, WorkbenchPlacement,
};

/// The split fixture whose left Panel holds a file instead of its terminal.
fn with_file() -> (
    WorkbenchAuthority,
    WorkbenchGrant,
    WorkbenchPanelId,
    WorkbenchContentId,
) {
    let (mut authority, grant) = split_fixture(1);
    let mut snapshot = authority.projection.snapshot().clone();
    let PanelNode::Split { children, .. } = &mut snapshot.terminal_contexts[0].tabs[0].root else {
        panic!("split fixture")
    };
    let PanelNode::Panel(left) = &mut children[0].node else {
        panic!("left leaf")
    };
    let file = WorkbenchContentId::parse(&identity(106)).unwrap();
    left.content = PanelContent::File(FileContent {
        content_id: file.clone(),
        editor: Some(FileContentEditor::parse("{}").unwrap()),
        label: "notes.md".to_owned(),
        machine: WorkbenchPlacement::of(None),
        path: None,
    });
    let left = left.panel_id.clone();
    super::super::workspace::load(&mut authority, snapshot);
    (authority, grant, left, file)
}

fn content_close(
    authority: &WorkbenchAuthority,
    id: u128,
    panel_id: &WorkbenchPanelId,
    content_id: &WorkbenchContentId,
) -> WorkbenchCommand {
    let context = &authority.projection.snapshot().terminal_contexts[0];
    command(
        authority,
        id,
        WorkbenchAction::ContentClose {
            terminal_context_id: context.terminal_context_id.clone(),
            tab_id: context.tabs[0].tab_id.clone(),
            panel_id: panel_id.clone(),
            content_id: content_id.clone(),
            leave_confirmed: false,
        },
    )
}

/// The Panel a split collapsed into.
fn remaining(authority: &WorkbenchAuthority) -> WorkbenchPanelId {
    let PanelNode::Panel(panel) =
        &authority.projection.snapshot().terminal_contexts[0].tabs[0].root
    else {
        panic!("the split collapses into one Panel")
    };
    panel.panel_id.clone()
}

#[test]
fn a_file_content_closes_at_once_with_its_panel() {
    let (mut authority, grant, left, file) = with_file();
    let request = content_close(&authority, 21000, &left, &file);
    let before = authority.projection.snapshot().revision;
    let WorkbenchTabCloseBegin::Admitted(admission) =
        authority.begin_terminal_tab_close(Some(&grant), request)
    else {
        panic!("Close admission")
    };
    let WorkbenchTabCloseResolution::Ready(result) = admission.resolve_after_composition() else {
        panic!("expected a Close decision without runtime admission")
    };
    assert!(matches!(
        result.outcome,
        WorkbenchCommandOutcome::ContentClosed { revision, ref content_id, .. }
            if content_id == &file && revision.value() == before.value() + 1
    ));
    assert_eq!(
        remaining(&authority),
        WorkbenchPanelId::parse(&identity(102)).unwrap()
    );
}

#[test]
fn a_terminal_content_close_is_its_panel_close() {
    let (mut authority, grant, left, _) = with_file();
    let now = Instant::now();
    let right = WorkbenchPanelId::parse(&identity(102)).unwrap();
    let terminal = WorkbenchContentId::parse(&identity(103)).unwrap();
    let close = content_close(&authority, 21002, &right, &terminal);
    let accepted = accept_close_members(&mut authority, &grant, close.clone(), now);
    assert!(matches!(
        accepted.outcome,
        WorkbenchCommandOutcome::ContentCloseAccepted { ref content_id, .. } if content_id == &terminal
    ));
    let read = CloseOperationRead {
        protocol_version: ProtocolVersion,
        request_id: request_id(99003),
        session_id: close.session_id.clone(),
        operation_id: close.request_id.clone(),
    };
    assert!(matches!(
        authority.read_close_operation(Some(&grant), read).outcome,
        CloseOperationOutcome::Available {
            target: CloseOperationTarget::Panel { .. },
            ..
        }
    ));
    drive_close_to_publication(&mut authority, &close.request_id, now);
    assert_eq!(remaining(&authority), left);
}
