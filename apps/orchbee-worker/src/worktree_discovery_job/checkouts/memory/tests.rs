use super::*;
use crate::worktree_discovery_job::{
    LineChanges,
    checkouts::{Found, place},
};
use std::{
    fs,
    sync::atomic::{AtomicU64, Ordering},
};

const SECOND: Duration = Duration::from_secs(1);

/// A folder that looks like a checkout, the memory of it, and a clock.
struct Scene {
    root: PathBuf,
    memory: Memory,
    now: Instant,
}

impl Scene {
    fn new() -> Self {
        static SERIAL: AtomicU64 = AtomicU64::new(0);
        let folder = std::env::temp_dir().join(format!(
            "orchbee-checkout-memory-{}-{}",
            std::process::id(),
            SERIAL.fetch_add(1, Ordering::Relaxed)
        ));
        for name in ["objects", "refs"] {
            fs::create_dir_all(folder.join(".git").join(name)).unwrap();
        }
        fs::write(folder.join(".git/HEAD"), "ref: refs/heads/main\n").unwrap();
        let Some(Found::Checkout(place)) = place::find(&folder) else {
            panic!("the fixture is a checkout")
        };
        Self {
            root: place.root,
            memory: Memory::default(),
            now: Instant::now(),
        }
    }

    fn after(&mut self, time: Duration) -> &mut Self {
        self.now += time;
        self
    }

    fn sources(&self) -> Sources {
        match place::find(&self.root) {
            Some(Found::Checkout(place)) => place.sources(&self.memory.names(&self.root)),
            other => panic!("the fixture is a checkout: {other:?}"),
        }
    }

    /// Whether a question for counts asks Git now, and then with a count.
    fn asks(&mut self) -> Option<bool> {
        let sources = self.sources();
        match self.memory.recall(&self.root, &sources, true, self.now) {
            Recall::Stands(_) => None,
            Recall::Ask { count } => Some(count),
        }
    }

    /// Reads the checkout, which takes a tenth of a second.
    fn read(&mut self, changes: Changes, ignored: &[(&str, bool)], rested: bool) {
        let sources = self.sources();
        let began = self.now;
        self.now += SECOND / 10;
        let ignored = ignored
            .iter()
            .map(|(path, folder)| (Path::new(path), *folder));
        self.memory.remember(
            &self.root,
            Reading {
                sources,
                began,
                ended: self.now,
                said: Said::Status {
                    status: b"# branch.head main\n".to_vec(),
                    stderr: Vec::new(),
                    changes,
                },
                apart: Some(Apart::new(ignored, [])),
                rested,
            },
        );
    }

    /// Does what the watching thread is asked for, successfully or not.
    fn watch(&mut self, outcome: Result<bool, Refusal>) {
        while let Next::Do(task) = self.memory.next(self.now) {
            if let Task::Follow(follow) = task {
                self.memory.followed(&follow.root, outcome, self.now);
            }
        }
    }

    /// A checkout that is watched and was read since.
    fn settled(ignored: &[(&str, bool)]) -> Self {
        let mut scene = Self::new();
        for _ in 0..2 {
            scene.read(lines(1), ignored, false);
            scene.watch(Ok(false));
            scene.after(SECOND);
        }
        assert_eq!(scene.asks(), None);
        scene
    }

    fn notice(&mut self, report: Report, path: &str) {
        let path = self.root.join(path);
        self.memory.notice(&path, report, self.now);
    }
}

impl Drop for Scene {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.root).unwrap();
    }
}

const fn lines(added: u32) -> Changes {
    Changes::Lines(LineChanges { added, removed: 0 })
}

#[test]
fn a_watched_count_stands_until_the_checkout_changes() {
    let mut scene = Scene::new();
    assert_eq!(scene.asks(), Some(true));
    scene.read(lines(1), &[], false);
    // Only that read told the branch, whose commits have to be compared too.
    assert_eq!(scene.asks(), Some(true));
    scene.read(lines(1), &[], false);
    assert_eq!(scene.asks(), None);
    // What changed between the read and the start of the watch went unnoticed.
    scene.after(SECOND).watch(Ok(false));
    assert_eq!(scene.asks(), Some(true));
    scene.after(SECOND).read(lines(1), &[], false);
    for _ in 0..600 {
        assert_eq!(scene.after(60 * SECOND).asks(), None);
    }
    // The first change is read at once, the next ones after a pause.
    scene.notice(Report::Modified, "file");
    assert_eq!(scene.asks(), Some(true));
    scene.read(lines(2), &[], false);
    scene.after(SECOND).notice(Report::Modified, "file");
    assert_eq!(scene.asks(), None);
    assert_eq!(scene.after(PAUSE).asks(), Some(true));
    // A change while Git looks may have come too late for it.
    let began = scene.now;
    scene.read(lines(2), &[], false);
    let path = scene.root.join("file");
    let meanwhile = began + SECOND / 20;
    scene.memory.notice(&path, Report::Modified, meanwhile);
    assert_eq!(scene.after(PAUSE).asks(), Some(true));
}

