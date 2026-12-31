//! A MiniMax Code run is given a conversation only where its store leaves no other it could hold.
//! `samples` holds databases that SQLite 3 wrote with pages of 512 bytes and the columns read here,
//! with made-up rows: `grown`, whose table gained its columns one by one after its first rows and
//! whose newest row stands in its write-ahead log alone, and `made`, which declares them at once in
//! another order, and whose first row goes on over several pages before its last column. `opencode`
//! holds sessions the same way, in the columns OpenCode 1.x and Kilo give them, the newest in its
//! write-ahead log alone.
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
const OPENCODE: &[u8] = include_bytes!("tests/samples/opencode.db");
const OPENCODE_LOG: &[u8] = include_bytes!("tests/samples/opencode.db-wal");
/// When the run started, in Unix milliseconds.
const STARTED: u64 = 1_800_000_000_000;
const MINUTE: u64 = 60_000;

/// A home folder under the system temporary directory, removed on drop.
struct Home(PathBuf);

impl Home {
    fn with(database: &[u8], log: &[u8]) -> Self {
        Self::holding(".minimax/v2/sqlite/runtime-state.sqlite", database, log)
    }

    /// One whose file `path` is `database`, with `log` as its write-ahead log.
    fn holding(path: &str, database: &[u8], log: &[u8]) -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let home = Self(std::env::temp_dir().join(format!(
            "orchbee-session-store-{:032x}",
            u128::from_le_bytes(nonce)
        )));
        home.write(path, database);
        home.write(&format!("{path}-wal"), log);
        home
    }

    fn write(&self, path: &str, bytes: &[u8]) {
        let path = self.0.join(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, bytes).unwrap();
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

/// Every OpenCode 1.x and Kilo of the account keeps its sessions in one table, so a run is given the
/// one session of its folder written since it started, and never a subagent's or one put away.
#[test]
fn opencode_and_kilo_give_the_one_session_of_the_folder() {
    let read = |home: &Home, provider, directory: &str, left| {
        read(&home.0, provider, directory, STARTED, left)
            .map(|session| session.session_id().to_owned())
    };
    for (provider, path) in [
        (
            AgentResumeProvider::OpenCode,
            ".local/share/opencode/opencode.db",
        ),
        (AgentResumeProvider::Kilo, ".local/share/kilo/kilo.db"),
    ] {
        let home = Home::holding(path, OPENCODE, OPENCODE_LOG);
        let one = Some("ses_0123456789ab00000000000003".to_owned());
        assert_eq!(read(&home, provider, "/work/one", None), one);
        for (directory, why) in [
            ("/work/two", "two sessions"),
            ("/work/earlier", "one written before the run started"),
            ("/work", "none in this folder"),
        ] {
            assert_eq!(read(&home, provider, directory, None), None, "{why}");
        }
        // Another run of it was there until after that session was last written.
        let left = Some(STARTED + 10 * MINUTE);
        assert_eq!(read(&home, provider, "/work/one", left), None);
    }

    // OpenCode 2.x says which tab the folder shows, so its table decides nothing.
    let home = Home::holding(".local/share/opencode/opencode.db", OPENCODE, OPENCODE_LOG);
    home.write(".local/state/opencode/latest/tui/tabs.json", b"{}");
    assert_eq!(
        read(&home, AgentResumeProvider::OpenCode, "/work/one", None),
        None
    );
}

/// Gemini gives the folder's session before a summary as it starts, which makes that file look as
/// new as the one the run writes.
#[test]
fn a_summary_gemini_adds_to_an_earlier_session_makes_it_no_run_s() {
    let home = Home::holding(
        ".gemini/projects.json",
        br#"{"projects":{"/work/one":"one"}}"#,
        &[],
    );
    let write = |id: &str, updated: &str, more: &str| {
        let session = format!(
            "{{\"sessionId\":\"{id}\",\"lastUpdated\":\"2027-01-15T07:00:00.000Z\",\"kind\":\"main\"}}\n\
             {{\"$set\":{{\"lastUpdated\":\"{updated}\"}}}}\n{more}"
        );
        home.write(
            &format!(".gemini/tmp/one/chats/session-{id}.jsonl"),
            session.as_bytes(),
        );
        // Every file was written since the run started, at 2027-01-15T08:00:00Z.
        let file = fs::File::options().write(true).open(
            home.0
                .join(format!(".gemini/tmp/one/chats/session-{id}.jsonl")),
        );
        let at = SystemTime::UNIX_EPOCH + Duration::from_millis(STARTED + MINUTE);
        file.unwrap().set_modified(at).unwrap();
    };
    let read = || {
        read(
            &home.0,
            AgentResumeProvider::Gemini,
            "/work/one",
            STARTED,
            None,
        )
        .map(|session| session.session_id().to_owned())
    };
    let (earlier, own) = (
        "8b2a2ef9-21f3-4eef-8bad-114047cb5b05",
        "a9efc60d-98f7-4aac-9eeb-bb27b7fc3063",
    );
    let summary = "{\"$set\":{\"summary\":\"made up\"}}\n";
    write(earlier, "2027-01-15T07:10:00.000Z", summary);
    assert_eq!(read(), None);
    write(own, "2027-01-15T08:01:00.000Z", "");
    assert_eq!(read(), Some(own.to_owned()));
    // The person went on in the earlier one too, so it may be the run's.
    write(earlier, "2027-01-15T08:02:00.000Z", summary);
    assert_eq!(read(), None);
}

/// A Cline run that finds the hub of an earlier one has it hold the session, under the hub's
/// process id.
#[test]
fn a_cline_session_the_hub_holds_is_the_folder_s_one_run_s() {
    const HUB: u64 = 41;
    let home = Home::holding(
        ".cline/data/locks/hub/production.json",
        b"{\"pid\":41}",
        &[],
    );
    let write = |id: &str, pid: u64, directory: &str, interactive: bool| {
        let record = serde_json::json!({
            "session_id": id, "pid": pid, "cwd": directory, "interactive": interactive,
        });
        home.write(
            &format!(".cline/data/sessions/{id}/{id}.json"),
            record.to_string().as_bytes(),
        );
    };
    let read = |started: u64, left: Option<u64>| {
        read(
            &home.0,
            AgentResumeProvider::Cline,
            "/work/one",
            started,
            left,
        )
        .map(|session| session.session_id().to_owned())
    };
    // The files are written now, so the run started a little before.
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH);
    let now = u64::try_from(now.unwrap().as_millis()).unwrap();
    let started = now - 10 * MINUTE;
    let id = |minutes: u64, end: &str| format!("{}_{end}", started + minutes * MINUTE);
    write(
        &format!("{}_early", started - MINUTE),
        HUB,
        "/work/one",
        true,
    );
    write(&id(1, "other"), HUB, "/work/two", true);
    write(&id(1, "print"), HUB, "/work/one", false);
    write(&id(1, "a1run"), 42, "/work/one", true);
    assert_eq!(read(started, None), None);
    write(&id(2, "a1own"), HUB, "/work/one", true);
    assert_eq!(read(started, None), Some(id(2, "a1own")));
    assert_eq!(read(started, Some(now + MINUTE)), None);
    write(&id(3, "a1two"), HUB, "/work/one", true);
    assert_eq!(read(started, None), None);
}
