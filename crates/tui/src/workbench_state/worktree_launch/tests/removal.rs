use super::*;
use crate::confirmation_control::ConfirmationControl;
use crate::workbench_state::worktree_launch::test_support::removal::{failure, fixture, several};
use crate::workbench_state::worktree_launch::test_support::{cat_repository, origin};
use orchbee_workbench_protocol::{
    WorktreeBranchDeletion, WorktreeCommit, WorktreeGitError, WorktreeGitStage,
    WorktreeRemovalBranch, WorktreeSetRemoval, WorktreeUncommittedFiles,
};

fn removed(attempt: u32, target: &str) -> WorkbenchWorktreeOutcome {
    status(
        attempt,
        WorktreeOperationStatus::Removed {
            path: path(target),
            workspace_id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 80)).unwrap(),
            branch: None,
            members: Vec::new(),
            folder_kept: false,
        },
    )
}
/// The branch `feature` at `tip`, which Git lets a removal delete.
fn feature(merged: bool) -> WorktreeRemovalBranch {
    WorktreeRemovalBranch {
        name: branch("feature"),
        tip: tip(),
        target: Some(branch("main")),
        merged,
        unique_commits: Some(if merged { 0 } else { 3 }),
        deletable: true,
    }
}
fn tip() -> WorktreeCommit {
    WorktreeCommit::parse(&"a".repeat(40)).unwrap()
}
const CLEAN: WorktreeUncommittedFiles = WorktreeUncommittedFiles::Counted {
    changed: 0,
    untracked: 0,
};

/// Git would refuse only after the Workspace closed, so the refusal must come before any plan.
#[test]
fn a_client_standing_in_the_checkout_is_refused_before_submission() {
    for (client, refused) in [(r"c:\TREES\猫\src", true), ("C:/trees/猫x", false)] {
        let (mut launcher, origin, _) = fixture();
        launcher.set_client_directory(Some(client.into()));
        assert_eq!(
            confirm(&mut launcher, &origin).is_none(),
            refused,
            "{client}"
        );
        if refused {
            assert_eq!(launcher.notice(), WorktreeNotice::ClientInCheckout);
            assert!(launcher.operation().is_none());
        }
    }
}

#[test]
fn a_removal_waits_for_the_answer_to_its_drawn_question() {
    let (mut launcher, origin, _) = fixture();
    let token = launcher.token().unwrap();
    assert!(launcher.confirm(token, request(90), &origin).is_none());
    launcher.draw(Some(token));
    assert!(launcher.take_unsent().is_none(), "no frame sends a removal");
    assert!(launcher.edit(token, WorktreeEdit::Paste("--force")));
    assert_eq!(launcher.token(), Some(token));
    let plan = confirm(&mut launcher, &origin).unwrap();
    assert!(
        matches!(&plan.intent, WorktreeIntent::Remove { workspace_id, force: false, trust_repository: false, delete_branch: None, .. }
        if workspace_id.as_str() == format!("{:032x}", 80))
    );
    assert_admitted(&plan);
    assert!(launcher.confirm(token, request(91), &origin).is_none());

    let (mut cancelled, origin, _) = fixture();
    let token = cancelled.token().unwrap();
    cancelled.draw(Some(token));
    cancelled.dismiss();
    assert!(cancelled.operation().is_none());
    assert!(!cancelled.reopen());
    assert!(cancelled.confirm(token, request(92), &origin).is_none());
}

#[test]
fn changed_addressed_directory_and_first_blocked_geometry_cannot_confirm_removal() {
    let (mut launcher, mut origin, _) = fixture();
    let token = launcher.token().unwrap();
    launcher.draw(Some(token));
    let mut snapshot = origin.cache.canonical_snapshot().clone();
    snapshot.navigation.directories[0].path = path("C:/other");
    origin.cache = project_preferred_workspace(&snapshot).unwrap();
    assert!(launcher.confirm(token, request(90), &origin).is_none());
    assert_eq!(launcher.notice(), WorktreeNotice::SourceChanged);
    assert!(launcher.operation().is_none());

    let (mut launcher, origin, _) = fixture();
    let token = launcher.token().unwrap();
    assert_eq!(
        launcher.geometry_blocked(),
        Some(GeometrySettlement::Refused)
    );
    assert!(launcher.confirm(token, request(90), &origin).is_none());
    assert!(launcher.operation().is_none());
}

