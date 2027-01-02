//! When the status line offers what a closed Workspace left on disk, and what takes the offer away.
use super::*;
use crate::client_view::{ClientAction, ClientView};
use crate::localization::Locale;
use crate::time::TestClock;
use crate::tui_hit_map::{HitMapBuilder, HitTarget};
use crate::tui_theme::Theme;
use crate::workbench_client::mailbox::{CommandMailbox, QueuedCommand};
use crate::workbench_client::ui::tests::membership::place_refresh;
use crate::workbench_client::ui::tests::no_server::NoServer;
use crate::workbench_client::ui::tests::ready::ready_ui_with_snapshot;
use crate::workbench_client::ui::tests::workspace_close::{receipt, reply_conditional};
use crate::workbench_client::ui::tests::workspace_setup::finish_preparation_with_directory;
use crate::workbench_state::workspace_close::WorkspaceCloseResult;
use crate::workbench_state::worktree_launch::addressed::test_support::{fixture, path, workspace};
use crate::workbench_state::worktree_launch::test_support::{cat_repository, repository};
use orchbee_connection_handshake::WORKTREE_SETS;
use orchbee_workbench_protocol::{
    RepositoriesScope, WorkbenchAction, WorkbenchRevision, WorkbenchTabCloseStatus,
    WorkbenchWorkspaceCloseReadOutcome, WorkspacePlacement,
};
use ratatui::{Terminal, backend::TestBackend};
use std::cell::RefCell;
use std::rc::Rc;
use std::sync::Arc;

/// The worktree that `Task` stands in, and the main checkout of its repository, where `Main` does.
const TASK: &str = "C:/trees/猫";
const MAIN: &str = "C:/repo";

/// A Client whose person is in neither of the Workspaces `Task` and `Main` of one Project.
struct Session {
    ui: WorkbenchClientUi,
    mailbox: Arc<CommandMailbox>,
    clock: TestClock,
    snapshot: Snapshot,
    /// The folders that the Client had read.
    asked: Rc<RefCell<Vec<String>>>,
    /// What lies there.
    found: Rc<RefCell<Vec<SurveyedRepository>>>,
}

/// Both, each under a name that a person gave it.
fn task_and_main() -> Snapshot {
    let mut snapshot = fixture();
    for (n, (label, folder)) in [("Task", TASK), ("Main", MAIN)].into_iter().enumerate() {
        snapshot.navigation.workspaces[n + 1].label = label.to_owned();
        snapshot.navigation.directories[n].path = path(folder);
    }
    snapshot
}

impl Session {
    fn new(capabilities: &[&str]) -> Self {
        Self::of(task_and_main(), capabilities)
    }

    fn of(snapshot: Snapshot, capabilities: &[&str]) -> Self {
        let (mut ui, mailbox, clock, _) = ready_ui_with_snapshot(snapshot.clone());
        let asked = Rc::new(RefCell::new(Vec::new()));
        let found = Rc::new(RefCell::new(vec![cat_repository()]));
        let (log, answers) = (Rc::clone(&asked), Rc::clone(&found));
        ui.set_agent_board_origin(Rc::new(NoServer::serving(capabilities).with_repositories(
            move |request| {
                let RepositoriesScope::Directory { path } = &request.scope else {
                    panic!("only the folder is read: {:?}", request.scope);
                };
                log.borrow_mut().push(path.as_str().to_owned());
                answers.borrow().clone()
            },
        )));
        Self {
            ui,
            mailbox,
            clock,
            snapshot,
            asked,
            found,
        }
    }

