use super::super::Origin;
use super::*;
use crate::action_menu::{MenuDraw, MenuToken, PROJECT_ACTIONS};
use crate::client_view::{KeyCode, KeyEvent, Modifiers};
use crate::tui_presentation::ModalPresentation;
use crate::workbench_client::ui::tests::{context_selection, ready};
use crate::workbench_state::worktree_launch::WorktreeStage;
use crate::workbench_state::worktree_launch::addressed::test_support::{fixture, workspace};
use crate::workbench_state::worktree_launch::test_support::{confirm, path, removal, repository};
use orchbee_workbench_protocol::{
    SurveyedRepository, WorkbenchLabel, WorktreeIntent, WorktreeSelector, WorktreeSource,
    WorktreeWorkspaceAssociation,
};

/// Where the Workspace of these tests stands.
const DIRECTORY: &str = "C:/first-repository";

fn draw(ui: &mut WorkbenchClientUi) -> MenuToken {
    let view = ui.view();
    let menu = view.action_menu().unwrap();
    let draw = MenuDraw {
        token: menu.token,
        selected: menu.selected,
        candidate_visible: !menu.candidate_hidden,
        first: 0,
        visible_rows: menu.actions.len(),
        result_actions: menu.result_actions.to_vec(),
    };
    let token = draw.token;
    ui.after_action_menu_draw(Some(ModalPresentation::Presented(draw)));
    token
}

/// Presents the open menu, presses one key and settles any submenu it opened.
fn press(ui: &mut WorkbenchClientUi, code: KeyCode) {
    draw(ui);
    ui.capture_action_menu_key(KeyEvent::press(code, Modifiers::NONE));
    assert!(ui.take_action_menu_action(false).is_none(), "{code:?}");
}

/// Chooses the row that `action` names, which has no effect outside the menu and its surfaces.
fn choose(ui: &mut WorkbenchClientUi, action: &MenuAction) {
    let token = draw(ui);
    let source = ui.view().action_menu().unwrap().source.clone();
    let index = row(ui, action);
    ui.activate_action_menu_row(&source, token, index);
    assert!(ui.take_action_menu_action(false).is_none(), "{action:?}");
}

fn rows(ui: &WorkbenchClientUi) -> Vec<MenuAction> {
    ui.view().action_menu().unwrap().actions.to_vec()
}

fn row(ui: &WorkbenchClientUi, action: &MenuAction) -> usize {
    rows(ui).iter().position(|row| row == action).unwrap()
}

fn unavailable(
    ui: &WorkbenchClientUi,
    action: &MenuAction,
) -> Option<crate::action_menu::MenuUnavailable> {
    let index = row(ui, action);
    ui.view().action_menu().unwrap().unavailable[index]
}

/// The candidate a person sees: none while it is hidden.
fn candidate(ui: &WorkbenchClientUi) -> Option<MenuAction> {
    let view = ui.view();
    let menu = view.action_menu()?;
    (!menu.candidate_hidden).then(|| menu.actions[menu.selected].clone())
}

/// Whether the open menu has the two rows about branches, which come and go together.
fn names_branches(ui: &WorkbenchClientUi) -> bool {
    let rows = rows(ui);
    let [new, existing] =
        [MenuAction::NewWorktree, MenuAction::OpenWorktree].map(|action| rows.contains(&action));
    assert_eq!(new, existing);
    new
}

/// The branches that the open list names.
fn listed(ui: &WorkbenchClientUi) -> Vec<String> {
    rows(ui)
        .iter()
        .filter_map(|action| match action {
            MenuAction::OpenBranch(branch) => Some(branch.name().to_owned()),
            _ => None,
        })
        .collect()
}

/// The row of the branch `name` in the open list.
fn branch_row(ui: &WorkbenchClientUi, name: &str) -> MenuAction {
    rows(ui)
        .into_iter()
        .find(|action| matches!(action, MenuAction::OpenBranch(branch) if branch.name() == name))
        .unwrap()
}

