//! OpenCode's answers, from the database it keeps all its sessions in: a message of the Agent holds
//! the counts of the answer it came from once that is whole. A session that branched off another
//! has copies of that one's messages under new ids, told by times before its own.

use super::{
    Answer, Conversation, Found, Reading, Record, Tokens, UsageAgent, Watch, key, millionths,
};
use crate::{
    files::modified,
    sqlite::{Database, Row, Table},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    io,
    path::{Path, PathBuf},
};

/// The provider through which OpenCode has the person's own Claude Code answer, which records the
/// answer itself.
const OTHER_AGENT: &str = "claude-agent";
/// How long a message without counts is looked at again: after that its answer was broken off.
const OPEN_MILLISECONDS: u64 = 86_400_000;
const MAXIMUM_OPEN: usize = 256;
const MAXIMUM_PARENTS: usize = 8;
/// How often a read that a write of OpenCode ran into is tried again at once.
const TRIES: usize = 3;

/// How far the table of messages is read.
#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub(super) struct Rows {
    /// The number of the last row and a key for its id: SQLite gives the numbers of deleted rows
    /// at the end of a table again.
    last: i64,
    id: u64,
    /// The rows before it whose answer was not whole yet.
    open: Vec<i64>,
}

struct Session {
    parent: Option<String>,
    directory: Option<String>,
    /// When a session began that branched off another.
    branched: Option<i64>,
}

#[derive(Deserialize)]
struct Message {
    model: Option<Model>,
    tokens: Option<Counts>,
    cost: Option<f64>,
}