    /// The person closes the Workspace `n`, and the Client reads what it has to.
    fn close(&mut self, n: u128) {
        let closed = workspace(n);
        let revision = WorkbenchRevision::new(self.snapshot.revision.value() + 1);
        self.ui
            .apply_client_action(ClientAction::RequestWorkspaceCloseAt(closed.clone()));
        let navigation = &mut self.snapshot.navigation;
        let context = navigation.workspace(&closed).unwrap();
        let context = context.terminal_context_id.clone();
        navigation
            .workspaces
            .retain(|workspace| workspace.workspace_id != closed);
        navigation
            .workspace_order
            .retain(|workspace| *workspace != closed);
        self.snapshot
            .terminal_contexts
            .retain(|held| held.terminal_context_id != context);
        self.snapshot.revision = revision;
        let operation = self
            .mailbox
            .workspace_close_worker_loss()
            .unwrap()
            .operation;
        let mut result = receipt(&operation, true);
        if let WorkspaceCloseResult::WorkspaceObserved { outcome, .. } = &mut result
            && let WorkbenchWorkspaceCloseReadOutcome::Available { status, .. } = outcome.as_mut()
        {
            *status = WorkbenchTabCloseStatus::Closed { revision };
        }
        reply_conditional(
            &mut self.ui,
            &self.mailbox,
            &self.clock,
            self.snapshot.clone(),
            result,
        );
        self.settle();
    }

    fn settle(&mut self) {
        for _ in 0..3 {
            self.ui.tick();
        }
    }

    /// The Workspace `n` stands in `folder` from now on.
    fn place(&mut self, n: usize, folder: &str) {
        self.snapshot.navigation.directories[n].path = path(folder);
        self.snapshot.revision = WorkbenchRevision::new(self.snapshot.revision.value() + 1);
        let (lease, wait) = place_refresh(
            &mut self.ui,
            &self.mailbox,
            &self.clock,
            self.snapshot.clone(),
        );
        self.ui.tick();
        assert!(self.mailbox.take_deposited_reply(&wait).unwrap().is_some());
        self.mailbox.finish_lease(lease).unwrap();
        self.settle();
    }

    /// The answers that the next frame offers.
    fn offers(&mut self) -> Vec<LeftWorktreesAnswer> {
        let (width, height) = (100, 30);
        let mut terminal = Terminal::new(TestBackend::new(width, height)).unwrap();
        let mut hits = HitMapBuilder::new();
        let mut receipt = None;
        terminal
            .draw(|frame| {
                receipt = Some(crate::tui_render::render_terminal_shell(
                    frame,
                    &ClientView::new(width),
                    Locale::EnUs,
                    Some(self.ui.view()),
                    &Theme::rgb_test_dark(),
                    &mut hits,
                ));
            })
            .unwrap();
        self.ui.after_close_draw(receipt.unwrap());
        let hits = hits.finish();
        let mut answers = Vec::new();
        for x in 0..width {
            if let Some(HitTarget::LeftWorktreesButton(answer)) = hits.hit_target_at(x, height - 1)
                && answers.last() != Some(answer)
            {
                answers.push(*answer);
            }
        }
        answers
    }

    fn wait(&mut self, duration: Duration) {
        self.clock.advance(duration);
        self.ui.tick();
    }
}

#[test]
fn what_a_closed_workspace_left_is_offered_for_as_long_as_it_matters() {
    use LeftWorktreesAnswer::{Delete, Keep, Reopen};
    let offer = [Reopen, Delete, Keep];
    let mut session = Session::new(&[WORKTREE_SETS]);
    session.close(80);
    assert_eq!(*session.asked.borrow(), [TASK]);
    // Its time does not run before the person has it in front of them.
    session.wait(STANDS * 2);
    assert_eq!(session.offers(), offer);
    assert_eq!(session.ui.left_worktrees_line(), Some("Task"));
    session.wait(STANDS - Duration::from_millis(1));
    assert_eq!(session.offers(), offer);
    session.wait(Duration::from_millis(1));
    assert_eq!(session.offers(), []);

    // It starts anew after the person was in another window. A window that reports no focus counts as
    // theirs, and takes no terminal over.
    let mut session = Session::new(&[WORKTREE_SETS]);
    session.close(80);
    assert_eq!(session.offers(), offer);
    session.wait(STANDS / 2);
    session.ui.inherit_host_focus(Some(false));
    session.wait(STANDS);
    session.ui.inherit_host_focus(None);
    session.wait(STANDS / 2);
    session.wait(STANDS / 2);
    assert_eq!(session.offers(), offer);
    session.wait(STANDS);
    assert_eq!(session.offers(), []);

    // Another Workspace opened the folder.
    let mut session = Session::new(&[WORKTREE_SETS]);
    session.close(80);
    assert_eq!(session.offers(), offer);
    session.place(1, TASK);
    assert_eq!(session.offers(), []);

    // Another Workspace closed, and left nothing but the main checkout.
    let mut session = Session::new(&[WORKTREE_SETS]);
    session.close(80);
    assert_eq!(session.offers(), offer);
    session.close(81);
    assert_eq!(*session.asked.borrow(), [TASK, MAIN]);
    assert_eq!(session.offers(), []);

    // Without `worktree-sets` no Server can say what lies in a folder, nor delete it.
    let mut session = Session::new(&[]);
    session.close(80);
    assert!(session.asked.borrow().is_empty());
    assert_eq!(session.offers(), []);
}

