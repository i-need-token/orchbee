use super::test_support::form::{drawn, drawn_listed, drawn_over, listed};
use super::test_support::{
    branch, canonical, chosen, confirm, opening, path, repository, request, survey,
};
use super::*;
use crate::localization::WorktreeDefaultBase;
use crate::terminal_text::line_editor::LineKey;
use crate::workbench_projection::project_preferred_workspace;
use crate::workbench_state::OperationDeadlines;
use crate::workbench_state::test_support::ready_with_cache;
use orchbee_workbench_protocol::{
    AgentStartSelector, WorktreeCheckoutFacts, WorktreeSetRepository, WorktreeWorkspaceDisposition,
};
use std::time::Instant;

mod removal;
mod replacement;

fn edit(l: &mut Launcher, e: WorktreeEdit<'_>) {
    assert!(l.edit(l.token().unwrap(), e));
}
/// One more edit of the form as its last frame shows it.
fn press(l: &mut Launcher, e: WorktreeEdit<'_>) {
    edit(l, e);
    l.draw(l.token());
}
fn status(attempt: u32, status: WorktreeOperationStatus) -> WorkbenchWorktreeOutcome {
    WorkbenchWorktreeOutcome::Available {
        project_id: None,
        attempt,
        status: Box::new(status),
    }
}
fn progress() -> WorktreeProgress {
    WorktreeProgress {
        path: None,
        checkout: None,
        workspace: WorktreeWorkspaceDisposition::Unassociated {},
        git_effect: WorktreeGitEffect::None,
        files: None,
        repository: None,
        restoration: None,
    }
}
fn pending() -> WorkbenchWorktreeOutcome {
    status(
        1,
        WorktreeOperationStatus::Pending {
            phase: orchbee_workbench_protocol::WorktreeOperationPhase::ObservingSource,
            progress: progress(),
        },
    )
}
fn failed(reason: WorktreeOperationFailure) -> WorkbenchWorktreeOutcome {
    status(
        1,
        WorktreeOperationStatus::Failed {
            reason,
            progress: progress(),
            resumable: false,
        },
    )
}
/// The Workspace `id(80)` opened over a checkout.
fn opened(attempt: u32) -> WorkbenchWorktreeOutcome {
    status(
        attempt,
        WorktreeOperationStatus::Opened {
            checkout: WorktreeCheckoutFacts {
                repository_root: path("C:/repo"),
                common_directory: path("C:/repo/.git"),
                path: path("C:/trees/猫"),
                branch: None,
                dirty: false,
            },
            workspace_id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 80)).unwrap(),
            reused: true,
            terminal_outcome: None,
            members: Vec::new(),
        },
    )
}
/// The Server takes `plan`, which the wire brings back as it was.
fn assert_admitted(plan: &Plan) {
    use orchbee_workbench_protocol::{
        ProtocolVersion, WorkbenchRequest, WorkbenchWorktreeAction, WorkbenchWorktreeRequest,
        read_workbench_request, write_workbench_request,
    };
    let start = WorkbenchWorktreeRequest {
        protocol_version: ProtocolVersion,
        request_id: request(901),
        session_id: plan.origin.cache.session_id().clone(),
        action: WorkbenchWorktreeAction::Start {
            operation_id: plan.operation_id.clone(),
            project_id: None,
            intent: plan.intent.clone(),
        },
    };
    assert!(start.validate().is_ok());
    let sent = WorkbenchRequest::WorktreeOperation(start);
    let mut wire = Vec::new();
    write_workbench_request(&mut wire, &sent).unwrap();
    assert_eq!(read_workbench_request(&mut wire.as_slice()).unwrap(), sent);
}
fn created(plan: &Plan) -> &WorktreeIntent {
    assert!(matches!(plan.intent, WorktreeIntent::Create { .. }));
    &plan.intent
}

