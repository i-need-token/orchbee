//! Which sessions of an Agent's store may be a run's.
//!
//! `tests/minimax.sqlite` is a database SQLite made with pages of 512 bytes, whose table gained
//! most of its columns after its first row, as MiniMax Code's did. Its rows are of 2030, later than
//! any file written here, but for that of `/work/past`. `tests/opencode.db` is one with the columns
//! read here of the table OpenCode 1.19 and Kilo 7.11 keep, and rows of the same time.
//! `tests/messages.db` and `tests/minimax-turns.sqlite` are ones with such columns of the tables
//! OpenCode 1.19 and 2.2, Devin CLI 3000.11, Hermes 0.23 and MiniMax Code 0.9 keep messages and
//! turns in, Mastracode its threads and Cline's hub its events.
use super::{Place, data_folder, messages_of, minimax_turn, of, opens};
use crate::{
    Agent, RunAnchor,
    sessions::{sent::Message, tests::Home},
};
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

/// Beside those a person sent in the interface stand the answers, the ones copied into a session made
/// from another, a subagent's, a helper's and one of `opencode run`.
#[test]
fn the_messages_of_an_opencode_are_those_a_person_sent_by_the_time_of_enter() {
    let home = Home::new();
    let folder = home.path.join(".local").join("share").join("opencode");
    fs::create_dir_all(&folder).unwrap();
    let database = include_bytes!("tests/messages.db");
    fs::write(folder.join("opencode.db"), database).unwrap();
    let sent = |since: u64| {
        let mut messages = messages_of(Agent::OpenCode).unwrap()(&home.path, STARTED + since);
        messages.sort_unstable();
        let told = messages.into_iter().map(|message| {
            let directory = message.directory.unwrap();
            (message.at - STARTED, message.session, directory)
        });
        told.collect::<Vec<_>>()
    };
    let expected = [
        (1_000, "ses_one", "/work"),
        (6_000, "ses_fork", "/work"),
        (7_000, "ses_two", "/other"),
        (9_000, "ses_two", "/other"),
    ]
    .map(|(at, session, directory)| (at, session.to_owned(), directory.to_owned()));
    assert_eq!(sent(0), expected);
    assert!(sent(6_500).ends_with(&expected[2..]));
}