/// Answers the read that the open menu waits for with the repositories in reach.
fn settle(ui: &mut WorkbenchClientUi, found: Result<Vec<SurveyedRepository>, WorktreeNotice>) {
    let source = ui.menus.survey_wanted().unwrap().clone();
    let found = found.and_then(|repositories| {
        Survey::found(source.clone(), None, repositories).ok_or(WorktreeNotice::NotRepository)
    });
    ui.settle_sidebar_survey(&source, &found);
}

/// The repository that the Workspace of these tests stands in, on `main`, with a worktree of the
/// branch 猫 that nobody has open.
fn first_repository() -> SurveyedRepository {
    let mut found = repository(DIRECTORY, &[("C:/trees/猫", "猫")]);
    found.checkouts[0]
        .workspaces
        .push(WorktreeWorkspaceAssociation {
            project_id: None,
            workspace_id: workspace(80),
            label: WorkbenchLabel::parse("first").unwrap(),
        });
    found
}

/// A Session whose Workspace `workspace(80)`, in no Project and not the one the person is in,
/// stands in a folder of its own, with the target of its menu.
fn ungrouped() -> (
    WorkbenchClientUi,
    std::sync::Arc<crate::workbench_client::mailbox::CommandMailbox>,
    crate::time::TestClock,
    MenuTarget,
) {
    let mut snapshot = fixture();
    let member = snapshot
        .navigation
        .workspaces
        .iter_mut()
        .find(|known| known.workspace_id == workspace(80))
        .unwrap();
    member.project_id = None;
    member.automatic_label = true;
    let location = ClientContextLocation::Workspace {
        workspace_id: member.workspace_id.clone(),
        terminal_context_id: member.terminal_context_id.clone(),
    };
    let (ui, mailbox, clock, _) = ready::ready_ui_with_snapshot(snapshot);
    (ui, mailbox, clock, MenuTarget::Workspace(location))
}

/// That Workspace with its menu open.
fn opened() -> WorkbenchClientUi {
    let (mut ui, _, _, target) = ungrouped();
    assert!(ui.open_action_menu(target, None, false));
    ui
}

/// That Workspace with its menu opened from a sidebar row that shows Git facts for `directory`.
fn opened_on_sidebar_git(directory: &str) -> WorkbenchClientUi {
    let (mut ui, _, _, target) = ungrouped();
    ui.observe_sidebar_git(Some(path(directory)));
    assert!(ui.open_action_menu(target, None, false));
    ui
}

fn project_target(ui: &WorkbenchClientUi) -> MenuTarget {
    let snapshot = ui.state.as_ref().unwrap().cache().canonical_snapshot();
    MenuTarget::Project(snapshot.navigation.projects[0].project_id.clone())
}

/// Publishes what the Server commits when the first terminal moves: the followed directory, and
/// the automatic name it carries.
fn first_terminal_moves(ui: &mut WorkbenchClientUi, label: &str, directory: &str) {
    use orchbee_workbench_protocol::{WorkbenchRevision, WorkbenchSnapshotOutcome};
    let now = ui.clock.now();
    let state = ui.state.as_mut().unwrap();
    let mut snapshot = state.cache().canonical_snapshot().clone();
    snapshot.revision = WorkbenchRevision::new(snapshot.revision.value() + 1);
    let member = snapshot
        .navigation
        .workspaces
        .iter_mut()
        .find(|workspace| workspace.workspace_id.as_str() == format!("{:032x}", 80))
        .unwrap();
    member.label = label.into();
    member.terminal_directory = Some(WorkbenchDirectoryPath::parse(directory).unwrap());
    assert!(state.start_pending_refresh(44));
    let prepared = state.prepare_refresh(44, WorkbenchSnapshotOutcome::Available { snapshot });
    state.apply_prepared_refresh(prepared, now);
    ui.drive_sidebar_worktrees();
    ui.drive_action_menu();
}

