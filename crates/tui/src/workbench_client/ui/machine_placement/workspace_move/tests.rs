//! What a Workspace's change of machine takes along, and what it leaves: nothing changes before the
//! person has answered, a program that runs is never stopped, and what the person put on another
//! machine stays there.

use super::*;
use crate::workbench_client::ui::test_support::snapshot;
use crate::workbench_client::ui::tests::no_server::NoServer;
use crate::workbench_client::ui::tests::ready::ready_ui_with_snapshot;
use crate::workbench_port::{ChangeWatch, RecordStream, WorkbenchPort};
use orchbee_connection_handshake::CapabilitySet;
use orchbee_workbench_protocol::{
    Panel, PanelNode, StreamMode, WorkbenchCommandOutcome as Outcome, WorkbenchCommandResult,
    WorkbenchRequestId, WorkspaceIdleMember, WorkspaceIdleResult,
};
use std::cell::{Cell, RefCell};
use std::collections::BTreeSet;
use std::io;
use std::rc::Rc;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

/// The content of the web page `Docs`.
const PAGE: &str = "0000000000000000000000000000d0c5";

/// A Session that keeps what the Client sends and answers when the test says so.
#[derive(Default)]
struct Session {
    requests: Cell<u128>,
    sent: RefCell<Vec<Sent>>,
}

/// One request, and where its reply arrives.
struct Sent {
    request: WorkbenchRequest,
    reply: Reply,
}

#[derive(Clone, Default)]
struct Reply(Rc<RefCell<Option<WorkbenchResponse>>>);

impl PendingReply for Reply {
    fn poll(&self) -> Option<Result<WorkbenchResponse, bool>> {
        self.0.take().map(Ok)
    }
}

impl WorkbenchPort for Session {
    fn is_local(&self) -> bool {
        true
    }
    fn session_capabilities(&self) -> Option<CapabilitySet> {
        None
    }
    fn request_id(&self) -> Result<WorkbenchRequestId, ()> {
        self.requests.set(self.requests.get() + 1);
        WorkbenchRequestId::parse(&format!("{:032x}", self.requests.get())).map_err(|_| ())
    }
    fn request(&self, request: &WorkbenchRequest, _: Instant) -> io::Result<Box<dyn PendingReply>> {
        let reply = Reply::default();
        self.sent.borrow_mut().push(Sent {
            request: request.clone(),
            reply: reply.clone(),
        });
        Ok(Box::new(reply))
    }
    fn subscribe(&self, _: &WorkbenchRequest, _: StreamMode) -> io::Result<Box<dyn RecordStream>> {
        Err(io::ErrorKind::Unsupported.into())
    }
    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Err(io::ErrorKind::Unsupported.into())
    }
    fn watch_publications(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Err(io::ErrorKind::Unsupported.into())
    }
}

impl Session {
    /// The requests since the last look, which are `N`.
    fn sent<const N: usize>(&self) -> [Sent; N] {
        <[Sent; N]>::try_from(self.sent.take()).unwrap_or_else(|sent| {
            let sent: Vec<_> = sent.into_iter().map(|sent| sent.request).collect();
            panic!("not {N} requests: {sent:?}")
        })
    }
}

impl Sent {
    fn command(&self) -> &WorkbenchCommand {
        let WorkbenchRequest::Command(command) = &self.request else {
            panic!("no command: {:?}", self.request);
        };
        command
    }

    /// Whether it changes the machine of the Workspace itself.
    fn changes_workspace(&self) -> bool {
        matches!(
            self.command().action,
            WorkbenchAction::WorkspaceSetMachine { .. }
        )
    }

    /// The Tab of the terminal it moves unless that runs something, or the page it moves unless
    /// that asks before it is left.
    fn moved(&self) -> String {
        match &self.command().action {
            WorkbenchAction::PanelSetMachineIfIdle { tab_id, .. } => tab_id.as_str().to_owned(),
            WorkbenchAction::WebContentSetMachine {
                content_id,
                leave_confirmed: false,
                ..
            } => content_id.as_str().to_owned(),
            action => panic!("no such move: {action:?}"),
        }
    }

    fn end(&self, outcome: Outcome) {
        self.reply
            .0
            .replace(Some(WorkbenchResponse::Command(WorkbenchCommandResult {
                protocol_version: ProtocolVersion,
                request_id: self.command().request_id.clone(),
                outcome,
            })));
    }

    fn done(&self) {
        self.end(Outcome::Unchanged {
            revision: self.command().expected_revision,
        });
    }

    fn reject(&self, reason: Rejection) {
        self.end(Outcome::Rejected {
            reason,
            revision: self.command().expected_revision,
        });
    }

    /// Answers which terminals run something: `members`.
    fn tell(&self, members: Vec<WorkspaceIdleMember>) {
        let WorkbenchRequest::WorkspaceIdle(request) = &self.request else {
            panic!("not the question which are idle: {:?}", self.request);
        };
        let outcome = if members.is_empty() {
            WorkspaceIdleOutcome::Idle {}
        } else {
            WorkspaceIdleOutcome::Busy { members }
        };
        self.reply.0.replace(Some(WorkbenchResponse::WorkspaceIdle(
            WorkspaceIdleResult {
                protocol_version: ProtocolVersion,
                request_id: request.request_id.clone(),
                session_id: request.session_id.clone(),
                workspace_id: request.workspace_id.clone(),
                outcome,
            },
        )));
    }
}

