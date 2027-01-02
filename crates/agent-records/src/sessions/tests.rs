//! Whose a session is where an Agent's files leave room for doubt: in a store that tells its sessions
//! apart only by directory and time, or by when its messages were sent, and with a process that holds
//! those of several runs.
use super::{
    Entered, HeldSession, Known, Seen, SessionSource, sessions,
    titles::{self, Titled},
};
use crate::{Agent, RunAnchor, RunProbe};
use orchbee_workbench_protocol::WorkbenchDirectoryPath;
use std::{
    fs::{self, File},
    path::{Path, PathBuf},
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

    /// Has a Pi in `/work` write its session `id`, the last time `ago` milliseconds before now, with
    /// the messages it dated `sent` milliseconds before now.
    fn write(&self, id: &str, ago: u64, sent: &[u64]) {
        let sessions = self.path.join(".pi").join("agent").join("sessions");
        fs::create_dir_all(sessions.join("work")).unwrap();
        let file = sessions.join("work").join(format!("{id}.jsonl"));
        let mut lines = vec![serde_json::json!({ "type": "session", "id": id, "cwd": "/work" })];
        lines.extend(sent.iter().map(|sent| {
            let message = serde_json::json!({ "role": "user", "timestamp": self.now - sent });
            serde_json::json!({ "type": "message", "message": message })
        }));
        let lines: String = lines.iter().map(|line| format!("{line}\n")).collect();
        fs::write(&file, lines).unwrap();
        let written = UNIX_EPOCH + Duration::from_millis(self.now - ago);
        let file = File::options().write(true).open(file).unwrap();
        file.set_modified(written).unwrap();
    }

    /// The Pi with the process `pid` that started an hour ago in `/work`.
    fn pi(&self, pid: u32, shared_directory: bool) -> RunProbe {
        let started = self.now - 60 * MINUTE;
        let run = RunAnchor {
            pid,
            created: (started + 11_644_473_600_000) * 10_000,
        };
        RunProbe {
            agent: Agent::Pi,
            anchor: run,
            processes: vec![run],
            parent: None,
            directory: Some("/work".into()),
            named: None,
            returns: None,
            found: None,
            shared_directory,
            others: Vec::new(),
        }
    }

    /// The session of a Pi alone in `/work`, which its store told it was in `known`, where another one
    /// left `left` milliseconds ago.
    fn session(&self, known: Option<&str>, left: Option<u64>) -> Option<String> {
        let seen = Seen {
            known: known.map(|session| Known {
                session: session.to_owned(),
                stored: true,
            }),
            neighbour_left: left.map(|ago| self.now - ago),
            ..Seen::default()
        };
        let held = only(&self.path, self.pi(1, false), seen)?;
        assert_eq!(held.source, SessionSource::SessionStore);
        Some(held.id)
    }
}

/// The session of the one run there is.
fn only(home: &Path, probe: RunProbe, seen: Seen) -> Option<HeldSession> {
    sessions(home, &[(probe, seen)]).remove(0)
}