/// The form waits for what is around its own Workspace, and a cancelled one for nothing.
#[test]
fn a_form_opens_on_the_answer_about_its_own_workspace_and_a_cancelled_one_on_none() {
    let snapshot = canonical(1, 1);
    let other = addressed::test_support::fixture();
    for (elsewhere, cancelled) in [(false, false), (true, false), (false, true)] {
        let preparation = ready_with_cache(project_preferred_workspace(&snapshot).unwrap())
            .worktree_preparation(
                1,
                WorktreeToken(0),
                OperationDeadlines::from_sample(Instant::now()).unwrap(),
            )
            .unwrap();
        let mut l = Launcher::default();
        assert!(l.open(preparation, None));
        let preparation = l.preparation().unwrap().clone();
        let source = WorktreeSource::Workspace {
            workspace_id: snapshot.navigation.workspaces[0].workspace_id.clone(),
        };
        assert!(l.prepared(&preparation, Some(source)));
        let found = survey(&snapshot, vec![repository("C:/repo", &[])]);
        let about = if elsewhere {
            addressed::test_support::captured(&other, 80)
        } else {
            found.addressed.clone()
        };
        if cancelled {
            l.dismiss();
        }
        let opens = !elsewhere && !cancelled;
        assert_eq!(l.surveyed(&about, Ok(found)), opens);
        assert_eq!(l.view().is_some_and(|view| view.form().is_some()), opens);
        assert!(l.operation().is_none());
    }
}
/// A blank name takes the proposal, which names the Agent that the picker starts and no branch that
/// a repository has in either case.
#[test]
fn a_blank_name_takes_a_free_proposal_and_only_the_pickers_form_starts_an_agent() {
    let codex = AgentStartSelector::parse("codex");
    for (taken, agent, typed, expected, starts) in [
        (None, None, "", "new-branch", None),
        (Some("New-Branch"), None, "", "new-branch-2", None),
        (None, Some("codex"), "", "agent/codex", codex),
        (None, Some("codex"), "fix the login", "fix-the-login", codex),
    ] {
        let linked: Vec<_> = taken
            .map(|name| ("C:/trees/taken", name))
            .into_iter()
            .collect();
        let (mut l, origin) = drawn_over(vec![repository("C:/repo", &linked)], agent);
        edit(&mut l, WorktreeEdit::Append(typed));
        let plan = confirm(&mut l, &origin).unwrap();
        let WorktreeIntent::Create {
            branch: made,
            agent_start,
            ..
        } = created(&plan)
        else {
            unreachable!()
        };
        assert_eq!(made.as_ref(), Some(&branch(expected)));
        assert_eq!(*agent_start, starts, "{expected}");
    }
}
#[test]
fn a_form_is_submitted_once_as_its_last_frame_shows_it_and_only_with_its_whole_text() {
    let (mut l, origin) = drawn();
    edit(&mut l, WorktreeEdit::Append("feature/犬"));
    let stale = l.token().unwrap();
    assert!(l.confirm(stale, request(90), &origin).is_none());
    l.draw(Some(stale));
    edit(&mut l, WorktreeEdit::NextField);
    assert!(l.confirm(stale, request(90), &origin).is_none());
    l.draw(l.token());
    edit(&mut l, WorktreeEdit::Completeness(false));
    assert!(confirm(&mut l, &origin).is_none());
    edit(&mut l, WorktreeEdit::Completeness(false));
    edit(&mut l, WorktreeEdit::Completeness(true));
    let token = l.token().unwrap();
    assert!(
        l.confirm(token, request(90), &origin).is_none(),
        "the whole text has no frame yet"
    );
    assert!(confirm(&mut l, &origin).is_some());
    assert!(l.confirm(token, request(91), &origin).is_none());
}
#[test]
fn a_branch_chosen_in_the_list_goes_out_once_with_its_first_frame() {
    for (cancelled, no_room) in [(false, false), (true, false), (false, true)] {
        let mut l = chosen();
        assert!(l.take_unsent().is_none(), "nothing shows it yet");
        l.draw(None);
        assert!(l.take_unsent().is_none());
        if cancelled {
            l.dismiss();
        }
        if no_room {
            l.geometry_blocked();
        }
        l.draw(l.token());
        let plan = l.take_unsent();
        assert_eq!(plan.is_some(), !cancelled && !no_room);
        assert!(l.take_unsent().is_none());
        assert!(l.operation().is_none());
        let Some(plan) = plan else { continue };
        assert_admitted(&plan);
        assert!(matches!(plan.intent, WorktreeIntent::Open {
            selector: WorktreeSelector::Path { path: checkout }, ..
        } if checkout == path("C:/trees/猫")));
    }
}
/// Each repository that takes part is named with the base typed for it; what they share is the
/// Server's to place. The next form starts with the same ones.
#[test]
fn a_create_names_the_ticked_repositories_and_the_base_typed_for_each() {
    let repositories = ["api", "web", "docs"]
        .map(|name| repository(&format!("C:/code/{name}"), &[]))
        .to_vec();
    let (mut l, origin) = drawn_over(repositories.clone(), None);
    press(&mut l, WorktreeEdit::Append("login"));
    press(&mut l, WorktreeEdit::Choose(2));
    press(&mut l, WorktreeEdit::Field(FIRST_BASE_FIELD + 1));
    press(&mut l, WorktreeEdit::Paste("release"));
    let plan = confirm(&mut l, &origin).unwrap();
    assert_admitted(&plan);
    let WorktreeIntent::Create {
        source,
        branch: made,
        base,
        path: folder,
        repositories: named,
        label,
        ..
    } = created(&plan)
    else {
        unreachable!()
    };
    assert_eq!(
        *source,
        WorktreeSource::WorkspaceDirectory {
            workspace_id: plan.addressed.workspace_id().clone(),
            path: path("C:/code/api"),
        }
    );
    assert_eq!(made.as_ref(), Some(&branch("login")));
    assert_eq!((base, folder, label), (&None, &None, &None));
    assert_eq!(
        *named,
        [("api", None), ("web", Some(branch("release")))].map(|(name, base)| {
            WorktreeSetRepository {
                directory: path(&format!("C:/code/{name}")),
                base,
            }
        })
    );

    assert!(l.start_settled(&plan.operation_id, Ok(opened(1))));
    l.dismiss();
    let snapshot = canonical(1, 1);
    let next = survey(&snapshot, repositories);
    assert!(l.open_new_branch(&snapshot, next.addressed.clone(), Some(next)));
    let form = l.view().unwrap().form().unwrap();
    let ticked: Vec<_> = form.repositories().map(|line| line.ticked).collect();
    assert_eq!(ticked, [true, true, false]);
}
/// A Workspace that takes one more repository sends all of them, on its branch and in its folder.
#[test]
fn an_added_repository_joins_the_branch_and_the_folder_of_the_others() {
    let (_, origin, around) = super::test_support::removal::several();
    let snapshot = origin.cache.canonical_snapshot().clone();
    let mut l = Launcher::default();
    assert!(l.open_addition(&snapshot, around));
    l.draw(l.token());
    assert!(confirm(&mut l, &origin).is_none(), "nothing to add yet");
    l.draw(l.token());
    let folders = TypedFolders::new(path("C:/code"), Vec::new());
    press(&mut l, WorktreeEdit::Field(ANOTHER_FIELD));
    press(&mut l, WorktreeEdit::Paste("docs"));
    assert!(l.activate_control(l.token().unwrap(), &folders, true));
    let wanted = l.folder_wanted().unwrap().1.clone();
    assert!(same_directory_spelling(wanted.as_str(), "C:/code/docs"));
    let found = Some(vec![repository("C:/code/docs", &[])]);
    assert!(l.settle_folder(&wanted, found));
    let plan = confirm(&mut l, &origin).unwrap();
    assert_admitted(&plan);
    let WorktreeIntent::Create {
        branch: made,
        path: folder,
        repositories,
        ..
    } = created(&plan)
    else {
        unreachable!()
    };
    assert_eq!(made.as_ref(), Some(&branch("feature")));
    assert_eq!(folder.as_ref(), Some(&path("C:/trees/feature")));
    let directories: Vec<_> = repositories
        .iter()
        .map(|repository| repository.directory.as_str())
        .collect();
    assert_eq!(
        directories,
        [
            "C:/trees/feature/api",
            "C:/trees/feature/web",
            "C:/code/docs"
        ]
    );
}
/// A Server without `worktree-sets` refuses a request with a field it does not know.
#[test]
fn a_server_without_sets_is_asked_for_one_worktree_in_the_fields_it_knows() {
    let (mut l, origin) = drawn_listed();
    assert!(!l.view().unwrap().form().unwrap().takes_another());
    edit(&mut l, WorktreeEdit::Append("login"));
    let create = confirm(&mut l, &origin).unwrap();

    let snapshot = canonical(1, 1);
    let survey = listed(&snapshot);
    let rows = survey.branches();
    let row = rows.iter().find(|row| row.name() == "猫").unwrap();
    let mut l = Launcher::default();
    let origin = super::test_support::origin(&snapshot);
    assert!(l.open_existing(origin, &survey, row, request(90)));
    l.draw(l.token());
    let open = l.take_unsent().unwrap();

    for plan in [create, open] {
        assert_admitted(&plan);
        let intent = serde_json::to_value(&plan.intent).unwrap();
        assert!(intent.get("repositories").is_none());
        assert_eq!(
            intent["source"],
            serde_json::json!({
                "kind": "workspace-directory",
                "workspaceId": plan.addressed.workspace_id(),
                "path": "C:/repo",
            })
        );
    }
}
#[test]
fn text_past_the_limit_changes_nothing_and_a_cleared_base_names_none() {
    let (mut l, origin) = drawn();
    let name = format!("{}a", "猫".repeat(341));
    assert_eq!(name.len(), 1024);
    edit(&mut l, WorktreeEdit::Paste(&name));
    edit(&mut l, WorktreeEdit::Append("z"));
    assert_eq!(l.notice(), WorktreeNotice::InputLimit);
    assert_eq!(l.view().unwrap().form().unwrap().name(), name);
    l.draw(l.token());
    press(&mut l, WorktreeEdit::Field(FIRST_BASE_FIELD));
    press(&mut l, WorktreeEdit::Paste("main"));
    press(&mut l, WorktreeEdit::Line(LineKey::KillToStart));
    let plan = confirm(&mut l, &origin).unwrap();
    assert!(matches!(
        created(&plan),
        WorktreeIntent::Create { base: None, .. }
    ));
}
/// The settings of a Session whose repositories start at `main`, with `repositories` of their own.
fn repository_settings(
    repositories: Option<Vec<orchbee_workbench_protocol::WorktreeRepositorySettings>>,
) -> SettingsSnapshot {
    let mut settings: SettingsSnapshot = serde_json::from_value(serde_json::json!({
        "revision": "1",
        "filePath": null,
        "file": { "status": "ok" },
        "platform": "windows",
        "values": { "worktrees.base": "main" },
        "set": ["worktrees.base", "worktrees.repositories"],
        "launchProfiles": orchbee_workbench_protocol::UserLaunchProfiles::default(),
        "diagnostics": { "items": [], "omittedCount": 0 },
    }))
    .unwrap();
    settings.worktree_repositories = repositories;
    settings
}
/// The entry `~/repo` of the repository at `root`.
fn repository_entry(root: &str) -> orchbee_workbench_protocol::WorktreeRepositorySettings {
    orchbee_workbench_protocol::WorktreeRepositorySettings {
        root: "~/repo".into(),
        directory: path(root),
        base: Some(branch("develop")),
        path: Some(WorktreePathPattern::parse("D:/own/{branch}").unwrap()),
        after_create: vec![],
    }
}
/// The form names what the Server will do, which follows a repository's own settings first. A Server
/// without `worktree-sets` does not say where a branch starts, so the settings do.
#[test]
fn a_form_previews_the_repositorys_own_base_and_location_before_the_common_ones() {
    use WorktreeDefaultBase as Base;
    for (repositories, base, location) in [
        (
            Some(vec![repository_entry("c:/REPO/")]),
            Base::Own("develop".into()),
            "D:/own/x",
        ),
        (
            Some(vec![repository_entry("C:/other")]),
            Base::Named("main".into()),
            "C:/repo-worktrees/x",
        ),
        (None, Base::Unknown, "C:/repo-worktrees/x"),
    ] {
        let (mut l, _) = drawn_listed();
        l.observe_settings(&repository_settings(repositories));
        l.set_placement(Placement::of(&WorktreeLocation::Rule(
            "../{repo}-worktrees/{branch}".into(),
        )));
        edit(&mut l, WorktreeEdit::Paste("x"));
        let view = l.view().unwrap();
        assert_eq!(view.default_base(0), base);
        assert_eq!(
            view.location(),
            Some(WorktreeLocationPreview::At(location.to_owned()))
        );
    }
}
/// The form's box offers a base only where keeping it changes something and can keep its word.
#[test]
fn a_typed_base_is_offered_as_the_default_only_where_it_would_change_and_can_be_saved() {
    let own = || Some(vec![repository_entry("C:/repo")]);
    let mut refused = repository_settings(Some(vec![]));
    refused.diagnostics = serde_json::from_value(serde_json::json!({
        "items": [{
            "field": "worktrees.repositories",
            "reason": "invalid-value",
            "disposition": "ignored",
        }],
        "omittedCount": 0,
    }))
    .unwrap();
    let mut unreadable = repository_settings(own());
    unreadable.file = orchbee_workbench_protocol::SettingsFile::Unreadable {
        reason: "denied".into(),
    };
    for (case, settings, base, offered) in [
        ("another base", repository_settings(own()), "release", true),
        ("its own base", repository_settings(own()), "develop", false),
        ("blank", repository_settings(own()), "", false),
        ("invalid", repository_settings(own()), "-", false),
        (
            "a first entry",
            repository_settings(Some(vec![])),
            "release",
            true,
        ),
        (
            "the common base",
            repository_settings(Some(vec![])),
            "main",
            false,
        ),
        (
            "an unnamed list",
            repository_settings(None),
            "release",
            false,
        ),
        ("a list with a mistake", refused, "release", false),
        ("an unreadable file", unreadable, "release", false),
    ] {
        let (mut l, _) = drawn();
        l.observe_settings(&settings);
        press(&mut l, WorktreeEdit::Field(FIRST_BASE_FIELD));
        press(&mut l, WorktreeEdit::Paste(base));
        assert_eq!(
            !l.view().unwrap().new_defaults().is_empty(),
            offered,
            "{case}"
        );
        // Tab stops at the box only while it shows.
        press(&mut l, WorktreeEdit::NextField);
        let focus = l.view().unwrap().form().unwrap().focus(offered);
        assert_eq!(focus == FormFocus::KeepBases, offered, "{case}");
    }
}
/// A mistyped base kept at once would stop every later create in its repository.
#[test]
fn a_ticked_base_is_kept_only_once_its_worktree_exists_and_changes_nothing_else() {
    let other = orchbee_workbench_protocol::WorktreeRepositorySettings {
        root: "C:/other".into(),
        directory: path("C:/other"),
        base: None,
        path: None,
        after_create: vec!["pnpm install".into()],
    };
    for (ticked, opens, kept) in [
        (true, true, true),
        (true, false, false),
        (false, true, false),
    ] {
        let (mut l, origin) = drawn();
        l.observe_settings(&repository_settings(Some(vec![
            other.clone(),
            repository_entry("C:/repo"),
        ])));
        press(&mut l, WorktreeEdit::Field(FIRST_BASE_FIELD));
        press(&mut l, WorktreeEdit::Paste("release"));
        press(&mut l, WorktreeEdit::NextField);
        if ticked {
            press(&mut l, WorktreeEdit::Append(" "));
        }
        let plan = confirm(&mut l, &origin).unwrap();
        assert!(l.start_settled(&plan.operation_id, Ok(pending())));
        assert!(l.take_new_defaults().is_empty(), "still running");
        let outcome = if opens {
            opened(1)
        } else {
            failed(WorktreeOperationFailure::SourceChanged {})
        };
        assert!(l.observed(&plan.operation_id, Ok(outcome)));
        let defaults = l.take_new_defaults();
        assert_eq!(!defaults.is_empty(), kept, "ticked {ticked}, opens {opens}");
        assert!(l.take_new_defaults().is_empty(), "once");
        if !kept {
            continue;
        }
        assert_eq!(
            serde_json::to_value(l.defaults_change(&defaults)).unwrap(),
            serde_json::json!({
                "key": "worktrees.repositories",
                "value": [
                    { "root": "C:/other", "after_create": ["pnpm install"] },
                    { "root": "~/repo", "base": "release", "path": "D:/own/{branch}" },
                ],
            })
        );
    }
}
/// A refusal before anything was made gives the form back with what was typed. A branch that a
/// worktree has keeps its answer, which opens that one instead.
#[test]
fn a_refused_create_keeps_what_was_typed_and_a_checked_out_branch_opens_from_its_answer() {
    let (mut l, origin) = drawn();
    edit(&mut l, WorktreeEdit::Append("login"));
    let plan = confirm(&mut l, &origin).unwrap();
    let taken = WorktreeOperationFailure::FolderTaken {
        path: path("C:/repo-worktrees/login"),
    };
    assert!(l.start_settled(&plan.operation_id, Ok(failed(taken.clone()))));
    let form = l.view().unwrap().form().unwrap();
    assert_eq!(form.name(), "login");
    assert_eq!(form.refused().map(|(reason, _)| reason), Some(&taken));

    let plan = confirm(&mut l, &origin).unwrap();
    let elsewhere = WorktreeOperationFailure::BranchCheckedOut {
        path: path("C:/trees/login"),
    };
    assert!(l.start_settled(&plan.operation_id, Ok(failed(elsewhere))));
    assert!(l.view().unwrap().form().is_none());
    let token = l.token().unwrap();
    assert!(l.open_checked_out(token, request(91), &origin).is_none());
    l.draw(Some(token));
    let plan = l.open_checked_out(token, request(91), &origin).unwrap();
    assert_admitted(&plan);
    assert!(matches!(plan.intent, WorktreeIntent::Open {
        selector: WorktreeSelector::Path { path: checkout }, ..
    } if checkout == path("C:/trees/login")));
}
#[test]
fn worktree_unknown_start_only_accepts_correlated_reads_and_never_reconfirms() {
    let (mut l, origin) = drawn();
    edit(&mut l, WorktreeEdit::Append("feature/one"));
    let plan = confirm(&mut l, &origin).unwrap();
    assert!(l.start_settled(&plan.operation_id, Err(true)));
    assert_eq!(l.notice(), WorktreeNotice::Unknown);
    let token = l.token().unwrap();
    l.draw(Some(token));
    assert!(l.confirm(token, request(92), &origin).is_none());
    assert!(!l.observed(&request(91), Ok(pending())));
    l.dismiss();
    assert!(l.reopen());
    assert!(!l.operation().unwrap().focus_allowed);
    assert!(l.observed(&plan.operation_id, Ok(pending())));
    assert!(l.pending());
}
#[test]
fn default_create_preserves_a_known_partial_receipt_after_observation_loss() {
    let (mut l, origin) = drawn();
    let plan = confirm(&mut l, &origin).unwrap();
    let known = pending();
    assert!(l.start_settled(&plan.operation_id, Ok(known.clone())));
    // One read without an answer leaves a running operation as it was.
    assert!(l.observed(&plan.operation_id, Err(true)));
    assert_eq!(l.notice(), WorktreeNotice::Pending(WorktreeWork::Creating));
    assert!(l.carrier_lost());
    assert_eq!(l.operation().unwrap().outcome, Some(known));
    assert_eq!(l.notice(), WorktreeNotice::Unknown);
    let token = l.token().unwrap();
    assert!(l.confirm(token, request(91), &origin).is_none());
}

