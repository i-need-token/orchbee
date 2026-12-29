//! An Antigravity conversation's title: the one `annotations/<id>.pbtxt` gives it, which agy makes
//! for a conversation and `/rename` changes, else the first message the person wrote in its
//! transcript that is more than a slash command, without the `/plan` agy records before a request
//! it took in Plan mode; for a conversation forked from another, the first message of the one it
//! starts in, as agy's own list has it. A folder's earlier conversations are those agy's own files place there:
//! the last line of `history.jsonl` that names one, else `cache/last_conversations.json`, which
//! names each folder's latest; one that only agy's database places is left out, as is one agy
//! marks internal, a subagent's, and one with neither a transcript nor a title file, in which the
//! person only ran commands. What was said last in one is at the end of its transcript: the
//! person's last message that is more than a slash command, and the last thing agy finished saying
//! after it.
//!
//! A side question `/btw` asks is a conversation of its own, which agy forks from the one open,
//! marks internal and keeps out of that one's record: the same title file names the latest as
//! `side_question_cascade_ids` until the person closes it, and its transcript holds the person's
//! question and agy's answer, in Markdown, once agy gave it.

use super::lines::{self, Line, Lines};
use super::{Earlier, LIST_HEAD_BYTES, MAXIMUM_LIST_READS, bare_command, tail_text};
use crate::{
    antigravity::forks,
    files::{modified, same_directory},
    run::identity,
    times::rfc3339_milliseconds,
};
use orchbee_workbench_protocol::{
    AgentLookupExchange, MAXIMUM_AGENT_LAST_ANSWER_BYTES, MAXIMUM_AGENT_LAST_MESSAGE_BYTES,
    MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS, PresentationConversationTitle,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{self, Read},
    path::{Path, PathBuf},
    time::SystemTime,
};

/// The most bytes of a title file read.
const MAXIMUM_ANNOTATION_BYTES: u64 = 64 * 1024;
/// The most bytes of the input history and of the conversation index read.
const MAXIMUM_INDEX_BYTES: u64 = 16 * 1024 * 1024;
/// The most bytes of a transcript's start a list reads for the person's first message when its
/// usual start holds none.
const LONG_HEAD_BYTES: u64 = 1024 * 1024;
/// The most bytes of a transcript's end read for what was said last.
const LAST_EXCHANGE_BYTES: u64 = 256 * 1024;
/// The most bytes of a side question's transcript read.
const MAXIMUM_SIDE_TRANSCRIPT_BYTES: u64 = 1024 * 1024;
/// How agy's model tells agy, in the middle of an answer, that a goal is reached or given up.
const GOAL_MARKS: [&str; 2] = ["<!-- GOAL_COMPLETE -->", "<!-- GOAL_CANCELLED -->"];

#[derive(Deserialize)]
struct Step {
    #[serde(rename = "type")]
    kind: Option<String>,
    content: Option<String>,
    status: Option<String>,
}

#[derive(Deserialize)]
struct HistoryLine {
    #[serde(rename = "conversationId")]
    conversation: Option<String>,
    workspace: Option<String>,
}

/// What the conversation's transcript and title file read so far say.
#[derive(Debug, Default)]
pub(super) struct Antigravity {
    lines: Lines,
    /// The first line of the person's first message that is more than a slash command, once read.
    prompt: Option<String>,
    /// The title file as last read: its length and when it changed.
    annotation: Option<(u64, Option<SystemTime>)>,
    title: Option<String>,
}

impl Antigravity {
    /// The title of the conversation `conversation`, whose transcript is `record`, once the
    /// transcript is read to its end or to the person's first message.
    pub(super) fn read(
        &mut self,
        home: &Path,
        conversation: &str,
        record: &Path,
    ) -> io::Result<Option<Option<PresentationConversationTitle>>> {
        self.read_annotation(&annotation(&root(home), conversation));
        let ended = match self.prompt {
            Some(_) => true,
            None => {
                let prompt = &mut self.prompt;
                self.lines.read(record, |line| match line {
                    Line::Restart => *prompt = None,
                    Line::Whole(line) if prompt.is_none() => *prompt = person_prompt(line),
                    Line::Whole(_) => {}
                })?
            }
        };
        let given = self
            .title
            .as_deref()
            .and_then(|title| PresentationConversationTitle::from_text(title, None));
        Ok((ended || given.is_some())
            .then(|| given.or_else(|| first_message(self.prompt.as_deref()))))
    }

