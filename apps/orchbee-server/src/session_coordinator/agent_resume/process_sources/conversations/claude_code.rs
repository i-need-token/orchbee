//! A Claude Code conversation's title, from its transcript: the last title a person gave it with
//! `/rename`, else the last one Claude Code made for it, else the last summary of it, else the
//! first message the person wrote, else the last prompt it noted. A folder's earlier
//! conversations are the transcripts Claude Code keeps for it in each of its directories, each read
//! only at its start and end, as Claude Code's own list reads them.

use super::super::{claude, listed, modified, rfc3339_milliseconds, same_directory};
use super::lines::{self, Line, Lines};
use super::{Earlier, LIST_HEAD_BYTES, LIST_TAIL_BYTES, MAXIMUM_LIST_READS, identity};
use orchbee_workbench_protocol::{
    MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS, PresentationConversationTitle,
};
use serde::Deserialize;
use serde_json::Value;
use std::{
    collections::HashSet,
    io,
    path::{Path, PathBuf},
};

/// What every transcript line says that a title or a list needs, read without its other fields.
#[derive(Deserialize)]
struct Head {
    #[serde(rename = "type")]
    kind: Option<String>,
    #[serde(rename = "isMeta")]
    meta: Option<bool>,
    #[serde(rename = "isSidechain")]
    sidechain: Option<bool>,
    cwd: Option<String>,
    timestamp: Option<String>,
}

/// A titling line's text, under the name its kind gives it.
#[derive(Deserialize)]
struct Titled {
    #[serde(rename = "customTitle")]
    custom: Option<Value>,
    #[serde(rename = "aiTitle")]
    made: Option<Value>,
    summary: Option<Value>,
    #[serde(rename = "lastPrompt")]
    last_prompt: Option<Value>,
}

#[derive(Deserialize)]
struct User {
    message: Option<Message>,
}

#[derive(Deserialize)]
struct Message {
    content: Option<Value>,
}

/// What the lines read so far say of the title.
#[derive(Debug, Default)]
struct Titles {
    custom: Option<String>,
    made: Option<String>,
    summary: Option<String>,
    prompt: Option<String>,
    last_prompt: Option<String>,
}

impl Titles {
    /// Takes the transcript line `line`, whose fields `head` read; a person's message there names
    /// the conversation only while `prompts` says it can be their first.
    fn take(&mut self, line: &[u8], head: &Head, prompts: bool) {
        match head.kind.as_deref() {
            Some("user") if prompts && self.prompt.is_none() && head.meta != Some(true) => {
                self.prompt = serde_json::from_slice::<User>(line)
                    .ok()
                    .and_then(|user| user.message?.content)
                    .and_then(|content| person_prompt(&content));
            }
            Some(kind @ ("custom-title" | "ai-title" | "summary" | "last-prompt")) => {
                let Ok(titled) = serde_json::from_slice::<Titled>(line) else {
                    return;
                };
                let (slot, value) = match kind {
                    "custom-title" => (&mut self.custom, titled.custom),
                    "ai-title" => (&mut self.made, titled.made),
                    "summary" => (&mut self.summary, titled.summary),
                    _ => (&mut self.last_prompt, titled.last_prompt),
                };
                if let Some(Value::String(text)) = value {
                    *slot = Some(text);
                }
            }
            _ => {}
        }
    }

    fn title(&self) -> Option<PresentationConversationTitle> {
        let given = [&self.custom, &self.made, &self.summary]
            .into_iter()
            .flatten()
            .find_map(|text| PresentationConversationTitle::from_text(text, None));
        given.or_else(|| {
            [&self.prompt, &self.last_prompt]
                .into_iter()
                .flatten()
                .find_map(|text| {
                    PresentationConversationTitle::from_text(
                        text,
                        Some(MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS),
                    )
                })
        })
    }
}

/// What the transcript read so far says.
#[derive(Debug, Default)]
pub(crate) struct ClaudeCode {
    lines: Lines,
    titles: Titles,
}

impl ClaudeCode {
    /// The title once the transcript at `record` is read to its end, which it may not be yet.
    pub(super) fn read(
        &mut self,
        record: &Path,
    ) -> io::Result<Option<Option<PresentationConversationTitle>>> {
        let titles = &mut self.titles;
        let ended = self.lines.read(record, |line| match line {
            Line::Restart => *titles = Titles::default(),
            Line::Whole(line) => {
                if let Ok(head) = serde_json::from_slice::<Head>(line) {
                    titles.take(line, &head, true);
                }
            }
        })?;
        Ok(ended.then(|| self.titles.title()))
    }
}