fn machine(seed: u64) -> WorkbenchPlacement {
    WorkbenchPlacement::parse(&format!("{seed:032x}")).unwrap()
}

/// The identity of the fixture's Tab `index`.
fn tab(index: usize) -> String {
    format!("{:032x}", 1000 + index * 10)
}

/// The Panel that is the whole of Tab `index`.
fn panel(source: &mut Snapshot, index: usize) -> &mut Panel {
    let PanelNode::Panel(panel) = &mut source.terminal_contexts[0].tabs[index].root else {
        unreachable!("a one-Panel Tab");
    };
    panel
}

/// The terminal of Tab `index`, as the Session names one that is not idle.
fn not_idle(source: &Snapshot, index: usize, reason: WorkspaceIdleReason) -> WorkspaceIdleMember {
    let tab = &source.terminal_contexts[0].tabs[index];
    let panel = tab.root.panels()[0];
    WorkspaceIdleMember {
        tab_id: tab.tab_id.clone(),
        panel_id: panel.panel_id.clone(),
        presentation_id: panel
            .sole_terminal()
            .unwrap()
            .primary_presentation
            .presentation_id
            .clone(),
        reason,
    }
}

/// On this computer the terminals `Tab 0`, `Tab 1` and `Tab 2` and the web page `Docs`; the person
/// put `Tab 3` on another machine.
fn workspace() -> Snapshot {
    let mut source = snapshot(5, 1);
    panel(&mut source, 3)
        .sole_terminal_mut()
        .unwrap()
        .primary_presentation
        .machine = Some(machine(0xc));
    panel(&mut source, 4).content = serde_json::from_value(serde_json::json!({
        "kind": "web",
        "contentId": PAGE,
        "machine": "local",
        "profile": { "kind": "default" },
        "title": "Docs",
        "url": "https://example.com/",
    }))
    .unwrap();
    source
}

/// A Client that shows `source` from a Session which tells what is idle, and the milliseconds its
/// clock has run.
fn client(source: Snapshot) -> (WorkbenchClientUi, Rc<Session>, Arc<AtomicU64>) {
    let (mut ui, _, _, elapsed) = ready_ui_with_snapshot(source);
    ui.set_agent_board_origin(Rc::new(NoServer::serving(&[WORKSPACE_IDLE])));
    let session = Rc::new(Session::default());
    ui.machine_placement.set_origin(session.clone());
    ui.page_commands.set_origin(session.clone());
    (ui, session, elapsed)
}

/// The person chooses `MacBook` for the Workspace.
fn choose_macbook(ui: &mut WorkbenchClientUi, takes_terminals: bool) {
    let snapshot = ui.state.as_ref().unwrap().cache().canonical_snapshot();
    let workspace = snapshot.navigation.workspaces[0].workspace_id.clone();
    ui.change_machine(Choice {
        level: Level::Workspace(workspace),
        machine: machine(0xa),
        takes_terminals,
        label: "MacBook".to_owned(),
        name: None,
    });
}

#[test]
fn nothing_changes_before_the_person_answers_nor_when_they_cancel() {
    let (mut ui, session, _) = client(workspace());
    choose_macbook(&mut ui, true);
    let [idle] = session.sent();
    idle.tell(Vec::new());
    ui.drive_machine_placement();
    assert!(matches!(
        ui.take_machine_question(),
        Some(Question::Workspace(_))
    ));
    ui.answer_machine_question(Answer::Cancel);
    ui.drive_machine_placement();
    let [] = session.sent();
    assert!(!ui.machine_placement.busy());
}