/// The session `id` in its Agent's usual configuration directory.
fn held(source: SessionSource, id: &str) -> Option<HeldSession> {
    Some(HeldSession {
        source,
        id: id.to_owned(),
        config_directory: None,
    })
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

/// The service that all interfaces share is started by the first one, and works in conversations of its
/// own; a process id may have been an earlier interface's.
#[test]
fn each_doubao_is_in_the_conversation_its_own_process_noted_last() {
    let home = Home::new();
    let data = match std::env::consts::OS {
        "windows" => "AppData/Local",
        "macos" => "Library/Application Support",
        _ => ".local/share",
    };
    let folder = home.path.join(data).join("doubao_cli/logs/native");
    fs::create_dir_all(&folder).unwrap();
    let starts = |pid: u32, role: &str| {
        format!(
            "[{pid}:7:0101/074632.472:INFO:main.cc:293] [CLI startup] entering command dispatch, role={role}\n"
        )
    };
    let works = |pid: u32, conversation: &str| {
        format!(
            "[{pid}:7:0101/074635.623:INFO:delegate.cc:83] [JS worker=c880] [info] [cli-chat] {{\"eventName\":\"SSE_FULL_MSG_NOTIFY\",\"meta\":{{\"scope\":\"agent\",\"root_conversation_id\":\"{conversation}\"}}}}\n"
        )
    };
    let noted = |day: &str, lines: &[String]| {
        let log = folder.join(format!("doubao-{day}.log"));
        let mut log = File::options().append(true).create(true).open(log).unwrap();
        std::io::Write::write_all(&mut log, lines.concat().as_bytes()).unwrap();
    };
    let shown = |pid: u32, child: u32| {
        let mut run = home.pi(pid, true);
        run.agent = Agent::Doubao;
        let service = RunAnchor {
            pid: child,
            ..run.anchor
        };
        run.processes.push(service);
        only(&home.path, run, Seen::default()).map(|held| {
            assert_eq!(held.source, SessionSource::RunTable);
            held.id
        })
    };
    noted(
        "20261231",
        &[
            starts(2, "frontend"),
            works(2, "9"),
            starts(1, "frontend"),
            works(1, "11"),
        ],
    );
    noted(
        "20270101",
        &[starts(3, "backend"), works(3, "33"), starts(2, "frontend")],
    );
    assert_eq!([shown(1, 3), shown(2, 4)], [Some("11".into()), None]);
    noted(
        "20270101",
        &[works(2, "22"), works(3, "33"), works(1, "12")],
    );
    assert_eq!(
        [shown(1, 3), shown(2, 4)],
        ["12", "22"].map(|id| Some(id.into()))
    );
}

/// One Copilot process keeps every conversation it opened open, so a person who went on to another
/// one and back is in the one it names last, also when its log went on in a new file since. One
/// without a message is none to come back to.
#[test]
fn a_copilot_is_in_the_conversation_on_its_screen() {
    let home = Home::new();
    let root = home.path.join(".copilot");
    let logs = root.join("logs");
    fs::create_dir_all(&logs).unwrap();
    let started = home.now - 60 * MINUTE;
    let opens = |pid: u32, conversation: &str, messages: bool| {
        let folder = root.join("session-state").join(conversation);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join(format!("inuse.{pid}.lock")), pid.to_string()).unwrap();
        if messages {
            fs::write(folder.join("events.jsonl"), "{}\n").unwrap();
        }
    };
    let log = |pid: u32| logs.join(format!("process-{started}-{pid}.log"));
    let shows = |pid: u32, conversation: &str| {
        let line = format!(
            "2027-01-01T23:55:28.734Z [INFO] Registering foreground session: {conversation}\n"
        );
        let mut log = (File::options().append(true).create(true)).open(log(pid));
        std::io::Write::write_all(log.as_mut().unwrap(), line.as_bytes()).unwrap();
    };
    let shown = |pid: u32| {
        let mut run = home.pi(pid, true);
        run.agent = Agent::GitHubCopilot;
        only(&home.path, run, Seen::default()).map(|held| held.id)
    };
    for pid in [1, 2] {
        opens(pid, MINE, true);
        opens(pid, THEIRS, true);
        opens(pid, "empty", false);
        shows(pid, MINE);
        shows(pid, THEIRS);
    }
    assert_eq!(shown(1).as_deref(), Some(THEIRS));
    shows(1, MINE);
    assert_eq!(shown(1).as_deref(), Some(MINE));
    shows(1, "empty");
    assert_eq!(shown(1), None);

    fs::rename(log(2), logs.join(format!("process-{started}-2.1.log"))).unwrap();
    fs::write(log(2), "").unwrap();
    assert_eq!(shown(2).as_deref(), Some(THEIRS));
}

