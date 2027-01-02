//! A new explicit operation may replace only a hidden known success, after its
//! entire source/choice/token admission succeeds. Recovery facts survive refusal.
use super::*;

fn hidden_opened() -> Launcher {
    let (mut launcher, plan) = opening();
    assert!(launcher.start_settled(&plan.operation_id, Ok(opened(1))));
    assert_eq!(launcher.notice(), WorktreeNotice::Opened);
    launcher.dismiss();
    assert!(launcher.hidden_opened_result());
    launcher
}

#[test]
fn hidden_worktree_replacement_preserves_recovery_on_invalid_source_choice_or_token() {
    let snapshot = canonical(1, 1);
    let origin = super::super::test_support::origin(&snapshot);
    let around = survey(&snapshot, vec![repository("C:/repo", &[])]);
    let mut moved = snapshot.clone();
    moved.terminal_contexts[0].tabs.clear();
    // The person is in this checkout, so its row goes to a Workspace and opens nothing.
    let mut entered = around.branches().remove(0);
    entered.opens =
        crate::existing_branch::Opens::Workspace(around.addressed.workspace_id().clone());
    for change in 0..6 {
        let mut launcher = hidden_opened();
        let old = launcher.operation().unwrap().clone();
        if change == 5 {
            launcher.last_token = u64::MAX;
        }
        let token = launcher.last_token;
        let source = around.addressed.clone();
        let replaced = match change {
            0 => launcher.open_new_branch(&moved, source, None),
            1 => launcher.open_new_branch(&moved, source, Some(around.clone())),
            2 => launcher.open_addition(&snapshot, around.clone()),
            3 => launcher.open_existing(origin.clone(), &around, &entered, request(91)),
            4 => launcher.ask_removal(&snapshot, &around),
            5 => launcher.open_new_branch(&snapshot, source, None),
            _ => unreachable!(),
        };
        assert!(
            !replaced,
            "invalid replacement {change} must refuse before retiring the receipt"
        );
        assert!(launcher.hidden_opened_result(), "retained success {change}");
        assert_eq!(launcher.last_token, token);
        let retained = launcher.operation().unwrap();
        assert_eq!(retained.plan.operation_id, old.plan.operation_id);
        assert_eq!(retained.outcome, old.outcome);
        assert!(retained.focus_allowed);
        assert!(launcher.reopen(), "recovery remains available for {change}");
        assert_eq!(launcher.operation().unwrap().outcome, old.outcome);
    }
}

#[test]
fn visible_uncertain_nonterminal_and_focus_retired_results_never_yield_to_a_new_form() {
    let snapshot = canonical(1, 1);
    let source = survey(&snapshot, vec![repository("C:/repo", &[])]).addressed;
    for change in 0..12 {
        let mut launcher = hidden_opened();
        match change {
            0 => assert!(launcher.reopen()),
            1 => launcher.suppress_focus(),
            2 => launcher.entry_notice(WorktreeNotice::Unknown),
            3 => launcher.entry_notice(WorktreeNotice::NotSubmitted),
            4 => launcher.entry_notice(WorktreeNotice::Failed),
            5 => launcher.entry_notice(WorktreeNotice::SourceChanged),
            6 => launcher.entry_notice(WorktreeNotice::EntryDeferred),
            7 => launcher.entry_notice(WorktreeNotice::EntryFailed),
            8 | 9 => {
                let Phase::Result(operation) = &mut launcher.phase else {
                    unreachable!()
                };
                operation.outcome = (change == 9).then(pending);
            }
            10 => {
                let Phase::Result(operation) = std::mem::replace(&mut launcher.phase, Phase::Idle)
                else {
                    unreachable!()
                };
                launcher.phase = Phase::Observing(operation);
            }
            11 => {
                launcher.begin_read().unwrap();
                assert!(launcher.observed(&request(90), Err(true)));
            }
            _ => unreachable!(),
        }
        let old = launcher.operation().unwrap().clone();
        let terminal = launcher.terminal_result();
        let notice = launcher.notice();
        let visible = launcher.visible();
        let token = launcher.last_token;
        assert!(!launcher.hidden_opened_result(), "not replaceable {change}");
        assert!(!launcher.open_new_branch(&snapshot, source.clone(), None));
        let retained = launcher.operation().unwrap();
        assert_eq!(retained.plan.operation_id, old.plan.operation_id);
        assert_eq!(retained.outcome, old.outcome);
        assert_eq!(retained.focus_allowed, old.focus_allowed);
        assert_eq!(launcher.terminal_result(), terminal);
        assert_eq!(launcher.notice(), notice);
        assert_eq!(launcher.visible(), visible);
        assert_eq!(launcher.last_token, token);
    }
    let (mut starting, plan) = opening();
    starting.dismiss();
    assert!(!starting.open_new_branch(&snapshot, source, None));
    assert!(
        matches!(&starting.phase, Phase::Starting(retained) if retained.plan.operation_id == plan.operation_id)
    );
}
