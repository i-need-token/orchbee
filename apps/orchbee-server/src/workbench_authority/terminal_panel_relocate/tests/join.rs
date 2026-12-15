use super::*;
use orchbee_workbench_protocol::{
    PanelContent, TabGroup, TabGroupColor, TerminalContent, TerminalPresentationId,
    WorkbenchContentIndex, WorkbenchTabGroupId,
};

fn contents(authority: &WorkbenchAuthority, tab_id: &WorkbenchTabId) -> Vec<String> {
    let PanelNode::Panel(panel) = tab_root(authority, tab_id) else {
        panic!("a single-Panel Tab")
    };
    panel
        .contents
        .iter()
        .map(|content| content.identity().to_owned())
        .collect()
}

/// A whole Panel joins another at a content boundary as moving each of its contents would: in
/// order, closing the source Panel and the Tab it filled with the group only that Tab held. Its
/// own Panel answers `unchanged`, and a boundary past the target's contents `content-unavailable`.
#[test]
fn a_panel_joins_another_with_every_content_in_order() {
    let (mut authority, grant) = authority();
    let first = authority.projection.snapshot().terminal_contexts[0].tabs[0]
        .tab_id
        .clone();
    let second = create_tab(&mut authority, &grant, 20, "second", 701);
    // The first Tab, grouped alone, stacks a second terminal in its Panel.
    let mut snapshot = authority.projection.snapshot().clone();
    let context = &mut snapshot.terminal_contexts[0];
    let group_id = WorkbenchTabGroupId::parse(&identity(800_001)).unwrap();
    context.groups.push(TabGroup {
        group_id: group_id.clone(),
        label: "alone".to_owned(),
        color: TabGroupColor::Blue,
    });
    context.tabs[0].group_id = Some(group_id);
    let PanelNode::Panel(panel) = &mut context.tabs[0].root else {
        panic!("one Panel")
    };
    panel.contents.push(PanelContent::Terminal(TerminalContent {
        child_presentations: Vec::new(),
        primary_presentation: Presentation {
            machine: None,
            custom_label: None,
            binding: Some(binding(750)),
            label: "stacked".to_owned(),
            presentation_id: TerminalPresentationId::parse(&identity(800_000)).unwrap(),
            launch_failure: None,
            agent_not_resumed: None,
            agent_start_failure: None,
            launch_program: None,
        },
    }));
    authority.projection = WorkbenchProjectionStore::load(
        &serialize_document(&WorkbenchProtocolDocument::Snapshot(snapshot)).unwrap(),
    )
    .unwrap();
    let source = leaf_panel_id(&tab_root(&authority, &first));
    let target = leaf_panel_id(&tab_root(&authority, &second));
    let at = |index| Some(WorkbenchContentIndex::new(index).unwrap());
    let into = |tab_id: &WorkbenchTabId, panel_id: &WorkbenchPanelId, index| {
        WorkbenchPanelRelocateDestination::Panel {
            terminal_context_id: None,
            tab_id: tab_id.clone(),
            panel_id: panel_id.clone(),
            index,
        }
    };

    let past = relocate_command(
        &authority,
        30,
        &first,
        &source,
        into(&second, &target, at(2)),
    );
    assert!(matches!(
        submit(&mut authority, &grant, past).outcome,
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::ContentUnavailable,
            ..
        }
    ));
    let own = relocate_command(
        &authority,
        31,
        &first,
        &source,
        into(&first, &source, at(0)),
    );
    assert!(matches!(
        submit(&mut authority, &grant, own).outcome,
        WorkbenchCommandOutcome::Unchanged { .. }
    ));

    let mut expected = contents(&authority, &first);
    expected.extend(contents(&authority, &second));
    let join = relocate_command(
        &authority,
        32,
        &first,
        &source,
        into(&second, &target, at(0)),
    );
    let outcome = submit(&mut authority, &grant, join).outcome;
    let WorkbenchCommandOutcome::PanelRelocatedIntoPanel {
        terminal_context_id,
        tab_id,
        panel_id,
        ..
    } = outcome
    else {
        panic!("a joined Panel: {outcome:?}")
    };
    assert_eq!(
        (terminal_context_id, &tab_id, &panel_id),
        (initial_workspace_context(&authority), &second, &target)
    );
    assert_eq!(contents(&authority, &second), expected);
    let context = &authority.projection.snapshot().terminal_contexts[0];
    assert_eq!(context.tabs.len(), 1);
    assert!(context.groups.is_empty());

    // A leaf of a split joins its sibling at the end, and the split collapses into it.
    split(
        &mut authority,
        &grant,
        40,
        &second,
        &target,
        WorkbenchPanelSplitDirection::Right,
    );
    let beside = leaves(&tab_root(&authority, &second))
        .into_iter()
        .find_map(|leaf| match leaf {
            PanelNode::Panel(panel) if panel.panel_id != target => Some(panel),
            _ => None,
        })
        .unwrap();
    expected.push(beside.contents[0].identity().to_owned());
    let join = relocate_command(
        &authority,
        41,
        &second,
        &beside.panel_id,
        into(&second, &target, None),
    );
    assert!(matches!(
        submit(&mut authority, &grant, join).outcome,
        WorkbenchCommandOutcome::PanelRelocatedIntoPanel { .. }
    ));
    assert_eq!(contents(&authority, &second), expected);
}
