use super::super::*;
use crate::git_repository::canonical_path;
use orchbee_local_runtime::CommandChild;
use std::{fs, path::PathBuf, sync::atomic::AtomicU64};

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
            "orchbee-worktree-source-{}-{}",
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
        fixture.git(&["commit", "--allow-empty", "-m", "seed"]);
        fixture
    }
    fn git(&self, args: &[&str]) {
        let mut command = Command::new(orchbee_git_process::GIT_PROGRAM);
        crate::git_repository::configure(&mut command, &self.root.join("repo"), false).unwrap();
        command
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
            .arg(self.root.join("repo"))
            .args(args)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::inherit());
        let mut child =
            CommandChild::spawn(command).unwrap_or_else(|_| panic!("spawn fixture Git"));
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            if let Some(status) = child.try_wait().unwrap() {
                assert!(status.success(), "Git fixture {args:?}");
                break;
            }
            if Instant::now() >= deadline {
                child.settle().unwrap();
                panic!("fixture Git timed out");
            }
            thread::sleep(Duration::from_millis(10));
        }
    }
    fn observe(&self, job: u8, path: &Path, trust: bool) -> JobOutcome {
        assert_eq!(
            self.slot.start_source(JobId([job; 16]), path, trust),
            StartOutcome::Accepted
        );
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            match self.slot.poll(JobId([job; 16])) {
                PollOutcome::Pending if Instant::now() < deadline => thread::sleep(POLL_SLICE),
                PollOutcome::Completed(outcome) => return outcome,
                other => panic!("source query did not settle: {other:?}"),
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
                "source fixture retained for unknown physical settlement: {}",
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

#[test]
fn main_and_linked_subdirectories_report_checkout_and_common_directory() {
    let fixture = Fixture::new();
    let linked = fixture.root.join("linked");
    fixture.git(&["worktree", "add", "-b", "feature", linked.to_str().unwrap()]);
    fs::create_dir(fixture.root.join("repo/sub")).unwrap();
    fs::create_dir(linked.join("sub")).unwrap();
    // An untracked file is irrelevant to read-only discovery and must survive it.
    fs::write(linked.join("untracked.txt"), "keep").unwrap();
    let before = fs::read(fixture.root.join("repo/.git/config")).unwrap();
    for (job, checkout, trust) in [
        (1, fixture.root.join("repo"), false),
        (2, linked.clone(), true),
    ] {
        let outcome = fixture.observe(job, &checkout.join("sub"), trust);
        let JobOutcome::SourceCompleted {
            common_dir,
            source_checkout,
            listing,
            ..
        } = outcome
        else {
            panic!("source job {job} ended {}", unexpected(&outcome))
        };
        let text = |value: Vec<u8>| {
            String::from_utf8(value)
                .unwrap()
                .trim_end_matches(['\r', '\n'])
                .to_owned()
        };
        assert_eq!(
            text(common_dir),
            canonical_path(&fixture.root.join("repo/.git"))
                .unwrap()
                .as_str()
        );
        assert_eq!(
            text(source_checkout),
            canonical_path(&checkout).unwrap().as_str()
        );
        let listing = String::from_utf8(listing).unwrap();
        assert!(listing.contains("branch refs/heads/main\0"));
        assert!(listing.contains("branch refs/heads/feature\0"));
    }
    assert_eq!(
        fs::read(fixture.root.join("repo/.git/config")).unwrap(),
        before
    );
    assert_eq!(
        fs::read_to_string(linked.join("untracked.txt")).unwrap(),
        "keep"
    );
}

#[test]
fn source_command_trust_is_an_exact_argument_and_invalid_source_is_typed() {
    let fixture = Fixture::new();
    let mut command = Command::new(orchbee_git_process::GIT_PROGRAM);
    crate::git_repository::configure(&mut command, &fixture.root.join("repo"), true).unwrap();
    let args: Vec<_> = command
        .get_args()
        .map(|arg| arg.to_string_lossy().into_owned())
        .collect();
    assert_eq!(
        args,
        vec![
            "-c".to_owned(),
            format!(
                "safe.directory={}",
                canonical_path(&fixture.root.join("repo")).unwrap().as_str()
            )
        ]
    );
    let outcome = fixture.observe(3, &fixture.root, false);
    assert!(
        matches!(
            outcome,
            JobOutcome::GitFailed {
                stage: Stage::Probe,
                ..
            }
        ),
        "expected a refused probe, got {}",
        unexpected(&outcome)
    );
    assert_eq!(
        fixture
            .slot
            .start_source(JobId([4; 16]), Path::new("relative"), true),
        StartOutcome::InvalidDirectory
    );
}

#[test]
fn unavailable_directory_is_prepared_by_the_owner_and_late_cancellation_never_spawns() {
    let fixture = Fixture::new();
    let outcome = fixture.observe(8, &fixture.root.join("missing"), false);
    assert!(
        matches!(
            outcome,
            JobOutcome::SpawnFailed {
                stage: Stage::Probe
            }
        ),
        "expected a refused start, got {}",
        unexpected(&outcome)
    );
    // An owned preparation failure leaves the physical slot reusable.
    let outcome = fixture.observe(9, &fixture.root.join("repo"), false);
    assert!(
        matches!(outcome, JobOutcome::SourceCompleted { .. }),
        "expected a source, got {}",
        unexpected(&outcome)
    );
    let witness = Arc::new(Mutex::new(JobWitness::default()));
    let mut commands = source_commands(&fixture.root.join("repo"), true);
    commands.test_hooks = Some(TestHooks {
        faults: Faults {
            cancel_after_prepare: true,
            ..Faults::default()
        },
        witness: Arc::clone(&witness),
        #[cfg(windows)]
        after_spawn: None,
    });
    let report = run_owner(
        commands,
        &AtomicBool::new(false),
        Instant::now() + Duration::from_secs(5),
    );
    assert_eq!(report.outcome, JobOutcome::Cancelled);
    assert!(report.child_reaped && report.pipes_closed);
    assert!(witness.lock().unwrap().spawned.is_empty());
}

/// Describes an outcome a test did not expect. Its debug form shows Git's error output as bytes, so
/// a refused Git command adds that output as text.
fn unexpected(outcome: &JobOutcome) -> String {
    match outcome {
        JobOutcome::GitFailed { stderr, .. } => {
            format!("{outcome:?}; Git said: {}", String::from_utf8_lossy(stderr))
        }
        other => format!("{other:?}"),
    }
}

fn observe_status(fixture: &Fixture, job: u8, path: &Path) -> JobOutcome {
    assert_eq!(
        fixture.slot.start_status(JobId([job; 16]), path),
        StartOutcome::Accepted
    );
    let cutoff = Instant::now() + Duration::from_secs(10);
    loop {
        match fixture.slot.poll(JobId([job; 16])) {
            PollOutcome::Pending if Instant::now() < cutoff => thread::sleep(POLL_SLICE),
            PollOutcome::Completed(outcome) => return outcome,
            other => panic!("status failed to settle: {other:?}"),
        }
    }
}
#[test]
fn status_observation_reads_real_divergence_without_files_hooks_or_config_mutation() {
    let fixture = Fixture::new();
    fixture.git(&["branch", "upstream"]);
    fixture.git(&["branch", "--set-upstream-to=upstream", "main"]);
    fixture.git(&["commit", "--allow-empty", "-m", "ahead"]);
    fs::write(fixture.root.join("repo/untracked.txt"), "keep").unwrap();
    fixture.git(&[
        "config",
        "core.fsmonitor",
        fixture.root.join("must-not-execute.cmd").to_str().unwrap(),
    ]);
    let before = fs::read(fixture.root.join("repo/.git/config")).unwrap();
    let outcome = observe_status(&fixture, 30, &fixture.root.join("repo"));
    let JobOutcome::StatusCompleted { status, stderr } = outcome else {
        panic!("expected status, got {}", unexpected(&outcome))
    };
    assert!(stderr.is_empty(), "fsmonitor must not execute: {stderr:?}");
    let text = String::from_utf8(status).unwrap();
    assert!(text.contains("# branch.head main\n"));
    assert!(text.contains("# branch.ab +1 -0\n"));
    assert!(text.lines().all(|l| l.starts_with("# branch.")));
    assert_eq!(
        fs::read(fixture.root.join("repo/.git/config")).unwrap(),
        before
    );
    assert_eq!(
        fs::read_to_string(fixture.root.join("repo/untracked.txt")).unwrap(),
        "keep"
    );
    fixture.git(&["config", "--unset", "core.fsmonitor"]);
    fixture.git(&["checkout", "upstream"]);
    fixture.git(&["commit", "--allow-empty", "-m", "upstream diverges"]);
    fixture.git(&["checkout", "main"]);
    let outcome = observe_status(&fixture, 35, &fixture.root.join("repo"));
    let JobOutcome::StatusCompleted { status, .. } = outcome else {
        panic!("divergent status, got {}", unexpected(&outcome));
    };
    assert!(
        String::from_utf8(status)
            .unwrap()
            .contains("# branch.ab +1 -1\n")
    );
    fixture.git(&["checkout", "--detach"]);
    let outcome = observe_status(&fixture, 31, &fixture.root.join("repo"));
    let JobOutcome::StatusCompleted { status, .. } = outcome else {
        panic!("expected detached, got {}", unexpected(&outcome))
    };
    assert!(
        String::from_utf8(status)
            .unwrap()
            .contains("# branch.head (detached)\n")
    );
    let bare = fixture.root.join("empty");
    fs::create_dir(&bare).unwrap();
    let outcome = observe_status(&fixture, 32, &bare);
    assert!(
        matches!(outcome, JobOutcome::GitFailed { .. }),
        "expected a refused status, got {}",
        unexpected(&outcome)
    );
}
#[test]
fn status_observation_handles_unborn_and_linked_checkouts() {
    let fixture = Fixture::new();
    let unborn = fixture.root.join("unborn");
    fixture.git(&["init", "-b", "first", unborn.to_str().unwrap()]);
    let outcome = observe_status(&fixture, 33, &unborn);
    let JobOutcome::StatusCompleted { status, .. } = outcome else {
        panic!("expected unborn, got {}", unexpected(&outcome))
    };
    let text = String::from_utf8(status).unwrap();
    assert!(text.contains("# branch.oid (initial)\n# branch.head first\n"));
    assert!(!text.contains("branch.ab"));
    let linked = fixture.root.join("linked-status");
    fixture.git(&[
        "worktree",
        "add",
        "-b",
        "worktree/feature",
        linked.to_str().unwrap(),
    ]);
    let outcome = observe_status(&fixture, 34, &linked);
    let JobOutcome::StatusCompleted { status, .. } = outcome else {
        panic!("expected linked, got {}", unexpected(&outcome))
    };
    assert!(
        String::from_utf8(status)
            .unwrap()
            .contains("# branch.head worktree/feature\n")
    );
}

fn observe_counted(fixture: &Fixture, job: u8, path: &Path) -> (String, Option<LineChanges>) {
    assert_eq!(
        fixture
            .slot
            .start_status_with_changes(JobId([job; 16]), path),
        StartOutcome::Accepted
    );
    let cutoff = Instant::now() + Duration::from_secs(10);
    loop {
        match fixture.slot.poll(JobId([job; 16])) {
            PollOutcome::Pending if Instant::now() < cutoff => thread::sleep(POLL_SLICE),
            PollOutcome::Completed(JobOutcome::StatusWithChangesCompleted {
                status,
                changes,
                ..
            }) => return (String::from_utf8(status).unwrap(), changes),
            PollOutcome::Completed(outcome) => panic!("counted status {}", unexpected(&outcome)),
            other => panic!("counted status failed to settle: {other:?}"),
        }
    }
}

#[test]
fn counted_status_measures_the_whole_checkout_against_head() {
    let fixture = Fixture::new();
    let repo = fixture.root.join("repo");
    fs::create_dir(repo.join("notes")).unwrap();
    fs::write(repo.join("tracked.txt"), "a\nb\nc\n").unwrap();
    fs::write(repo.join("gone.txt"), "x\ny\n").unwrap();
    fs::write(repo.join("image.bin"), b"\0one\n").unwrap();
    fs::write(repo.join("moved.txt"), "m\nn\n").unwrap();
    fs::write(repo.join(".gitignore"), "ignored.log\n").unwrap();
    fixture.git(&["add", "."]);
    fixture.git(&["commit", "-m", "files"]);
    let (_, clean) = observe_counted(&fixture, 40, &repo);
    assert_eq!(
        clean,
        Some(LineChanges {
            added: 0,
            removed: 0
        })
    );
    // Tracked: +2 -1, -2, a binary change and a rename that count nothing, and a staged file of
    // three lines, the last without a line feed.
    fs::write(repo.join("tracked.txt"), "a\nB\nc\nd\n").unwrap();
    fs::remove_file(repo.join("gone.txt")).unwrap();
    fs::write(repo.join("image.bin"), b"\0two\nthree\n").unwrap();
    fixture.git(&["mv", "moved.txt", "renamed.txt"]);
    fs::write(repo.join("staged.txt"), "1\n2\n3").unwrap();
    fixture.git(&["add", "staged.txt"]);
    // Untracked: two lines, then a binary file and an ignored one that count nothing.
    fs::write(repo.join("notes/new file.md"), "one\ntwo\n").unwrap();
    fs::write(repo.join("notes/blob.dat"), b"\0\n\n").unwrap();
    fs::write(repo.join("ignored.log"), "x\n").unwrap();
    // A Workspace in a subfolder counts its whole checkout, and its status stays the branch alone.
    let (status, changes) = observe_counted(&fixture, 41, &repo.join("notes"));
    assert!(status.lines().all(|line| line.starts_with("# branch.")));
    assert_eq!(
        changes,
        Some(LineChanges {
            added: 7,
            removed: 3
        })
    );
}

#[test]
fn counted_status_before_the_first_commit_counts_every_file_as_added() {
    let fixture = Fixture::new();
    let unborn = fixture.root.join("unborn");
    let at = unborn.to_str().unwrap();
    fixture.git(&["init", "-b", "first", at]);
    fs::write(unborn.join("staged.txt"), "1\n2\n").unwrap();
    fixture.git(&["-C", at, "add", "staged.txt"]);
    fs::write(unborn.join("staged.txt"), "1\n2\n3\n").unwrap();
    fs::write(unborn.join("loose.txt"), "x").unwrap();
    let (status, changes) = observe_counted(&fixture, 42, &unborn);
    assert!(status.contains("# branch.oid (initial)\n"));
    assert_eq!(
        changes,
        Some(LineChanges {
            added: 4,
            removed: 0
        })
    );
}

#[test]
fn counted_status_past_its_bounds_keeps_the_branch_and_leaves_counts_unknown() {
    let fixture = Fixture::new();
    let repo = fixture.root.join("repo");
    // More text than one count reads.
    fs::write(repo.join("large.txt"), vec![b'\n'; 17 * 1024 * 1024]).unwrap();
    let (status, changes) = observe_counted(&fixture, 43, &repo);
    assert!(status.contains("# branch.head main\n"));
    assert_eq!(changes, None);
    // The folder rests rather than spending the whole budget on every read.
    fs::remove_file(repo.join("large.txt")).unwrap();
    let (_, changes) = observe_counted(&fixture, 44, &repo);
    assert_eq!(changes, None);
}

/// The answer to one question for counts, with the Git starts it took.
#[derive(Debug)]
struct Asked {
    outcome: JobOutcome,
    starts: usize,
}

impl Asked {
    fn lines(&self) -> Option<LineChanges> {
        match &self.outcome {
            JobOutcome::StatusWithChangesCompleted { changes, .. } => *changes,
            other => panic!("counted status {}", unexpected(other)),
        }
    }
}

fn ask(fixture: &Fixture, path: &Path) -> Asked {
    let witness = Arc::new(Mutex::new(JobWitness::default()));
    let mut question = status::Question::new(path, true, &fixture.slot.checkouts);
    question.test_hooks = Some(TestHooks {
        faults: Faults::default(),
        witness: Arc::clone(&witness),
        #[cfg(windows)]
        after_spawn: None,
    });
    let deadline = Instant::now() + Duration::from_secs(10);
    let report = question.answer(&AtomicBool::new(false), deadline);
    let starts = witness.lock().unwrap().spawned.len();
    Asked {
        outcome: report.outcome,
        starts,
    }
}

/// Asks as a Client does, again and again, until an answer is as expected.
fn ask_until(fixture: &Fixture, path: &Path, expected: impl Fn(&Asked) -> bool) -> Asked {
    let deadline = Instant::now() + Duration::from_secs(20);
    loop {
        let asked = ask(fixture, path);
        if expected(&asked) {
            return asked;
        }
        assert!(Instant::now() < deadline, "still {asked:?}");
        thread::sleep(Duration::from_millis(200));
    }
}

/// Asks until the checkout has `added` new lines and no question starts Git any more.
fn settle(fixture: &Fixture, path: &Path, added: u32) {
    let lines = Some(LineChanges { added, removed: 0 });
    ask_until(fixture, path, |asked| {
        asked.starts == 0 && asked.lines() == lines
    });
}

/// Gives the system time to report what just happened, as far as it reports it at all.
fn wait_for_reports() {
    thread::sleep(Duration::from_millis(500));
}

#[test]
fn a_checkout_is_read_again_only_when_it_may_have_changed() {
    let fixture = Fixture::new();
    let repo = fixture.root.join("repo");
    fs::write(repo.join(".gitignore"), "out/\n").unwrap();
    fs::create_dir(repo.join("out")).unwrap();
    fs::write(repo.join("out/kept"), "x\n").unwrap();
    fixture.git(&["add", "--force", "."]);
    fixture.git(&["commit", "-m", "files"]);
    settle(&fixture, &repo, 0);
    fs::create_dir(repo.join("out/deep")).unwrap();
    fs::write(repo.join("out/deep/new"), "x\n").unwrap();
    wait_for_reports();
    assert_eq!(ask(&fixture, &repo).starts, 0);

    // A tracked file counts even among ignored ones, and so does what a new folder holds.
    fs::write(repo.join("out/kept"), "x\ny\n").unwrap();
    fs::create_dir(repo.join("notes")).unwrap();
    fs::write(repo.join("notes/one"), "1\n").unwrap();
    settle(&fixture, &repo, 2);
    // Every folder of the checkout asks about the same one.
    assert_eq!(ask(&fixture, &repo.join("notes")).starts, 0);
    // The folder is still watched under another name.
    fs::rename(repo.join("notes"), repo.join("moved")).unwrap();
    wait_for_reports();
    settle(&fixture, &repo, 2);
    fs::write(repo.join("moved/two"), "1\n2\n").unwrap();
    settle(&fixture, &repo, 4);

    // A commit and a new branch show at once, whatever else is noticed.
    fixture.git(&["add", "--force", "."]);
    fixture.git(&["commit", "-m", "notes"]);
    fixture.git(&["switch", "-c", "other"]);
    let asked = ask(&fixture, &repo);
    assert_eq!(asked.lines().map(|lines| lines.added), Some(0));
    let JobOutcome::StatusWithChangesCompleted { status, .. } = asked.outcome else {
        unreachable!("it has line counts")
    };
    let status = String::from_utf8(status).unwrap();
    assert!(status.contains("# branch.head other\n"), "{status}");
}

#[test]
fn a_checkout_that_takes_the_place_of_a_watched_one_is_watched() {
    let fixture = Fixture::new();
    let place = fixture.root.join("place");
    let create = || fixture.git(&["init", "-b", "main", place.to_str().unwrap()]);
    create();
    settle(&fixture, &place, 0);
    // The system's watch may go along with the folder.
    fs::rename(&place, fixture.root.join("former")).unwrap();
    create();
    settle(&fixture, &place, 0);
    fs::write(place.join("file"), "1\n").unwrap();
    settle(&fixture, &place, 1);
    // A watched checkout can be removed.
    fs::remove_dir_all(&place).unwrap();
    assert!(!place.exists());
    create();
    settle(&fixture, &place, 0);
    fs::write(place.join("file"), "1\n2\n").unwrap();
    settle(&fixture, &place, 2);
}

#[test]
fn a_folder_in_no_checkout_is_told_without_git_until_it_is_in_one() {
    let fixture = Fixture::new();
    let folder = fixture.root.join("folder");
    fs::create_dir_all(folder.join("sub")).unwrap();
    // A folder of that name alone makes no repository.
    fs::create_dir(folder.join(".git")).unwrap();
    let bare = fixture.root.join("bare.git");
    fixture.git(&["init", "--bare", bare.to_str().unwrap()]);
    for nowhere in [folder.join("sub"), bare, fixture.root.join("repo/.git")] {
        let asked = ask(&fixture, &nowhere);
        assert!(
            matches!(
                asked.outcome,
                JobOutcome::GitFailed {
                    status: Some(128),
                    ..
                }
            ),
            "{nowhere:?}: {asked:?}"
        );
        assert_eq!(asked.starts, 0);
        // Git itself says the same.
        let mut command = Command::new(orchbee_git_process::GIT_PROGRAM);
        crate::git_repository::configure(&mut command, &nowhere, false).unwrap();
        command
            .arg("-C")
            .arg(&nowhere)
            .arg("status")
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        assert_eq!(command.status().unwrap().code(), Some(128), "{nowhere:?}");
    }
    let at = folder.to_str().unwrap();
    fixture.git(&["init", "-b", "main", at]);
    fs::write(folder.join("sub/file"), "1\n").unwrap();
    assert_eq!(
        ask(&fixture, &folder.join("sub")).lines(),
        Some(LineChanges {
            added: 1,
            removed: 0
        })
    );
    fs::remove_dir_all(folder.join(".git")).unwrap();
    assert!(matches!(
        ask(&fixture, &folder).outcome,
        JobOutcome::GitFailed { .. }
    ));
}
