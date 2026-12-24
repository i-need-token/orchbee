//! A fork of a fork goes on from both conversations before it, each as it stood at the fork, by
//! what databases SQLite 3 wrote say: `samples` holds agy's table in one a checkpoint finished,
//! and in one whose last rows, the fork's own and one for going back in it, stand only in the
//! write-ahead log. Both keep the bytes of rows that were deleted and name the first conversation.
//! A third one is of a conversation that began as its person went back to the first message of the
//! first, and in which they then went back to its second step; its log takes the step after that.
use super::{AgentConversationEnd, Earlier, Forks, start};
use std::{
    fs::{self, File},
    path::PathBuf,
    time::{Duration, UNIX_EPOCH},
};

const FIRST: &str = "0a1b2c3d-1111-4aaa-8bbb-000000000001";
const MIDDLE: &str = "0a1b2c3d-2222-4aaa-8bbb-000000000002";
const FORK: &str = "0a1b2c3d-3333-4aaa-8bbb-000000000003";
const ANEW: &str = "0a1b2c3d-4444-4aaa-8bbb-000000000004";
/// 2026-12-22T12:00:00Z in seconds.
const NOON: u64 = 1_797_940_800;

/// agy's folder under the system temporary directory, removed on drop.
struct Root(PathBuf);

impl Root {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let root =
            std::env::temp_dir().join(format!("orchbee-forks-{:032x}", u128::from_le_bytes(nonce)));
        for folder in ["conversations", "presence"] {
            fs::create_dir_all(root.join(folder)).unwrap();
        }
        Self(root)
    }

    fn database(&self, name: &str, bytes: &[u8]) {
        fs::write(self.0.join("conversations").join(name), bytes).unwrap();
    }

    /// Writes the lock file agy made as it made the conversation `id`, `second` seconds after noon.
    fn made(&self, id: &str, second: u64) {
        let lock = File::create(self.0.join("presence").join(format!("{id}.lock"))).unwrap();
        lock.set_modified(UNIX_EPOCH + Duration::from_millis((NOON + second) * 1000 + 400))
            .unwrap();
    }

    fn folder(&self, id: &str) -> PathBuf {
        self.0.join("brain").join(id)
    }

    /// Writes a transcript whose steps, from `first` on, came at `seconds` after noon, and returns
    /// where it lies and how many bytes its first `before` lines take.
    fn transcript(&self, id: &str, first: usize, seconds: &[u64], before: usize) -> (PathBuf, u64) {
        let logs = self.folder(id).join(".system_generated").join("logs");
        fs::create_dir_all(&logs).unwrap();
        let lines: Vec<String> = seconds
            .iter()
            .enumerate()
            .map(|(index, second)| {
                let step = first + index;
                format!(
                    "{{\"step_index\":{step},\"created_at\":\"2026-12-22T12:00:{second:02}Z\"}}\n"
                )
            })
            .collect();
        let record = logs.join("transcript_full.jsonl");
        fs::write(&record, lines.concat()).unwrap();
        (record, lines[..before].concat().len() as u64)
    }
}

impl Drop for Root {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn a_fork_of_a_fork_goes_on_from_both_conversations_as_they_stood() {
    let root = Root::new();
    root.database(
        &format!("{MIDDLE}.db"),
        include_bytes!("tests/samples/middle.db"),
    );
    root.database(
        &format!("{FORK}.db"),
        include_bytes!("tests/samples/fork.db"),
    );
    root.database(
        &format!("{FORK}.db-wal"),
        include_bytes!("tests/samples/fork.db-wal"),
    );
    root.made(FIRST, 0);
    root.made(MIDDLE, 10);
    root.made(FORK, 20);
    // Both conversations before it went on after they were forked, and the person had gone back past
    // the last two steps of the first one when they forked that.
    let first = root.transcript(FIRST, 0, &[1, 2, 3, 8, 9, 10, 25], 4);
    let middle = root.transcript(MIDDLE, 4, &[12, 20, 21], 2);
    let part = |id: &str, (record, bytes): &(PathBuf, u64)| Earlier {
        conversation: id.to_owned(),
        record: record.clone(),
        folder: root.folder(id),
        bytes: *bytes,
    };
    let before = [part(FIRST, &first), part(MIDDLE, &middle)];
    let mut forks = Forks::default();
    assert_eq!(forks.before(&root.0, FORK, None), before);
    // Its own transcript starts at the step after them, and changes nothing before it.
    let (own, _) = root.transcript(FORK, 6, &[30, 31], 2);
    assert_eq!(Forks::default().before(&root.0, FORK, Some(&own)), before);
    assert_eq!(start(&root.0, FORK), Some(first.0.clone()));
    // Another conversation is not what was found before, and one that starts itself has none.
    assert_eq!(forks.before(&root.0, MIDDLE, Some(&middle.0)), before[..1]);
    assert_eq!(forks.before(&root.0, FIRST, Some(&first.0)), []);
    // One whose origin is gone goes on from what is left.
    fs::remove_dir_all(root.folder(FIRST)).unwrap();
    assert_eq!(forks.before(&root.0, FORK, None), before[1..]);
}

#[test]
fn a_conversation_ends_where_its_person_went_back_to_until_its_next_step() {
    let root = Root::new();
    root.database(
        &format!("{ANEW}.db"),
        include_bytes!("tests/samples/anew.db"),
    );
    root.made(FIRST, 0);
    root.made(ANEW, 10);
    root.transcript(FIRST, 0, &[1, 2, 3], 3);
    // Its transcript still holds the two steps that are gone.
    let (record, bytes) = root.transcript(ANEW, 1, &[11, 12, 13, 14], 4);
    let mut forks = Forks::default();
    assert_eq!(
        forks.end(&root.0, ANEW, Some(&record)),
        Some(AgentConversationEnd { step: 2, bytes })
    );
    // It kept nothing of the first conversation.
    assert_eq!(forks.before(&root.0, ANEW, Some(&record)), []);
    assert_eq!(start(&root.0, ANEW), Some(record.clone()));
    root.database(
        &format!("{ANEW}.db-wal"),
        include_bytes!("tests/samples/anew.db-wal"),
    );
    assert_eq!(forks.end(&root.0, ANEW, Some(&record)), None);
}
