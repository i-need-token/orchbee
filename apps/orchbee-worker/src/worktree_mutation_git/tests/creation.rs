use super::*;

/// Has Git run `script` for each file it writes to a checkout, as Git LFS does.
fn smudge(fixture: &Fixture, script: &str) {
    fixture.git(&["config", "filter.fixture.smudge", script]);
    fs::write(
        fixture.root.join("repo/.git/info/attributes"),
        "* filter=fixture\n",
    )
    .unwrap();
}

fn commit(fixture: &Fixture, names: &[&str]) {
    for name in names {
        fs::write(fixture.root.join("repo").join(name), format!("{name}\n")).unwrap();
    }
    fixture.git(&["add", "."]);
    fixture.git(&["commit", "-m", "files"]);
}

fn create(fixture: &Fixture) -> WorktreeMutation {
    created(fixture, false)
}

fn create_again(fixture: &Fixture) -> WorktreeMutation {
    created(fixture, true)
}

fn created(fixture: &Fixture, repeated: bool) -> WorktreeMutation {
    WorktreeMutation::Create {
        path: fixture.path("slow"),
        branch: GitReference::new("slow").unwrap(),
        base: GitReference::new("HEAD").unwrap(),
        base_optional: false,
        repeated,
    }
}

#[test]
fn only_a_repeated_create_takes_a_checkout_that_exists_for_its_own() {
    let fixture = Fixture::new();
    let made = fixture.execute(create(&fixture));
    assert!(matches!(made, Completion::Checkout(_)));
    // No effect: otherwise going on after this failure would take the checkout after all.
    assert!(
        matches!(fixture.execute(create(&fixture)), Completion::Failed(failure)
            if failure.error == Error::GitFailed(Some(128)) && failure.effect == WorktreeMutationEffect::None)
    );
    assert_eq!(fixture.execute(create_again(&fixture)), made);
}

/// On Windows such a Git ends with its Worker.
#[cfg(unix)]
#[test]
fn a_repeated_create_outlasts_the_git_of_a_worker_that_died() {
    use std::process::{Command, Stdio};
    let fixture = Fixture::new();
    commit(&fixture, &["a", "b", "c"]);
    smudge(&fixture, "sleep 0.5; cat");
    let source = Path::new(fixture.source.as_str());
    let mut command = Command::new(orchbee_git_process::GIT_PROGRAM);
    crate::git_repository::configure(&mut command, source, false).unwrap();
    let mut orphan = command
        .args(["-C", fixture.source.as_str()])
        .args(["worktree", "add", "-b", "slow", "--"])
        .arg(fixture.path("slow").as_str())
        // Otherwise Git says nothing about a checkout for two seconds.
        .env("GIT_PROGRESS_DELAY", "0")
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    let began = Instant::now();
    while !index_lock(&fixture).exists() && began.elapsed() < Duration::from_secs(10) {
        thread::sleep(Duration::from_millis(5));
    }
    drop(orphan.stderr.take());
    let result = fixture.execute(create_again(&fixture));
    assert!(!orphan.wait().unwrap().success(), "the run proves nothing");
    assert_finished(&fixture, &result);
}

#[test]
fn creates_that_run_side_by_side_all_succeed() {
    let fixture = Fixture::new();
    // Git writes the upstream of each new branch into the one configuration of the repository.
    fixture.git(&["config", "branch.autoSetupMerge", "always"]);
    let names = ["a", "b", "c", "d"];
    let created = fixture.execute_at_once(names.map(|name| WorktreeMutation::Create {
        path: fixture.path(name),
        branch: GitReference::new(name).unwrap(),
        base: GitReference::new("main").unwrap(),
        base_optional: false,
        repeated: false,
    }));
    for (name, created) in names.iter().zip(created) {
        assert!(matches!(&created, Completion::Checkout(_)), "{created:?}");
        assert_eq!(
            fixture.git(&["config", &format!("branch.{name}.merge")]),
            b"refs/heads/main\n"
        );
    }
}

#[test]
fn a_command_goes_on_for_as_long_as_it_says_something() {
    let fixture = Fixture::new();
    let (cancel, progress) = Default::default();
    let mut context = context(&cancel, &progress);
    context.files_silence = Duration::from_secs(3);
    let began = Instant::now();
    let output = context.output(command::Call {
        at: fixture.source.as_str(),
        args: &[
            "-c",
            "alias.tick=!for tick in 1 2 3 4 5 6 7 8; do echo $tick >&2; sleep 0.5; done",
            "tick",
        ],
        stage: Stage::Mutate,
        mutation: true,
        files: true,
        index: None,
        input: vec![],
    });
    assert!(matches!(output, Ok(output) if output.status.success()));
    assert!(
        began.elapsed() > context.files_silence,
        "the run proves nothing"
    );
}

#[test]
fn a_checkout_counts_the_files_it_has_written() {
    let fixture = Fixture::new();
    commit(&fixture, &["a", "b", "c", "d", "e", "f"]);
    smudge(&fixture, "sleep 0.7; cat");
    let progress = Arc::new(Progress::default());
    let seen = Arc::clone(&progress);
    let done = Arc::new(AtomicBool::new(false));
    let ended = Arc::clone(&done);
    let watcher = thread::spawn(move || {
        let mut counts = Vec::new();
        while !ended.load(Ordering::Relaxed) {
            counts.extend(seen.files());
            thread::sleep(Duration::from_millis(20));
        }
        counts
    });
    let intent = fixture.intent(create(&fixture));
    let created = run(intent, &AtomicBool::new(false), &progress);
    done.store(true, Ordering::Relaxed);
    let counts = watcher.join().unwrap();
    assert!(
        matches!(&created, Ok(Completion::Checkout(checkout)) if !checkout.dirty()),
        "{created:?}"
    );
    assert!(!counts.is_empty());
    assert!(
        counts
            .iter()
            .all(|files| files.total == 7 && files.done < 7)
    );
    assert!(counts.is_sorted_by_key(|files| files.done));
}