#[test]
fn what_git_says_adds_the_branch_rows_and_requires_a_fresh_draw_without_navigation() {
    let (mut ui, mailbox, _, _) = context_selection::ready(false);
    let original = Origin::capture(ui.state.as_ref());
    let target = project_target(&ui);
    assert!(ui.open_action_menu(target, Some((8, 5).into()), false));
    assert!(!names_branches(&ui), "nothing says yet that Git is there");
    let old = draw(&mut ui);
    settle(&mut ui, Ok(vec![repository("C:/repo", &[])]));
    let source = {
        let view = ui.view();
        let menu = view.action_menu().unwrap();
        assert_ne!(menu.token, old);
        assert!(menu.candidate_hidden, "an answer does not choose a row");
        let expected: Vec<_> = START_ACTIONS
            .iter()
            .filter(|action| **action != MenuAction::NewProject)
            .chain(PROJECT_ACTIONS)
            .cloned()
            .collect();
        assert_eq!(menu.actions, expected);
        menu.source.clone()
    };
    ui.activate_action_menu_row(&source, old, 0);
    assert!(ui.take_action_menu_action(false).is_none());
    assert!(
        ui.menus.menu.confirmed().is_none(),
        "a stale draw cannot arm"
    );
    draw(&mut ui);
    assert!(ui.action_menu_input_context().is_some());
    assert_eq!(Origin::capture(ui.state.as_ref()), original);
    assert!(mailbox.try_recv().unwrap().is_none());
}

#[test]
fn keyboard_cascade_starts_on_first_rows_and_left_esc_or_the_parent_frame_return() {
    let (mut ui, mailbox, _, _) = context_selection::ready(false);
    let original = Origin::capture(ui.state.as_ref());
    let target = project_target(&ui);
    let anchor = crate::action_menu::MenuAnchor::Row { column: 0, row: 4 };
    assert!(ui.open_action_menu(target, Some(anchor), false));
    settle(
        &mut ui,
        Ok(vec![repository("C:/repo", &[("C:/trees/猫", "猫")])]),
    );
    ui.menus.menu.select_action(MenuAction::OpenWorktree);
    for (open, back) in [
        (KeyCode::Right, Some(KeyCode::Left)),
        (KeyCode::Enter, Some(KeyCode::Esc)),
        (KeyCode::Right, None),
    ] {
        press(&mut ui, open);
        {
            let view = ui.view();
            assert_eq!(view.action_menu_cascade().len(), 1, "{open:?}");
            let menu = view.action_menu().unwrap();
            assert!(menu.has_parent);
            assert!(matches!(menu.source, MenuTarget::Branches(Some(_))));
            assert_eq!(menu.anchor, Some(anchor), "a child keeps the root's anchor");
        }
        assert_eq!(
            candidate(&ui),
            Some(rows(&ui)[0].clone()),
            "a keyboard submenu starts on its first row"
        );
        if let Some(back) = back {
            press(&mut ui, back);
        } else {
            // A click anywhere on the painted parent returns as Left does.
            let token = draw(&mut ui);
            let source = ui.view().action_menu().unwrap().source.clone();
            ui.activate_action_menu_control(&source, token, crate::action_menu::MenuControl::Back);
        }
        let view = ui.view();
        assert!(view.action_menu_cascade().is_empty());
        assert!(!view.action_menu().unwrap().has_parent);
        assert_eq!(
            candidate(&ui),
            Some(MenuAction::OpenWorktree),
            "returning names the row that opened the submenu"
        );
    }
    press(&mut ui, KeyCode::Esc);
    assert!(!ui.action_menu_active(), "Esc in the root closes the menu");
    assert_eq!(Origin::capture(ui.state.as_ref()), original);
    assert!(mailbox.try_recv().unwrap().is_none());
}

