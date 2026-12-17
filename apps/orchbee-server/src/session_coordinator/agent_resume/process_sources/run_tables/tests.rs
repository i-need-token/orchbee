//! On Windows a run's Antigravity conversation is the presence lock its own process holds locked,
//! counted only for that process's exact creation time.
use super::{RunAnchor, antigravity_held};
use std::{fs, path::PathBuf};

const HELD: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
const LEFT: &str = "1f8fad5b-d9cb-469f-a165-70867728950e";

/// A presence folder under the system temporary directory, removed on drop.
struct Presence(PathBuf);

impl Presence {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let folder = std::env::temp_dir().join(format!(
            "orchbee-antigravity-presence-{:032x}",
            u128::from_le_bytes(nonce)
        ));
        fs::create_dir(&folder).unwrap();
        Self(folder)
    }
}

impl Drop for Presence {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn a_lock_counts_only_for_the_exact_process_that_holds_it_locked() {
    let presence = Presence::new();
    let held = fs::File::create(presence.0.join(format!("{HELD}.lock"))).unwrap();
    held.lock().unwrap();
    // A conversation that ended leaves its lock behind, unlocked.
    fs::write(presence.0.join(format!("{LEFT}.lock")), []).unwrap();
    let (pid, created) = orchbee_local_runtime::live_process(std::process::id()).unwrap();
    let this = RunAnchor { pid, created };
    assert_eq!(
        antigravity_held(&presence.0, &[this]),
        Some(vec![HELD.to_owned()])
    );
    // The same ID with another creation time is a later process that reuses it.
    let later = RunAnchor {
        pid,
        created: created + 1,
    };
    assert_eq!(antigravity_held(&presence.0, &[later]), Some(Vec::new()));
    drop(held);
    assert_eq!(antigravity_held(&presence.0, &[this]), Some(Vec::new()));
}
