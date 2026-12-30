//! Antigravity's answers, from the transcripts of its conversations in `brain/` of its folder: a
//! step of the model holds the counts of the answer it came from, once. So does the step at which a
//! long conversation was compacted, for the request that read all of it and wrote the summary. That
//! step does not name the model, but read from the cache of the one before it. The folder a
//! conversation belongs to, its title and the conversation that started it stand in a database
//! beside `brain/`.

use super::{Answer, Found, Layout, Reading, Record, Tokens, Watch, key, lines};
use crate::{sqlite::Database, times::rfc3339_milliseconds};
use serde::Deserialize;
use std::{collections::HashMap, io, path::Path};

const STEP: &str = "PLANNER_RESPONSE";
const COMPACTION: &str = "CHECKPOINT";
const CONVERSATIONS: &str = "conversation_summaries";
/// How many conversations may have started each other.
const MAXIMUM_PARENTS: usize = 8;

#[derive(Deserialize)]
struct Step {
    #[serde(rename = "type")]
    kind: String,
    created_at: String,
    step_index: u64,
    model: Option<String>,
    input_tokens: u64,
    #[serde(default)]
    cache_read_tokens: u64,
    #[serde(default)]
    output_tokens: u64,
}

/// What Antigravity notes of a conversation.
#[derive(Clone, Debug, Default)]
struct Noted {
    title: Option<String>,
    directory: Option<String>,
    parent: Option<String>,
}

/// A conversation's folder holds much beside its transcript: what it made, pictures and logs.
pub(super) fn layout() -> Layout {
    let home = std::env::home_dir();
    let folder = home.map(|home| home.join(".gemini").join("antigravity-cli").join("brain"));
    Layout {
        places: folder.into_iter().collect(),
        enters: |depth, name| match depth {
            0 => true,
            1 => name == ".system_generated",
            _ => depth == 2 && name == "logs",
        },
        holds: |name| name == "transcript.jsonl",
    }
}

pub(super) fn read(
    record: &Record,
    reading: &mut Reading,
    watch: &Watch,
    mut found: impl FnMut(Found<'_>),
) -> io::Result<()> {
    if reading.directory.is_none()
        && let [conversation, ..] = lines::below(&record.path, "brain").as_slice()
    {
        let noted = noted(&record.home);
        let own = noted.get(*conversation).cloned().unwrap_or_default();
        let mut root = (*conversation).to_owned();
        for _ in 0..MAXIMUM_PARENTS {
            let Some(parent) = noted.get(&root).and_then(|noted| noted.parent.clone()) else {
                break;
            };
            root = parent;
        }
        reading.subagent = root != *conversation;
        reading.conversation = Some(root);
        reading.directory = own.directory;
    }
    lines::read(&record.path, &mut reading.place, watch, |line| {
        let Some(step) = lines::parsed::<Step>(line, &[r#""input_tokens""#]) else {
            return;
        };
        let tokens = Tokens {
            input: step.input_tokens,
            cache_read: step.cache_read_tokens,
            output: step.output_tokens,
            ..Tokens::default()
        };
        let Some(at) = rfc3339_milliseconds(&step.created_at) else {
            return;
        };
        if ![STEP, COMPACTION].contains(&step.kind.as_str()) || tokens.total() == 0 {
            return;
        }
        if step.model.is_some() {
            reading.model = step.model;
        }
        // A conversation that branched off another begins with that one's steps.
        let numbers = [
            step.step_index,
            tokens.input,
            tokens.cache_read,
            tokens.output,
        ];
        let numbers = numbers.map(|number| number.to_string()).join(" ");
        found(Found::Answer(Answer {
            key: key(&["antigravity", &step.created_at, &numbers]),
            tokens,
            ..Answer::of(at, reading.model.as_deref())
        }));
    })
}

/// The titles of the conversations `ids`.
pub(super) fn titles(home: &Path, ids: &[&str]) -> Vec<Option<String>> {
    let noted = noted(home);
    let title = |id: &&str| noted.get(*id)?.title.clone();
    ids.iter().map(title).collect()
}

/// What Antigravity notes of its conversations; nothing while it writes there.
fn noted(home: &Path) -> HashMap<String, Noted> {
    let read = || -> io::Result<HashMap<String, Noted>> {
        let database = Database::open(&home.join("conversation_summaries.db"))?;
        let mut noted = HashMap::new();
        let Some(table) = database.table(CONVERSATIONS)? else {
            return Ok(noted);
        };
        database.rows(&table, i64::MIN, |row| {
            let text = |column| row.text(column).filter(|text| !text.is_empty());
            let folders = text("workspace_uris")
                .and_then(|folders| serde_json::from_str::<Vec<String>>(folders).ok());
            if let Some(id) = text("conversation_id") {
                let own = Noted {
                    title: text("title").map(str::to_owned),
                    directory: folders.and_then(|folders| folder(folders.first()?)),
                    parent: text("parent_conversation_id").map(str::to_owned),
                };
                noted.insert(id.to_owned(), own);
            }
            true
        })?;
        Ok(if database.unchanged() {
            noted
        } else {
            HashMap::new()
        })
    };
    read().unwrap_or_default()
}

/// The folder a `file:` address names.
fn folder(address: &str) -> Option<String> {
    let mut rest = address.strip_prefix("file://")?.as_bytes();
    let mut path = Vec::with_capacity(rest.len());
    while let Some((byte, after)) = rest.split_first() {
        rest = after;
        let escaped = after
            .get(..2)
            .filter(|_| *byte == b'%')
            .and_then(|digits| u8::from_str_radix(std::str::from_utf8(digits).ok()?, 16).ok());
        if escaped.is_some() {
            rest = &after[2..];
        }
        path.push(escaped.unwrap_or(*byte));
    }
    let path = String::from_utf8(path).ok()?;
    // `/c:/code` is the folder `C:\code` of a Windows machine.
    match path.as_bytes() {
        [b'/', drive, b':', ..] if drive.is_ascii_alphabetic() => {
            let drive = char::from(drive.to_ascii_uppercase());
            Some(format!("{drive}{}", path[2..].replace('/', "\\")))
        }
        _ => Some(path),
    }
}