/// The conversations Claude Code held in `folder`, from the transcripts each of its configuration
/// directories `roots` keeps for it, the most recently written read first; and whether some were
/// left unread.
pub(super) fn earlier(roots: &[PathBuf], folder: &str) -> (Vec<Earlier>, bool) {
    let mut found: Vec<(u64, String, PathBuf)> = Vec::new();
    let mut seen = HashSet::new();
    for root in roots {
        for directory in claude::transcript_folders(&root.join("projects"), folder) {
            for (name, path, metadata) in listed(&directory) {
                let Some(id) = name.strip_suffix(".jsonl").filter(|id| identity(id)) else {
                    continue;
                };
                if metadata.is_file() && seen.insert(id.to_owned()) {
                    found.push((modified(&metadata).unwrap_or(0), id.to_owned(), path));
                }
            }
        }
    }
    found.sort_unstable_by_key(|(written, _, _)| std::cmp::Reverse(*written));
    let more = found.len() > MAXIMUM_LIST_READS;
    let listed = found
        .into_iter()
        .take(MAXIMUM_LIST_READS)
        .filter_map(|(written, id, path)| summary(&path, folder, written, id))
        .collect();
    (listed, more)
}

/// How a list shows the transcript at `path`, written last at `written`: none for a subagent's,
/// one held in another folder, or one that cannot be read.
fn summary(path: &Path, folder: &str, written: u64, id: String) -> Option<Earlier> {
    let (head, tail) = lines::ends(path, LIST_HEAD_BYTES, LIST_TAIL_BYTES).ok()?;
    let mut titles = Titles::default();
    let mut directory: Option<String> = None;
    let mut subagent = None;
    let mut last_active = None;
    let count = head.len();
    for (index, line) in head.iter().chain(&tail).enumerate() {
        let Ok(fields) = serde_json::from_slice::<Head>(line) else {
            continue;
        };
        let at_start = index < count;
        // The folder the conversation started in, which names its transcript's folder.
        if directory.is_none() {
            directory.clone_from(&fields.cwd);
        }
        if let Some(time) = fields.timestamp.as_deref().and_then(rfc3339_milliseconds) {
            last_active = Some(last_active.map_or(time, |last: u64| last.max(time)));
        }
        if matches!(fields.kind.as_deref(), Some("user" | "assistant")) && subagent.is_none() {
            subagent = Some(fields.sidechain == Some(true));
        }
        titles.take(line, &fields, at_start);
    }
    let directory = directory?;
    if subagent == Some(true) || !same_directory(&directory, folder) {
        return None;
    }
    Some(Earlier {
        id,
        title: titles.title(),
        last_active: last_active.unwrap_or(written),
    })
}

/// The text a person wrote in a user line's content: a command as its name and arguments, and
/// nothing for what Claude Code adds itself, which starts with a tag, an interruption note or a
/// caveat.
fn person_prompt(content: &Value) -> Option<String> {
    let text = plain_text(content);
    if let Some(command) = tagged(&text, "command-name") {
        let arguments = tagged(&text, "command-args").unwrap_or_default();
        return Some(format!("{command} {arguments}").trim().to_owned());
    }
    let added = text.starts_with('<')
        || text.starts_with("[Request interrupted")
        || text.starts_with("Caveat:");
    let line = text.split('\n').next().unwrap_or_default().trim();
    (!added && !line.is_empty()).then(|| line.to_owned())
}

/// A content's text: a string as it is, and of blocks the text of each, any other block standing
/// as its type in brackets, one block a line.
fn plain_text(content: &Value) -> String {
    match content {
        Value::String(text) => text.clone(),
        Value::Array(blocks) => blocks
            .iter()
            .map(|block| match (block.get("type"), block.get("text")) {
                (Some(Value::String(kind)), Some(Value::String(text))) if kind == "text" => {
                    text.clone()
                }
                (Some(Value::String(kind)), _) => format!("[{kind}]"),
                _ => String::new(),
            })
            .collect::<Vec<_>>()
            .join("\n"),
        Value::Null => String::new(),
        other => other.to_string(),
    }
}

/// The trimmed text inside the first `<tag>` element of `text`, to its end when it is not closed.
fn tagged(text: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let start = text.find(&open)? + open.len();
    let inside = &text[start..];
    let end = inside.find(&format!("</{tag}>")).unwrap_or(inside.len());
    Some(inside[..end].trim().to_owned())
}
