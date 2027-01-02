use super::super::{
    JobId, JobOutcome, POLL_SLICE, PollOutcome, StartOutcome, WorktreeDiscoverySlot,
};
use super::*;
use std::{
    fs,
    process::{Command, Stdio},
    sync::atomic::{AtomicU64, Ordering},
    thread,
};

#[test]
fn status_records_count_changed_and_untracked_files_and_nothing_else() {
    // A rename's original path follows it and may itself look like a record.
    let listing = b"1 .M N... 100644 100644 100644 aaaa aaaa a file\x002 R. N... 100644 100644 100644 bbbb bbbb R100 new name\x00? looks untracked\x00u UU N... 100644 100644 100644 100644 cccc dddd eeee both\x00? notes/new\x001 .M SC.. 160000 160000 160000 ffff ffff module\x00";
    assert_eq!(counted(listing), Some((4, 1)));
    assert_eq!(counted(b""), Some((0, 0)));
    let unexpected: [&[u8]; 5] = [
        b"? a",
        b"2 R. N... 100644 100644 100644 aaaa aaaa R100 new\x00",
        b"! ignored\x00",
        b"# branch.oid (initial)\x00",
        b"1 .M N... 100644 short\x00",
    ];
    for listing in unexpected {
        assert_eq!(
            counted(listing),
            None,
            "{}",
            String::from_utf8_lossy(listing)
        );
    }
}

#[test]
fn facts_say_whether_a_branch_is_merged_what_only_it_holds_and_whether_it_may_go() {
    let fixture = Fixture::new();
    // Nothing of its own: an ancestor of main.
    fixture.git(&["worktree", "add", "-b", "done", "../done"]);
    // One commit, squash-merged into main.
    fixture.git(&["worktree", "add", "-b", "squashed", "../squashed"]);
    fixture.commit("squashed", "squashed.txt");
    fixture.git(&["merge", "--squash", "squashed"]);
    fixture.git(&["commit", "-m", "squash"]);
    // One commit nobody else has, and uncommitted work.
    fixture.git(&["worktree", "add", "-b", "open", "../open"]);
    fixture.commit("open", "open.txt");
    fs::write(fixture.root.join("open/seed.txt"), b"changed\n").unwrap();
    fs::write(fixture.root.join("open/new.txt"), b"new\n").unwrap();
    // Main itself, checked out in a linked checkout.
    fixture.git(&["switch", "-c", "side"]);
    fixture.git(&["worktree", "add", "../mainline", "main"]);

    let facts = fixture.facts(1, "done", None);
    assert_eq!(
        facts.uncommitted,
        WorktreeUncommittedFiles::Counted {
            changed: 0,
            untracked: 0
        }
    );
    let done = facts.branch.unwrap();
    assert_eq!(done.name.as_str(), "done");
    assert_eq!(done.target.as_ref().map(GitReference::as_str), Some("main"));
    assert!(done.merged && done.deletable);
    assert_eq!(done.unique_commits, Some(0));

    let squashed = fixture.facts(2, "squashed", None).branch.unwrap();
    assert!(squashed.merged && squashed.deletable);
    assert_eq!(squashed.unique_commits, Some(1));

    let facts = fixture.facts(3, "open", None);
    assert_eq!(
        facts.uncommitted,
        WorktreeUncommittedFiles::Counted {
            changed: 1,
            untracked: 1
        }
    );
    // The files a removal had deleted when it was cut off are not among them.
    let records = fixture.root.join("repo/.git/worktrees/open");
    worktree_records::mark_removal(&records).unwrap();
    fs::remove_file(fixture.root.join("open/open.txt")).unwrap();
    let again = fixture.facts(6, "open", None);
    assert_eq!(again.uncommitted, facts.uncommitted);
    let open = facts.branch.unwrap();
    assert!(!open.merged && open.deletable);
    assert_eq!(open.unique_commits, Some(1));
    // What the main checkout has is merged, also where its branch is not the one usually merged into.
    fixture.git(&["merge", "open"]);
    let held = fixture.facts(7, "open", None).branch.unwrap();
    assert_eq!(held.target.as_ref().map(GitReference::as_str), Some("side"));
    assert!(held.merged);
    // A configured base is compared first.
    let based = fixture.facts(4, "open", GitReference::new("side").ok());
    let based = based.branch.unwrap();
    assert_eq!(
        based.target.as_ref().map(GitReference::as_str),
        Some("side")
    );
    assert!(based.merged);

    let mainline = fixture.facts(5, "mainline", None).branch.unwrap();
    assert_eq!(mainline.name.as_str(), "main");
    assert!(!mainline.deletable);
}