#[test]
fn a_checkout_that_stands_still_for_too_long_is_ended() {
    let fixture = Fixture::new();
    smudge(&fixture, "sleep 60");
    let (cancel, progress) = Default::default();
    let mut context = context(&cancel, &progress);
    context.files_silence = Duration::from_secs(1);
    let ended = execute(&mut context, &fixture.intent(create(&fixture)));
    assert!(matches!(&ended, Err(Abort::Known(failure))
            if failure.error == Error::Timeout && failure.effect == WorktreeMutationEffect::MayHaveChanged));
}

/// Leaves what `git worktree add` leaves when it is killed while it writes files: its own lock on
/// the worktree, no index, and some files, the last of them cut short.
fn interrupted(fixture: &Fixture) {
    commit(fixture, &["a", "b", "c"]);
    let path = fixture.path("slow");
    let mut args = vec!["worktree", "add", "--no-checkout", "--lock"];
    args.extend(["--reason", "initializing", "-b", "slow", "--"]);
    args.extend([path.as_str(), "HEAD"]);
    fixture.git(&args);
    fs::write(fixture.root.join("slow/a"), b"a\n").unwrap();
    fs::write(fixture.root.join("slow/b"), b"").unwrap();
    assert!(!index_lock(fixture).with_extension("").exists());
    // Elsewhere Git takes the lock of its index along when it is ended.
    #[cfg(windows)]
    fs::write(index_lock(fixture), b"").unwrap();
}

fn index_lock(fixture: &Fixture) -> PathBuf {
    fixture.root.join("repo/.git/worktrees/slow/index.lock")
}

fn assert_finished(fixture: &Fixture, result: &Completion) {
    assert!(
        matches!(result, Completion::Checkout(checkout)
            if !checkout.dirty() && checkout.branch().unwrap().as_str() == "slow"),
        "{result:?}"
    );
    for name in ["a", "b", "c", "seed.txt"] {
        assert!(fixture.root.join("slow").join(name).is_file(), "{name}");
    }
    let listing = String::from_utf8(fixture.git(&["worktree", "list", "--porcelain"])).unwrap();
    assert!(!listing.contains("locked"), "{listing}");
}

#[test]
fn an_unfinished_checkout_is_finished_by_opening_it_and_by_creating_it_again() {
    for again in [true, false] {
        let fixture = Fixture::new();
        interrupted(&fixture);
        fixture.post_checkout(b"#!/bin/sh\nprintf \"$3\" > ../hooked\n");
        let result = fixture.execute(if again {
            create(&fixture)
        } else {
            WorktreeMutation::Open(WorktreeCheckoutSelector::Path(fixture.path("slow")))
        });
        assert_finished(&fixture, &result);
        assert_eq!(fs::read(fixture.root.join("hooked")).unwrap(), b"1");
    }
}

#[test]
fn a_checkout_that_another_git_still_writes_is_left_to_it() {
    let fixture = Fixture::new();
    interrupted(&fixture);
    let mut lock = fs::OpenOptions::new();
    lock.write(true).create(true).truncate(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ_AND_WRITE: u32 = 0x3;
        lock.share_mode(FILE_SHARE_READ_AND_WRITE);
    }
    let held = lock.open(index_lock(&fixture)).unwrap();
    let result = fixture.execute(create(&fixture));
    #[cfg(windows)]
    let refused =
        |error: &Error| matches!(error, Error::InUse(entry) if entry.path() == Some("index.lock"));
    #[cfg(unix)]
    let refused = |error: &Error| *error == Error::GitFailed(Some(128));
    assert!(
        matches!(&result, Completion::Failed(failure) if refused(&failure.error)),
        "{result:?}"
    );
    assert!(!fixture.root.join("slow/c").exists());
    drop(held);
    fs::remove_file(index_lock(&fixture)).unwrap();
    assert_finished(&fixture, &fixture.execute(create(&fixture)));
}

#[test]
fn finishing_a_checkout_overwrites_no_file_that_somebody_changed_since() {
    let fixture = Fixture::new();
    interrupted(&fixture);
    let changed = fixture.root.join("slow/a");
    fs::write(&changed, b"a person's own line\n").unwrap();
    let result = fixture.execute(create(&fixture));
    assert!(
        matches!(&result, Completion::Failed(failure)
            if failure.error == Error::Dirty && failure.effect == WorktreeMutationEffect::None),
        "{result:?}"
    );
    assert_eq!(fs::read(&changed).unwrap(), b"a person's own line\n");
    // Whoever finished the checkout by hand left Git's lock, and works in it since.
    let at = fixture.path("slow");
    #[cfg(windows)]
    fs::remove_file(index_lock(&fixture)).unwrap();
    fixture.git(&["-C", at.as_str(), "reset", "--hard"]);
    fs::write(&changed, b"a person's own line\n").unwrap();
    let result = fixture.execute(create(&fixture));
    assert!(
        matches!(&result, Completion::Checkout(checkout) if checkout.dirty()),
        "{result:?}"
    );
    assert_eq!(fs::read(&changed).unwrap(), b"a person's own line\n");
}
