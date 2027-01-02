use super::*;

/// A worktree whose repository ignores `target/` by its root's ignore file and `cache/` by one that
/// stands in a folder.
struct Ignoring {
    fixture: Fixture,
    checkout: WorktreeCheckout,
    folder: PathBuf,
    records: PathBuf,
}

impl Ignoring {
    fn new() -> Self {
        let fixture = Fixture::new();
        let repository = fixture.root.join("repo");
        fs::create_dir(repository.join("tools")).unwrap();
        fs::write(repository.join(".gitignore"), "target/\n").unwrap();
        fs::write(repository.join("tools/.gitignore"), "cache/\n").unwrap();
        fs::write(repository.join("tools/run"), "run\n").unwrap();
        fixture.git(&["add", "."]);
        fixture.git(&["commit", "-m", "ignore"]);
        let checkout = fixture.create("work", "work", "HEAD");
        let folder = fixture.root.join("work");
        for ignored in ["target/debug", "tools/cache"] {
            fs::create_dir_all(folder.join(ignored)).unwrap();
            for file in 0..20 {
                fs::write(folder.join(ignored).join(file.to_string()), b"built").unwrap();
            }
        }
        Self {
            records: repository.join(".git/worktrees/work"),
            fixture,
            checkout,
            folder,
        }
    }

    fn remove(&self, force: bool) -> Completion {
        self.fixture.execute(self.removal(force))
    }

    fn removal(&self, force: bool) -> WorktreeMutation {
        WorktreeMutation::Remove {
            path: self.checkout.path().clone(),
            expected_common_directory: self.checkout.common_directory().clone(),
            force,
            delete_branch: None,
            with_holder: false,
        }
    }

    fn assert_removed(&self, result: &Completion) {
        assert_eq!(
            result,
            &Completion::Removed {
                path: self.checkout.path().clone(),
                branch: None,
                holder_kept: false,
            }
        );
        assert!(!self.folder.exists() && !self.records.exists());
    }

    /// Ends a removal once it has deleted `files` of the worktree's files.
    fn cut_off(&self, files: u32) {
        let progress = Progress::default();
        let result = run_until(
            self.fixture.intent(self.removal(false)),
            &|| {
                progress
                    .files()
                    .is_some_and(|counted| counted.done >= files)
            },
            &progress,
        )
        .unwrap();
        assert_refused(
            &result,
            &Error::Cancelled,
            WorktreeMutationEffect::MayHaveChanged,
        );
    }
}

fn assert_refused(result: &Completion, expected: &Error, effect: WorktreeMutationEffect) {
    assert!(
        matches!(result, Completion::Failed(failure) if failure.error == *expected && failure.effect == effect),
        "{result:?}"
    );
}

const NOTHING_CHANGED: WorktreeMutationEffect = WorktreeMutationEffect::None;

/// Makes a link such as pnpm makes to the folder of a package: a junction on Windows.
fn link(target: &Path, link: &Path) {
    #[cfg(unix)]
    std::os::unix::fs::symlink(target, link).unwrap();
    #[cfg(windows)]
    {
        // `mklink` takes no path with a slash in it.
        let paths = [link, target].map(|path| path.components().collect::<PathBuf>());
        let made = std::process::Command::new("cmd.exe")
            .args(["/d", "/c", "mklink", "/J"])
            .args(paths)
            .output()
            .unwrap();
        assert!(made.status.success(), "{made:?}");
    }
}

#[test]
fn a_removal_deletes_links_and_never_what_they_lead_to() {
    let work = Ignoring::new();
    let outside = work.fixture.root.join("outside");
    fs::create_dir_all(outside.join("package")).unwrap();
    fs::write(outside.join("package/keep.txt"), b"keep").unwrap();
    let modules = work.folder.join("target/node_modules");
    fs::create_dir(&modules).unwrap();
    link(&outside.join("package"), &modules.join("folder"));
    link(&outside.join("nowhere"), &modules.join("dangling"));
    #[cfg(unix)]
    link(&outside.join("package/keep.txt"), &modules.join("file"));
    let closed = work.folder.join("target/closed");
    fs::create_dir(&closed).unwrap();
    fs::write(closed.join("file"), b"x").unwrap();
    for path in [closed.join("file"), closed.clone()] {
        let mut permissions = fs::metadata(&path).unwrap().permissions();
        permissions.set_readonly(true);
        fs::set_permissions(&path, permissions).unwrap();
    }
    work.assert_removed(&work.remove(false));
    assert_eq!(fs::read(outside.join("package/keep.txt")).unwrap(), b"keep");
}

#[test]
fn a_removal_that_was_cut_off_goes_on_without_asking_about_what_it_deleted() {
    let work = Ignoring::new();
    work.cut_off(30);
    assert!(
        work.folder.join(".git").is_file(),
        "the folder stays a worktree"
    );
    assert!(work.records.join("index").is_file());
    work.assert_removed(&work.remove(false));
}

