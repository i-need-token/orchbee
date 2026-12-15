//! `content.move` across its destinations: a reorder within the Panel, a new Panel beside the Tab,
//! a new Tab, a new floating Area and another Panel, with emptied containers closing behind it.

use super::*;
use crate::test_support::WorkbenchFixture;
use crate::workbench_authority::{WorkbenchGrant, WorkbenchReadOrNavigationRequest};
use crate::workbench_projection::WorkbenchProjectionStore;
use orchbee_workbench_protocol::{
    FileContent, FileContentEditor, Presentation, PresentationBinding, ProtocolVersion, SessionId,
    TerminalContent, TerminalId, TerminalPresentationId, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchContentIndex, WorkbenchLabel, WorkbenchPanelSplitDirection,
    WorkbenchPlacement, WorkbenchProtocolDocument, WorkbenchRequest, WorkbenchRequestId,
    WorkbenchResponse, WorkerId, serialize_document,
};

struct Fixture {
    authority: WorkbenchAuthority,
    grant: WorkbenchGrant,
    context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
    terminal: WorkbenchContentId,
    second: WorkbenchContentId,
    file: WorkbenchContentId,
}

/// One Workspace whose only Panel stacks its terminal, a second terminal and a file.
fn fixture() -> Fixture {
    let mut authority =
        WorkbenchAuthority::workspace_fixture(SessionId::parse(&identity(100)).unwrap()).unwrap();
    let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone());
    authority
        .append_fixture_tab(PresentationBinding {
            worker_id: WorkerId::parse(&identity(2000)).unwrap(),
            terminal_id: TerminalId::parse(&identity(700)).unwrap(),
        })
        .unwrap();
    let mut snapshot = authority.projection.snapshot().clone();
    let context = &mut snapshot.terminal_contexts[0];
    let context_id = context.terminal_context_id.clone();
    let tab_id = context.tabs[0].tab_id.clone();
    let PanelNode::Panel(panel) = &mut context.tabs[0].root else {
        panic!("one Panel")
    };
    let terminal = WorkbenchContentId::parse(panel.contents[0].identity()).unwrap();
    let second = TerminalPresentationId::parse(&identity(5000)).unwrap();
    panel.contents.push(PanelContent::Terminal(TerminalContent {
        child_presentations: Vec::new(),
        primary_presentation: Presentation {
            machine: None,
            custom_label: None,
            binding: Some(PresentationBinding {
                worker_id: WorkerId::parse(&identity(2000)).unwrap(),
                terminal_id: TerminalId::parse(&identity(750)).unwrap(),
            }),
            label: "second".to_owned(),
            presentation_id: second.clone(),
            launch_failure: None,
            agent_not_resumed: None,
            agent_start_failure: None,
            launch_program: None,
        },
    }));
    let file = WorkbenchContentId::parse(&identity(5001)).unwrap();
    panel.contents.push(PanelContent::File(FileContent {
        content_id: file.clone(),
        editor: FileContentEditor::parse("{}").unwrap(),
        label: "notes.md".to_owned(),
        machine: WorkbenchPlacement::of(None),
        path: None,
    }));
    let panel_id = panel.panel_id.clone();
    authority.projection = WorkbenchProjectionStore::load(
        &serialize_document(&WorkbenchProtocolDocument::Snapshot(snapshot)).unwrap(),
    )
    .unwrap();
    Fixture {
        authority,
        grant,
        context_id,
        tab_id,
        panel_id,
        terminal,
        second: WorkbenchContentId::parse(second.as_str()).unwrap(),
        file,
    }
}

fn move_content(
    fixture: &mut Fixture,
    id: u128,
    source: (&WorkbenchTabId, &WorkbenchPanelId),
    content_id: &WorkbenchContentId,
    destination: WorkbenchContentMoveDestination,
) -> WorkbenchCommandOutcome {
    let command = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(id)).unwrap(),
        session_id: fixture.authority.session_id().clone(),
        expected_revision: fixture.authority.projection.snapshot().revision,
        action: WorkbenchAction::ContentMove {
            terminal_context_id: fixture.context_id.clone(),
            tab_id: source.0.clone(),
            panel_id: source.1.clone(),
            content_id: content_id.clone(),
            destination,
        },
    };
    let request =
        WorkbenchReadOrNavigationRequest::try_from(WorkbenchRequest::Command(command)).unwrap();
    let WorkbenchResponse::Command(result) =
        fixture.authority.execute(Some(&fixture.grant), request)
    else {
        panic!("a command result")
    };
    result.outcome
}

fn area<'a>(snapshot: &'a Snapshot, id: &WorkbenchTerminalContextId) -> &'a TerminalContext {
    snapshot
        .terminal_contexts
        .iter()
        .find(|context| &context.terminal_context_id == id)
        .unwrap()
}

