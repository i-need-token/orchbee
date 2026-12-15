//! Closes in a Panel that stacks several contents: a content Close takes one terminal content and
//! leaves the rest, a file content closes at once, and a Panel Close takes every content.
use super::*;
use orchbee_workbench_protocol::{
    CloseOperationOutcome, CloseOperationRead, CloseOperationTarget, FileContent,
    FileContentEditor, Panel, PanelContent, TerminalContent, WorkbenchContentId,
    WorkbenchPlacement,
};

struct Stacked {
    authority: WorkbenchAuthority,
    grant: WorkbenchGrant,
    left: WorkbenchPanelId,
    second: WorkbenchContentId,
    file: WorkbenchContentId,
}

/// The split fixture whose left Panel stacks a second terminal and then a file after its own.
fn stacked() -> Stacked {
    let (mut authority, grant) = split_fixture(1);
    let mut snapshot = authority.projection.snapshot().clone();
    let PanelNode::Split { children, .. } = &mut snapshot.terminal_contexts[0].tabs[0].root else {
        panic!("split fixture")
    };
    let PanelNode::Panel(left) = &mut children[0].node else {
        panic!("left leaf")
    };
    let second = TerminalPresentationId::parse(&identity(105)).unwrap();
    left.contents.push(PanelContent::Terminal(TerminalContent {
        child_presentations: Vec::new(),
        primary_presentation: Presentation {
            machine: None,
            custom_label: None,
            binding: Some(binding(750)),
            label: "second".to_owned(),
            presentation_id: second.clone(),
            launch_failure: None,
            agent_not_resumed: None,
            agent_start_failure: None,
            launch_program: None,
        },
    }));
    let file = WorkbenchContentId::parse(&identity(106)).unwrap();
    left.contents.push(PanelContent::File(FileContent {
        content_id: file.clone(),
        editor: FileContentEditor::parse("{}").unwrap(),
        label: "notes.md".to_owned(),
        machine: WorkbenchPlacement::of(None),
        path: None,
    }));
    let left = left.panel_id.clone();
    super::super::workspace::load(&mut authority, snapshot);
    Stacked {
        authority,
        grant,
        left,
        second: WorkbenchContentId::parse(second.as_str()).unwrap(),
        file,
    }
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
        },
    )
}

/// The answer of a Close that needs no runtime.
fn settled(
    authority: &mut WorkbenchAuthority,
    grant: &WorkbenchGrant,
    command: WorkbenchCommand,
) -> WorkbenchCommandOutcome {
    let WorkbenchTabCloseBegin::Admitted(admission) =
        authority.begin_terminal_tab_close(Some(grant), command)
    else {
        panic!("Close admission")
    };
    let WorkbenchTabCloseResolution::Ready(result) = admission.resolve_after_composition() else {
        panic!("expected a Close decision without runtime admission")
    };
    result.outcome
}

fn left_panel(authority: &WorkbenchAuthority) -> &Panel {
    let PanelNode::Split { children, .. } =
        &authority.projection.snapshot().terminal_contexts[0].tabs[0].root
    else {
        panic!("the split stays")
    };
    let PanelNode::Panel(left) = &children[0].node else {
        panic!("left leaf")
    };
    left
}

#[test]
fn a_content_close_takes_one_content_and_leaves_its_panel() {
    let Stacked {
        mut authority,
        grant,
        left,
        second,
        file,
    } = stacked();
    let now = Instant::now();

    let request = content_close(&authority, 21000, &left, &file);
    let before = authority.projection.snapshot().revision;
    assert!(matches!(
        settled(&mut authority, &grant, request),
        WorkbenchCommandOutcome::ContentClosed { revision, ref content_id, .. }
            if content_id == &file && revision.value() == before.value() + 1
    ));
    assert_eq!(left_panel(&authority).contents.len(), 2);
    let request = content_close(&authority, 21001, &left, &file);
    assert!(matches!(
        settled(&mut authority, &grant, request),
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::ContentUnavailable,
            ..
        }
    ));

    let close = content_close(&authority, 21002, &left, &second);
    let accepted = accept_close_members(&mut authority, &grant, close.clone(), now);
    assert!(matches!(
        accepted.outcome,
        WorkbenchCommandOutcome::ContentCloseAccepted { ref content_id, .. } if content_id == &second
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
    let left = left_panel(&authority);
    assert_eq!(left.contents.len(), 1);
    assert!(left.is_sole_terminal());
}

#[test]
fn a_panel_close_takes_every_content_of_its_panel() {
    let Stacked {
        mut authority,
        grant,
        left,
        ..
    } = stacked();
    let now = Instant::now();
    let context = &authority.projection.snapshot().terminal_contexts[0];
    let close = command(
        &authority,
        21010,
        WorkbenchAction::PanelClose {
            terminal_context_id: context.terminal_context_id.clone(),
            tab_id: context.tabs[0].tab_id.clone(),
            panel_id: left,
            presentation_id: None,
        },
    );
    let accepted = accept_close_members(&mut authority, &grant, close.clone(), now);
    assert!(matches!(
        accepted.outcome,
        WorkbenchCommandOutcome::PanelCloseAccepted { .. }
    ));
    drive_close_to_publication(&mut authority, &close.request_id, now);
    let PanelNode::Panel(right) =
        &authority.projection.snapshot().terminal_contexts[0].tabs[0].root
    else {
        panic!("the split collapses into the right Panel")
    };
    assert_eq!(
        right.panel_id,
        WorkbenchPanelId::parse(&identity(102)).unwrap()
    );
}
