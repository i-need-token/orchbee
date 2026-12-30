//! A Codex run's thread is the one it opened or wrote last, wherever its record lies, and a
//! subagent's record goes only with the conversation its own line names.
#[cfg(windows)]
use super::held_session;
use super::{Headers, current, stored_sessions, subagent};
use crate::{Run, RunAnchor, Unnamed};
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

/// Codex closes the thread of a run that left a minute later. Until then its lock looks like that of
/// the run that stays, whose own thread stands however long ago it was written.
#[test]
fn a_thread_a_run_left_behind_is_not_that_of_the_run_that_stays() {
    // Both runs started 400 seconds ago, so the times that follow lie in the past.
    let mut home = Home::new();
    home.started -= 4_000_000;
    let resumable = |left: i64| {
        let left = home.started.strict_add_signed(left * 1_000);
        stored_sessions(&home.path, "/work", home.started, Some(left))
    };
    home.record("2026-11-30", MINE, &line(MINE, "user", MINE), 20);
    // An older Codex makes no locks, and nothing goes on once its run left.
    assert_eq!(resumable(10), [MINE]);
    assert!(resumable(30).is_empty());
    // The one that stays has no conversation yet, or shows none open any more.
    let mine = home.open(MINE, 10);
    assert!(resumable(390).is_empty(), "either may show it");
    home.close(MINE, mine);
    assert!(resumable(10).is_empty(), "closed since");
    // Its own stands beyond that minute, and counts at once where it was opened after the other left.
    home.record("2026-12-17", NEXT, &line(NEXT, "user", NEXT), 25);
    let next = home.open(NEXT, 22);
    assert_eq!(resumable(30), [NEXT]);
    assert!(resumable(390).is_empty(), "either may show it");
    home.close(NEXT, next);
    let _next = home.open(NEXT, 395);
    assert_eq!(resumable(390), [NEXT]);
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
        assert_eq!(held_session(&home.path, &own).as_deref(), Some(MINE));
    }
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
