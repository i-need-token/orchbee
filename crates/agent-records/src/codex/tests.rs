//! A Codex run's thread is the one it opened or wrote last, wherever its record lies, and a
//! subagent's record goes only with the conversation its own line names.
//!
//! `tests/logs.sqlite` is a log in the form Codex 0.179 gives it, made by SQLite with pages of 512
//! bytes. Four interfaces noted in it what [`NOTED`] says.
use super::{Headers, Shown, current, shown, stored_sessions, subagent};
use crate::{Agent, Run, RunAnchor, RunProbe, Unnamed};
use std::{
    fs::{self, File},
    path::PathBuf,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

/// A thread started on 2026-11-30, as its ID says, and one that went on from it in a new record.
const MINE: &str = "01a22be5-a500-7abc-9abc-0123456789ab";
const TAKEN_BACK: &str =
    "01a22be5-a500-7abc-9abc-0123456789ab_01a28371-c100-7abc-9abc-0123456789ac";
const NEXT: &str = "01a28371-c100-7abc-9abc-0123456789ab";
const SUBAGENT: &str = "1f8fad5b-d9cb-469f-a165-70867728950e";
/// A subagent that `SUBAGENT` started itself.
const NESTED: &str = "3f8fad5b-d9cb-469f-a165-70867728950e";
const DAY: i64 = 24 * 60 * 60;
/// 2026-12-01T12:00:00Z in Unix milliseconds, from which the log's times are given. Interface 101
/// opened a thread after 2 seconds, 102 after 22 and 40, and 103 and 104 in the same moment after
/// 60. All but 104 showed an answer since, 103 after 70.
const NOTED: u64 = 1_796_126_400_000;

/// A home folder under the system temporary directory, removed on drop. The run whose files it
/// holds starts an hour from now, so every folder made here was last changed before the run.
struct Home {
    path: PathBuf,
    started: u64,
}

impl Home {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
        Self {
            path: std::env::temp_dir().join(format!(
                "orchbee-codex-threads-{:032x}",
                u128::from_le_bytes(nonce)
            )),
            started: u64::try_from(now.as_millis()).unwrap() + 3_600_000,
        }
    }

    /// Dates `file` the given seconds after the run started.
    fn date(&self, file: &File, after: i64) {
        let time = Duration::from_millis(self.started.strict_add_signed(after * 1_000));
        file.set_modified(UNIX_EPOCH + time).unwrap();
    }

    /// Files the record named for `thread`, made on `day` and last written `after` the start, with
    /// `line` as its leading line.
    fn record(&self, day: &str, thread: &str, line: &str, after: i64) -> PathBuf {
        let sessions = self.path.join(".codex").join("sessions");
        let folder = day.split('-').fold(sessions, |path, part| path.join(part));
        fs::create_dir_all(&folder).unwrap();
        let record = folder.join(format!("rollout-{day}T10-00-00-{thread}.jsonl"));
        fs::write(&record, line).unwrap();
        self.date(&File::options().write(true).open(&record).unwrap(), after);
        record
    }

    fn lock(&self, thread: &str) -> PathBuf {
        let locks = self.path.join(".codex").join("thread-writer-locks");
        fs::create_dir_all(&locks).unwrap();
        locks.join(format!("{thread}.lock"))
    }

    /// Opens `thread` the given seconds after the start: makes its lock and holds it.
    fn open(&self, thread: &str, after: i64) -> File {
        let path = self.lock(thread);
        self.date(&File::create(&path).unwrap(), after);
        let lock = File::options().write(true).open(path).unwrap();
        lock.lock().unwrap();
        lock
    }

    /// Closes `thread`, whose lock is `held`.
    fn close(&self, thread: &str, held: File) {
        drop(held);
        fs::remove_file(self.lock(thread)).unwrap();
    }

    /// The run, in `/work`, with `processes` as its own.
    fn run<'a>(&self, processes: &'a [RunAnchor]) -> Run<'a> {
        Run {
            anchor: RunAnchor {
                pid: 1,
                created: (self.started + 11_644_473_600_000) * 10_000,
            },
            processes,
            directory: Some("/work"),
            named: None,
            shared_directory: false,
        }
    }
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