#[test]
fn hiding_during_start_permanently_revokes_focus_even_after_reopen() {
    let (mut l, plan) = opening();
    l.dismiss();
    assert!(l.reopen());
    assert!(l.start_settled(&plan.operation_id, Ok(pending())));
    assert!(!l.operation().unwrap().focus_allowed);
}
#[test]
fn a_closed_surface_leaves_a_running_operation_and_an_unseen_failure_to_the_status_line() {
    for looks_at_it in [true, false] {
        let (mut l, plan) = opening();
        assert!(l.start_settled(&plan.operation_id, Ok(pending())));
        assert!(!l.told_aside());
        l.dismiss();
        assert!(l.told_aside());
        l.dismiss_told();
        assert!(l.told_aside(), "it still runs");
        assert!(l.observed(
            &plan.operation_id,
            Ok(WorkbenchWorktreeOutcome::NotFound {})
        ));
        assert!(l.terminal_result() && l.told_aside());
        if looks_at_it {
            assert!(l.reopen());
            l.dismiss();
        } else {
            l.dismiss_told();
        }
        assert!(!l.told_aside());
    }
}
#[test]
fn read_of_a_known_terminal_result_does_not_regain_focus_or_confirm_again() {
    let (mut l, plan) = opening();
    assert!(l.start_settled(
        &plan.operation_id,
        Ok(WorkbenchWorktreeOutcome::NotFound {})
    ));
    assert!(l.terminal_result());
    assert_eq!(l.begin_read().unwrap().operation_id, plan.operation_id);
    assert!(!l.operation().unwrap().focus_allowed);
    l.draw(l.token());
    assert!(l.take_unsent().is_none());
}