/// A removal that was cut off can leave a folder without `.git`, or none. From there Git finds no
/// repository, or only the one around it, whose own branch must never be taken for the checkout's.
#[test]
fn facts_about_what_is_left_of_a_checkout_come_from_its_repository() {
    let fixture = Fixture::new();
    for (branch, checkout) in [
        ("stripped", "../stripped"),
        ("gone", "../gone"),
        ("nested", "nested"),
    ] {
        fixture.git(&["worktree", "add", "-b", branch, checkout]);
    }
    fs::remove_file(fixture.root.join("stripped/.git")).unwrap();
    fs::remove_dir_all(fixture.root.join("gone")).unwrap();
    fs::remove_file(fixture.root.join("repo/nested/.git")).unwrap();
    for (job, checkout) in [(1, "stripped"), (2, "gone")] {
        assert!(matches!(
            fixture.outcome(job, checkout, checkout, None),
            JobOutcome::GitFailed { .. } | JobOutcome::SpawnFailed { .. }
        ));
    }
    for (job, checkout, repository, name) in [
        (3, "stripped", "repo", "stripped"),
        (4, "gone", "repo", "gone"),
        (5, "repo/nested", "repo/nested", "nested"),
    ] {
        let JobOutcome::RemovalFactsCompleted(facts) =
            fixture.outcome(job, checkout, repository, None)
        else {
            panic!("the repository lists {checkout}")
        };
        // Whether anything uncommitted is left is for the removal to find out.
        assert_eq!(facts.uncommitted, WorktreeUncommittedFiles::Unknown);
        let branch = facts.branch.unwrap();
        assert_eq!(branch.name.as_str(), name);
        assert!(branch.merged && branch.deletable, "{checkout}");
    }
}

struct Fixture {
    root: PathBuf,
    slot: WorktreeDiscoverySlot,
}

impl Fixture {
    fn new() -> Self {
        static SERIAL: AtomicU64 = AtomicU64::new(0);
        // Git names a repository by its real path; macOS's temporary folder sits behind /var.
        #[cfg(unix)]
        let parent = std::env::temp_dir().canonicalize().unwrap();
        #[cfg(windows)]
        let parent = std::env::temp_dir();
        let root = parent.join(format!(
            "orchbee-worktree-removal-{}-{}",
            std::process::id(),
            SERIAL.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&root).unwrap();
        fs::create_dir(root.join("repo")).unwrap();
        fs::create_dir(root.join("hooks")).unwrap();
        let fixture = Self {
            root,
            slot: WorktreeDiscoverySlot::new(),
        };
        fixture.git(&["init", "-b", "main"]);
        fs::write(fixture.root.join("repo/seed.txt"), b"seed\n").unwrap();
        fixture.git(&["add", "seed.txt"]);
        fixture.git(&["commit", "-m", "seed"]);
        fixture
    }

    fn git(&self, args: &[&str]) {
        self.git_in("repo", args);
    }

    fn git_in(&self, checkout: &str, args: &[&str]) {
        let at = self.root.join(checkout);
        let mut command = Command::new(orchbee_git_process::GIT_PROGRAM);
        crate::git_repository::configure(&mut command, &at, false).unwrap();
        let status = command
            .args([
                "-c",
                "user.name=Fixture",
                "-c",
                "user.email=fixture@example.invalid",
                "-c",
                "commit.gpgsign=false",
                "-c",
            ])
            .arg(format!(
                "core.hooksPath={}",
                self.root.join("hooks").display()
            ))
            .arg("-C")
            .arg(&at)
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .status()
            .unwrap();
        assert!(status.success(), "Git fixture {args:?}");
    }

    fn commit(&self, checkout: &str, file: &str) {
        fs::write(self.root.join(checkout).join(file), b"work\n").unwrap();
        self.git_in(checkout, &["add", file]);
        self.git_in(checkout, &["commit", "-m", file]);
    }

    fn facts(&self, job: u8, checkout: &str, base: Option<GitReference>) -> WorktreeRemovalFacts {
        match self.outcome(job, checkout, checkout, base) {
            JobOutcome::RemovalFactsCompleted(facts) => facts,
            other => panic!("no removal facts for {checkout}: {other:?}"),
        }
    }

    fn outcome(
        &self,
        job: u8,
        checkout: &str,
        repository: &str,
        base: Option<GitReference>,
    ) -> JobOutcome {
        let [checkout, repository] = [checkout, repository].map(|folder| self.root.join(folder));
        assert_eq!(
            self.slot
                .start_removal_facts(JobId([job; 16]), &checkout, &repository, base),
            StartOutcome::Accepted
        );
        let deadline = Instant::now() + Duration::from_secs(20);
        loop {
            match self.slot.poll(JobId([job; 16])) {
                PollOutcome::Pending if Instant::now() < deadline => thread::sleep(POLL_SLICE),
                PollOutcome::Completed(outcome) => return outcome,
                other => panic!("the job for {checkout:?} did not settle: {other:?}"),
            }
        }
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        if self
            .slot
            .stop_before(Instant::now() + Duration::from_secs(5))
            .is_err()
        {
            eprintln!(
                "removal fixture retained for unknown physical settlement: {}",
                self.root.display()
            );
            return;
        }
        let resolved = fs::canonicalize(&self.root).unwrap();
        let temporary = fs::canonicalize(std::env::temp_dir()).unwrap();
        assert_eq!(resolved.parent(), Some(temporary.as_path()));
        fs::remove_dir_all(resolved).unwrap();
    }
}