/// The leading line Codex writes for the thread `id` in `/work` of `source`, which the user thread
/// `session` is at the top of.
fn line(id: &str, source: &str, session: &str) -> String {
    format!(
        r#"{{"type":"session_meta","payload":{{"id":"{id}","session_id":"{session}","cwd":"/work","thread_source":"{source}"}}}}"#
    ) + "\n"
}

/// The regression: a thread resumed on a later day goes on in the folder of the day it started.
#[test]
fn a_run_writes_the_thread_it_opened_last_also_one_of_an_older_day() {
    let home = Home::new();
    let mine = line(MINE, "user", MINE);
    let record = home.record("2026-11-30", MINE, &mine, -DAY);
    let mut headers = Headers::default();
    let mut shown = |run: &Run<'_>| current(&home.path, run, &mut headers).map(|(_, path)| path);
    let resumable = || stored_sessions(&home.path, "/work", home.started, None);

    let run = home.run(&[]);
    assert_eq!(shown(&run), Err(Unnamed::NotStarted));
    assert!(resumable().is_empty());
    // Resumed in the run, which shows it before anything new is written.
    let lock = home.open(MINE, 10);
    assert_eq!(shown(&run), Ok(record.clone()));
    assert_eq!(resumable(), [MINE]);
    home.date(&File::options().write(true).open(&record).unwrap(), 20);
    // A new thread in its place has no record before its first message.
    let next_lock = home.open(NEXT, 30);
    home.close(MINE, lock);
    assert_eq!(shown(&run), Err(Unnamed::NotStarted));
    let next = home.record("2026-12-17", NEXT, &line(NEXT, "user", NEXT), 40);
    assert_eq!(shown(&run), Ok(next));
    assert_eq!(resumable(), [NEXT]);
    // Back in the first, taken back to an earlier message.
    home.close(NEXT, next_lock);
    let _lock = home.open(MINE, 50);
    let taken_back = home.record("2026-12-18", TAKEN_BACK, &mine, 60);
    assert_eq!(shown(&run), Ok(taken_back));
    assert_eq!(resumable(), [MINE, MINE]);
}

/// Codex's own server closes a thread, and may write it, up to a minute after the last run left it.
#[test]
fn a_thread_that_closes_behind_a_run_that_left_is_not_the_one_of_a_run_beside_it() {
    let home = Home::new();
    // Of a run that started an hour ago, before every folder made here.
    let now = home.started - 3_600_000;
    let stored = |left: u64| {
        let left = now - left * 1_000;
        stored_sessions(&home.path, "/work", now - 3_600_000, Some(left))
    };
    home.record("2026-11-30", MINE, &line(MINE, "user", MINE), -3_900);
    home.record("2026-12-17", NEXT, &line(NEXT, "user", NEXT), -3_660);
    assert_eq!(stored(330), [NEXT]);
    // Open all the while, it is another run's as long as one that left may have shown it.
    let _lock = home.open(MINE, -4_200);
    assert!(stored(10).is_empty());
    assert_eq!(stored(120), [MINE]);
}

#[test]
fn a_thread_is_the_runs_by_its_command_line_or_its_own_lock_where_the_directory_does_not_tell() {
    let home = Home::new();
    let record = home.record("2026-11-30", MINE, &line(MINE, "user", MINE), -DAY);
    let mut headers = Headers::default();
    let mut shown = |run: &Run<'_>| current(&home.path, run, &mut headers).map(|(_, path)| path);

    // An older Codex makes no locks; the command line names the thread all the same.
    let mut run = home.run(&[]);
    run.named = Some(MINE);
    run.directory = Some("/elsewhere");
    assert_eq!(shown(&run), Ok(record.clone()));
    // Where another run has the same directory, only a thread some run shows counts.
    run.shared_directory = true;
    assert_eq!(shown(&run), Err(Unnamed::SharedDirectory));
    let _lock = home.open(MINE, 10);
    assert_eq!(shown(&run), Ok(record.clone()));
    // Without a name only the run that holds the lock itself is told from the other.
    run.named = None;
    assert_eq!(shown(&run), Err(Unnamed::SharedDirectory));
    // A run's processes come from a Terminal Host sample, whose start time only Windows reads
    // from a live process as is; macOS and Linux derive it, so there this process cannot stand
    // in for a sampled one.
    #[cfg(windows)]
    {
        let (pid, created) = orchbee_local_runtime::live_process(std::process::id()).unwrap();
        let own = [RunAnchor { pid, created }];
        run.processes = &own;
        assert_eq!(shown(&run), Ok(record));
        let (held, _) = super::shown(&home.path, &probe(own[0], None), None);
        assert_eq!(held, Shown::Thread(MINE.to_owned()));
    }
}