#[test]
fn an_expired_read_keeps_the_known_opened_workspace_receipt() {
    let (mut l, plan) = opening();
    assert!(l.start_settled(&plan.operation_id, Ok(opened(1))));
    assert_eq!(l.notice(), WorktreeNotice::Opened);
    assert!(l.begin_read().is_some());
    assert!(l.observed(
        &plan.operation_id,
        Ok(WorkbenchWorktreeOutcome::NotFound {})
    ));
    assert_eq!(l.notice(), WorktreeNotice::Unknown);
    assert_eq!(
        l.view().unwrap().workspace(),
        Some(format!("{:032x}", 80).as_str())
    );
}

#[test]
fn worktree_stage_transition_keeps_admission_but_requires_the_new_token_to_be_drawn() {
    let snapshot = canonical(1, 1);
    let found = survey(&snapshot, vec![repository("C:/repo", &[])]);
    let mut launcher = Launcher::default();
    assert!(launcher.open_new_branch(&snapshot, found.addressed.clone(), None));
    launcher.draw(launcher.token());
    assert!(launcher.surveyed(&found.addressed.clone(), Ok(found)));

    let form = launcher.token().unwrap();
    assert_eq!(
        launcher.view().unwrap().presentation(),
        PresentationPhase::Admitted
    );
    assert!(!launcher.edit(form, WorktreeEdit::Append("before-draw")));
    launcher.draw(Some(form));
    assert!(launcher.edit(form, WorktreeEdit::Append("after-draw")));
    assert_eq!(
        launcher.view().unwrap().form().unwrap().name(),
        "after-draw"
    );
}