/// A Grok goes back to a conversation that is still open without a word, so a person is there once
/// a message was sent in it, whatever others note in the log they share and whatever Grok cuts off
/// it.
#[test]
fn a_grok_is_in_the_conversation_it_opened_or_was_sent_a_message_in_last() {
    let home = Home::new();
    let root = home.path.join(".grok");
    fs::create_dir_all(root.join("logs")).unwrap();
    let minute = |minute: u32| format!("2100-01-01T00:{minute:02}:00.000Z");
    let open = |pid: u32, id: &str, at: u32| serde_json::json!({ "session_id": id, "pid": pid, "cwd": "/work", "opened_at": minute(at) });
    let entries = [open(1, MINE, 1), open(1, THEIRS, 2), open(2, "other", 3)];
    let entries = serde_json::Value::from(entries.to_vec()).to_string();
    fs::write(root.join("active_sessions.json"), entries).unwrap();
    let noted = |pid: u32, id: &str, at: u32, msg: &str| {
        let line = serde_json::json!({ "ts": minute(at), "pid": pid, "sid": id, "msg": msg });
        format!("{line}\n")
    };
    let log = root.join("logs").join("unified.jsonl");
    let shown = |pid: u32| {
        let mut run = home.pi(pid, true);
        run.agent = Agent::Grok;
        only(&home.path, run, Seen::default()).map(|held| held.id)
    };
    assert_eq!(shown(1).as_deref(), Some(THEIRS));
    let mut lines = vec![
        noted(1, THEIRS, 4, "prompt.acp_send.start"),
        noted(1, MINE, 5, "prompt.acp_send.start"),
        noted(1, THEIRS, 6, "turn.complete"),
        noted(2, THEIRS, 7, "prompt.acp_send.start"),
    ];
    fs::write(&log, lines.concat()).unwrap();
    assert_eq!(shown(1).as_deref(), Some(MINE));

    lines.drain(..3);
    lines.extend(vec![noted(2, "other", 8, "turn.complete"); 8]);
    fs::write(&log, lines.concat()).unwrap();
    assert_eq!(shown(1).as_deref(), Some(MINE));
    lines.push(noted(1, THEIRS, 9, "prompt.acp_send.start"));
    fs::write(&log, lines.concat()).unwrap();
    assert_eq!(shown(1).as_deref(), Some(THEIRS));
}

/// A Letta Code names no process in its log, so only the time it started tells whose that is, and
/// it notes nothing there as it goes back to the conversation its agent began with.
#[test]
fn a_letta_is_in_the_conversation_it_named_last_in_the_log_it_began() {
    let home = Home::new();
    let logs = home.path.join(".letta/logs/debug/agent-1");
    fs::create_dir_all(&logs).unwrap();
    let work = home.path.join("work");
    fs::create_dir_all(work.join(".letta")).unwrap();
    let shows = |after: u64, conversations: &[&str]| {
        let begun = home.now - 60 * MINUTE + after;
        let line = |conversation| {
            format!(
                "2027-01-01T15:08:46.377Z [conversations] retrieve({conversation}) [syncConversationModel]\n"
            )
        };
        let lines: String = conversations.iter().map(line).collect();
        fs::write(logs.join(format!("{begun}-a1b2c3.log")), lines).unwrap();
    };
    let run = |shared_directory: bool| {
        let mut run = home.pi(1, shared_directory);
        run.agent = Agent::Letta;
        run.directory = work.to_str().map(str::to_owned);
        run
    };
    let shown = |run: RunProbe| only(&home.path, run, Seen::default()).map(|held| held.id);
    shows(1_200, &["conv-1"]);
    assert_eq!(shown(run(true)).as_deref(), Some("conv-1"));
    shows(1_200, &["conv-1", "conv-2"]);
    assert_eq!(shown(run(true)).as_deref(), Some("conv-2"));

    let last = serde_json::json!({ "agentId": "agent-1", "conversationId": "default" });
    let note = serde_json::json!({ "lastSession": last }).to_string();
    fs::write(work.join(".letta/settings.local.json"), note).unwrap();
    assert_eq!(shown(run(true)).as_deref(), Some("conv-2"));
    assert_eq!(shown(run(false)).as_deref(), Some("default:agent-1"));

    let mut beside = run(true);
    beside.others = vec![RunAnchor {
        pid: 2,
        created: beside.anchor.created + 9_000_000,
    }];
    assert_eq!(shown(beside), None);
}

/// The first Cline leaves one process behind that holds the sessions of all later ones. Theirs went on to
/// another session and back, and a window of Cline's looks on in one.
#[test]
fn each_cline_is_in_the_session_its_own_process_opened_last() {
    let home = Home::new();
    let data = home.path.join(".cline").join("data");
    fs::create_dir_all(data.join("db")).unwrap();
    let events = include_bytes!("session_stores/tests/messages.db");
    fs::write(data.join("db/hub-events-hub-production.db"), events).unwrap();
    let sessions = [
        "1900000001000_first",
        "1900000002000_other",
        "1900000003000_clear",
    ];
    for session in sessions {
        let folder = data.join("sessions").join(session);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join(format!("{session}.json")), "{}").unwrap();
    }
    let shown = |pid: u32, later: u64| {
        let mut run = home.pi(pid, true);
        run.agent = Agent::Cline;
        run.anchor.created += later;
        run.processes = vec![run.anchor];
        only(&home.path, run, Seen::default())
    };
    let opened = |index: usize| held(SessionSource::RunTable, sessions[index]);
    assert_eq!([shown(41, 0), shown(42, 0)], [opened(0), opened(1)]);
    let decade = 10 * 365 * 24 * 60 * MINUTE * 10_000;
    assert_eq!(shown(42, decade), None, "one before had its id");
}