#[test]
fn a_reopened_workspace_takes_the_project_of_the_closed_one_and_its_name_where_it_was_given() {
    for (automatic, name) in [(false, "Task"), (true, "猫")] {
        let mut snapshot = task_and_main();
        snapshot.navigation.workspaces[1].automatic_label = automatic;
        let project_id = snapshot.navigation.workspaces[1].project_id.clone();
        let mut session = Session::of(snapshot, &[WORKTREE_SETS]);
        session.close(80);
        session
            .ui
            .apply_client_action(ClientAction::LeftWorktrees(LeftWorktreesAnswer::Reopen));
        finish_preparation_with_directory(
            &mut session.ui,
            &session.mailbox,
            &session.clock,
            &session.snapshot,
            false,
            Some(path(TASK)),
        );
        let lease = session.mailbox.try_recv().unwrap().unwrap();
        let QueuedCommand::WorkspaceSetup(marker) = lease.record() else {
            panic!("one launch");
        };
        let WorkbenchAction::WorkspaceLaunch {
            placement,
            label,
            automatic_label,
            options,
            ..
        } = &marker.0.command.action
        else {
            panic!("one launch");
        };
        let project_id = project_id.unwrap();
        assert_eq!(*placement, WorkspacePlacement::Project { project_id });
        assert_eq!((label.as_str(), *automatic_label), (name, automatic));
        assert_eq!(options.cwd, Some(path(TASK)));
    }
}

/// A question that was turned down, as a deletion that stopped, leaves files that are read anew.
#[test]
fn the_offer_comes_back_with_what_is_left_after_a_question_about_it() {
    let (api, web) = ("C:/trees/猫/api", "C:/trees/猫/web");
    let set = [
        repository("C:/code/api", &[(api, "feature")]),
        repository("C:/code/web", &[(web, "feature")]),
    ];
    let mut session = Session::new(&[WORKTREE_SETS]);
    session.found.replace(set.to_vec());
    session.close(80);
    assert!(!session.offers().is_empty());
    let asked_about = |session: &mut Session| {
        session
            .ui
            .apply_client_action(ClientAction::LeftWorktrees(LeftWorktreesAnswer::Delete));
        let view = session.ui.view().worktree().unwrap();
        let removal = view.removal().unwrap();
        assert!(!removal.closes());
        let worktrees = removal.worktrees.iter();
        worktrees
            .map(|worktree| worktree.path.as_str().to_owned())
            .collect::<Vec<_>>()
    };
    assert_eq!(asked_about(&mut session), [api, web]);
    assert_eq!(session.offers(), [], "the question has it");

    session.found.replace(vec![set[1].clone()]);
    let token = session.ui.view().worktree().unwrap().token();
    session.ui.dismiss_worktree(token);
    session.settle();
    assert_eq!(*session.asked.borrow(), [TASK, TASK]);
    assert!(!session.offers().is_empty());
    assert_eq!(asked_about(&mut session), [web]);
}