    /// Reads the title file again when it changed since the last read. One that is gone names no
    /// title; one that cannot be read leaves what was read before.
    fn read_annotation(&mut self, path: &Path) {
        let metadata = match fs::metadata(path) {
            Ok(metadata) => metadata,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {
                self.annotation = None;
                self.title = None;
                return;
            }
            Err(_) => return,
        };
        let seen = (metadata.len(), metadata.modified().ok());
        if self.annotation == Some(seen) {
            return;
        }
        let Ok(text) = annotation_text(path) else {
            return;
        };
        self.annotation = Some(seen);
        self.title = annotation_title(&text);
    }
}

/// The side question agy last asked beside a conversation, as its own record holds it.
#[derive(Clone, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SideExchange {
    /// The question as the person wrote it, without the command.
    pub question: String,
    /// agy's answer in Markdown, once the record holds it.
    pub answer: Option<String>,
}

/// Reads the side question agy last asked beside one conversation, again only as its files change.
#[derive(Debug, Default)]
pub(crate) struct SideReader {
    /// The title file as last read: its length and when it changed.
    annotation: Option<(u64, Option<SystemTime>)>,
    /// The side question's conversation the title file named.
    side: Option<String>,
    /// The transcript as last read: its path, its length and when it changed.
    transcript: Option<(PathBuf, u64, Option<SystemTime>)>,
    exchange: Option<SideExchange>,
}

impl SideExchange {
    /// Whether the question is the one a screen shows as `shown`, which wraps and indents what the
    /// record holds.
    pub(crate) fn asks(&self, shown: &str) -> bool {
        let compact = |text: &str| -> String { text.split_whitespace().collect() };
        compact(&self.question) == compact(shown)
    }
}

impl SideReader {
    /// The side question last asked beside the conversation `conversation`, in the files of the
    /// home folder `home`; none while those do not hold it, or cannot be read.
    pub(crate) fn read(&mut self, home: &Path, conversation: &str) -> Option<SideExchange> {
        let root = root(home);
        let path = annotation(&root, conversation);
        let metadata = fs::metadata(&path).ok()?;
        let seen = (metadata.len(), metadata.modified().ok());
        if self.annotation != Some(seen) {
            let text = annotation_text(&path).ok()?;
            self.annotation = Some(seen);
            self.side = annotation_side(&text).filter(|side| identity(side));
        }
        let side = self.side.as_deref()?;
        let record = forks::transcript(&root, side)?;
        let metadata = fs::metadata(&record).ok()?;
        let seen = (record, metadata.len(), metadata.modified().ok());
        if self.transcript.as_ref() != Some(&seen) {
            self.exchange = (seen.1 <= MAXIMUM_SIDE_TRANSCRIPT_BYTES)
                .then(|| side_exchange(&fs::read(&seen.0).ok()?))
                .flatten();
            self.transcript = Some(seen);
        }
        self.exchange.clone()
    }
}

/// What a side question's transcript holds: the person's last question, and the answers agy
/// finished after it, joined as paragraphs.
fn side_exchange(bytes: &[u8]) -> Option<SideExchange> {
    let mut question = None;
    let mut answers: Vec<String> = Vec::new();
    for line in bytes.split(|byte| *byte == b'\n') {
        let Ok(step) = serde_json::from_slice::<Step>(line) else {
            continue;
        };
        match step.kind.as_deref() {
            Some("USER_INPUT") => {
                question = Some(message_text(&step.content.unwrap_or_default()));
                answers.clear();
            }
            Some("PLANNER_RESPONSE") if step.status.as_deref() == Some("DONE") => {
                if let Some(content) = step.content.filter(|content| !content.trim().is_empty()) {
                    answers.push(content.trim().to_owned());
                }
            }
            _ => {}
        }
    }
    let question = question.filter(|question| !question.is_empty())?;
    Some(SideExchange {
        question,
        answer: (!answers.is_empty()).then(|| answers.join("\n\n")),
    })
}

