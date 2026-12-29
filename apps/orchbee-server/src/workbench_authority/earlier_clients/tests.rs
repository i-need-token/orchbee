//! A Client without `workbench-areas` reads each Workspace's first Area of Tabs alone and only the
//! Panels holding a terminal, and one without the capability of a kind of content reads no content
//! of that kind. The publications of each lead from what it read before to what it reads now, its
//! events say nothing of what it cannot read, and a close of something it cannot read is refused.

use super::*;
use crate::ContentKinds;
use crate::test_support::WorkbenchFixture;
use crate::workbench_authority::{WorkbenchGrant, WorkbenchReadOrNavigationRequest, identity};
use orchbee_workbench_protocol::WorkbenchAction;
use orchbee_workbench_protocol::{
    FileContentEditor, PresentationBinding, ProtocolVersion, PublicationReadIntent,
    SemanticEventFilter, SemanticEventKind, SemanticEventMatch, SemanticEventScope, SessionId,
    SnapshotReadIntent, TerminalId, WebContentAddress, WebContentProfileChoice, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchFileOpenDestination, WorkbenchLabel, WorkbenchPlacement,
    WorkbenchPublicationDocument, WorkbenchPublicationOutcome, WorkbenchRequestId,
    WorkbenchResponse, WorkbenchSnapshotOutcome, WorkbenchWebOpenDestination, WorkbenchWorkspaceId,
    WorkerId, apply_workbench_delta,
};

fn command(authority: &WorkbenchAuthority, id: u128, action: WorkbenchAction) -> WorkbenchRequest {
    WorkbenchRequest::Command(WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(id)).unwrap(),
        session_id: authority.session_id().clone(),
        expected_revision: authority.projection.snapshot().revision,
        action,
    })
}

fn execute(
    authority: &mut WorkbenchAuthority,
    request: WorkbenchRequest,
    reader: PublicationReader,
) -> WorkbenchResponse {
    let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone());
    let request = WorkbenchReadOrNavigationRequest::try_from(request).unwrap();
    authority.execute(Some(&grant), request.for_reader(reader))
}

fn command_outcome(
    authority: &mut WorkbenchAuthority,
    id: u128,
    action: WorkbenchAction,
) -> WorkbenchCommandOutcome {
    let request = command(authority, id, action);
    match execute(authority, request, PublicationReader::Full) {
        WorkbenchResponse::Command(result) => result.outcome,
        other => panic!("a command result: {other:?}"),
    }
}

/// What `reader` reads now, and what the publications since `before` make of what it read then.
fn read_and_replayed(
    authority: &mut WorkbenchAuthority,
    before: Snapshot,
    reader: PublicationReader,
) -> (Snapshot, Snapshot) {
    let read = WorkbenchRequest::SnapshotRead(SnapshotReadIntent {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(14)).unwrap(),
    });
    let WorkbenchResponse::Snapshot(result) = execute(authority, read, reader) else {
        panic!("a snapshot result")
    };
    let WorkbenchSnapshotOutcome::Available { snapshot: now } = result.outcome else {
        panic!("an available snapshot")
    };
    let read = WorkbenchRequest::PublicationRead(PublicationReadIntent {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&identity(15)).unwrap(),
        known_revision: before.revision,
    });
    let WorkbenchResponse::Publication(result) = execute(authority, read, reader) else {
        panic!("a publication result")
    };
    let WorkbenchPublicationOutcome::Published { publications } = result.outcome else {
        panic!("published")
    };
    let replayed = publications.iter().fold(before, |read, publication| {
        let WorkbenchPublicationDocument::Delta(delta) = publication else {
            panic!("a delta")
        };
        apply_workbench_delta(&read, delta).unwrap()
    });
    (now, replayed)
}

fn open(
    workspace_id: &WorkbenchWorkspaceId,
    editor: &str,
    destination: WorkbenchFileOpenDestination,
) -> WorkbenchAction {
    WorkbenchAction::FileContentOpen {
        workspace_id: workspace_id.clone(),
        machine: WorkbenchPlacement::Local,
        label: WorkbenchLabel::parse("notes.md").unwrap(),
        editor: FileContentEditor::parse(editor).unwrap(),
        path: None,
        destination,
    }
}