#[test]
fn first_worktree_geometry_block_refuses_only_the_unadmitted_open_attempt() {
    let snapshot = canonical(1, 1);
    let found = survey(&snapshot, vec![repository("C:/repo", &[])]);
    let mut launcher = Launcher::default();
    assert!(launcher.open_new_branch(&snapshot, found.addressed.clone(), None));
    launcher.draw(None);
    assert!(launcher.visible());
    assert_eq!(
        launcher.view().unwrap().presentation(),
        PresentationPhase::Pending
    );

    assert_eq!(
        launcher.geometry_blocked(),
        Some(GeometrySettlement::Refused)
    );
    assert!(!launcher.visible());
    assert!(launcher.operation().is_none());
    assert_eq!(launcher.notice(), WorktreeNotice::PresentationUnavailable);
    assert!(!launcher.surveyed(&found.addressed.clone(), Ok(found)));
}

#[test]
fn worktree_geometry_suspension_retains_the_same_form_until_a_fresh_draw() {
    let cursor = |launcher: &Launcher| {
        let form = launcher.view().unwrap().form().unwrap();
        form.window(FormFocus::Name, 40).unwrap().cursor_column()
    };
    let name = |launcher: &Launcher| launcher.view().unwrap().form().unwrap().name().to_owned();
    let (mut launcher, origin) = drawn();
    press(&mut launcher, WorktreeEdit::Append("feature/preserved"));
    press(&mut launcher, WorktreeEdit::Left);
    let token = launcher.token().unwrap();
    let (kept_name, kept_cursor) = (name(&launcher), cursor(&launcher));
    assert!(launcher.edit(token, WorktreeEdit::Completeness(false)));

    assert_eq!(
        launcher.geometry_blocked(),
        Some(GeometrySettlement::Suspended)
    );
    assert!(launcher.visible());
    assert_eq!(launcher.token(), Some(token));
    assert_eq!(
        launcher.view().unwrap().presentation(),
        PresentationPhase::Suspended
    );
    assert_eq!(
        (name(&launcher), cursor(&launcher)),
        (kept_name, kept_cursor)
    );
    assert!(!launcher.edit(token, WorktreeEdit::Append("-hidden")));
    assert!(launcher.confirm(token, request(90), &origin).is_none());

    launcher.draw(None);
    assert!(!launcher.edit(token, WorktreeEdit::Append("-covered")));
    launcher.draw(Some(token));
    assert!(launcher.edit(token, WorktreeEdit::Completeness(true)));
    assert!(launcher.edit(token, WorktreeEdit::Append("-resumed")));
    assert_eq!(name(&launcher), "feature/preserve-resumedd");
}