/// Where a move put its content.
fn moved(outcome: WorkbenchCommandOutcome) -> (WorkbenchTabId, WorkbenchPanelId) {
    let WorkbenchCommandOutcome::ContentMoved {
        tab_id, panel_id, ..
    } = outcome
    else {
        panic!("expected a moved content: {outcome:?}")
    };
    (tab_id, panel_id)
}

fn contents(
    snapshot: &Snapshot,
    context_id: &WorkbenchTerminalContextId,
    panel_id: &WorkbenchPanelId,
) -> Vec<String> {
    area(snapshot, context_id)
        .tabs
        .iter()
        .find_map(|tab| tab.root.panel(panel_id))
        .unwrap()
        .contents
        .iter()
        .map(|content| content.identity().to_owned())
        .collect()
}

fn index(value: usize) -> Option<WorkbenchContentIndex> {
    Some(WorkbenchContentIndex::new(value).unwrap())
}

#[test]
fn a_content_moves_to_every_destination_and_emptied_containers_close() {
    let mut fixture = fixture();
    let (tab_id, panel_id) = (fixture.tab_id.clone(), fixture.panel_id.clone());
    let (terminal, second, file) = (
        fixture.terminal.clone(),
        fixture.second.clone(),
        fixture.file.clone(),
    );
    let in_panel = |index| WorkbenchContentMoveDestination::Panel {
        terminal_context_id: None,
        tab_id: tab_id.clone(),
        panel_id: panel_id.clone(),
        index,
    };

    // Within its own Panel the content reorders around its own position.
    let outcome = move_content(
        &mut fixture,
        10,
        (&tab_id, &panel_id),
        &file,
        in_panel(index(0)),
    );
    assert_eq!(moved(outcome), (tab_id.clone(), panel_id.clone()));
    let order = |fixture: &Fixture| {
        contents(
            fixture.authority.projection.snapshot(),
            &fixture.context_id,
            &fixture.panel_id,
        )
    };
    assert_eq!(
        order(&fixture),
        [file.as_str(), terminal.as_str(), second.as_str()]
    );
    assert!(matches!(
        move_content(
            &mut fixture,
            11,
            (&tab_id, &panel_id),
            &file,
            in_panel(index(1))
        ),
        WorkbenchCommandOutcome::Unchanged { .. }
    ));
    assert!(matches!(
        move_content(
            &mut fixture,
            12,
            (&tab_id, &panel_id),
            &file,
            in_panel(index(4))
        ),
        WorkbenchCommandOutcome::Rejected {
            reason: WorkbenchRejectionReason::ContentUnavailable,
            ..
        }
    ));

    // A new Panel beside the whole Tab takes the second terminal, running where it ran.
    let cursor = fixture.authority.last_identity;
    let split = WorkbenchContentMoveDestination::Split {
        terminal_context_id: None,
        tab_id: tab_id.clone(),
        target_panel_id: None,
        direction: WorkbenchPanelSplitDirection::Right,
    };
    let (_, beside) = moved(move_content(
        &mut fixture,
        13,
        (&tab_id, &panel_id),
        &second,
        split,
    ));
    assert_eq!(fixture.authority.last_identity, cursor + 4);
    let snapshot = fixture.authority.projection.snapshot();
    assert_eq!(
        contents(snapshot, &fixture.context_id, &beside),
        [second.as_str()]
    );
    assert_eq!(order(&fixture), [file.as_str(), terminal.as_str()]);

    // A new Tab takes the file under the label it names.
    let new_tab = WorkbenchContentMoveDestination::NewTab {
        terminal_context_id: None,
        label: Some(WorkbenchLabel::parse("notes").unwrap()),
        index: None,
    };
    let (notes_tab, notes_panel) = moved(move_content(
        &mut fixture,
        14,
        (&tab_id, &panel_id),
        &file,
        new_tab,
    ));
    let snapshot = fixture.authority.projection.snapshot();
    let notes = area(snapshot, &fixture.context_id)
        .tabs
        .iter()
        .find(|tab| tab.tab_id == notes_tab)
        .unwrap();
    assert_eq!(
        (notes.label.as_str(), notes.automatic_label),
        ("notes", false)
    );

    // The second terminal, its Panel's only content, floats: its Panel closes and the split
    // collapses, and the Workspace keeps the Area of Tabs it leaves.
    let (float_tab, float_panel) = moved(move_content(
        &mut fixture,
        15,
        (&tab_id, &beside),
        &second,
        WorkbenchContentMoveDestination::Float {},
    ));
    let snapshot = fixture.authority.projection.snapshot();
    let workspace = &snapshot.navigation.workspaces[0];
    let floating: Vec<_> = workspace
        .layout
        .as_ref()
        .unwrap()
        .floating_terminal_contexts()
        .collect();
    assert_eq!(floating.len(), 1);
    let float_context = area(snapshot, floating[0]);
    assert_eq!(float_context.tabs[0].tab_id, float_tab);
    assert_eq!(
        contents(snapshot, floating[0], &float_panel),
        [second.as_str()]
    );
    let source = area(snapshot, &fixture.context_id);
    assert!(matches!(&source.tabs[0].root, PanelNode::Panel(panel) if panel.panel_id == panel_id));

    // The first terminal joins the file's Panel ahead of it; its emptied Panel and Tab close.
    let outcome = move_content(
        &mut fixture,
        16,
        (&tab_id, &panel_id),
        &terminal,
        WorkbenchContentMoveDestination::Panel {
            terminal_context_id: None,
            tab_id: notes_tab.clone(),
            panel_id: notes_panel.clone(),
            index: index(0),
        },
    );
    assert_eq!(moved(outcome), (notes_tab.clone(), notes_panel.clone()));
    let snapshot = fixture.authority.projection.snapshot();
    let source = area(snapshot, &fixture.context_id);
    assert_eq!(source.tabs.len(), 1);
    assert_eq!(source.tabs[0].tab_id, notes_tab);
    assert_eq!(
        contents(snapshot, &fixture.context_id, &notes_panel),
        [terminal.as_str(), file.as_str()]
    );
}