/// A Pi that was asked nothing yet, or not since, must not come back in what another one wrote
/// beside it.
#[test]
fn what_another_run_left_in_the_directory_is_never_the_runs() {
    let home = Home::new();
    let left = Some(10 * MINUTE);
    home.write(THEIRS, 11 * MINUTE, &[]);
    assert_eq!(home.session(None, None).as_deref(), Some(THEIRS));
    assert_eq!(home.session(None, left), None);
    assert_eq!(home.session(Some(MINE), left).as_deref(), Some(MINE));
    // What is written there after the other one left is the run's.
    home.write(MINE, 5 * MINUTE, &[]);
    assert_eq!(home.session(None, left).as_deref(), Some(MINE));
    // Of two, it may have gone on to the other.
    home.write(THEIRS, 2 * MINUTE, &[]);
    assert_eq!(home.session(Some(MINE), left), None);
}

/// Pi names no process in its sessions. Several typed in one directory are told apart by when each was
/// sent a message, and stay where they were while nothing tells otherwise.
#[test]
fn each_of_several_pis_in_one_directory_is_in_its_own_session() {
    let home = Home::new();
    let sent = |ago: &[u64]| Seen {
        entered: Entered {
            times: ago.iter().map(|ago| home.now - ago).collect(),
            since: 0,
        },
        ..Seen::default()
    };
    home.write(MINE, 3 * MINUTE, &[9 * MINUTE - 12, 4 * MINUTE - 15]);
    home.write(THEIRS, 7 * MINUTE, &[8 * MINUTE - 20]);
    let mut runs = [
        (home.pi(1, true), sent(&[9 * MINUTE, 4 * MINUTE])),
        (home.pi(2, true), sent(&[8 * MINUTE])),
    ];
    let of = |session: &str| held(SessionSource::Message, session);
    assert_eq!(sessions(&home.path, &runs), [of(MINE), of(THEIRS)]);

    // Its store no longer holds the message the second one was known by.
    home.write(THEIRS, MINUTE, &[]);
    runs[1].1.known = Some(Known {
        session: THEIRS.to_owned(),
        stored: false,
    });
    assert_eq!(sessions(&home.path, &runs), [of(MINE), of(THEIRS)]);
}

/// A person gives some runs a directory of another account. Opened again without it, the session is
/// not found or goes on under the wrong account. Both accounts here share one folder of records, so
/// what a run sent tells its thread and only the lock of that one in which account it is.
#[test]
fn a_codex_of_another_account_is_told_with_the_directory_of_that_one() {
    let home = Home::new();
    let day = "sessions/2026/12/01";
    let [usual, other] = [".codex", ".codex-work"].map(|directory| home.path.join(directory));
    let at = home.now - MINUTE;
    let turn = format!(
        "{:08x}-{:04x}-7abc-9abc-0123456789ab",
        at >> 16,
        at & 0xffff
    );
    let lines = [
        serde_json::json!({ "type": "session_meta", "payload": { "id": MINE, "cwd": "/work" } }),
        serde_json::json!({ "payload": { "type": "task_started", "turn_id": turn } }),
    ];
    for directory in [&usual, &other] {
        fs::create_dir_all(directory.join(day)).unwrap();
        let record = format!("rollout-2026-12-01T10-00-00-{MINE}.jsonl");
        let lines = lines.each_ref().map(|line| format!("{line}\n")).concat();
        fs::write(directory.join(day).join(record), lines).unwrap();
    }
    let told = || {
        let mut run = home.pi(1, true);
        run.agent = Agent::Codex;
        let seen = Seen {
            entered: Entered {
                times: vec![at],
                since: 0,
            },
            ..Seen::default()
        };
        let held = only(&home.path, run, seen).unwrap();
        assert_eq!(
            (held.source, held.id.as_str()),
            (SessionSource::Message, MINE)
        );
        held.config_directory
    };
    for (directory, named) in [(&usual, None), (&other, other.to_str())] {
        let locks = directory.join("thread-writer-locks");
        fs::create_dir_all(&locks).unwrap();
        let lock = File::create(locks.join(format!("{MINE}.lock"))).unwrap();
        lock.lock().unwrap();
        assert_eq!(told().as_ref().map(WorkbenchDirectoryPath::as_str), named);
        drop(lock);
        fs::remove_dir_all(locks).unwrap();
    }
}