#[derive(Deserialize)]
struct Model {
    id: String,
    #[serde(rename = "providerID")]
    provider: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Counts {
    input: u64,
    output: u64,
    reasoning: u64,
    cache: Cache,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Cache {
    read: u64,
    write: u64,
}

/// One answer and the session it is in.
struct Counted {
    session: String,
    key: u64,
    at: u64,
    model: String,
    tokens: Tokens,
    cost: Option<u64>,
}

/// The databases of OpenCode's releases. What was written last may lie in the log beside one, so
/// both say how large it is and when it changed.
pub(super) fn records() -> Vec<Record> {
    let record = |path: PathBuf| {
        let path = path.canonicalize().ok()?;
        let mut log = path.clone().into_os_string();
        log.push("-wal");
        let own = std::fs::metadata(&path).ok()?;
        let log = std::fs::metadata(log).ok();
        let log_size = log.as_ref().map_or(0, std::fs::Metadata::len);
        let logged = log.as_ref().and_then(modified);
        Some(Record {
            agent: UsageAgent::OpenCode,
            home: path.parent()?.to_owned(),
            shared: false,
            size: own.len().saturating_add(log_size),
            modified: modified(&own).max(logged).unwrap_or(0),
            path,
        })
    };
    databases().into_iter().filter_map(record).collect()
}

fn databases() -> Vec<PathBuf> {
    let configured = |name| std::env::var_os(name).filter(|value| !value.is_empty());
    let home = std::env::home_dir().map(|home| home.join(".local").join("share"));
    let folder = configured("XDG_DATA_HOME").map(PathBuf::from).or(home);
    let folder = folder.map(|folder| folder.join("opencode"));
    let listed = folder.and_then(|folder| std::fs::read_dir(folder).ok());
    let named = listed.into_iter().flatten().flatten().filter_map(|entry| {
        let name = entry.file_name();
        let name = name.to_str()?;
        (name.starts_with("opencode") && name.ends_with(".db")).then(|| entry.path())
    });
    let one = configured("OPENCODE_DB").map(PathBuf::from);
    one.filter(|path| path.is_absolute())
        .into_iter()
        .chain(named)
        .collect()
}

pub(super) fn read(
    record: &Record,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    let before = reading.opencode.clone().unwrap_or_default();
    for _ in 0..TRIES {
        let database = Database::open(&record.path)?;
        let Some((rows, sessions, answers)) = counted(&database, record, before.clone(), watch)?
        else {
            return Ok(());
        };
        if !database.unchanged() {
            continue;
        }
        let mut within = None;
        for answer in &answers {
            if within != Some(answer.session.as_str()) {
                within = Some(&answer.session);
                found(Found::Conversation(conversation(
                    &answer.session,
                    &sessions,
                )));
            }
            found(Found::Answer(Answer {
                key: answer.key,
                tokens: answer.tokens,
                cost: answer.cost,
                ..Answer::of(answer.at, Some(&answer.model))
            }));
        }
        reading.opencode = Some(rows);
        return Ok(());
    }
    Err(io::ErrorKind::WouldBlock.into())
}

type Read = (Rows, HashMap<String, Session>, Vec<Counted>);

/// The answers in the rows after `rows`; none when the database has no messages a reader knows.
fn counted(
    database: &Database,
    record: &Record,
    mut rows: Rows,
    watch: &Watch,
) -> io::Result<Option<Read>> {
    let Some(messages) = database.table("session_message")? else {
        return Ok(None);
    };
    let mut known = false;
    database.rows(&messages, rows.last, |row| {
        known = row.number == rows.last && row.text("id").is_some_and(|id| key(&[id]) == rows.id);
        false
    })?;
    if !known {
        rows = Rows::default();
    }
    let sessions = sessions(database)?;
    let mut answers = Vec::new();
    for number in std::mem::take(&mut rows.open) {
        database.rows(&messages, number, |row| {
            if row.number == number {
                rows.take(row, record, &sessions, &mut answers);
            }
            false
        })?;
    }
    let from = rows.last.saturating_add(1);
    database.rows(&messages, from, |row| {
        rows.last = row.number;
        rows.id = row.text("id").map_or(0, |id| key(&[id]));
        rows.take(row, record, &sessions, &mut answers);
        !watch.stopped()
    })?;
    Ok(Some((rows, sessions, answers)))
}

impl Rows {
    /// Takes in one message.
    fn take(
        &mut self,
        row: &Row<'_>,
        record: &Record,
        sessions: &HashMap<String, Session>,
        answers: &mut Vec<Counted>,
    ) {
        if !matches!(row.text("type"), Some("assistant" | "compaction")) {
            return;
        }
        let (Some(id), Some(session), Some(data)) =
            (row.text("id"), row.text("session_id"), row.text("data"))
        else {
            return;
        };
        let created = row.integer("time_created").unwrap_or(0);
        let branched = sessions.get(session).and_then(|session| session.branched);
        if branched.is_some_and(|branched| created < branched) {
            return;
        }
        let at = u64::try_from(created).unwrap_or(0);
        let Ok(message) = serde_json::from_str::<Message>(data) else {
            return;
        };
        let Some(counts) = message.tokens else {
            let recent = at.saturating_add(OPEN_MILLISECONDS) > record.modified;
            if recent && self.open.len() < MAXIMUM_OPEN {
                self.open.push(row.number);
            }
            return;
        };
        let tokens = Tokens {
            input: counts.input,
            cache_write: counts.cache.write,
            cache_write_hour: 0,
            cache_read: counts.cache.read,
            output: counts.output.saturating_add(counts.reasoning),
            reasoning: counts.reasoning,
        };
        let Some(model) = message.model else {
            return;
        };
        if tokens.total() > 0 && model.provider.as_deref() != Some(OTHER_AGENT) {
            answers.push(Counted {
                session: session.to_owned(),
                key: key(&["opencode", id]),
                at,
                model: model.id,
                tokens,
                cost: message.cost.and_then(millionths),
            });
        }
    }
}

/// The sessions by their ids.
fn sessions(database: &Database) -> io::Result<HashMap<String, Session>> {
    let mut sessions = HashMap::new();
    let mut take = |row: &Row<'_>| {
        if let Some(id) = row.text("id") {
            let own = Session {
                parent: row.text("parent_id").map(str::to_owned),
                directory: row.text("directory").map(str::to_owned),
                branched: row
                    .text("fork_session_id")
                    .and_then(|_| row.integer("time_created")),
            };
            sessions.insert(id.to_owned(), own);
        }
        true
    };
    if let Some(table) = table(database)? {
        database.rows(&table, i64::MIN, &mut take)?;
    }
    Ok(sessions)
}

fn table(database: &Database) -> io::Result<Option<Table>> {
    database.table("session_v2")
}

/// Whose answers those of the session `id` are: its own, or those of the session that has it work
/// as a sub-agent.
fn conversation(id: &str, sessions: &HashMap<String, Session>) -> Conversation {
    let mut root = id;
    for _ in 0..MAXIMUM_PARENTS {
        match sessions.get(root).and_then(|own| own.parent.as_deref()) {
            Some(parent) => root = parent,
            None => break,
        }
    }
    Conversation {
        id: root.to_owned(),
        directory: sessions.get(id).and_then(|own| own.directory.clone()),
        subagent: root != id,
    }
}

/// The titles of the sessions `ids`.
pub(super) fn titles(path: &Path, ids: &[&str]) -> Vec<Option<String>> {
    let read = || -> io::Result<HashMap<String, String>> {
        let database = Database::open(path)?;
        let mut titles = HashMap::new();
        if let Some(table) = table(&database)? {
            database.rows(&table, i64::MIN, |row| {
                if let (Some(id), Some(title)) = (row.text("id"), row.text("title"))
                    && ids.contains(&id)
                {
                    titles.insert(id.to_owned(), title.to_owned());
                }
                true
            })?;
        }
        Ok(titles)
    };
    let mut titles = read().unwrap_or_default();
    ids.iter().map(|id| titles.remove(*id)).collect()
}