#[test]
fn the_idle_terminals_and_the_pages_follow_their_workspace_and_the_rest_stays() {
    let source = workspace();
    let runs = not_idle(&source, 2, WorkspaceIdleReason::Running);
    let (mut ui, session, _) = client(source);
    choose_macbook(&mut ui, true);
    let [idle] = session.sent();
    idle.tell(vec![runs]);
    ui.drive_machine_placement();
    let names = |names: &[&str]| -> Vec<String> { names.iter().map(ToString::to_string).collect() };
    assert_eq!(
        ui.take_machine_question(),
        Some(Question::Workspace(WorkspaceMove {
            workspace: "Workspace".to_owned(),
            to: "MacBook".to_owned(),
            pages: names(&["Docs"]),
            terminals: MovedTerminals::Told {
                idle: names(&["Tab 0", "Tab 1"]),
                running: names(&["Tab 2"]),
                unknown: Vec::new(),
            },
        }))
    );

    ui.answer_machine_question(Answer::Confirm { along: true });
    ui.drive_machine_placement();
    // The Workspace goes first, alone.
    let [workspace] = session.sent();
    assert!(workspace.changes_workspace());
    workspace.done();
    ui.drive_machine_placement();
    let moves: [Sent; 3] = session.sent();
    assert_eq!(
        moves.iter().map(Sent::moved).collect::<BTreeSet<_>>(),
        BTreeSet::from([tab(0), tab(1), PAGE.to_owned()])
    );
    for one in &moves {
        match one.moved() {
            // A program started there since.
            moved if moved == tab(1) => one.reject(Rejection::ConfirmationRequired),
            // The terminals' own moves change the layout under it.
            moved if moved == PAGE => one.end(Outcome::Rejected {
                reason: Rejection::RevisionMismatch,
                revision: WorkbenchRevision::new(9),
            }),
            _ => one.done(),
        }
    }
    ui.drive_machine_placement();
    let [again] = session.sent();
    assert_eq!(again.moved(), PAGE);
    assert_eq!(again.command().expected_revision, WorkbenchRevision::new(9));
    again.reject(Rejection::PageUnsaved);
    ui.drive_machine_placement();
    let [] = session.sent();
    assert!(!ui.machine_placement.busy());

    let view = ui.view();
    assert_eq!(
        view.notice(),
        Some(WorkbenchClientNotice::WorkspaceStayedBehind {
            terminals: 1,
            pages: 1
        })
    );
    let Some(NoticeContext::StayedBehind(stayed)) = view.notice_context() else {
        panic!("the notice names what stayed");
    };
    assert_eq!(
        *stayed,
        StayedBehind {
            running: names(&["Tab 1"]),
            asking: names(&["Docs"]),
            ..StayedBehind::default()
        }
    );
}

#[test]
fn a_workspace_that_could_not_change_takes_nothing_along() {
    let (mut ui, session, _) = client(workspace());
    choose_macbook(&mut ui, true);
    let [idle] = session.sent();
    idle.tell(Vec::new());
    ui.drive_machine_placement();
    ui.answer_machine_question(Answer::Confirm { along: true });
    let [workspace] = session.sent();
    workspace.end(Outcome::Unavailable {
        reason: Unavailable::MachineDisconnected,
    });
    ui.drive_machine_placement();
    let [] = session.sent();
    assert!(!ui.machine_placement.busy());
}

#[test]
fn no_terminal_moves_before_the_session_told_which_are_idle() {
    let source = workspace();
    let told = [
        not_idle(&source, 0, WorkspaceIdleReason::Unknown),
        not_idle(&source, 2, WorkspaceIdleReason::Running),
    ];
    let (mut ui, session, elapsed) = client(source);
    choose_macbook(&mut ui, true);
    let [idle] = session.sent();
    ui.drive_machine_placement();
    assert_eq!(ui.take_machine_question(), None);
    elapsed.store(WAIT.as_millis().try_into().unwrap(), Ordering::SeqCst);
    ui.drive_machine_placement();
    assert!(matches!(
        ui.take_machine_question(),
        Some(Question::Workspace(WorkspaceMove {
            terminals: MovedTerminals::Reading,
            ..
        }))
    ));

    ui.answer_machine_question(Answer::Confirm { along: true });
    let [workspace] = session.sent();
    workspace.done();
    ui.drive_machine_placement();
    let [page] = session.sent();
    assert_eq!(page.moved(), PAGE);
    page.done();
    idle.tell(told.into());
    ui.drive_machine_placement();
    let [terminal] = session.sent();
    assert_eq!(terminal.moved(), tab(1));
}

#[test]
fn a_change_that_can_take_nothing_along_is_made_unasked() {
    let source = snapshot(1, 1);
    let unknown = not_idle(&source, 0, WorkspaceIdleReason::Unknown);
    let (mut ui, session, _) = client(source);
    choose_macbook(&mut ui, true);
    let [idle] = session.sent();
    idle.tell(vec![unknown]);
    ui.drive_machine_placement();
    assert_eq!(ui.take_machine_question(), None);
    let [workspace] = session.sent();
    assert!(workspace.changes_workspace());

    // Nor is anything read for a machine that starts no terminal now.
    let (mut ui, session, _) = client(self::workspace());
    choose_macbook(&mut ui, false);
    assert_eq!(ui.take_machine_question(), None);
    let [workspace] = session.sent();
    assert!(workspace.changes_workspace());
}

#[test]
fn more_terminals_than_start_at_the_same_time_all_go_along() {
    let count = 2 * TERMINALS_AT_ONCE + 1;
    let (mut ui, session, _) = client(snapshot(count, 1));
    choose_macbook(&mut ui, true);
    let [idle] = session.sent();
    idle.tell(Vec::new());
    ui.drive_machine_placement();
    ui.answer_machine_question(Answer::Confirm { along: true });
    let [workspace] = session.sent();
    workspace.done();
    ui.drive_machine_placement();
    let mut moved = BTreeSet::new();
    while ui.machine_placement.busy() {
        let sent = session.sent.take();
        assert!((1..=TERMINALS_AT_ONCE).contains(&sent.len()));
        for one in sent {
            moved.insert(one.moved());
            one.done();
        }
        ui.drive_machine_placement();
    }
    assert_eq!(moved, (0..count).map(tab).collect());
    assert_eq!(ui.view().notice(), None);
}