#[test]
fn what_somebody_made_after_a_removal_was_cut_off_is_kept() {
    let work = Ignoring::new();
    work.cut_off(30);
    fs::create_dir_all(work.folder.join("notes")).unwrap();
    fs::write(work.folder.join("notes/new.txt"), b"mine").unwrap();
    assert_refused(&work.remove(false), &Error::Dirty, NOTHING_CHANGED);
    assert_eq!(
        fs::read(work.folder.join("notes/new.txt")).unwrap(),
        b"mine"
    );
    fs::remove_dir_all(work.folder.join("notes")).unwrap();

    // Restored and used again, the worktree is judged like any other.
    let at = work.checkout.path().as_str();
    thread::sleep(Duration::from_millis(20));
    work.fixture.git(&["-C", at, "reset", "--hard"]);
    fs::remove_file(work.folder.join("seed.txt")).unwrap();
    assert_refused(&work.remove(false), &Error::Dirty, NOTHING_CHANGED);
    work.assert_removed(&work.remove(true));
}

/// What `git worktree remove` leaves when it is ended, as an earlier release did.
#[test]
fn a_folder_that_lost_its_git_file_is_finished_and_its_new_files_are_asked_about() {
    let work = Ignoring::new();
    for gone in [".git", ".gitignore", "tools/.gitignore"] {
        fs::remove_file(work.folder.join(gone)).unwrap();
    }
    let inspect = || {
        work.fixture.execute(WorktreeMutation::InspectRemove {
            path: work.checkout.path().clone(),
        })
    };
    assert!(matches!(inspect(), Completion::Checkout(checkout)
        if !checkout.dirty() && checkout.branch() == work.checkout.branch()));
    // Git may have written it with the line ends of Windows.
    let run = work.folder.join("tools/run");
    let checked_out = fs::read(&run).unwrap();
    fs::write(&run, b"changed\n").unwrap();
    assert!(matches!(inspect(), Completion::Checkout(checkout) if checkout.dirty()));
    assert_refused(&work.remove(false), &Error::Dirty, NOTHING_CHANGED);
    assert_eq!(fs::read(&run).unwrap(), b"changed\n");
    fs::write(&run, checked_out).unwrap();
    work.assert_removed(&work.remove(false));
}

#[test]
fn another_folder_at_the_path_of_a_worktree_is_left_alone() {
    // A repository of its own.
    let work = Ignoring::new();
    fs::remove_dir_all(&work.folder).unwrap();
    fs::create_dir_all(work.folder.join(".git")).unwrap();
    fs::write(work.folder.join("mine.txt"), b"mine").unwrap();
    assert_refused(
        &work.remove(true),
        &Error::CheckoutNotFound,
        NOTHING_CHANGED,
    );
    assert_eq!(fs::read(work.folder.join("mine.txt")).unwrap(), b"mine");

    // A worktree of another repository.
    fs::remove_dir(work.folder.join(".git")).unwrap();
    let other = work.fixture.create("other", "other", "HEAD");
    fs::copy(
        Path::new(other.path().as_str()).join(".git"),
        work.folder.join(".git"),
    )
    .unwrap();
    assert_refused(
        &work.remove(true),
        &Error::CheckoutNotFound,
        NOTHING_CHANGED,
    );

    // A folder Git no longer lists, whatever it holds.
    fs::remove_file(work.folder.join(".git")).unwrap();
    fs::remove_dir_all(&work.records).unwrap();
    assert_refused(
        &work.remove(true),
        &Error::CheckoutNotFound,
        NOTHING_CHANGED,
    );
    assert_eq!(fs::read(work.folder.join("mine.txt")).unwrap(), b"mine");
}

/// Only Windows lets a test set when a folder was made.
#[cfg(windows)]
#[test]
fn a_folder_that_was_not_made_with_the_worktree_is_not_what_is_left_of_it() {
    use std::os::windows::fs::{FileTimesExt, OpenOptionsExt};
    const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
    let work = Ignoring::new();
    fs::remove_file(work.folder.join(".git")).unwrap();
    let hour = Duration::from_secs(60 * 60);
    let made = fs::metadata(&work.records).unwrap().created().unwrap();
    // It took the worktree's place later, or stood elsewhere before and was moved there.
    for other in [made + hour, made - hour] {
        fs::OpenOptions::new()
            .write(true)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
            .open(&work.folder)
            .unwrap()
            .set_times(fs::FileTimes::new().set_created(other))
            .unwrap();
        assert_refused(
            &work.remove(true),
            &Error::CheckoutNotFound,
            NOTHING_CHANGED,
        );
    }
    assert!(work.folder.join("seed.txt").is_file());
}