/// The conversations agy's own files place in `folder`, as many as a list reads, the most recently
/// active first; and whether some were left unread.
pub(super) fn earlier(home: &Path, folder: &str) -> (Vec<Earlier>, bool) {
    let root = root(home);
    let mut placed: HashMap<String, String> = HashMap::new();
    if let Ok(history) = tail_text(&root.join("history.jsonl"), MAXIMUM_INDEX_BYTES) {
        for line in history.lines() {
            let Ok(HistoryLine {
                conversation: Some(id),
                workspace: Some(workspace),
            }) = serde_json::from_str(line)
            else {
                continue;
            };
            placed.insert(id, workspace);
        }
    }
    let latest = json(&root.join("cache").join("last_conversations.json"));
    for (workspace, id) in latest
        .as_ref()
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
    {
        if let Some(id) = id.as_str() {
            placed
                .entry(id.to_owned())
                .or_insert_with(|| workspace.clone());
        }
    }
    let metadata = json(&root.join("cache").join("conversation_metadata.json"));
    let known = metadata
        .as_ref()
        .and_then(|metadata| metadata.get("conversations")?.as_object());
    let mut found: Vec<(u64, String)> = placed
        .into_iter()
        .filter(|(id, workspace)| identity(id) && same_directory(workspace, folder))
        .filter_map(|(id, _)| {
            let noted = known.and_then(|known| known.get(&id));
            if noted.and_then(|noted| noted.get("is_internal")?.as_bool()) == Some(true) {
                return None;
            }
            let written = |path: &Path| modified(&fs::metadata(path).ok()?);
            let said = forks::transcript(&root, &id).and_then(|record| written(&record));
            // agy keeps one in which the person only ran commands without a transcript or a title.
            let kept = said.or_else(|| written(&annotation(&root, &id)))?;
            let noted = noted
                .and_then(|noted| noted.get("last_modified_time")?.as_str())
                .and_then(rfc3339_milliseconds);
            // agy notes when the database changed, which after a run that was cut off its next start
            // does too; a transcript changes only with what is said.
            let last_active = match (noted, said) {
                (Some(noted), Some(said)) => noted.min(said),
                (noted, _) => noted.unwrap_or(kept),
            };
            Some((last_active, id))
        })
        .collect();
    found.sort_unstable_by(|left, right| right.0.cmp(&left.0).then_with(|| left.1.cmp(&right.1)));
    let more = found.len() > MAXIMUM_LIST_READS;
    let listed = found
        .into_iter()
        .take(MAXIMUM_LIST_READS)
        .map(|(last_active, id)| Earlier {
            title: title(&root, &id),
            last_active,
            id,
        })
        .collect();
    (listed, more)
}

/// What was said last in the conversation `id`, as the end of its transcript holds it; none where
/// that end holds neither a message of the person's nor an answer.
pub(super) fn last_exchange(home: &Path, id: &str) -> Option<AgentLookupExchange> {
    let record = forks::transcript(&root(home), id)?;
    let (_, steps) = lines::ends(&record, 0, LAST_EXCHANGE_BYTES).ok()?;
    let mut message = None;
    let mut answer = None;
    // From the end back, the first answer met is the last one given.
    for line in steps.iter().rev() {
        let Ok(step) = serde_json::from_slice::<Step>(line) else {
            continue;
        };
        let content = step.content.unwrap_or_default();
        match step.kind.as_deref() {
            Some("PLANNER_RESPONSE")
                if answer.is_none() && step.status.as_deref() == Some("DONE") =>
            {
                let said = GOAL_MARKS
                    .iter()
                    .fold(content, |said, mark| said.replace(mark, ""));
                answer = start_of(&said, MAXIMUM_AGENT_LAST_ANSWER_BYTES);
            }
            Some("USER_INPUT") => {
                let said = message_text(&content);
                if !said.is_empty() && !bare_command(&said) {
                    message = start_of(&said, MAXIMUM_AGENT_LAST_MESSAGE_BYTES);
                    break;
                }
            }
            _ => {}
        }
    }
    (message.is_some() || answer.is_some()).then_some(AgentLookupExchange { message, answer })
}

/// The start of `text` in at most `most` bytes, up to a character's end, without control characters
/// but line ends and tabs; none for a text that says nothing.
fn start_of(text: &str, most: usize) -> Option<String> {
    let mut start: String = text
        .trim()
        .chars()
        .filter(|character| matches!(character, '\n' | '\t') || !character.is_control())
        .collect();
    start.truncate(start.floor_char_boundary(most));
    (!start.trim().is_empty()).then_some(start)
}

/// agy's own folder in the home folder `home`.
fn root(home: &Path) -> PathBuf {
    home.join(".gemini").join("antigravity-cli")
}