#[test]
fn admitted_geometry_suspension_keeps_the_accepted_start_and_revokes_only_entry_focus() {
    let (mut launcher, plan) = opening();
    let token = launcher.token().unwrap();

    assert_eq!(
        launcher.geometry_blocked(),
        Some(GeometrySettlement::Suspended)
    );
    let suspended = launcher.view().unwrap();
    assert_eq!(suspended.token(), token);
    assert_eq!(suspended.stage(), WorktreeStage::Waiting);
    assert_eq!(suspended.presentation(), PresentationPhase::Suspended);
    assert!(launcher.start_settled(&plan.operation_id, Ok(pending())));
    assert_eq!(
        launcher.operation().unwrap().plan.operation_id,
        plan.operation_id
    );
    assert!(!launcher.operation().unwrap().focus_allowed);

    launcher.draw(Some(token));
    assert_eq!(
        launcher.view().unwrap().presentation(),
        PresentationPhase::Admitted
    );
    assert_eq!(
        launcher.operation().unwrap().plan.operation_id,
        plan.operation_id
    );
    assert!(!launcher.operation().unwrap().focus_allowed);
}

#[test]
fn refused_reopen_keeps_one_accepted_worktree_operation_without_restoring_focus() {
    let (mut launcher, plan) = opening();
    launcher.dismiss();
    assert!(launcher.reopen());
    assert_eq!(
        launcher.view().unwrap().presentation(),
        PresentationPhase::Pending
    );
    assert_eq!(
        launcher.geometry_blocked(),
        Some(GeometrySettlement::Refused)
    );
    assert!(!launcher.visible());
    assert_eq!(launcher.notice(), WorktreeNotice::PresentationUnavailable);

    assert!(launcher.start_settled(&plan.operation_id, Ok(pending())));
    assert_eq!(
        launcher.operation().unwrap().plan.operation_id,
        plan.operation_id
    );
    assert!(!launcher.operation().unwrap().focus_allowed);
    assert!(launcher.reopen());
    launcher.draw(launcher.token());
    assert_eq!(
        launcher.notice(),
        WorktreeNotice::Pending(WorktreeWork::Opening)
    );
    assert_eq!(
        launcher.begin_read().unwrap().operation_id,
        plan.operation_id
    );
    assert!(launcher.observed(&plan.operation_id, Ok(opened(2))));
    assert_eq!(launcher.notice(), WorktreeNotice::EntryDeferred);
    assert!(!launcher.operation().unwrap().focus_allowed);
}

#[test]
fn covered_completion_retains_the_operation_without_replaying_automatic_entry_on_uncover() {
    let (mut launcher, plan) = opening();
    launcher.draw(None);
    assert!(launcher.start_settled(&plan.operation_id, Ok(opened(1))));
    assert_eq!(launcher.notice(), WorktreeNotice::EntryDeferred);
    assert!(!launcher.operation().unwrap().focus_allowed);
    launcher.draw(launcher.token());
    assert!(!launcher.operation().unwrap().focus_allowed);
    assert_eq!(
        launcher.begin_read().unwrap().operation_id,
        plan.operation_id
    );
}
