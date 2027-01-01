//! Whose a session in a store is that tells its sessions apart only by directory and time.
use super::{Seen, SessionSource, session};
use crate::{Agent, RunAnchor, RunProbe};
use std::{
    fs::{self, File},
    path::PathBuf,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

const MINE: &str = "0f8fad5b-d9cb-469f-a165-70867728950e";
const THEIRS: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const MINUTE: u64 = 60_000;

/// A home folder under the system temporary directory, removed on drop, and the time now.
pub(super) struct Home {
    pub(super) path: PathBuf,
    now: u64,
}

impl Home {
    pub(super) fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
        Self {
            path: std::env::temp_dir().join(format!(
                "orchbee-session-stores-{:032x}",
                u128::from_le_bytes(nonce)
            )),
            now: u64::try_from(now.as_millis()).unwrap(),
        }
    }

    /// Has a Pi in `/work` write its session `id`, the last time `ago` milliseconds before now.
    fn write(&self, id: &str, ago: u64) {
        let sessions = self.path.join(".pi").join("agent").join("sessions");
        fs::create_dir_all(sessions.join("work")).unwrap();
        let file = sessions.join("work").join(format!("{id}.jsonl"));
        let header = serde_json::json!({ "type": "session", "id": id, "cwd": "/work" });
        fs::write(&file, format!("{header}\n")).unwrap();
        let written = UNIX_EPOCH + Duration::from_millis(self.now - ago);
        let file = File::options().write(true).open(file).unwrap();
        file.set_modified(written).unwrap();
    }

    /// The session of a Pi that started an hour ago in `/work`, known to be in `known`, where
    /// another one left `left` milliseconds ago.
    fn session(&self, known: Option<&str>, left: Option<u64>) -> Option<String> {
        let started = self.now - 60 * MINUTE;
        let run = RunAnchor {
            pid: 1,
            created: (started + 11_644_473_600_000) * 10_000,
        };
        let probe = RunProbe {
            agent: Agent::Pi,
            anchor: run,
            processes: vec![run],
            directory: Some("/work".into()),
            named: None,
            returns: None,
            found: None,
            shared_directory: false,
            others: Vec::new(),
        };
        let seen = Seen {
            known: known.map(str::to_owned),
            neighbour_left: left.map(|ago| self.now - ago),
        };
        let (source, id) = session(&self.path, &probe, &seen)?;
        assert_eq!(source, SessionSource::SessionStore);
        Some(id)
    }
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

/// A Pi that was asked nothing yet, or not since, must not come back in what another one wrote
/// beside it.
#[test]
fn what_another_run_left_in_the_directory_is_never_the_runs() {
    let home = Home::new();
    let left = Some(10 * MINUTE);
    home.write(THEIRS, 11 * MINUTE);
    assert_eq!(home.session(None, None).as_deref(), Some(THEIRS));
    assert_eq!(home.session(None, left), None);
    assert_eq!(home.session(Some(MINE), left).as_deref(), Some(MINE));
    // What is written there after the other one left is the run's.
    home.write(MINE, 5 * MINUTE);
    assert_eq!(home.session(None, left).as_deref(), Some(MINE));
    // Of two, it may have gone on to the other.
    home.write(THEIRS, 2 * MINUTE);
    assert_eq!(home.session(Some(MINE), left), None);
}