/// The title file of the conversation `id`.
fn annotation(root: &Path, id: &str) -> PathBuf {
    root.join("annotations").join(format!("{id}.pbtxt"))
}

/// The start of a title file, at most [`MAXIMUM_ANNOTATION_BYTES`] of it.
fn annotation_text(path: &Path) -> io::Result<String> {
    let mut bytes = Vec::new();
    File::open(path)?
        .take(MAXIMUM_ANNOTATION_BYTES)
        .read_to_end(&mut bytes)?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// The title a list shows for the conversation `id`: its title file's, else the first message
/// the person wrote in the transcript it starts in.
fn title(root: &Path, id: &str) -> Option<PresentationConversationTitle> {
    let given = annotation_text(&annotation(root, id))
        .ok()
        .and_then(|text| annotation_title(&text))
        .and_then(|title| PresentationConversationTitle::from_text(&title, None));
    given.or_else(|| {
        let path = forks::start(root, id)?;
        let first = |bytes| -> Option<String> {
            let (head, _) = lines::ends(&path, bytes, 0).ok()?;
            head.iter().find_map(|line| person_prompt(line))
        };
        let longer = fs::metadata(&path).is_ok_and(|metadata| metadata.len() > LIST_HEAD_BYTES);
        let prompt = first(LIST_HEAD_BYTES).or_else(|| longer.then(|| first(LONG_HEAD_BYTES))?);
        first_message(prompt.as_deref())
    })
}

/// A small JSON file of agy's, at most [`MAXIMUM_INDEX_BYTES`] of it.
fn json(path: &Path) -> Option<Value> {
    let mut bytes = Vec::new();
    File::open(path)
        .ok()?
        .take(MAXIMUM_INDEX_BYTES)
        .read_to_end(&mut bytes)
        .ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// The title the first line of a person's first message gives.
fn first_message(prompt: Option<&str>) -> Option<PresentationConversationTitle> {
    PresentationConversationTitle::from_text(prompt?, Some(MAXIMUM_FIRST_MESSAGE_TITLE_CHARACTERS))
}

/// The first `title` field of a protocol buffer text-format message, its escapes decoded.
fn annotation_title(text: &str) -> Option<String> {
    text.lines().find_map(|line| {
        let quoted = line
            .trim_start()
            .strip_prefix("title:")?
            .trim_start()
            .strip_prefix('"')?;
        let mut escaped = false;
        let end = quoted.char_indices().find_map(|(index, character)| {
            let closes = character == '"' && !escaped;
            escaped = character == '\\' && !escaped;
            closes.then_some(index)
        })?;
        Some(unescape(&quoted[..end]))
    })
}

/// The last side question's conversation a title file names, among its top-level fields; a quoted
/// value that spells one names none.
fn annotation_side(text: &str) -> Option<String> {
    const FIELD: &str = "side_question_cascade_ids:";
    let mut named = None;
    let mut quoted = false;
    let mut escaped = false;
    // How deep in a message's braces the character stands.
    let mut depth = 0_usize;
    // Whether the character before could continue a field's name.
    let mut joined = false;
    for (index, character) in text.char_indices() {
        let after_name = joined;
        joined = character.is_alphanumeric() || character == '_';
        if quoted {
            if escaped {
                escaped = false;
            } else if character == '\\' {
                escaped = true;
            } else if character == '"' {
                quoted = false;
            }
            continue;
        }
        if character == '"' {
            quoted = true;
        } else if character == '{' {
            depth += 1;
        } else if character == '}' {
            depth = depth.saturating_sub(1);
        } else if let Some(value) = text[index..]
            .strip_prefix(FIELD)
            .filter(|_| depth == 0 && !after_name)
        {
            let id = value.trim_start().strip_prefix('"').and_then(|value| {
                value
                    .split_once('"')
                    .map(|(id, _)| id)
                    .filter(|id| !id.contains('\\'))
            });
            named = id.map(str::to_owned);
        }
    }
    named
}

/// Decodes a text-format string, whose bytes may be escaped one by one.
fn unescape(raw: &str) -> String {
    let mut bytes = Vec::with_capacity(raw.len());
    let mut characters = raw.chars().peekable();
    while let Some(character) = characters.next() {
        if character != '\\' {
            let mut buffer = [0; 4];
            bytes.extend_from_slice(character.encode_utf8(&mut buffer).as_bytes());
            continue;
        }
        let Some(next) = characters.next() else {
            break;
        };
        let simple = match next {
            '"' => Some(b'"'),
            '\'' => Some(b'\''),
            '\\' => Some(b'\\'),
            'a' => Some(0x07),
            'b' => Some(0x08),
            'f' => Some(0x0c),
            'n' => Some(b'\n'),
            'r' => Some(b'\r'),
            't' => Some(b'\t'),
            'v' => Some(0x0b),
            _ => None,
        };
        if let Some(digit) = next.to_digit(8) {
            let mut value = digit;
            for _ in 0..2 {
                match characters.peek().and_then(|c| c.to_digit(8)) {
                    Some(digit) => {
                        value = value * 8 + digit;
                        characters.next();
                    }
                    None => break,
                }
            }
            bytes.push((value & 0xff) as u8);
        } else if next == 'x' && characters.peek().is_some_and(char::is_ascii_hexdigit) {
            let mut value = 0;
            for _ in 0..2 {
                match characters.peek().and_then(|c| c.to_digit(16)) {
                    Some(digit) => {
                        value = value * 16 + digit;
                        characters.next();
                    }
                    None => break,
                }
            }
            bytes.push((value & 0xff) as u8);
        } else if let Some(byte) = simple {
            bytes.push(byte);
        } else {
            let mut buffer = [0; 4];
            bytes.extend_from_slice(next.encode_utf8(&mut buffer).as_bytes());
        }
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

/// The first line of the request a person wrote, when the transcript line `line` is their input
/// and it is more than a slash command.
fn person_prompt(line: &[u8]) -> Option<String> {
    let step = serde_json::from_slice::<Step>(line).ok()?;
    if step.kind.as_deref() != Some("USER_INPUT") {
        return None;
    }
    let text = message_text(&step.content.unwrap_or_default());
    let line = text.split('\n').next().unwrap_or_default().trim();
    (!line.is_empty() && !bare_command(&text)).then(|| line.to_owned())
}

/// What a person said in an Antigravity message: the request it wraps, as they wrote it, else the
/// system message after the lines that introduce it, else the message without the blocks agy adds
/// for the model.
fn message_text(content: &str) -> String {
    if let Some(request) = wrapped(content, "USER_REQUEST") {
        let after = content
            .rfind("</USER_REQUEST>")
            .map_or("", |at| &content[at..]);
        let planned = after.match_indices("<PLAN").any(|(at, _)| {
            after[at + "<PLAN".len()..]
                .chars()
                .next()
                .is_some_and(|next| next == '>' || next.is_whitespace())
        });
        let plan = request
            .strip_prefix("/plan")
            .filter(|rest| rest.starts_with(char::is_whitespace));
        return match (planned, plan) {
            (true, Some(rest)) => rest.trim_start().to_owned(),
            _ => request,
        };
    }
    if let Some(system) = wrapped(content, "SYSTEM_MESSAGE") {
        return handed_on(&system).unwrap_or(system);
    }
    let mut text = content.to_owned();
    for tag in ["ADDITIONAL_METADATA", "USER_SETTINGS_CHANGE"] {
        let (open, close) = (format!("<{tag}>"), format!("</{tag}>"));
        while let Some(start) = text.find(&open) {
            let Some(end) = text[start..].find(&close) else {
                break;
            };
            text.replace_range(start..start + end + close.len(), "");
        }
    }
    text.trim().to_owned()
}

/// What a sender said in a message agy hands on: the text after its header.
fn handed_on(system: &str) -> Option<String> {
    let header = system.strip_prefix("[Message]")?;
    let fields = ["timestamp=", "sender=", "priority=", "content="];
    let mut rest = header;
    for field in fields {
        rest = rest.trim_start().strip_prefix(field)?;
        if field != "content=" {
            rest = &rest[rest.find(char::is_whitespace)?..];
        }
    }
    Some(rest.trim().to_owned())
}

/// What agy wraps in a `<tag>` element of `text`, from the first line that starts with its opening
/// mark to its last closing one: what is wrapped may name the tag too.
fn wrapped(text: &str, tag: &str) -> Option<String> {
    let mark = format!("<{tag}>");
    let open = if text.starts_with(&mark) {
        0
    } else {
        text.find(&format!("\n{mark}"))? + 1
    };
    let close = text.rfind(&format!("</{tag}>"))?;
    Some(text.get(open + mark.len()..close)?.trim().to_owned())
}
