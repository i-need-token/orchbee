//! Which sessions of an Agent's store may be a run's.
//!
//! `tests/minimax.sqlite` is a database SQLite made with pages of 512 bytes, whose table gained most of
//! its columns after its first row, as MiniMax Code's did. Its rows are of 2030, later than any file
//! written here, but for that of `/work/past`. `tests/opencode.db` is one with the columns read here
//! of the table OpenCode 1.19 and Kilo 7.11 keep, and rows of the same time.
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

/// The one table holds the sessions of every program that stems from OpenCode's server: beside the
/// one in the interface stand an earlier one, one a start took into a new project, a subagent's, one
/// of `opencode run`, one of Kilo's editor extension and one put away.
#[test]
fn an_opencode_or_kilo_run_holds_only_a_session_of_the_interface() {
    for (agent, program) in [(Agent::OpenCode, "opencode"), (Agent::Kilo, "kilo")] {
        let home = Home::new();
        let folder = home.path.join(".local").join("share").join(program);
        fs::create_dir_all(&folder).unwrap();
        let database = folder.join(format!("{program}.db"));
        fs::write(database, include_bytes!("tests/opencode.db")).unwrap();
        let held = |directory: &str| sessions(&home, agent, directory, STARTED, &[]);
        assert_eq!(held("/work/one"), ["ses_held"]);
        assert_eq!(held("/work/two"), ["ses_continued"]);
    }
}

/// A Gemini that starts adds a summary to the directory's session before, whose file is then as new.
#[test]
fn a_gemini_run_does_not_hold_the_session_it_only_added_a_summary_to() {
    let home = Home::new();
    let root = home.path.join(".gemini");
    let chats = root.join("tmp").join("work").join("chats");
    fs::create_dir_all(&chats).unwrap();
    fs::write(
        root.join("projects.json"),
        r#"{"projects":{"/work":"work"}}"#,
    )
    .unwrap();
    let write = |id: &str, updated: &str, after: &str| {
        let header = format!(r#"{{"sessionId":"{id}","kind":"main","lastUpdated":"{updated}"}}"#);
        let message = format!(r#"{{"id":"1","type":"user","timestamp":"{updated}"}}"#);
        let end = format!(r#"{{"$set":{{"lastUpdated":"{updated}"}}}}"#);
        let lines = [&header, &message, &end, after].join("\n");
        fs::write(chats.join(format!("session-{id}.jsonl")), lines).unwrap();
    };
    // The run started at 22:13:20.
    let summary = r#"{"$set":{"summary":"Prices"}}"#;
    write(
        "before",
        "2023-11-14T22:00:00.000Z",
        &format!("{summary}\n"),
    );
    write("own", "2023-11-14T22:20:00.000Z", "");
    assert_eq!(
        sessions(&home, Agent::Gemini, "/work", LONG_AGO, &[]),
        ["own"]
    );
}

/// Cline's background process holds the sessions of all of Cline's programs.
#[test]
fn a_cline_run_holds_only_a_session_of_the_interface_begun_in_its_folder() {
    let home = Home::new();
    let root = home.path.join(".cline").join("data").join("sessions");
    let write = |id: &str, source: &str, interactive: bool, directory: &str| {
        fs::create_dir_all(root.join(id)).unwrap();
        let record = serde_json::json!({
            "session_id": id, "source": source, "interactive": interactive, "cwd": directory,
        });
        fs::write(root.join(id).join(format!("{id}.json")), record.to_string()).unwrap();
    };
    write("1699999000000_aaaaa", "cli", true, "/work");
    write("1700000600000_bbbbb", "cli", true, "/work");
    write("1700000600000_ccccc", "vscode", true, "/work");
    write("1700000600000_ddddd", "cli", false, "/work");
    write("1700000600000_eeeee", "cli", true, "/elsewhere");
    let held = sessions(&home, Agent::Cline, "/work", LONG_AGO, &[]);
    assert_eq!(held, ["1700000600000_bbbbb"]);
}
