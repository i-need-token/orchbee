use super::super::{
    JobId, JobOutcome, PollOutcome, StartOutcome, WorktreeDiscoverySlot, tests::Scratch,
};
use std::{fs, thread, time::Duration};

fn status(slot: &WorktreeDiscoverySlot, scratch: &Scratch, folder: &str, at: &str) -> JobOutcome {
    let job = JobId([1; 16]);
    assert_eq!(
        slot.start_folder_status(job, &scratch.path(folder), &scratch.path(at), true),
        StartOutcome::Accepted
    );
    loop {
        match slot.poll(job) {
            PollOutcome::Pending => thread::sleep(Duration::from_millis(10)),
            PollOutcome::Completed(outcome) => return outcome,
            other => panic!("{other:?}"),
        }
    }
}

#[test]
fn a_folder_of_worktrees_answers_for_each_and_any_other_folder_for_the_one_asked_about() {
    let (scratch, slot) = (Scratch::new(), WorktreeDiscoverySlot::new());
    for name in ["mall/web", "mall/api"] {
        scratch.repository(name);
        let linked = format!("../../refunds/{}", name.rsplit('/').next().unwrap());
        scratch.git(name, &["worktree", "add", "-b", "refunds", &linked]);
    }
    fs::write(scratch.path("refunds/web/new.txt"), "one\ntwo\n").unwrap();
    let JobOutcome::FolderStatusCompleted(members) = status(&slot, &scratch, "refunds", "mall/web")
    else {
        panic!("the folder holds the worktrees of one feature");
    };
    let told: Vec<_> = members
        .iter()
        .map(|member| {
            let status = String::from_utf8_lossy(&member.status).into_owned();
            assert!(status.contains("# branch.head refunds"), "{status}");
            (member.folder.as_str(), member.changes.unwrap().added)
        })
        .collect();
    assert_eq!(told, [("api", 0), ("web", 2)]);
    for branch in ["one", "two"] {
        let linked = format!("../web-worktrees/{branch}");
        scratch.git("mall/web", &["worktree", "add", "-b", branch, &linked]);
    }
    // Main checkouts are no such worktrees, nor are several of one repository.
    for folder in ["mall", "mall/web-worktrees", "refunds/web"] {
        assert!(matches!(
            status(&slot, &scratch, folder, "mall/web"),
            JobOutcome::StatusWithChangesCompleted { status, .. }
                if status.starts_with(b"# branch.oid")
                    && String::from_utf8_lossy(&status).contains("# branch.head main")
        ));
    }
}
