//! A Claude Code conversation's title, from its transcript: the last title a person gave it with
//! `/rename`, else the last one Claude Code made for it, else the last summary of it, else the
//! first message the person wrote, else the last prompt it noted. A command the person ran names
//! nothing, with or without arguments: Claude Code marks it as a command, and its last prompt
//! repeats a command by the name it marked; a bare slash command names nothing either. A folder's
//! earlier conversations are the transcripts Claude Code keeps for it in each of its directories,
//! each read only at its start and end, as Claude Code's own list reads them.

use super::lines::{self, Line, Lines};
use super::{Earlier, LIST_HEAD_BYTES, LIST_TAIL_BYTES, MAXIMUM_LIST_READS, bare_command};
use crate::{
    claude,
    files::{listed, modified, same_directory},
    run::identity,
    times::rfc3339_milliseconds,
};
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

/// The mark Claude Code puts around the name of a command the person ran.
const COMMAND_MARK: &[u8] = b"<command-name>";
/// The most command names one transcript's reading keeps.
const MAXIMUM_COMMANDS: usize = 64;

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
    /// The names of the commands Claude Code marked as the person's.
    commands: Vec<String>,
}

impl Titles {
    /// Takes the transcript line `line`, whose fields `head` read; a person's message there names
    /// the conversation only while `prompts` says it can be their first.
    fn take(&mut self, line: &[u8], head: &Head, prompts: bool) {
        match head.kind.as_deref() {
            Some("user") if head.meta != Some(true) => {
                let first = prompts && self.prompt.is_none();
                // Past the first message only a command's name is read, from a line that marks one.
                if !first && !holds(line, COMMAND_MARK) {
                    return;
                }
                let Some(text) = serde_json::from_slice::<User>(line)
                    .ok()
                    .and_then(|user| user.message?.content)
                    .map(|content| plain_text(&content))
                else {
                    return;
                };
                match command(&text) {
                    Some(name) => {
                        if self.commands.len() < MAXIMUM_COMMANDS && !self.commands.contains(&name)
                        {
                            self.commands.push(name);
                        }
                    }
                    None if first => self.prompt = person_prompt(&text),
                    None => {}
                }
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
        let last_prompt = (self.last_prompt.as_ref()).filter(|text| !self.ran(text));
        given.or_else(|| {
            [self.prompt.as_ref(), last_prompt]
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

    /// Whether `prompt`, a last prompt Claude Code noted, is a command the person ran: a bare one,
    /// or one Claude Code marked, with its arguments after its name.
    fn ran(&self, prompt: &str) -> bool {
        let prompt = prompt.trim();
        bare_command(prompt)
            || self.commands.iter().any(|name| {
                prompt
                    .strip_prefix(name.as_str())
                    .is_some_and(|rest| rest.is_empty() || rest.starts_with(char::is_whitespace))
            })
    }
}

/// What the transcript read so far says.
#[derive(Debug, Default)]
pub(super) struct ClaudeCode {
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

/// The name of the command a user line's text `text` marks as one the person ran, such as
/// `/model`; Claude Code starts such a text with its tags.
fn command(text: &str) -> Option<String> {
    if !text.trim_start().starts_with('<') {
        return None;
    }
    tagged(text, "command-name").filter(|name| !name.is_empty())
}

/// The first line of the message a person wrote in a user line's text `text`: nothing for a bare
/// slash command, or for what Claude Code adds itself, which starts with a tag, an interruption
/// note or a caveat.
fn person_prompt(text: &str) -> Option<String> {
    let added = text.starts_with('<')
        || text.starts_with("[Request interrupted")
        || text.starts_with("Caveat:");
    let line = text.split('\n').next().unwrap_or_default().trim();
    (!added && !line.is_empty() && !bare_command(text)).then(|| line.to_owned())
}

/// Whether `bytes` hold `part`.
fn holds(bytes: &[u8], part: &[u8]) -> bool {
    bytes.windows(part.len()).any(|window| window == part)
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