/// A new Tab takes its `index` among the Area's Tabs before the move, counting a source Tab the
/// move closes, and joins the group of the Tab it follows; an index past the Tabs, or before a
/// pinned Tab the move leaves, is refused.
#[test]
fn a_new_tab_takes_its_index_among_the_tabs_before_the_move() {
    use orchbee_workbench_protocol::{
        TabGroup, TabGroupColor, WorkbenchTabGroupId, WorkbenchTabInsertIndex,
    };
    let mut fixture = fixture();
    let (tab_id, panel_id) = (fixture.tab_id.clone(), fixture.panel_id.clone());
    let (terminal, second, file) = (
        fixture.terminal.clone(),
        fixture.second.clone(),
        fixture.file.clone(),
    );
    let at = |index: Option<usize>| WorkbenchContentMoveDestination::NewTab {
        terminal_context_id: None,
        label: None,
        index: index.map(|index| WorkbenchTabInsertIndex::new(index).unwrap()),
    };
    let (second_tab, _) = moved(move_content(
        &mut fixture,
        10,
        (&tab_id, &panel_id),
        &second,
        at(None),
    ));
    let (file_tab, file_panel) = moved(move_content(
        &mut fixture,
        11,
        (&tab_id, &panel_id),
        &file,
        at(None),
    ));
    // The first Tab is pinned, and the other two share a group.
    let group = WorkbenchTabGroupId::parse(&identity(6000)).unwrap();
    let mut snapshot = fixture.authority.projection.snapshot().clone();
    let context = &mut snapshot.terminal_contexts[0];
    context.groups.push(TabGroup {
        color: TabGroupColor::Grey,
        group_id: group.clone(),
        label: String::new(),
    });
    context.tabs[0].pinned = true;
    for tab in &mut context.tabs[1..] {
        tab.group_id = Some(group.clone());
    }
    fixture.authority.projection = WorkbenchProjectionStore::load(
        &serialize_document(&WorkbenchProtocolDocument::Snapshot(snapshot)).unwrap(),
    )
    .unwrap();
    let revision = fixture.authority.projection.snapshot().revision;
    for (id, index, reason) in [
        (12, 4, WorkbenchRejectionReason::TabUnavailable),
        (13, 0, WorkbenchRejectionReason::TabMoveOrderConflict),
    ] {
        let outcome = move_content(
            &mut fixture,
            id,
            (&file_tab, &file_panel),
            &file,
            at(Some(index)),
        );
        assert!(
            matches!(outcome, WorkbenchCommandOutcome::Rejected { reason: refused, .. } if refused == reason),
            "{outcome:?}"
        );
    }
    assert_eq!(fixture.authority.projection.snapshot().revision, revision);

    // Past its own Tab, which closes, the file's new Tab stands where that Tab stood, in the group
    // of the Tab it follows.
    let (new_tab, _) = moved(move_content(
        &mut fixture,
        14,
        (&file_tab, &file_panel),
        &file,
        at(Some(3)),
    ));
    let tabs: Vec<_> = area(fixture.authority.projection.snapshot(), &fixture.context_id)
        .tabs
        .iter()
        .map(|tab| (tab.tab_id.clone(), tab.group_id.clone()))
        .collect();
    assert_eq!(
        tabs,
        [
            (tab_id.clone(), None),
            (second_tab, Some(group.clone())),
            (new_tab, Some(group)),
        ]
    );

    // The pinned Tab's only content may go first, since its Tab closes; the new Tab is unpinned.
    let (first_tab, _) = moved(move_content(
        &mut fixture,
        15,
        (&tab_id, &panel_id),
        &terminal,
        at(Some(0)),
    ));
    let snapshot = fixture.authority.projection.snapshot();
    let first = &area(snapshot, &fixture.context_id).tabs[0];
    assert_eq!(
        (&first.tab_id, first.pinned, first.group_id.as_ref()),
        (&first_tab, false, None)
    );
}