/// The id of a turn tells when it began. Beside those of a person stand what Codex began by itself
/// and a subagent's, and no message tells of the one thread that was opened again.
#[test]
fn a_codex_was_sent_what_began_its_turns_and_opened_a_thread_again() {
    let home = Home::new();
    let codex = home.path.join(".codex");
    let (day, locks) = (
        codex.join("sessions").join("2030").join("03").join("17"),
        codex.join("thread-writer-locks"),
    );
    fs::create_dir_all(&day).unwrap();
    fs::create_dir_all(&locks).unwrap();
    let id = |after: u64| {
        let at = format!("{:012x}", STARTED + after);
        format!("{}-{}-7abc-9abc-0123456789ab", &at[..8], &at[8..])
    };
    let turn = |after: u64, by: &str| {
        let id = id(after);
        format!(
            r#"{{"type":"event_msg","payload":{{"type":"task_started","turn_id":"{id}"{by}}}}}"#
        )
    };
    let by = |trigger: &str, parent: &str| {
        format!(r#","turn_attribution":{{"turn_trigger":"{trigger}","parent_turn_id":{parent}}}"#)
    };
    let write = |thread: &str, source: &str, turns: &[String]| {
        let header = format!(
            r#"{{"type":"session_meta","payload":{{"id":"{thread}","cwd":"/work","thread_source":"{source}"}}}}"#
        );
        let lines = [&[header], turns].concat().join("\n") + "\n";
        fs::write(
            day.join(format!("rollout-2030-03-17T17-46-40-{thread}.jsonl")),
            lines,
        )
        .unwrap();
    };
    // Opens the thread, which makes its lock.
    let open = |thread: &str, after: u64| {
        let lock = File::create(locks.join(format!("{thread}.lock"))).unwrap();
        lock.set_modified(UNIX_EPOCH + Duration::from_millis(STARTED + after))
            .unwrap();
        lock.lock().unwrap();
        lock
    };
    let (new, again, helper) = (id(1_000), id(2_000), id(3_000));
    let typed = by("user", "null");
    write(
        &new,
        "user",
        &[
            turn(4_000, &typed),
            turn(5_000, &by("goal", "null")),
            turn(6_000, ""),
        ],
    );
    write(&again, "user", &[turn(2_100, &typed)]);
    write(
        &helper,
        "subagent",
        &[turn(7_000, &by("user", r#""turn""#))],
    );
    let _locks = [
        open(&new, 1_040),
        open(&again, 60_000),
        open(&helper, 3_000),
    ];

    let mut messages = messages_of(Agent::Codex).unwrap()(&home.path, LONG_AGO);
    messages.sort_unstable();
    let told = messages.into_iter().map(|message| {
        assert_eq!(message.directory.as_deref(), Some("/work"));
        (message.at - STARTED, message.session)
    });
    let sent = [
        (2_100, &again),
        (4_000, &new),
        (6_000, &new),
        (60_000, &again),
    ];
    assert_eq!(
        told.collect::<Vec<_>>(),
        sent.map(|(at, thread)| (at, thread.clone()))
    );
}

/// Beside them stand the answers, what the program itself wrote and a helper's session.
#[test]
fn the_messages_of_a_devin_are_those_marked_as_typed() {
    let home = Home::new();
    let folder = data_folder(&home.path, "devin", ".local/share/devin").join("cli");
    fs::create_dir_all(&folder).unwrap();
    fs::write(
        folder.join("sessions.db"),
        include_bytes!("tests/messages.db"),
    )
    .unwrap();
    let mut messages = messages_of(Agent::Devin).unwrap()(&home.path, STARTED);
    messages.sort_unstable();
    let told = |message: &Message| (message.at - STARTED, message.session.clone());
    let typed = [1_016, 3_016].map(|at| (at, "calm-river".to_owned()));
    assert_eq!(messages.iter().map(told).collect::<Vec<_>>(), typed);
}

/// Beside them stand the answers, what Hermes tells its Agent by itself and the summary of a
/// session.
#[test]
fn the_messages_of_a_hermes_are_those_a_person_typed() {
    for profile in ["", "profiles/work"] {
        let home = Home::new();
        let own = if cfg!(windows) {
            "AppData/Local/hermes"
        } else {
            ".hermes"
        };
        let folder = home.path.join(own).join(profile);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("state.db"), include_bytes!("tests/messages.db")).unwrap();
        let mut messages = messages_of(Agent::Hermes).unwrap()(&home.path, STARTED);
        messages.sort_unstable();
        let told = |message: &Message| (message.at - STARTED, message.session.clone());
        let other = format!("local-{}", "7e".repeat(32));
        let typed = [(1_250, "20300317_174640_0a1b2c".to_owned()), (5_500, other)];
        assert_eq!(messages.iter().map(told).collect::<Vec<_>>(), typed);
    }
}

/// What tools gave is sent the same way. The conversation it starts in is named like one a person
/// opens, but nobody pressed Enter for it.
#[test]
fn a_letta_was_sent_the_requests_that_hold_a_message_and_opened_another_conversation() {
    let home = Home::new();
    let logs = home.path.join(".letta").join("logs").join("debug");
    let folder = logs.join("agent-1");
    fs::create_dir_all(&folder).unwrap();
    let request = |second: u64, conversation: &str, holds: &str| {
        format!(
            "2030-03-17T17:46:{}.050Z [send-message-stream] request_start conversation_id={conversation} \
             agent_id=agent-1 messages={holds} otid=1f2d stream_tokens=true\n",
            40 + second
        )
    };
    let shown = |second: u64, conversation: &str| {
        format!(
            "2030-03-17T17:46:{}.050Z [conversations] retrieve({conversation}) [syncConversationModel]\n",
            40 + second
        )
    };
    let noted = [
        shown(0, "conv-2"),
        request(1, "default", "message:parts:2"),
        request(2, "default", "approval:1"),
        request(3, "conv-2", "message:str:9"),
        shown(4, "conv-2"),
        shown(5, "conv-3"),
    ];
    fs::write(folder.join("1900000000000-a1.log"), noted.concat()).unwrap();
    let messages = messages_of(Agent::Letta).unwrap()(&home.path, LONG_AGO);
    let told = |message: &Message| {
        let after = message.at.saturating_sub(STARTED);
        (after, message.session.clone())
    };
    let expected = [
        (0, "conv-2"),
        (1_050, "default:agent-1"),
        (3_050, "conv-2"),
        (5_050, "conv-3"),
    ];
    assert_eq!(
        messages.iter().map(told).collect::<Vec<_>>(),
        expected.map(|(at, session)| (at, session.to_owned()))
    );
}

#[test]
fn a_mimo_code_is_not_started_with_a_session_its_database_was_read_without() {
    let home = Home::new();
    let opens = |session| opens(&home.path, Agent::Mimo, session);
    assert!(opens("ses_gone"), "no database could be read");
    let folder = home.path.join(".local").join("share").join("mimocode");
    fs::create_dir_all(&folder).unwrap();
    let database = include_bytes!("tests/messages.db");
    fs::write(folder.join("mimocode.db"), database).unwrap();
    assert!(!opens("ses_gone") && opens("ses_one"));
}

/// The release that wrote the other thread would take the words of a resume for a prompt and run every
/// tool for it unasked.
#[test]
fn a_mastracode_is_started_only_with_a_thread_that_its_command_opens() {
    let home = Home::new();
    let opens = |thread| opens(&home.path, Agent::Mastracode, thread);
    let elsewhere = match std::env::consts::OS {
        "macos" => "Library/Application Support/mastracode",
        _ => ".local/share/mastracode",
    };
    let folder = data_folder(&home.path, "mastracode", elsewhere);
    fs::create_dir_all(&folder).unwrap();
    assert!(!opens("thread-new"), "no database could be read");
    let database = include_bytes!("tests/messages.db");
    fs::write(folder.join("mastra.db"), database).unwrap();
    assert!(opens("thread-new") && !opens("thread-old") && !opens("thread-gone"));
}

#[test]
fn a_minimax_code_process_holds_the_session_of_its_last_turn() {
    let home = Home::new();
    let folder = home.path.join(".minimax").join("v2").join("sqlite");
    fs::create_dir_all(&folder).unwrap();
    let database = include_bytes!("tests/minimax-turns.sqlite");
    fs::write(folder.join("runtime-state.sqlite"), database).unwrap();
    let held = |pid, started| minimax_turn(&home.path, &[process(pid, started)]);
    assert_eq!(held(41, STARTED).as_deref(), Some("mvs_second"));
    assert_eq!(held(42, STARTED).as_deref(), Some("mvs_other"));
    assert_eq!(held(41, STARTED + MINUTE), None, "one before had its id");
}

/// A message is in its session later than it was entered, and nobody writes anything in one that
/// was only opened again. Beside them stand an answer and the summary that the next Gemini adds.
#[test]
fn a_gemini_was_sent_what_was_entered_and_opened_a_session_again() {
    let home = Home::new();
    let project = home.path.join(".gemini").join("tmp").join("work");
    fs::create_dir_all(project.join("chats")).unwrap();
    fs::write(project.join(".project_root"), "/work").unwrap();
    // The seconds after the start of the runs.
    let at = |second: u64| format!("2030-03-17T17:46:{}.000Z", 40 + second);
    let updated = |second: u64| format!(r#"{{"$set":{{"lastUpdated":"{}"}}}}"#, at(second));
    let said = |kind: &str, second: u64| {
        format!(
            r#"{{"id":"1","type":"{kind}","timestamp":"{}","content":[{{"text":"apple"}}]}}"#,
            at(second)
        )
    };
    let lines = [
        format!(
            r#"{{"sessionId":"held","kind":"main","lastUpdated":"{}"}}"#,
            at(0)
        ),
        said("user", 5),
        updated(5),
        said("gemini", 7),
        updated(7),
        r#"{"$set":{"sessionId":"held"}}"#.into(),
        r#"{"$patch":{"updates":[]}}"#.into(),
        updated(12),
        r#"{"$set":{"summary":"Apples"}}"#.into(),
    ];
    fs::write(project.join("chats/session-held.jsonl"), lines.join("\n")).unwrap();
    let entered = format!(
        r#"[{{"sessionId":"held","messageId":0,"type":"user","message":"apple","timestamp":"{}"}}]"#,
        at(2)
    );
    fs::write(project.join("logs.json"), entered).unwrap();

    let messages = messages_of(Agent::Gemini).unwrap()(&home.path, LONG_AGO);
    let message = |at| Message {
        at: STARTED + at,
        session: "held".into(),
        directory: Some("/work".into()),
    };
    assert_eq!(messages, [message(2_000), message(12_000)]);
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