#[test]
fn pointer_rest_opens_only_a_cascading_submenu_and_a_parent_row_takes_it_back() {
    use crate::action_menu::MenuControl;
    use crate::terminal_input::{MenuAction as Gesture, SurfaceAction};
    let (mut ui, mailbox, _, _) = context_selection::ready(false);
    let original = Origin::capture(ui.state.as_ref());
    let rest = |ui: &mut WorkbenchClientUi, row| {
        let token = draw(ui);
        let source = ui.view().action_menu().unwrap().source.clone();
        let opened = ui
            .surface_action(SurfaceAction::ActionMenu(Gesture::Rest {
                source: &source,
                token,
                row,
            }))
            .is_some();
        assert!(ui.take_action_menu_action(false).is_none());
        opened
    };

    // The global menu's new-Tab submenu replaces its page, so it waits for a click or key.
    assert!(ui.open_action_menu(MenuTarget::Global, Some((7, 4).into()), false));
    let new_tab = row(&ui, &MenuAction::TabCreation);
    assert!(!rest(&mut ui, new_tab));
    assert_eq!(ui.menus.parent_count(), 0);
    ui.cancel_action_menu();

    let anchor = crate::action_menu::MenuAnchor::Pointer { column: 0, row: 4 };
    assert!(ui.open_action_menu(project_target(&ui), Some(anchor), false));
    settle(&mut ui, Ok(vec![repository("C:/repo", &[])]));
    let rename = row(&ui, &MenuAction::RenameProject);
    assert!(!rest(&mut ui, rename), "resting on Rename does not rename");
    assert_eq!(ui.menus.parent_count(), 0);
    let existing = row(&ui, &MenuAction::OpenWorktree);
    assert!(
        rest(&mut ui, existing),
        "resting on Open Existing Branch ▸ opens it"
    );
    assert!(matches!(
        ui.menus.intent().unwrap().entry(),
        MenuTarget::Branches(Some(_))
    ));
    assert_eq!(candidate(&ui), None, "the pointer chooses in the child");

    // Another parent row takes the menu back with itself as the candidate.
    let token = draw(&mut ui);
    let source = ui.view().action_menu().unwrap().source.clone();
    ui.activate_action_menu_control(&source, token, MenuControl::ParentRow(rename));
    assert_eq!(ui.menus.parent_count(), 0);
    assert_eq!(candidate(&ui), Some(MenuAction::RenameProject));
    assert_eq!(Origin::capture(ui.state.as_ref()), original);
    assert!(mailbox.try_recv().unwrap().is_none());
}

/// An answer reopens no menu, and what it says about one Workspace reaches no menu of another; the
/// next menu of that Workspace starts from it.
#[test]
fn an_answer_speaks_only_for_the_workspace_it_was_read_around() {
    let (mut ui, _, _, target) = ungrouped();
    assert!(ui.open_action_menu(target.clone(), None, false));
    let source = ui.menus.survey_wanted().unwrap().clone();
    press(&mut ui, KeyCode::Esc);
    assert!(ui.open_action_menu(project_target(&ui), None, false));
    let found = Survey::found(source.clone(), None, vec![first_repository()]);
    ui.settle_sidebar_survey(&source, &found.ok_or(WorktreeNotice::NotRepository));
    assert!(!names_branches(&ui));
    assert!(
        ui.menus.survey_wanted().is_some(),
        "its own is still to come"
    );

    press(&mut ui, KeyCode::Esc);
    assert!(ui.open_action_menu(target, None, false));
    assert!(names_branches(&ui));
}

/// The row that closes a Workspace with its worktrees opens the question and does nothing else;
/// one more repository fits only beside worktrees that share a folder.
#[test]
fn a_workspace_with_worktrees_of_its_own_offers_their_removal_and_asks_first() {
    for (several, (_, origin, survey)) in [(false, removal::fixture()), (true, removal::several())]
    {
        let (mut ui, mailbox, _, _) =
            ready::ready_ui_with_snapshot(origin.cache.canonical_snapshot().clone());
        let location = survey.addressed.cache.location().clone();
        assert!(ui.open_action_menu(MenuTarget::Workspace(location), None, false));
        assert!(
            !rows(&ui).contains(&MenuAction::RemoveWorktree),
            "removal waits for its proof"
        );
        settle(&mut ui, Ok(survey.repositories().to_vec()));
        assert_eq!(rows(&ui).contains(&MenuAction::AddRepository), several);
        {
            let view = ui.view();
            let menu = view.action_menu().unwrap();
            // The destructive row stands under Close, in the menu's close section.
            let index = menu.actions.len() - 1;
            assert_eq!(menu.actions[index], MenuAction::RemoveWorktree);
            assert_eq!(menu.actions[index - 1], MenuAction::DeleteWorkspace);
            assert!(!menu.result_separator_before(menu.result_actions, index));
        }
        choose(&mut ui, &MenuAction::RemoveWorktree);
        assert!(!ui.action_menu_active());
        let view = ui.worktrees.launcher.view().unwrap();
        assert_eq!(view.stage(), WorktreeStage::Remove);
        assert_eq!(
            view.removal_decision().unwrap().parts.len(),
            if several { 2 } else { 1 }
        );
        assert!(ui.worktrees.launcher.operation().is_none());
        assert_eq!(
            ui.state.as_ref().unwrap().worktree_origin().unwrap(),
            origin
        );
        assert!(mailbox.try_recv().unwrap().is_none());
    }
}

