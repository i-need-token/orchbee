//! Which sessions of an Agent's store may be a run's.
//!
//! `tests/minimax.sqlite` is a database SQLite made with pages of 512 bytes, whose table gained most of
//! its columns after its first row, as MiniMax Code's did. Its rows are of 2030, later than any file
//! written here, but for that of `/work/past`.
use super::{Place, of};
use crate::{Agent, RunAnchor, sessions::tests::Home};
use std::{
    fs::{self, File},
    path::Path,
    time::{Duration, UNIX_EPOCH},
};

/// When the runs started, in Unix milliseconds.
const STARTED: u64 = 1_900_000_000_000;
const LONG_AGO: u64 = 1_700_000_000_000;
const MINUTE: u64 = 60_000;

/// The process `pid` that started at `started`.
fn process(pid: u32, started: u64) -> RunAnchor {
    RunAnchor {
        pid,
        created: (started + 11_644_473_600_000) * 10_000,
    }
}

/// What the store of `agent` holds for the process 41 that started at `started` in `directory`,
/// beside the runs `others`.
fn sessions(
    home: &Home,
    agent: Agent,
    directory: &str,
    started: u64,
    others: &[RunAnchor],
) -> Vec<String> {
    let place = Place {
        directory,
        started,
        neighbour_left: None,
        processes: &[process(41, started)],
        others,
    };
    of(agent).unwrap()(&home.path, &place)
}

/// Has the process `pid` hold a lease of MiniMax Code's that it renewed at `renewed`.
fn lease(leases: &Path, pid: u32, renewed: u64) {
    fs::write(
        leases.join(format!("{pid}.owner")),
        format!("{pid}\n{{}}\n"),
    )
    .unwrap();
    let lock = File::create(leases.join(format!("{pid}.owner.lock"))).unwrap();
    let renewed = UNIX_EPOCH + Duration::from_millis(renewed);
    lock.set_modified(renewed).unwrap();
}

/// Any of MiniMax Code's programs writes into the one table, so the run's is only what a person holds
/// in its folder and no other program can have written since the run started.
#[test]
fn a_minimax_code_run_holds_what_no_other_program_can_have_written() {
    let home = Home::new();
    let root = home.path.join(".minimax").join("v2");
    let leases = root.join("runtime-owner-leases");
    fs::create_dir_all(root.join("sqlite")).unwrap();
    fs::create_dir_all(&leases).unwrap();
    let database = root.join("sqlite").join("runtime-state.sqlite");
    fs::write(database, include_bytes!("tests/minimax.sqlite")).unwrap();
    let held = |directory: &str, others: &[RunAnchor]| {
        sessions(&home, Agent::MinimaxCode, directory, STARTED, others)
    };

    assert!(held("/work/one", &[]).is_empty(), "no lease of its own");
    lease(&leases, 41, STARTED + MINUTE);
    // Beside it stand an older one, a subagent's, one put away, one another program left at work, a
    // scheduled one, a hidden one and two of earlier forms.
    let own = ["mvs_00000000000000000000000000000010"];
    assert_eq!(held("/work/one", &[]), own);
    assert_eq!(held("/work/two", &[]).len(), 2);

    // It was written ten minutes after the start.
    lease(&leases, 42, STARTED + 5 * MINUTE);
    assert_eq!(held("/work/one", &[]), own, "the other was killed before");
    lease(&leases, 42, STARTED + 10 * MINUTE);
    assert!(held("/work/one", &[]).is_empty(), "the other ran on");
    let elsewhere = [process(42, STARTED)];
    assert_eq!(held("/work/one", &elsewhere), own, "the other is a run");

    // A program that took its lease along ended no later than now, and the row is older.
    fs::remove_file(leases.join("42.owner")).unwrap();
    let past = sessions(&home, Agent::MinimaxCode, "/work/past", LONG_AGO, &[]);
    assert!(past.is_empty());
}