/// The run of `process` in a folder that others share, started with `named` on its command line.
fn probe(process: RunAnchor, named: Option<&str>) -> RunProbe {
    RunProbe {
        agent: Agent::Codex,
        anchor: process,
        processes: vec![process],
        parent: None,
        directory: Some("/work".into()),
        named: named.map(str::to_owned),
        returns: None,
        found: None,
        shared_directory: true,
        others: Vec::new(),
    }
}

/// Codex's background server holds the locks of every interface's threads, so only what each
/// interface notes tells apart those of one folder. The regression: the first one started that
/// server, and was taken to be in whichever thread any of them wrote last.
#[test]
fn each_interface_in_one_folder_is_in_the_thread_it_noted_opening() {
    let mut home = Home::new();
    home.started = NOTED;
    let folder = home.path.join(".codex");
    // This process stands in for the server, which Windows alone can tell by its start time.
    let server = orchbee_local_runtime::live_process(std::process::id());
    let server = server.map(|(pid, created)| RunAnchor { pid, created });
    let state = folder.join("app-server-daemon");
    fs::create_dir_all(&state).unwrap();
    let note = format!(r#"{{"pid":{},"processStartTime":"1"}}"#, std::process::id());
    fs::write(state.join("daemon.pid"), note).unwrap();
    fs::write(
        folder.join("logs_2.sqlite"),
        include_bytes!("tests/logs.sqlite"),
    )
    .unwrap();
    // A thread's ID begins with when it was started.
    let started = |after: u64, last: char| {
        let at = format!("{:012x}", NOTED + after * 1_000);
        format!("{}-{}-7abc-9abc-01234567890{last}", &at[..8], &at[8..])
    };
    let [first, second, renewed, left, right] = [
        started(2, 'a'),
        started(22, 'b'),
        started(40, 'c'),
        started(60, 'd'),
        started(60, 'e'),
    ];
    let write = |id: &str, after: i64, more: &str| {
        home.record("2026-12-01", id, &(line(id, "user", id) + more), after)
    };
    let interface = |pid: u32, after: u64, named: Option<&str>| {
        let created = (NOTED + after * 1_000 + 11_644_473_600_000) * 10_000;
        let mut probe = probe(RunAnchor { pid, created }, named);
        probe.processes.extend(server.filter(|_| pid == 101));
        shown(&home.path, &probe, None).0
    };
    let thread = |id: &str| Shown::Thread(id.to_owned());

    let _first = home.open(&first, 2);
    let held = home.open(&second, 22);
    assert_eq!(interface(101, 0, None), Shown::Empty);
    write(&first, 12, "");
    write(&second, 30, "");
    assert_eq!(interface(101, 0, None), thread(&first));
    assert_eq!(interface(102, 20, None), thread(&second));
    // It goes on in a new thread, which has no record before its first message.
    let _renewed = home.open(&renewed, 40);
    home.close(&second, held);
    assert_eq!(interface(102, 20, None), thread(&second));
    write(&renewed, 50, "");
    assert_eq!(interface(102, 20, None), thread(&renewed));

    // Two that opened theirs at once are told apart by their command lines or by an answer.
    let _left = home.open(&left, 60);
    let _right = home.open(&right, 60);
    write(&left, 65, "");
    write(&right, 65, "");
    assert_eq!(interface(103, 58, None), Shown::Unknown);
    assert_eq!(interface(103, 58, Some(&left)), thread(&left));
    write(
        &left,
        70,
        concat!(
            r#"{"timestamp":"2026-12-01T12:01:10.000Z","type":"response_item","#,
            r#""payload":{"type":"message","role":"assistant"}}"#,
            "\n"
        ),
    );
    assert_eq!(interface(103, 58, None), thread(&left));
    assert_eq!(interface(104, 58, None), thread(&right));
    // A process that got the ID of one that ended noted none of it.
    assert_eq!(interface(101, 300, None), Shown::Unknown);
}

/// Since Codex 0.180 each interface has a log of its own open. This process stands in for one, as
/// its start time is read as is on Windows alone.
#[cfg(windows)]
#[test]
fn an_interface_is_in_the_thread_whose_answer_it_noted_in_the_log_it_has_open() {
    use std::io::Write;

    let home = Home::new();
    let logs = home.path.join(".codex").join("log").join("tui");
    fs::create_dir_all(&logs).unwrap();
    for (thread, answered) in [(MINE, "10.300"), (NEXT, "20.000")] {
        let answer = format!(
            r#"{{"timestamp":"2026-12-01T12:01:{answered}Z","type":"response_item","payload":{{"type":"message","role":"assistant"}}}}"#
        );
        let lines = line(thread, "user", thread) + &answer + "\n";
        home.record("2026-12-01", thread, &lines, 0);
    }
    let (pid, created) = orchbee_local_runtime::live_process(std::process::id()).unwrap();
    let held = || shown(&home.path, &probe(RunAnchor { pid, created }, None), None).0;
    let note = |second: &str| {
        format!(
            "2026-12-01T12:01:{second}729Z DEBUG ConsolidateAgentMessage: replacing cells [3..4]\n"
        )
    };

    // One that ended left this.
    fs::write(logs.join(format!("{SUBAGENT}.1.log")), note("20.001")).unwrap();
    assert_eq!(held(), Shown::Unknown);
    let mut log = File::create_new(logs.join(format!("{NESTED}.1.log"))).unwrap();
    // The words of an answer stand in the log too, and the first answer is of no record.
    let words = "2026-12-01T12:01:20.001Z TRACE push_delta: \"DEBUG ConsolidateAgentMessage: \"\n";
    log.write_all(
        [&note("05.000"), &note("10.301"), words]
            .concat()
            .as_bytes(),
    )
    .unwrap();
    let answered = |after| Shown::Answered(MINE.to_owned(), NOTED + after);
    assert_eq!(held(), answered(70_301));
    // It goes on in another log once that one is full, where it noted none yet.
    drop(log);
    let _log = File::create_new(logs.join(format!("{NESTED}.2.log"))).unwrap();
    assert_eq!(held(), answered(70_301));
}

#[test]
fn a_subagent_record_goes_only_with_the_conversation_its_own_line_names() {
    let home = Home::new();
    home.record("2026-11-30", MINE, &line(MINE, "user", MINE), 0);
    let mut headers = Headers::default();
    let mut ask = |id: &str| subagent(&home.path, MINE, id, &mut headers);
    let started = line(SUBAGENT, "subagent", MINE);
    let record = home.record("2026-11-30", SUBAGENT, &started, 0);
    assert_eq!(ask(SUBAGENT), Some(record));
    // A subagent of a subagent, started a month later, still names the conversation at the top.
    // Its line may not be written yet when it is first asked for.
    home.record("2027-01-02", NESTED, "", 0);
    assert_eq!(ask(NESTED), None);
    let nested = line(NESTED, "subagent", MINE);
    let record = home.record("2027-01-02", NESTED, &nested, 0);
    assert_eq!(ask(NESTED), Some(record));
    // Another conversation's subagent, a person's own thread and part of a name are none.
    home.record("2026-11-30", NEXT, &line(NEXT, "subagent", NEXT), 0);
    for other in [NEXT, MINE, "0123456789ab", "../2026"] {
        assert_eq!(ask(other), None, "{other}");
    }
}