#[test]
fn a_move_within_the_answered_checkout_keeps_the_branch_rows_and_any_other_drops_them() {
    let mut ui = opened();
    settle(&mut ui, Ok(vec![first_repository()]));
    let token = draw(&mut ui);
    let label = ui.view().action_menu().unwrap().title.to_owned();

    // Nothing the person sees changes while Git is asked again, or when it says the same.
    first_terminal_moves(&mut ui, &label, "C:/first-repository/sub");
    assert!(names_branches(&ui));
    settle(&mut ui, Ok(vec![first_repository()]));
    assert!(names_branches(&ui));
    assert_eq!(ui.view().action_menu().unwrap().token, token);

    // The shell's own spelling of a directory in the checkout stands in it.
    first_terminal_moves(&mut ui, &label, "c:\\First-Repository\\other");
    assert!(names_branches(&ui));

    // A path that only starts like the checkout's, or climbs out of it, stands elsewhere.
    for elsewhere in ["C:/first-repository-two", "C:/first-repository/../plain"] {
        first_terminal_moves(&mut ui, &label, elsewhere);
        assert!(!names_branches(&ui), "{elsewhere}");
        first_terminal_moves(&mut ui, &label, "C:/first-repository/back");
        settle(&mut ui, Ok(vec![first_repository()]));
        assert!(names_branches(&ui));
    }

    // No answer about one folder speaks for another, in or out of Git.
    first_terminal_moves(&mut ui, &label, "C:/plain");
    settle(&mut ui, Ok(Vec::new()));
    first_terminal_moves(&mut ui, &label, "C:/plain/deeper");
    assert!(!names_branches(&ui));
    assert!(ui.menus.survey_wanted().is_some(), "it is asked about too");
}

/// The list starts from the last answer for the same Workspace in the same checkout, so it opens
/// without a blank moment; anywhere else it says that it reads.
#[test]
fn the_list_of_branches_starts_from_the_last_answer_for_the_same_checkout() {
    let (mut ui, _, _, target) = ungrouped();
    let open = |ui: &mut WorkbenchClientUi| {
        ui.observe_sidebar_git(Some(path(DIRECTORY)));
        assert!(ui.open_action_menu(target.clone(), None, false));
        choose(ui, &MenuAction::OpenWorktree);
        assert!(matches!(
            ui.view().action_menu().unwrap().source,
            MenuTarget::WorkspaceBranches(_)
        ));
    };
    let close = |ui: &mut WorkbenchClientUi| {
        press(ui, KeyCode::Esc);
        press(ui, KeyCode::Esc);
        assert!(!ui.action_menu_active());
    };
    let reading = [MenuAction::BranchesNote(BranchesNote::Reading)];
    open(&mut ui);
    assert_eq!(rows(&ui), reading);
    settle(&mut ui, Ok(vec![first_repository()]));
    assert_eq!(listed(&ui), ["猫", "main"]);
    close(&mut ui);

    open(&mut ui);
    assert_eq!(listed(&ui), ["猫", "main"]);
    // A later answer replaces it, and one that failed does not.
    settle(&mut ui, Ok(vec![repository(DIRECTORY, &[])]));
    assert_eq!(listed(&ui), ["main"]);
    close(&mut ui);
    open(&mut ui);
    settle(&mut ui, Err(WorktreeNotice::ListingUnavailable));
    assert_eq!(listed(&ui), ["main"]);

    // An open list follows its Workspace out of the repository.
    first_terminal_moves(&mut ui, "plain", "C:/plain");
    assert_eq!(rows(&ui), reading);
}