#[test]
fn a_worktree_whose_folder_is_gone_is_forgotten() {
    let work = Ignoring::new();
    fs::remove_dir_all(&work.folder).unwrap();
    let inspect = || {
        work.fixture.execute(WorktreeMutation::InspectRemove {
            path: work.checkout.path().clone(),
        })
    };
    assert!(matches!(inspect(), Completion::Checkout(checkout) if !checkout.dirty()));
    work.assert_removed(&work.remove(false));
    // Once more, as after an answer that got lost.
    work.assert_removed(&inspect());
    work.assert_removed(&work.remove(false));
}

#[test]
fn the_links_git_left_of_a_worktree_it_forgot_go_unless_a_file_is_among_them() {
    let work = Ignoring::new();
    let at = work.checkout.path().as_str();
    work.fixture.git(&["worktree", "remove", "--force", at]);
    assert!(!work.records.exists());
    let modules = work.folder.join("node_modules/package/node_modules");
    fs::create_dir_all(&modules).unwrap();
    let outside = work.fixture.root.join("outside");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("keep.txt"), b"keep").unwrap();
    link(&outside, &modules.join("other"));
    fs::write(work.folder.join("node_modules/mine.txt"), b"mine").unwrap();
    assert_refused(
        &work.remove(true),
        &Error::CheckoutNotFound,
        NOTHING_CHANGED,
    );
    assert!(fs::symlink_metadata(modules.join("other")).is_ok());
    fs::remove_file(work.folder.join("node_modules/mine.txt")).unwrap();
    work.assert_removed(&work.remove(false));
    assert_eq!(fs::read(outside.join("keep.txt")).unwrap(), b"keep");
}

#[test]
fn a_removal_refuses_what_git_refuses() {
    let work = Ignoring::new();
    let at = work.checkout.path().as_str();
    fs::create_dir(work.records.join("modules")).unwrap();
    assert_refused(
        &work.remove(false),
        &Error::GitFailed(Some(128)),
        NOTHING_CHANGED,
    );
    work.fixture
        .git(&["worktree", "lock", "--reason", "on a stick", at]);
    let refused = work.remove(true);
    assert_refused(&refused, &Error::GitFailed(Some(128)), NOTHING_CHANGED);
    assert!(matches!(&refused, Completion::Failed(failure)
        if String::from_utf8_lossy(failure.diagnostics()).contains("on a stick")));
    assert!(work.folder.join("seed.txt").is_file());
    work.fixture.git(&["worktree", "unlock", at]);
    work.assert_removed(&work.remove(true));
}

#[cfg(windows)]
#[test]
fn an_entry_in_use_ends_a_removal_before_it_deletes_anything() {
    use orchbee_capability_node_protocol::WorktreeEntryInUse;
    use std::os::windows::fs::OpenOptionsExt;
    const FILE_SHARE_READ: u32 = 0x1;
    const FILE_SHARE_WRITE: u32 = 0x2;
    const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
    let work = Ignoring::new();
    // A program's open file, and the folder a program stands in.
    for held in [Some("target/debug/7"), Some("tools/cache"), None] {
        let path = held.map_or_else(|| work.folder.clone(), |held| work.folder.join(held));
        let program = fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
            .open(path)
            .unwrap();
        // The only holder is this process itself, which is never named.
        let entry = WorktreeEntryInUse::new(held.map(str::to_owned), None).unwrap();
        assert_refused(&work.remove(false), &Error::InUse(entry), NOTHING_CHANGED);
        drop(program);
        assert!(work.folder.join(".git").is_file());
        assert!(work.folder.join("tools/run").is_file());
        assert!(work.folder.join("target/debug/0").is_file());
    }
    work.assert_removed(&work.remove(false));
}

#[test]
fn the_folder_that_held_the_last_worktree_goes_with_it_unless_something_is_in_it() {
    let fixture = Fixture::new();
    fs::create_dir(fixture.root.join("set")).unwrap();
    let remove = |checkout: &WorktreeCheckout| WorktreeMutation::Remove {
        path: checkout.path().clone(),
        expected_common_directory: checkout.common_directory().clone(),
        force: false,
        delete_branch: None,
        with_holder: true,
    };
    let (web, api) = (
        fixture.create("set/web", "web", "HEAD"),
        fixture.create("set/api", "api", "HEAD"),
    );
    let holder_kept = |completion| match completion {
        Completion::Removed { holder_kept, .. } => holder_kept,
        other => panic!("{other:?}"),
    };
    assert!(holder_kept(fixture.execute(remove(&web))));
    assert!(fixture.root.join("set/api/seed.txt").is_file());
    fs::write(fixture.root.join("set/.DS_Store"), b"").unwrap();
    assert!(!holder_kept(fixture.execute(remove(&api))));
    assert!(!fixture.root.join("set").exists());
    assert!(fixture.root.join("repo/seed.txt").is_file());
}