#[test]
fn a_client_without_areas_reads_first_areas_and_terminals_and_closes_nothing_it_cannot_read() {
    let mut authority =
        WorkbenchAuthority::workspace_fixture(SessionId::parse(&identity(100)).unwrap()).unwrap();
    authority
        .append_fixture_tab(PresentationBinding {
            worker_id: WorkerId::parse(&identity(2000)).unwrap(),
            terminal_id: TerminalId::parse(&identity(700)).unwrap(),
        })
        .unwrap();
    let before = authority.projection.snapshot().clone();
    let workspace_id = before.navigation.workspaces[0].workspace_id.clone();
    let context = &before.terminal_contexts[0];
    let (context_id, tab_id) = (
        context.terminal_context_id.clone(),
        context.tabs[0].tab_id.clone(),
    );
    let panel_id = context.tabs[0].root.panels()[0].panel_id.clone();
    let closes = [
        WorkbenchAction::PanelClose {
            terminal_context_id: context_id.clone(),
            tab_id: tab_id.clone(),
            panel_id: panel_id.clone(),
            presentation_id: None,
            leave_confirmed: false,
        },
        WorkbenchAction::TabCloseIfIdle {
            terminal_context_id: context_id.clone(),
            tab_id: tab_id.clone(),
            leave_confirmed: false,
        },
        WorkbenchAction::WorkspaceClose {
            workspace_id: workspace_id.clone(),
            leave_confirmed: false,
        },
    ];
    for action in &closes {
        assert!(!authority.closes_unread(
            &command(&authority, 9, action.clone()),
            PublicationReader::WithoutAreas,
        ));
    }
    let [terminal_panel_close, ..] = closes.clone();
    let journal = authority.event_journal();
    let cursor = journal.head().unwrap();

    // A file opens as a new Tab of the first Area, and another in a floating Area.
    let beside = open(
        &workspace_id,
        r#"{"resource":"a.md"}"#,
        WorkbenchFileOpenDestination::NewTab {
            terminal_context_id: context_id.clone(),
            index: None,
        },
    );
    let floating = open(
        &workspace_id,
        r#"{"resource":"b.md"}"#,
        WorkbenchFileOpenDestination::Float {},
    );
    let mut opened = Vec::new();
    for (id, action) in [(10, beside), (11, floating)] {
        match command_outcome(&mut authority, id, action) {
            WorkbenchCommandOutcome::FileContentOpened {
                tab_id, panel_id, ..
            } => opened.push((tab_id, panel_id)),
            other => panic!("a file content: {other:?}"),
        }
    }
    // The terminal's Panel stays whole, while the file's Panel, its Tab and the Workspace hold
    // what such a Client cannot read.
    assert!(!authority.closes_unread(
        &command(&authority, 12, terminal_panel_close),
        PublicationReader::WithoutAreas,
    ));
    let (file_tab, file_panel) = opened.swap_remove(0);
    for action in [
        WorkbenchAction::PanelClose {
            terminal_context_id: context_id.clone(),
            tab_id: file_tab.clone(),
            panel_id: file_panel,
            presentation_id: None,
            leave_confirmed: false,
        },
        WorkbenchAction::TabCloseIfIdle {
            terminal_context_id: context_id.clone(),
            tab_id: file_tab,
            leave_confirmed: false,
        },
        WorkbenchAction::WorkspaceClose {
            workspace_id: workspace_id.clone(),
            leave_confirmed: false,
        },
    ] {
        assert!(authority.closes_unread(
            &command(&authority, 12, action),
            PublicationReader::WithoutAreas,
        ));
    }
    let every: Vec<_> = SemanticEventKind::ALL
        .iter()
        .filter(|kind| {
            !matches!(
                kind,
                SemanticEventKind::PaneOutputMatched | SemanticEventKind::PaneScrollChanged
            )
        })
        .map(|kind| SemanticEventFilter::Event {
            event: *kind,
            scope: SemanticEventScope::All {},
            condition: SemanticEventMatch::Any {},
        })
        .collect();
    let events = |areas| {
        let reader = if areas {
            PublicationReader::Full
        } else {
            PublicationReader::WithoutAreas
        };
        let page = journal.read(&cursor, &every, 32, reader).unwrap();
        page.events
            .into_iter()
            .map(|event| event.event)
            .collect::<Vec<_>>()
    };
    assert!(events(false).is_empty());
    assert!(events(true).contains(&SemanticEventKind::TabCreated));
    let floating_context =
        authority.projection.snapshot().navigation.workspaces[0].terminal_contexts()[1].clone();
    let floating_tab = WorkbenchAction::TabClose {
        terminal_context_id: floating_context,
        tab_id: tab_id.clone(),
        leave_confirmed: false,
    };
    assert!(authority.closes_unread(
        &command(&authority, 13, floating_tab),
        PublicationReader::WithoutAreas,
    ));

    let (now, replayed) = read_and_replayed(
        &mut authority,
        before.clone(),
        PublicationReader::WithoutAreas,
    );
    assert_eq!(now.revision, authority.projection.snapshot().revision);
    assert!(now.navigation.workspaces[0].layout.is_none());
    assert_eq!(now.terminal_contexts, before.terminal_contexts);
    assert_eq!(replayed, now);
}

