//! A MiniMax Code run is given a conversation only where its store leaves no other it could hold.
//! `samples` holds databases that SQLite 3 wrote with pages of 512 bytes and the columns read here,
//! with made-up rows: `grown`, whose table gained its columns one by one after its first rows and
//! whose newest row stands in its write-ahead log alone, and `made`, which declares them at once in
//! another order, and whose first row goes on over several pages before its last column.
use super::{RunAnchor, minimax_beside, read};
use crate::session_coordinator::agent_resume::{RunProbe, read_process_sources_in};
use orchbee_server::AgentResumeProvider;
use std::{
    fs,
    path::PathBuf,
    time::{Duration, SystemTime},
};

const GROWN: &[u8] = include_bytes!("tests/samples/grown.db");
const GROWN_LOG: &[u8] = include_bytes!("tests/samples/grown.db-wal");
const MADE: &[u8] = include_bytes!("tests/samples/made.db");
/// When the run started, in Unix milliseconds.
const STARTED: u64 = 1_800_000_000_000;
const MINUTE: u64 = 60_000;

/// A home folder under the system temporary directory, removed on drop.
struct Home(PathBuf);

impl Home {
    fn with(database: &[u8], log: &[u8]) -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let home = Self(std::env::temp_dir().join(format!(
            "orchbee-minimax-store-{:032x}",
            u128::from_le_bytes(nonce)
        )));
        let folder = home.0.join(".minimax").join("v2").join("sqlite");
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("runtime-state.sqlite"), database).unwrap();
        fs::write(folder.join("runtime-state.sqlite-wal"), log).unwrap();
        home
    }

    fn read(&self, directory: &str, started: u64) -> Option<String> {
        read(
            &self.0,
            AgentResumeProvider::MinimaxCode,
            directory,
            started,
            None,
        )
        .map(|session| session.session_id().to_owned())
    }
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn minimax_code_gives_the_one_conversation_its_run_can_hold() {
    let grown = Home::with(GROWN, GROWN_LOG);
    let one = Some("mvs_0123456789abcdef0123456789abcd10".to_owned());
    // Beside it: one written before the run, a subagent's, a side one, a scheduled one and one put
    // away.
    assert_eq!(grown.read("/work/one", STARTED), one);
    for (directory, why) in [
        ("/work/two", "two conversations"),
        ("/work/earlier", "one written before the run started"),
        ("/work/hidden", "a hidden one that no other started"),
        ("/work/kind", "one of a kind this build does not know"),
        ("/work/name", "one whose id is not MiniMax Code's own form"),
        ("/work", "none in this folder"),
    ] {
        assert_eq!(grown.read(directory, STARTED), None, "{why}");
    }
    // The table's first rows end before the columns that tell what they hold.
    assert_eq!(grown.read("/work/earlier", STARTED - 100 * MINUTE), None);

    let made = Home::with(MADE, &[]);
    let first = Some("mvs_0123456789abcdef0123456789abcd01".to_owned());
    assert_eq!(made.read("/work/one", STARTED), first);
    // A row of a later form, written since, may be the run's own.
    assert_eq!(made.read("/work/one", STARTED - 40 * MINUTE), None);

    // A table without one of the columns.
    let name = b"parent_session_id";
    let mut other = MADE.to_vec();
    let at = (other.windows(name.len())).position(|bytes| bytes == name);
    other[at.unwrap()] = b'q';
    assert_eq!(Home::with(&other, &[]).read("/work/one", STARTED), None);
}

/// The table does not tell MiniMax Code's programs apart, so one that runs beside the terminals' own
/// must be seen, also while it is late to say so, and one that crashed must not count for ever. Where
/// the run's own shows nothing either, only the conversation it was known in is its own.
#[test]
fn a_minimax_code_program_outside_the_terminals_is_seen_while_it_runs() {
    const GONE: u32 = 4_000_000_000;
    let home = Home::with(MADE, &[]);
    let run = RunAnchor {
        pid: 41,
        created: (STARTED + 11_644_473_600_000) * 10_000,
    };
    let beside = || minimax_beside(&home.0, &[run]);
    let given = |known: Option<&str>| {
        let probe = RunProbe {
            provider: AgentResumeProvider::MinimaxCode,
            anchor: run,
            processes: vec![run],
            directory: Some("/work/one".into()),
            named: None,
            returns: None,
            found: None,
            shared_directory: false,
            neighbour_left: None,
            known: known.map(str::to_owned),
            others: Vec::new(),
        };
        let entry = read_process_sources_in(&home.0, &[probe]).pop();
        entry.map(|entry| entry.session.session_id().to_owned())
    };
    let one = "mvs_0123456789abcdef0123456789abcd01";
    let known = || given(Some(one)).as_deref() == Some(one);
    assert!(!beside() && given(None).is_none() && known());
    let leases = home.0.join(".minimax/v2/runtime-owner-leases");
    fs::create_dir_all(&leases).unwrap();
    let lease = |name: &str, process: &str, age: u64| {
        fs::write(leases.join(format!("{name}.owner")), process).unwrap();
        let lock = fs::File::create(leases.join(format!("{name}.owner.lock"))).unwrap();
        let beat = SystemTime::now() - Duration::from_secs(age);
        lock.set_modified(beat).unwrap();
    };
    lease("other", &format!("{GONE}\nstarted"), 60);
    assert!(!beside(), "one that crashed");
    assert!(given(None).is_none() && known(), "no lease of its own");
    lease("own", "41\nstarted", 0);
    assert!(!beside());
    assert_eq!(given(None).as_deref(), Some(one));
    for (process, age, why) in [
        (GONE.to_string(), 1, "one whose process is not seen here"),
        (std::process::id().to_string(), 60, "one late with its lock"),
        (String::new(), 60, "one that names no process"),
    ] {
        lease("other", &process, age);
        assert!(beside(), "{why}");
    }
}
