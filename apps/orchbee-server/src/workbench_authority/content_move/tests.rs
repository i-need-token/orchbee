//! `content.move` across its destinations: a new Panel beside a Tab, a new Tab and a new floating
//! Area, with the source Panel closing behind it and the containers that leaves empty.

use super::*;
use crate::test_support::WorkbenchFixture;
use crate::workbench_authority::{WorkbenchGrant, WorkbenchReadOrNavigationRequest};
use crate::workbench_projection::WorkbenchProjectionStore;
use orchbee_workbench_protocol::{
    FileContent, FileContentEditor, Presentation, PresentationBinding, ProtocolVersion, SessionId,
    TerminalContent, TerminalId, TerminalPresentationId, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchLabel, WorkbenchPanelSplitDirection, WorkbenchPlacement,
    WorkbenchProtocolDocument, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse, WorkerId,
    serialize_document,
};

/// A Tab of the fixture, its only Panel, and the content that Panel holds.
#[derive(Clone)]
struct Held {
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
    content_id: WorkbenchContentId,
}

struct Fixture {
    authority: WorkbenchAuthority,
    grant: WorkbenchGrant,
    context_id: WorkbenchTerminalContextId,
    terminal: Held,
    second: Held,
    file: Held,
}

/// One Workspace whose Area holds three Tabs, each with one Panel: a terminal, a second terminal
/// and a file.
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
    let PanelNode::Panel(panel) = &context.tabs[0].root else {
        panic!("one Panel")
    };
    let terminal = Held {
        tab_id: context.tabs[0].tab_id.clone(),
        panel_id: panel.panel_id.clone(),
        content_id: WorkbenchContentId::parse(panel.content.identity()).unwrap(),
    };
    let second_presentation = TerminalPresentationId::parse(&identity(5000)).unwrap();
    let second = Held {
        tab_id: WorkbenchTabId::parse(&identity(5002)).unwrap(),
        panel_id: WorkbenchPanelId::parse(&identity(5003)).unwrap(),
        content_id: WorkbenchContentId::parse(second_presentation.as_str()).unwrap(),
    };
    let file = Held {
        tab_id: WorkbenchTabId::parse(&identity(5004)).unwrap(),
        panel_id: WorkbenchPanelId::parse(&identity(5005)).unwrap(),
        content_id: WorkbenchContentId::parse(&identity(5001)).unwrap(),
    };
    let tab = |held: &Held, label: &str, content| Tab {
        machine: None,
        automatic_label: false,
        label: label.to_owned(),
        tab_id: held.tab_id.clone(),
        group_id: None,
        pinned: false,
        root: PanelNode::Panel(Panel {
            content,
            panel_id: held.panel_id.clone(),
        }),
    };
    context.tabs.push(tab(
        &second,
        "second",
        PanelContent::Terminal(TerminalContent {
            child_presentations: Vec::new(),
            primary_presentation: Presentation {
                conversation_title: None,
                new_conversation: None,
                machine: None,
                custom_label: None,
                binding: Some(PresentationBinding {
                    worker_id: WorkerId::parse(&identity(2000)).unwrap(),
                    terminal_id: TerminalId::parse(&identity(750)).unwrap(),
                }),
                label: "second".to_owned(),
                presentation_id: second_presentation,
                launch_failure: None,
                agent_draft: None,
                agent_not_resumed: None,
                agent_start_failure: None,
                launch_program: None,
            },
        }),
    ));
    context.tabs.push(tab(
        &file,
        "notes.md",
        PanelContent::File(FileContent {
            content_id: file.content_id.clone(),
            editor: Some(FileContentEditor::parse("{}").unwrap()),
            label: "notes.md".to_owned(),
            machine: WorkbenchPlacement::of(None),
            path: None,
        }),
    ));
    authority.projection = WorkbenchProjectionStore::load(
        &serialize_document(&WorkbenchProtocolDocument::Snapshot(snapshot)).unwrap(),
    )
    .unwrap();
    Fixture {
        authority,
        grant,
        context_id,
        terminal,
        second,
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

/// The identity of the content `panel_id` holds.
fn content(
    snapshot: &Snapshot,
    context_id: &WorkbenchTerminalContextId,
    panel_id: &WorkbenchPanelId,
) -> String {
    area(snapshot, context_id)
        .tabs
        .iter()
        .find_map(|tab| tab.root.panel(panel_id))
        .unwrap()
        .content
        .identity()
        .to_owned()
}

#[test]
fn a_content_moves_to_every_destination_and_emptied_containers_close() {
    let mut fixture = fixture();
    let (terminal, second, file) = (
        fixture.terminal.clone(),
        fixture.second.clone(),
        fixture.file.clone(),
    );

    // Beside the whole Tab its own Panel fills, a content would stand where it stood.
    let beside_own_tab = WorkbenchContentMoveDestination::Split {
        terminal_context_id: None,
        tab_id: file.tab_id.clone(),
        target_panel_id: None,
        direction: WorkbenchPanelSplitDirection::Right,
    };
    assert!(matches!(
        move_content(
            &mut fixture,
            10,
            (&file.tab_id, &file.panel_id),
            &file.content_id,
            beside_own_tab,
        ),
        WorkbenchCommandOutcome::Unchanged { .. }
    ));

    // A new Panel beside the first Tab takes the second terminal, running where it ran, and its
    // emptied Tab closes.
    let cursor = fixture.authority.last_identity;
    let split = WorkbenchContentMoveDestination::Split {
        terminal_context_id: None,
        tab_id: terminal.tab_id.clone(),
        target_panel_id: None,
        direction: WorkbenchPanelSplitDirection::Right,
    };
    let (split_tab, beside) = moved(move_content(
        &mut fixture,
        11,
        (&second.tab_id, &second.panel_id),
        &second.content_id,
        split,
    ));
    assert_eq!(split_tab, terminal.tab_id);
    assert_eq!(fixture.authority.last_identity, cursor + 4);
    let snapshot = fixture.authority.projection.snapshot();
    assert_eq!(
        content(snapshot, &fixture.context_id, &beside),
        second.content_id.as_str()
    );
    let tabs: Vec<_> = area(snapshot, &fixture.context_id)
        .tabs
        .iter()
        .map(|tab| tab.tab_id.clone())
        .collect();
    assert_eq!(tabs, [terminal.tab_id.clone(), file.tab_id.clone()]);

    // A new Tab takes the file under the label it names.
    let new_tab = WorkbenchContentMoveDestination::NewTab {
        terminal_context_id: None,
        label: Some(WorkbenchLabel::parse("notes").unwrap()),
        index: None,
    };
    let (notes_tab, _) = moved(move_content(
        &mut fixture,
        12,
        (&file.tab_id, &file.panel_id),
        &file.content_id,
        new_tab,
    ));
    let snapshot = fixture.authority.projection.snapshot();
    let tabs = &area(snapshot, &fixture.context_id).tabs;
    assert_eq!(tabs.len(), 2);
    assert_eq!(
        (
            tabs[1].tab_id.clone(),
            tabs[1].label.as_str(),
            tabs[1].automatic_label
        ),
        (notes_tab, "notes", false)
    );

    // The second terminal floats: its Panel closes and the split collapses, and the Workspace
    // keeps the Area of Tabs it leaves.
    let (float_tab, float_panel) = moved(move_content(
        &mut fixture,
        13,
        (&terminal.tab_id, &beside),
        &second.content_id,
        WorkbenchContentMoveDestination::Float { raised: false },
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
        content(snapshot, floating[0], &float_panel),
        second.content_id.as_str()
    );
    let source = area(snapshot, &fixture.context_id);
    assert!(
        matches!(&source.tabs[0].root, PanelNode::Panel(panel) if panel.panel_id == terminal.panel_id)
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
            (&file.tab_id, &file.panel_id),
            &file.content_id,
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
        (&file.tab_id, &file.panel_id),
        &file.content_id,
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
            (terminal.tab_id.clone(), None),
            (second.tab_id.clone(), Some(group.clone())),
            (new_tab, Some(group)),
        ]
    );

    // The pinned Tab's only content may go first, since its Tab closes; the new Tab is unpinned.
    let (first_tab, _) = moved(move_content(
        &mut fixture,
        15,
        (&terminal.tab_id, &terminal.panel_id),
        &terminal.content_id,
        at(Some(0)),
    ));
    let snapshot = fixture.authority.projection.snapshot();
    let first = &area(snapshot, &fixture.context_id).tabs[0];
    assert_eq!(
        (&first.tab_id, first.pinned, first.group_id.as_ref()),
        (&first_tab, false, None)
    );
}