#[test]
fn dirty_removal_retains_readable_failure_and_resume_requires_a_new_cancelable_confirmation() {
    let (mut launcher, origin, _) = fixture();
    let plan = confirm(&mut launcher, &origin).unwrap();
    assert!(launcher.start_settled(&plan.operation_id, Ok(failure(1, true))));
    let token = launcher.token().unwrap();
    launcher.draw(Some(token));
    assert!(launcher.view().unwrap().can_resume_remove());
    assert!(launcher.prepare_remove_resume(token));
    let resume_token = launcher.token().unwrap();
    assert_ne!(resume_token, token);
    assert!(launcher.confirm_remove_resume(token).is_none());
    assert!(launcher.confirm_remove_resume(resume_token).is_none());
    launcher.draw(Some(resume_token));
    assert!(launcher.cancel_remove_recovery());
    assert_eq!(
        launcher.operation().unwrap().outcome,
        Some(failure(1, true))
    );
    assert_eq!(launcher.view().unwrap().stage(), WorktreeStage::Result);
    // The restored result needs a fresh token so input capture restarts after Esc.
    let restored = launcher.token().unwrap();
    assert_ne!(restored, resume_token);
    assert!(!launcher.prepare_remove_resume(restored));
    launcher.draw(Some(resume_token));
    assert!(!launcher.prepare_remove_resume(resume_token));
    launcher.draw(Some(restored));
    assert!(launcher.prepare_remove_resume(restored));
    let token = launcher.token().unwrap();
    launcher.draw(Some(token));
    let (resumed, expected_attempt) = launcher.confirm_remove_resume(token).unwrap();
    assert_eq!(resumed.operation_id, plan.operation_id);
    assert_eq!(expected_attempt, 1);
    assert!(launcher.confirm_remove_resume(token).is_none());
    assert!(launcher.resume_settled(&plan.operation_id, Err(false)));
    assert_eq!(
        launcher.operation().unwrap().outcome,
        Some(failure(1, true))
    );
    assert!(launcher.view().unwrap().can_resume_remove());
}

#[test]
fn uncertain_resume_keeps_original_identity_and_fences_old_attempts_until_a_correlated_read() {
    let (mut launcher, origin, _) = fixture();
    let plan = confirm(&mut launcher, &origin).unwrap();
    assert!(launcher.start_settled(&plan.operation_id, Ok(failure(1, true))));
    let token = launcher.token().unwrap();
    launcher.draw(Some(token));
    assert!(launcher.prepare_remove_resume(token));
    let token = launcher.token().unwrap();
    launcher.draw(Some(token));
    launcher.confirm_remove_resume(token).unwrap();
    launcher.dismiss();
    assert!(launcher.resume_settled(&plan.operation_id, Err(true)));
    assert!(!launcher.visible());
    assert_eq!(launcher.notice(), WorktreeNotice::Unknown);
    assert!(launcher.observed(&plan.operation_id, Ok(failure(1, true))));
    assert_eq!(launcher.notice(), WorktreeNotice::Unknown);
    assert_eq!(
        launcher.operation().unwrap().outcome,
        Some(failure(1, true))
    );
    assert_eq!(
        launcher.begin_read().unwrap().operation_id,
        plan.operation_id
    );
    assert!(!launcher.observed(&request(999), Ok(removed(2, "C:/trees/猫"))));
    assert!(launcher.observed(&plan.operation_id, Ok(removed(2, "C:/trees/猫"))));
    assert_eq!(launcher.notice(), WorktreeNotice::Removed);
    assert!(!launcher.visible());
    assert!(!launcher.operation().unwrap().focus_allowed);
    assert!(launcher.reopen());
    assert!(!launcher.view().unwrap().can_resume_remove());
}