/// A menu names branches only where something says that a repository is there, from its first frame
/// on, and a failure says nothing.
#[test]
fn a_menu_names_no_branch_where_git_is_unknown_absent_or_silent() {
    for failure in [
        WorktreeNotice::NotRepository,
        WorktreeNotice::ListingUnavailable,
        WorktreeNotice::SourceChanged,
    ] {
        let (mut ui, _, _, target) = ungrouped();
        first_terminal_moves(&mut ui, "plain", "C:/plain");
        assert!(ui.open_action_menu(target.clone(), None, false));
        assert!(!names_branches(&ui), "{failure:?}");
        settle(&mut ui, Err(failure));
        assert!(!names_branches(&ui), "{failure:?}");

        // Opening it again asks again, and a repository made there meanwhile brings the rows.
        press(&mut ui, KeyCode::Esc);
        assert!(ui.open_action_menu(target, None, false));
        assert!(!names_branches(&ui), "{failure:?}");
        settle(&mut ui, Ok(vec![repository("C:/plain", &[])]));
        assert!(names_branches(&ui), "{failure:?}");
    }
}

/// The branch that a sidebar row shows brings the rows with the first frame, and a row chosen
/// before the Server answered opens its surface at once.
#[test]
fn a_branch_in_the_sidebar_row_shows_the_branch_rows_from_the_first_frame() {
    let mut ui = opened_on_sidebar_git(DIRECTORY);
    assert!(names_branches(&ui));
    choose(&mut ui, &MenuAction::NewWorktree);
    assert!(!ui.action_menu_active());
    assert_eq!(
        ui.worktrees.launcher.view().unwrap().stage(),
        WorktreeStage::Preparing
    );

    // Nobody saying anything leaves what the row shows; Git saying no does not.
    let mut ui = opened_on_sidebar_git(DIRECTORY);
    settle(&mut ui, Err(WorktreeNotice::ListingUnavailable));
    assert!(names_branches(&ui));
    let mut ui = opened_on_sidebar_git(DIRECTORY);
    settle(&mut ui, Err(WorktreeNotice::NotRepository));
    assert!(!names_branches(&ui));

    // A `cd` below that folder leaves the rows as they are, and any other drops them.
    let mut ui = opened_on_sidebar_git(DIRECTORY);
    let label = ui.view().action_menu().unwrap().title.to_owned();
    first_terminal_moves(&mut ui, &label, "C:/first-repository/sub");
    assert!(names_branches(&ui));
    first_terminal_moves(&mut ui, &label, "C:/plain");
    assert!(!names_branches(&ui));
}

#[test]
fn a_background_read_greys_no_setup_row_and_a_chosen_one_waits_for_it() {
    use crate::action_menu::MenuUnavailable;
    use crate::workbench_client::ui::tests::refresh_gating::{
        background_read, settle_background_read,
    };
    let (mut ui, mailbox, clock, target) = ungrouped();
    assert!(ui.open_action_menu(target, None, false));
    let token = draw(&mut ui);
    let mut snapshot = ui
        .state
        .as_ref()
        .unwrap()
        .cache()
        .canonical_snapshot()
        .clone();

    let read = background_read(&mut ui, &mailbox);
    assert!(ui.state.as_ref().unwrap().background_refresh_only());
    ui.drive_action_menu();
    assert_eq!(unavailable(&ui, &MenuAction::WorkspaceProjects), None);
    assert_eq!(
        ui.view().action_menu().unwrap().token,
        token,
        "nothing to repaint"
    );

    // Move to Project opens at once. The row with an effect holds what it needs until the read
    // settled, and no further read overtakes it.
    choose(&mut ui, &MenuAction::WorkspaceProjects);
    assert!(ui.take_action_menu_action(false).is_none());
    assert!(matches!(
        ui.view().action_menu().unwrap().source,
        MenuTarget::WorkspaceProjects(_)
    ));
    assert_eq!(unavailable(&ui, &MenuAction::CreateWorkspaceProject), None);
    choose(&mut ui, &MenuAction::CreateWorkspaceProject);
    assert!(ui.take_action_menu_action(false).is_none(), "it waits");
    assert!(ui.action_menu_active());
    assert!(ui.background_reads_yield());
    snapshot.revision =
        orchbee_workbench_protocol::WorkbenchRevision::new(snapshot.revision.value() + 1);
    settle_background_read(&mut ui, &mailbox, &clock, read, snapshot, true);
    assert!(
        ui.take_action_menu_action(false).is_some(),
        "the request runs against what the read installed"
    );

    // The Client's own read still makes the row busy.
    let mut ui = opened();
    assert!(ui.state.as_mut().unwrap().start_pending_refresh(44));
    ui.drive_action_menu();
    assert_eq!(
        unavailable(&ui, &MenuAction::WorkspaceProjects),
        Some(MenuUnavailable::OperationBusy)
    );
}