#[test]
fn a_change_of_the_branch_facts_asks_at_once() {
    let mut scene = Scene::settled(&[]);
    fs::write(scene.root.join(".git/index"), "staged").unwrap();
    assert_eq!(scene.asks(), Some(true));
}

/// What made a count overrun may be gone after a change of the working tree or of the branch facts.
#[test]
fn a_count_that_overran_rests_for_long_only_while_nothing_can_have_changed() {
    let mut scene = Scene::settled(&[]);
    for _ in 0..12 {
        scene.read(Changes::Overran, &[], false);
        assert_eq!(scene.after(OVERRUN.1).asks(), Some(true));
    }
    scene.read(Changes::Overran, &[], false);
    assert_eq!(scene.after(OVERRUN.1 - SECOND).asks(), None);
    scene.notice(Report::Vanished, "file");
    assert_eq!(scene.asks(), Some(true));

    scene.read(Changes::Overran, &[], false);
    scene.after(SECOND).notice(Report::Vanished, "file");
    assert_eq!(scene.asks(), None);
    fs::write(scene.root.join(".git/index"), "staged").unwrap();
    // The branch is read without the count.
    assert_eq!(scene.asks(), Some(false));
    scene.read(Changes::Overran, &[], true);
    assert_eq!(scene.asks(), None);
    assert_eq!(scene.after(OVERRUN_CHANGED).asks(), Some(true));

    scene.memory.broke(None, scene.now);
    for _ in 0..12 {
        scene.read(Changes::Overran, &[], false);
        assert_eq!(scene.after(UNWATCHED.1).asks(), Some(true));
    }
}

#[test]
fn an_unwatched_count_is_asked_for_ever_more_rarely_while_it_stays_the_same() {
    let mut scene = Scene::new();
    scene.read(lines(0), &[], false);
    let mut waits = Vec::new();
    for _ in 0..6 {
        scene.read(lines(1), &[], false);
        scene.watch(Err(Refusal::Passing));
        let read = scene.now;
        while scene.asks().is_none() {
            scene.after(SECOND);
        }
        waits.push(scene.now - read);
    }
    assert_eq!(waits[0], UNWATCHED.0);
    assert!(waits.is_sorted());
    assert_eq!(waits[5], UNWATCHED.1);
    scene.read(lines(2), &[], false);
    assert_eq!(scene.after(UNWATCHED.0).asks(), Some(true));
}

#[test]
fn only_what_a_count_depends_on_is_a_change() {
    let ignored = [("out", true), ("notes.log", false)];
    let passes = [
        (Report::Appeared, ".git/index.lock"),
        (Report::Modified, ".git"),
        (Report::Appeared, "out/deep/file"),
        (Report::Vanished, "out"),
        (Report::Modified, "notes.log"),
        // A folder is changed by an entry that came or went, which is reported by itself.
        (Report::Modified, "folder"),
        // A repository inside the checkout, such as a submodule, which Git does not look into.
        (Report::Modified, "nested/file"),
        (Report::Modified, "nested/.git/index"),
    ];
    let counts = [
        (Report::Appeared, "outside"),
        (Report::Vanished, "file"),
        (Report::Modified, "folder/file"),
        (Report::Appeared, "out"),
        (Report::Appeared, "nested/.git"),
        (Report::Vanished, "folder/.git"),
    ];
    let expected = passes
        .map(|case| (case, None))
        .into_iter()
        .chain(counts.map(|case| (case, Some(true))));
    for ((report, path), asks) in expected {
        let mut scene = Scene::settled(&ignored);
        fs::create_dir_all(scene.root.join("nested/.git")).unwrap();
        fs::write(
            scene.root.join("nested/.git/HEAD"),
            "ref: refs/heads/main\n",
        )
        .unwrap();
        fs::create_dir(scene.root.join("folder")).unwrap();
        // The ignored folder's name comes back as a file, which its pattern may not ignore.
        fs::write(scene.root.join("out"), "").unwrap();
        scene.after(PAUSE).notice(report, path);
        assert_eq!(scene.asks(), asks, "{path}");
    }
}

#[test]
fn a_checkout_nobody_asks_about_is_let_go() {
    let mut scene = Scene::settled(&[]);
    assert!(matches!(scene.memory.next(scene.now), Next::Rest(_)));
    scene.after(FORGET_AFTER);
    assert_eq!(
        scene.memory.next(scene.now),
        Next::Do(Task::Release(vec![scene.root.clone()]))
    );
    assert_eq!(scene.memory.next(scene.now), Next::End);
    assert_eq!(scene.asks(), Some(true));
}