/// Nothing else tells of a session that was only opened again. Beside it stand a copy made of it, a
/// subagent's, which has no conversation of its own, and one of `opencode run` with the same title.
#[test]
fn each_opencode_is_in_the_session_whose_title_its_terminal_shows() {
    let home = Home::new();
    let folder = home.path.join(".local").join("share").join("opencode");
    fs::create_dir_all(&folder).unwrap();
    let database = include_bytes!("session_stores/tests/messages.db");
    fs::write(folder.join("opencode.db"), database).unwrap();
    let shows = |pid: u32, title: &str| {
        let mut run = home.pi(pid, true);
        run.agent = Agent::OpenCode;
        let known = Known {
            session: "ses_before".into(),
            stored: false,
        };
        let seen = Seen {
            known: Some(known),
            title: Some(title.into()),
            ..Seen::default()
        };
        (run, seen)
    };
    let runs = [
        shows(1, "OC | A title"),
        shows(2, "OC | A title (fork #1)"),
        shows(3, "OC | Look (@explore subagent)"),
        shows(4, "OpenCode"),
    ];
    let shown = |session: &str| held(SessionSource::RunTable, session);
    let before = held(SessionSource::Message, "ses_before");
    assert_eq!(
        sessions(&home.path, &runs),
        [shown("ses_one"), shown("ses_fork"), before.clone(), before]
    );
}

#[test]
fn a_title_cut_short_names_the_only_session_of_the_directory_that_begins_so() {
    let session = |id: &str, directory: &str, title: &str| Titled {
        session: id.into(),
        directory: directory.into(),
        title: title.into(),
    };
    let long = "Why the search index grows while nobody looks";
    let sessions = [
        session("ses_long", "/work", long),
        session("ses_other", "/other", long),
        session("ses_short", "/work", "Why not"),
    ];
    let named = |terminal: &str, directory: &str| {
        titles::named(titles::shown(terminal)?, Some(directory), &sessions)
    };
    for (program, cut) in [("OC", '…'.to_string()), ("Kilo CLI", "...".into())] {
        let terminal = format!("{program} | {}{cut}", &long[..37]);
        assert_eq!(named(&terminal, "/work").as_deref(), Some("ses_long"));
        assert_eq!(named(&terminal, "/other").as_deref(), Some("ses_other"));
        assert_eq!(named(&terminal, "/else"), None, "either of two");
    }
    assert_eq!(named("OC | Why not", "/else").as_deref(), Some("ses_short"));
    assert_eq!(named("OC | ...", "/work"), None);
}

/// The first Cline starts a process in the background, which on Windows stays one of its run's and
/// holds the sessions of every later run. It is told by a lock it keeps open, as this test's own
/// process does, which only there can stand in for a sampled one.
#[cfg(windows)]
#[test]
fn a_cline_run_does_not_hold_what_its_background_process_has_of_others() {
    let home = Home::new();
    let data = home.path.join(".cline").join("data");
    let locks = data.join("locks").join("hub");
    fs::create_dir_all(&locks).unwrap();
    let lock = File::create(locks.join("production.json.instance.lock")).unwrap();
    let (pid, created) = orchbee_local_runtime::live_process(std::process::id()).unwrap();
    let id = "1900000000000_aaaaa";
    fs::create_dir_all(data.join("sessions").join(id)).unwrap();
    let record = serde_json::json!({
        "session_id": id, "source": "cli", "interactive": true, "cwd": "/work/other", "pid": pid,
        "started_at": "2030-03-17T17:46:40.000Z",
    });
    let file = data.join("sessions").join(id).join(format!("{id}.json"));
    fs::write(file, record.to_string()).unwrap();
    let run = RunAnchor {
        pid: 1,
        created: created - 1,
    };
    let probe = RunProbe {
        agent: Agent::Cline,
        anchor: run,
        processes: vec![run, RunAnchor { pid, created }],
        parent: None,
        directory: Some("/work".into()),
        named: None,
        returns: None,
        found: None,
        shared_directory: false,
        others: Vec::new(),
    };
    assert_eq!(only(&home.path, probe.clone(), Seen::default()), None);
    drop(lock);
    let held = held(SessionSource::RunTable, id);
    assert_eq!(only(&home.path, probe, Seen::default()), held);
}