#[test]
fn the_menu_heading_follows_the_workspace_name_beside_an_open_submenu() {
    let mut ui = opened();
    settle(&mut ui, Ok(vec![first_repository()]));
    first_terminal_moves(&mut ui, "sub (2)", "C:/first-repository/sub");
    assert_eq!(ui.view().action_menu().unwrap().title, "sub (2)");

    choose(&mut ui, &MenuAction::OpenWorktree);
    first_terminal_moves(&mut ui, "deeper", "C:/first-repository/sub/deeper");
    let view = ui.view();
    assert_eq!(view.action_menu_cascade()[0].title, "deeper");
}

/// What starts from another Workspace's menu names that Workspace, so the Server puts the new one
/// beside it; the person stays where they are.
#[test]
fn work_from_a_workspaces_menu_starts_beside_that_workspace() {
    let beside = |source: &WorktreeSource, folder: &str| {
        matches!(source, WorktreeSource::WorkspaceDirectory { workspace_id, path }
            if *workspace_id == workspace(80) && path.as_str() == folder)
    };
    let mut ui = opened();
    let original = Origin::capture(ui.state.as_ref());
    settle(&mut ui, Ok(vec![first_repository()]));
    choose(&mut ui, &MenuAction::NewWorktree);
    assert!(!ui.action_menu_active());
    let origin = ui.state.as_ref().unwrap().worktree_origin().unwrap();
    let plan = confirm(&mut ui.worktrees.launcher, &origin).unwrap();
    assert!(
        matches!(&plan.intent, WorktreeIntent::Create { source, .. } if beside(source, DIRECTORY)),
        "{:?}",
        plan.intent
    );
    assert_eq!(Origin::capture(ui.state.as_ref()), original);

    // A branch on disk opens without a form, and one that a Workspace has leads there.
    let mut ui = opened();
    settle(&mut ui, Ok(vec![first_repository()]));
    choose(&mut ui, &MenuAction::OpenWorktree);
    let there = branch_row(&ui, "猫");
    choose(&mut ui, &there);
    assert!(!ui.action_menu_active());
    let launcher = &mut ui.worktrees.launcher;
    launcher.draw(launcher.token());
    let plan = launcher.take_unsent().unwrap();
    assert!(
        matches!(&plan.intent, WorktreeIntent::Open {
            source,
            selector: WorktreeSelector::Path { path: checkout },
            ..
        } if beside(source, "C:/trees/猫") && checkout.as_str() == "C:/trees/猫"),
        "{:?}",
        plan.intent
    );
    assert_eq!(Origin::capture(ui.state.as_ref()), original);

    let mut ui = opened();
    settle(&mut ui, Ok(vec![first_repository()]));
    choose(&mut ui, &MenuAction::OpenWorktree);
    let own = branch_row(&ui, "main");
    choose(&mut ui, &own);
    assert!(!ui.action_menu_active());
    assert!(ui.worktrees.launcher.view().is_none());
    assert!(ui.state.as_ref().unwrap().context_selection_pending());
}