/// A Client of the release before `workbench-usage` knows web pages and the pages of ports and
/// processes, but no usage page.
#[test]
fn a_client_that_knows_no_usage_page_reads_the_session_without_it_and_does_not_close_it() {
    let mut authority =
        WorkbenchAuthority::workspace_fixture(SessionId::parse(&identity(100)).unwrap()).unwrap();
    authority
        .append_fixture_tab(PresentationBinding {
            worker_id: WorkerId::parse(&identity(2000)).unwrap(),
            terminal_id: TerminalId::parse(&identity(700)).unwrap(),
        })
        .unwrap();
    let before = authority.projection.snapshot().clone();
    let workspace_id = before.navigation.workspaces[0].workspace_id.clone();
    let earlier =
        PublicationReader::of(true, ContentKinds::WEB_PAGES.with(ContentKinds::PROCESSES));
    let open = WorkbenchAction::UsageContentOpen {
        workspace_id: workspace_id.clone(),
        raised: true,
    };
    let WorkbenchCommandOutcome::UsageContentOpened {
        terminal_context_id,
        tab_id,
        existing: false,
        ..
    } = command_outcome(&mut authority, 10, open.clone())
    else {
        panic!("a new usage page")
    };
    let WorkbenchCommandOutcome::UsageContentOpened {
        tab_id: shown,
        existing: true,
        ..
    } = command_outcome(&mut authority, 11, open)
    else {
        panic!("the usage page the Workspace has")
    };
    assert_eq!(shown, tab_id);

    let (now, replayed) = read_and_replayed(&mut authority, before.clone(), earlier);
    assert_eq!(now.revision, authority.projection.snapshot().revision);
    assert_eq!(now.navigation, before.navigation);
    assert_eq!(now.terminal_contexts, before.terminal_contexts);
    assert_eq!(replayed, now);
    let (whole, replayed) = read_and_replayed(&mut authority, before, PublicationReader::Full);
    assert_eq!(&whole, authority.projection.snapshot());
    assert_eq!(replayed, whole);

    for close in [
        WorkbenchAction::TabClose {
            terminal_context_id,
            tab_id,
            leave_confirmed: false,
        },
        WorkbenchAction::WorkspaceClose {
            workspace_id,
            leave_confirmed: false,
        },
    ] {
        let close = command(&authority, 12, close);
        assert!(authority.closes_unread(&close, earlier));
        assert!(!authority.closes_unread(&close, PublicationReader::Full));
    }
}

/// A page goes from the web to a file and back while it stays the same content.
#[test]
fn a_client_that_knows_no_page_of_a_file_reads_a_page_only_while_it_shows_the_web() {
    let mut authority =
        WorkbenchAuthority::workspace_fixture(SessionId::parse(&identity(100)).unwrap()).unwrap();
    authority
        .append_fixture_tab(PresentationBinding {
            worker_id: WorkerId::parse(&identity(2000)).unwrap(),
            terminal_id: TerminalId::parse(&identity(700)).unwrap(),
        })
        .unwrap();
    let others = ContentKinds::PROCESSES.with(ContentKinds::USAGE);
    // Each reader, and whether it reads the page while it shows the web and while it shows a file.
    let mut readers = [
        (PublicationReader::Full, true, true),
        (
            PublicationReader::of(true, others.with(ContentKinds::WEB_PAGES)),
            true,
            false,
        ),
        (
            PublicationReader::of(true, others.with(ContentKinds::LOCAL_PAGES)),
            false,
            false,
        ),
    ]
    .map(|(reader, web, file)| (reader, web, file, authority.projection.snapshot().clone()));
    let mut follow = |authority: &mut WorkbenchAuthority, shows_file: bool| {
        for (reader, web, file, read) in &mut readers {
            let (now, replayed) = read_and_replayed(authority, read.clone(), *reader);
            assert_eq!(replayed, now);
            let pages = now
                .terminal_contexts
                .iter()
                .flat_map(|context| &context.tabs)
                .flat_map(|tab| tab.root.panels())
                .filter(|panel| panel.content.web().is_some())
                .count();
            assert_eq!(
                pages == 1,
                if shows_file { *file } else { *web },
                "{reader:?}"
            );
            *read = now;
        }
    };

    let workspace = authority.projection.snapshot().navigation.workspaces[0].clone();
    let open = WorkbenchAction::WebContentOpen {
        workspace_id: workspace.workspace_id,
        machine: WorkbenchPlacement::Local,
        profile: WebContentProfileChoice::Default {},
        url: WebContentAddress::parse("https://example.com/")
            .and_then(|address| address.members().0),
        file_url: None,
        opener: None,
        adopt: None,
        destination: WorkbenchWebOpenDestination::NewTab {
            terminal_context_id: workspace.terminal_context_id,
            index: None,
        },
    };
    let WorkbenchCommandOutcome::WebContentOpened {
        content_id,
        terminal_context_id,
        tab_id,
        ..
    } = command_outcome(&mut authority, 10, open)
    else {
        panic!("a new page")
    };
    let close = WorkbenchAction::TabClose {
        terminal_context_id,
        tab_id,
        leave_confirmed: false,
    };
    let earlier = PublicationReader::of(true, others.with(ContentKinds::WEB_PAGES));
    follow(&mut authority, false);
    for (address, shows_file) in [
        ("file:///home/me/index.html", true),
        ("https://example.com/", false),
    ] {
        authority.update_web_content(&content_id, WebContentAddress::parse(address), None);
        follow(&mut authority, shows_file);
        let close = command(&authority, 12, close.clone());
        assert_eq!(authority.closes_unread(&close, earlier), shows_file);
    }
}
