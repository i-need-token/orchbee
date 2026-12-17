//! On Windows a run's conversation is the one whose lock its own process holds, counted only for
//! that process's exact creation time, and a lock's holder is asked for again only once the last
//! answer can have changed.
use super::{BTreeMap, Holders, Process, RunAnchor, held};
use orchbee_server::AgentResumeProvider;
use std::{
    fs,
    path::{Path, PathBuf},
};

const HELD: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
const LEFT: &str = "1f8fad5b-d9cb-469f-a165-70867728950e";

/// A folder of locks under the system temporary directory, removed on drop.
struct Locks(PathBuf);

impl Locks {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let folder = std::env::temp_dir().join(format!(
            "orchbee-conversation-locks-{:032x}",
            u128::from_le_bytes(nonce)
        ));
        fs::create_dir(&folder).unwrap();
        Self(folder)
    }

    fn held_by(&self, process: RunAnchor) -> Option<Vec<String>> {
        let provider = AgentResumeProvider::Antigravity;
        held(&self.0, provider, &[process], |_| true)
    }
}

impl Drop for Locks {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn a_lock_counts_only_for_the_exact_process_that_holds_it_locked() {
    let locks = Locks::new();
    let lock = fs::File::create(locks.0.join(format!("{HELD}.lock"))).unwrap();
    lock.lock().unwrap();
    // A conversation that ended leaves its lock behind, unlocked.
    fs::write(locks.0.join(format!("{LEFT}.lock")), []).unwrap();
    let (pid, created) = orchbee_local_runtime::live_process(std::process::id()).unwrap();
    let this = RunAnchor { pid, created };
    assert_eq!(locks.held_by(this), Some(vec![HELD.to_owned()]));
    // The same ID with another creation time is a later process that reuses it.
    let later = RunAnchor {
        pid,
        created: created + 1,
    };
    assert_eq!(locks.held_by(later), Some(Vec::new()));
    drop(lock);
    assert_eq!(locks.held_by(this), Some(Vec::new()));
}

#[test]
fn a_holder_is_asked_for_again_only_once_it_can_have_changed() {
    const FIRST: Process = (1, 10);
    const SECOND: Process = (2, 20);
    let folder = Path::new("presence");
    let mut holders = Holders(BTreeMap::new());
    // Reads the locks held now, each with its holder, and gives those Windows was asked about.
    let mut asked = |held: &[(&'static str, Process)], alive: &[Process]| {
        let files: Vec<_> = held.iter().map(|(name, _)| folder.join(name)).collect();
        let asked = std::cell::RefCell::new(Vec::new());
        holders.learn(
            folder,
            &files,
            |process| alive.contains(&process),
            |file| {
                let (name, holder) = held.iter().find(|(name, _)| file.ends_with(name))?;
                asked.borrow_mut().push(*name);
                Some(vec![*holder])
            },
        );
        for ((_, holder), file) in held.iter().zip(&files) {
            assert!(holders.holds(*holder, file), "{file:?}");
        }
        asked.into_inner()
    };
    let both = [FIRST, SECOND];
    assert_eq!(asked(&[("a", FIRST), ("b", SECOND)], &both), ["a", "b"]);
    assert!(asked(&[("a", FIRST), ("b", SECOND)], &both).is_empty());
    // The first process goes on to another conversation and the second to the one it left.
    assert_eq!(asked(&[("a", SECOND), ("c", FIRST)], &both), ["c", "a"]);
    // The second ends, and a new process returns to its conversation.
    assert_eq!(asked(&[("a", (3, 30)), ("c", FIRST)], &[FIRST]), ["a"]);
}