#[test]
fn removed_receipt_must_match_confirmed_path_and_workspace_and_attempt_limit_is_not_resumable() {
    for (receipt, workspace, notice) in [
        ("C:/trees/猫", 80, WorktreeNotice::Removed),
        // Git's spelling of a Workspace started from a Windows launch directory.
        (r"c:\TREES\猫\", 80, WorktreeNotice::Removed),
        ("C:/other", 80, WorktreeNotice::SourceChanged),
        ("C:/trees/猫", 81, WorktreeNotice::SourceChanged),
    ] {
        let (mut launcher, origin, _) = fixture();
        let plan = confirm(&mut launcher, &origin).unwrap();
        let mut outcome = removed(1, receipt);
        if let WorkbenchWorktreeOutcome::Available { status, .. } = &mut outcome
            && let WorktreeOperationStatus::Removed { workspace_id, .. } = status.as_mut()
        {
            *workspace_id = WorkbenchWorkspaceId::parse(&format!("{workspace:032x}")).unwrap();
        }
        assert!(launcher.start_settled(&plan.operation_id, Ok(outcome)));
        assert_eq!(launcher.notice(), notice, "{receipt} {workspace}");
    }
    let (mut launcher, origin, _) = fixture();
    let plan = confirm(&mut launcher, &origin).unwrap();
    assert!(launcher.start_settled(&plan.operation_id, Ok(failure(1, false))));
    assert!(!launcher.view().unwrap().can_resume_remove());
    if let Phase::Result(op) = &mut launcher.phase {
        op.attempt = orchbee_workbench_protocol::MAXIMUM_WORKTREE_OPERATION_ATTEMPTS;
        op.outcome = Some(failure(op.attempt, true));
    }
    assert!(!launcher.view().unwrap().can_resume_remove());
}

#[test]
fn unknown_physical_or_transport_failure_never_offers_resume() {
    for reason in [
        WorktreeOperationFailure::PhysicalUnknown {},
        WorktreeOperationFailure::TransportUnknown {},
    ] {
        let (mut launcher, origin, _) = fixture();
        let plan = confirm(&mut launcher, &origin).unwrap();
        let mut outcome = failure(1, true);
        let WorkbenchWorktreeOutcome::Available { status, .. } = &mut outcome else {
            unreachable!()
        };
        let WorktreeOperationStatus::Failed { reason: actual, .. } = status.as_mut() else {
            unreachable!()
        };
        *actual = reason;
        assert!(launcher.start_settled(&plan.operation_id, Ok(outcome)));
        assert!(!launcher.view().unwrap().can_resume_remove());
    }
}

#[test]
fn abandon_and_stale_discard_release_only_settled_retained_receipts() {
    let (mut launcher, origin, _) = fixture();
    let plan = confirm(&mut launcher, &origin).unwrap();
    let target = plan.removal.as_ref().unwrap().workspace_id.clone().unwrap();
    let present = origin.cache.canonical_snapshot().clone();
    let mut absent = present.clone();
    absent
        .navigation
        .workspaces
        .retain(|workspace| workspace.workspace_id != target);
    // An accepted removal that has not settled is never discarded locally.
    assert!(!launcher.forget_stale_removal(&absent));
    assert!(launcher.start_settled(&plan.operation_id, Ok(failure(1, true))));
    assert!(launcher.retains_removal());
    assert!(!launcher.forget_stale_removal(&present));

    // Abandon needs its own drawn confirmation, and cancelling restores the receipt.
    let token = launcher.token().unwrap();
    launcher.draw(Some(token));
    assert!(launcher.view().unwrap().can_abandon_remove());
    assert!(launcher.prepare_remove_abandon(token));
    assert_eq!(
        launcher.view().unwrap().stage(),
        WorktreeStage::AbandonRemove
    );
    let abandon = launcher.token().unwrap();
    assert!(!launcher.confirm_remove_abandon(token));
    assert!(!launcher.confirm_remove_abandon(abandon));
    assert!(launcher.confirm_remove_resume(abandon).is_none());
    assert!(launcher.cancel_remove_recovery());
    assert_eq!(launcher.view().unwrap().stage(), WorktreeStage::Result);
    let restored = launcher.token().unwrap();
    assert!(!launcher.prepare_remove_abandon(restored));
    launcher.draw(Some(restored));
    assert!(launcher.prepare_remove_abandon(restored));
    let abandon = launcher.token().unwrap();
    launcher.draw(Some(abandon));
    assert!(launcher.confirm_remove_abandon(abandon));
    assert!(launcher.operation().is_none());
    assert!(!launcher.visible());
    assert!(!launcher.reopen());

    // Nothing to abandon when Close already releases the receipt.
    let (mut launcher, origin, _) = fixture();
    let plan = confirm(&mut launcher, &origin).unwrap();
    assert!(launcher.start_settled(&plan.operation_id, Ok(failure(1, false))));
    let token = launcher.token().unwrap();
    launcher.draw(Some(token));
    assert!(!launcher.view().unwrap().can_abandon_remove());
    assert!(!launcher.prepare_remove_abandon(token));

    // A settled receipt whose Workspace left the snapshot has no local recovery left.
    let (mut launcher, origin, _) = fixture();
    let plan = confirm(&mut launcher, &origin).unwrap();
    assert!(launcher.start_settled(&plan.operation_id, Ok(failure(1, true))));
    launcher.dismiss();
    assert!(launcher.forget_stale_removal(&absent));
    assert!(launcher.operation().is_none());
    assert!(!launcher.reopen());
}

#[test]
fn a_removal_forces_or_deletes_its_branch_only_as_far_as_its_decision_showed() {
    let workspace = WorkbenchWorkspaceId::parse(&format!("{:032x}", 80)).unwrap();
    let confirmed = |launcher: &mut Launcher, origin: &Origin| {
        let plan = confirm(launcher, origin).unwrap();
        let WorktreeIntent::Remove {
            force,
            delete_branch,
            ..
        } = &plan.intent
        else {
            panic!("a removal decision plans a removal")
        };
        let deleted = delete_branch.as_ref().map(|deletion| deletion.tip.clone());
        (*force, deleted, plan)
    };
    let settle = |launcher: &mut Launcher, facts| {
        assert!(launcher.settle_removal_facts(Some(&workspace), None, facts, true));
    };

    // A Session that says nothing keeps the old decision: no override and the branch stays.
    let (mut launcher, origin, _) = fixture();
    settle(&mut launcher, None);
    assert!(launcher.removal_facts_wanted().is_none());
    assert!(!confirmed(&mut launcher, &origin).0);

    // Named changes override Git's refusal; a merged branch is ticked at the tip Git named; and
    // the keys start on Cancel.
    let (mut launcher, origin, _) = fixture();
    assert!(launcher.reading_removal_facts());
    let changed = WorktreeUncommittedFiles::Counted {
        changed: 2,
        untracked: 1,
    };
    settle(&mut launcher, Some((changed, Some(feature(true)))));
    let view = launcher.view().unwrap();
    assert_eq!(
        view.removal_decision().unwrap().focus,
        ConfirmationControl::Cancel
    );
    let (force, deleted, _) = confirmed(&mut launcher, &origin);
    assert!(force);
    assert_eq!(deleted, Some(tip()));

    // An unmerged branch stays until its box is ticked; a branch Git won't delete is not offered.
    let (mut launcher, origin, _) = fixture();
    settle(&mut launcher, Some((CLEAN, Some(feature(false)))));
    assert_eq!(confirmed(&mut launcher, &origin).1, None);
    let (mut launcher, origin, _) = fixture();
    settle(&mut launcher, Some((CLEAN, Some(feature(false)))));
    launcher.draw(launcher.token());
    edit(&mut launcher, WorktreeEdit::Choose(0));
    assert_eq!(confirmed(&mut launcher, &origin).1, Some(tip()));
    let (mut launcher, origin, _) = fixture();
    let held = WorktreeRemovalBranch {
        deletable: false,
        ..feature(true)
    };
    settle(&mut launcher, Some((CLEAN, Some(held))));
    let (force, deleted, plan) = confirmed(&mut launcher, &origin);
    assert_eq!((force, deleted), (false, None));

    // Git refused the checkout's changes before closing anything: the open dialog asks again and
    // its Remove Anyway overrides the refusal, with the keys on Cancel.
    assert!(launcher.start_settled(&plan.operation_id, Ok(failure(1, true))));
    assert!(launcher.ask_again_for_changes());
    assert!(launcher.removal_facts_wanted().is_some());
    settle(&mut launcher, Some((CLEAN, None)));
    let decision = launcher.view().unwrap().removal_decision().unwrap();
    assert!(decision.refused);
    assert_eq!(decision.focus, ConfirmationControl::Cancel);
    let (force, deleted, _) = confirmed(&mut launcher, &origin);
    assert_eq!((force, deleted), (true, None));
}

/// Git is asked about one worktree after another, each answer stays with its own, and a removal
/// that stopped partway names what is left.
#[test]
fn a_folder_of_worktrees_closes_with_one_answer_for_each() {
    let workspace = WorkbenchWorkspaceId::parse(&format!("{:032x}", 80)).unwrap();
    let (api, web) = (path("C:/trees/feature/api"), path("C:/trees/feature/web"));
    let (mut launcher, origin, around) = several();
    for (worktree, merged) in [(&api, true), (&web, false)] {
        let (_, asked, checkout) = launcher.removal_facts_wanted().unwrap();
        assert_eq!(
            (asked.as_ref(), checkout.as_ref()),
            (Some(&workspace), Some(worktree))
        );
        assert!(launcher.reading_removal_facts());
        assert!(
            launcher.removal_facts_wanted().is_none(),
            "one read at a time"
        );
        let facts = Some((CLEAN, Some(feature(merged))));
        assert!(launcher.settle_removal_facts(Some(&workspace), Some(worktree), facts, true));
    }
    let plan = confirm(&mut launcher, &origin).unwrap();
    assert_admitted(&plan);
    let WorktreeIntent::Remove {
        delete_branch,
        members,
        force: false,
        ..
    } = &plan.intent
    else {
        panic!("nothing uncommitted needs no override")
    };
    assert_eq!(*delete_branch, None);
    assert_eq!(
        *members,
        [
            WorktreeSetRemoval {
                path: api.clone(),
                delete_branch: Some(WorktreeBranchDeletion {
                    branch: branch("feature"),
                    tip: tip(),
                }),
            },
            WorktreeSetRemoval {
                path: web.clone(),
                delete_branch: None,
            },
        ]
    );

    let stopped = failed(WorktreeOperationFailure::SourceChanged {});
    assert!(launcher.start_settled(&plan.operation_id, Ok(stopped)));
    let wanted = launcher.left_wanted().unwrap().clone();
    let mut rest = around.repositories().to_vec();
    rest[0].checkouts.pop();
    let left = Survey::found(around.addressed.clone(), None, rest).unwrap();
    assert!(launcher.settle_left(&wanted, Some(&left)));
    assert!(launcher.left_wanted().is_none(), "asked for once");
    let names = |launcher: &Launcher| -> Vec<String> {
        let removal = launcher.view().unwrap().removal().unwrap();
        let worktrees = removal.worktrees.iter();
        worktrees
            .map(|left| left.path.as_str().to_owned())
            .collect()
    };
    assert_eq!(names(&launcher), [web.as_str()]);
}

/// What a closed Workspace left goes by its folder, as no Workspace names it any more: the only
/// worktree by that folder alone, several by it and their own. Each keeps the answer to its part of
/// the question, and changes that Git refuses to delete are asked about once more.
#[test]
fn what_a_closed_workspace_left_is_deleted_by_its_folder() {
    let (api, web) = ("C:/trees/feature/api", "C:/trees/feature/web");
    let set = vec![
        repository("C:/code/api", &[(api, "feature")]),
        repository("C:/code/web", &[(web, "feature")]),
    ];
    for (folder, repositories, worktrees) in [
        ("C:/trees/猫", vec![cat_repository()], vec!["C:/trees/猫"]),
        ("C:/trees/feature", set, vec![api, web]),
    ] {
        let mut before = addressed::test_support::fixture();
        before.navigation.directories[0].path = path(folder);
        let closed = addressed::test_support::captured(&before, 80);
        let left = Removal::left(&closed, &repositories).unwrap();
        // The person is in another Workspace by then.
        let origin = origin(&canonical(1, 1));
        let mut launcher = Launcher::default();
        assert!(launcher.ask_deletion(closed, left));
        let answer = |launcher: &mut Launcher| {
            for worktree in &worktrees {
                let worktree = path(worktree);
                let (_, workspace, asked) = launcher.removal_facts_wanted().unwrap();
                assert_eq!((workspace, asked), (None, Some(worktree.clone())));
                let facts = Some((CLEAN, Some(feature(true))));
                assert!(launcher.settle_removal_facts(None, Some(&worktree), facts, true));
            }
        };
        let deletion = WorktreeBranchDeletion {
            branch: branch("feature"),
            tip: tip(),
        };
        let together = worktrees.len() > 1;
        let members = worktrees.iter().filter(|_| together);
        let asked = |force| WorktreeIntent::Delete {
            path: path(folder),
            force,
            trust_repository: false,
            delete_branch: (!together).then(|| deletion.clone()),
            members: members
                .clone()
                .map(|worktree| WorktreeSetRemoval {
                    path: path(worktree),
                    delete_branch: Some(deletion.clone()),
                })
                .collect(),
        };

        answer(&mut launcher);
        let plan = confirm(&mut launcher, &origin).unwrap();
        assert_admitted(&plan);
        assert_eq!(plan.intent, asked(false));
        let refused = failed(WorktreeOperationFailure::Git {
            stage: WorktreeGitStage::DirtyCheck,
            error: WorktreeGitError::Dirty,
            status: None,
            diagnostics: Vec::new(),
        });
        assert!(launcher.start_settled(&plan.operation_id, Ok(refused)));
        assert!(launcher.ask_again_for_changes());
        assert_eq!(launcher.deletion_ended(), None, "asked again");
        answer(&mut launcher);
        let plan = confirm(&mut launcher, &origin).unwrap();
        assert_eq!(plan.intent, asked(true));
        assert_eq!(launcher.deletion_ended(), None, "it runs");
        let deleted = WorktreeOperationStatus::Deleted {
            path: path(folder),
            branch: None,
            members: Vec::new(),
            folder_kept: false,
        };
        assert!(launcher.start_settled(&plan.operation_id, Ok(status(1, deleted))));
        assert_eq!(launcher.deletion_ended(), Some(true));
    }
}

/// A Server without `worktree-sets` removes a Workspace's own folder and nothing that lies in it.
#[test]
fn a_server_without_sets_is_asked_only_for_the_workspaces_own_folder() {
    let mut snapshot = addressed::test_support::fixture();
    for (folder, offered) in [("C:/trees/猫", true), ("C:/trees", false)] {
        snapshot.navigation.directories[0].path = path(folder);
        let addressed = addressed::test_support::captured(&snapshot, 80);
        let mut found = crate::workbench_state::worktree_launch::test_support::discovery();
        found.worker = addressed.cache.directory().unwrap().worker_id.clone();
        found.source.workspace_id = Some(addressed.workspace_id().clone());
        found.source.requested_path = path(folder);
        let source = addressed.resolve(Some(&path(folder))).unwrap();
        let survey = Survey::listed(addressed, source, found).unwrap();
        let mut launcher = Launcher::default();
        assert_eq!(
            launcher.ask_removal(&snapshot, &survey),
            offered,
            "{folder}"
        );
        if !offered {
            continue;
        }
        let origin = crate::workbench_state::worktree_launch::test_support::origin(&snapshot);
        let plan = confirm(&mut launcher, &origin).unwrap();
        let intent = serde_json::to_value(&plan.intent).unwrap();
        assert!(intent.get("members").is_none());
    }
}
