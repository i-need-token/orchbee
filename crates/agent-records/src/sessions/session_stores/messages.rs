//! The messages of the person in an Agent's sessions, with the time the Agent dated them. What others
//! write beside them never counts: the results of tools, what an Agent asks its subagents, and
//! summaries. The sessions written last are read, each from its end, and again only once they changed.
//! Of their words nothing is kept.

use super::{Message, QODER_EDITIONS, header, named};
use crate::{
    codex,
    files::{json_file, json_file_within, leading_lines, listed, modified, tail_text, text},
    times::{rfc3339_milliseconds, since},
};
use serde::Deserialize;
use serde_json::Value;
use std::{
    collections::HashMap,
    hash::{DefaultHasher, Hash, Hasher},
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
};

/// At most this many sessions of an Agent are read.
const MAXIMUM_SESSIONS: usize = 32;
/// How much of its end is read of a session whose file only grows.
const END_BYTES: u64 = 4 * 1024 * 1024;
/// The largest session read whole.
const MAXIMUM_BYTES: u64 = 16 * 1024 * 1024;
/// At most this many sessions are remembered, with this many messages of each, the last ones.
const MAXIMUM_REMEMBERED: usize = 256;
const MAXIMUM_MESSAGES: usize = 64;
/// The days whose sessions of Muse are looked at, the last ones.
const MUSE_DAYS: usize = 31;
/// How long after it was entered a message may be sent on.
const ENTERED_MILLISECONDS: u64 = 60_000;

/// What a line with a message of the person holds in most Agents' sessions.
const USER: &str = "\"user\"";

/// Codex gives a turn an id that tells when it began: at Enter, where a person's message began it.
/// One typed while it works joins the turn. A thread that is opened again gets a new lock.
pub(super) fn codex(home: &Path, instant: u64) -> Vec<Message> {
    let threads = codex::recent(home, instant, MAXIMUM_SESSIONS);
    let sent = threads.into_iter().flat_map(|thread| {
        let about = |at| message(at, &thread.id, Some(&thread.directory));
        let mut sent = read(vec![thread.record.clone()], |path| {
            let turns = lines(path, &["\"task_started\""], codex_turn).into_iter();
            turns.map(about).collect()
        });
        sent.extend(thread.reopened.map(about));
        sent
    });
    sent.collect()
}

/// When the turn that a `line` of Codex's begins was typed, if a person began it.
fn codex_turn(line: &Value) -> Option<u64> {
    let turn = line.get("payload")?;
    let begins = text(turn, "type")? == "task_started";
    // Codex names nobody for a command such as `/compact`, and older releases never do. What asked
    // for a subagent's turn is named as what began it.
    let by = turn.get("turn_attribution");
    let typed = by.is_none_or(|by| {
        text(by, "turn_trigger") == Some("user") && text(by, "parent_turn_id").is_none()
    });
    ((begins && typed).then(|| uuid_time(text(turn, "turn_id")?))).flatten()
}

/// Pi dates a message when it takes it, also one typed while it works.
pub(super) fn pi(home: &Path, instant: u64) -> Vec<Message> {
    let root = home.join(".pi").join("agent").join("sessions");
    headed(folders(&root), instant, &[USER], pi_message)
}

/// The time of the message of a person in a `line` of Pi's, or of Oh My Pi's, which marks what an
/// Agent or the program itself wrote.
fn pi_message(line: &Value) -> Option<u64> {
    let message = line.get("message")?;
    let typed = text(message, "role")? == "user"
        && text(message, "attribution") != Some("agent")
        && !marked(message, &["synthetic"]);
    typed.then(|| message.get("timestamp")?.as_u64()).flatten()
}

/// Prime Agent keeps Pi's form, the sessions of all directories in one folder.
pub(super) fn prime_agent(home: &Path, instant: u64) -> Vec<Message> {
    let sessions = home.join(".prime").join("agent").join("sessions");
    headed([sessions], instant, &[USER], pi_message)
}

/// Oh My Pi also notes each time a session is begun or opened again.
pub(super) fn omp(home: &Path, instant: u64) -> Vec<Message> {
    const OPENED: &str = "session_activation";
    let root = home.join(".omp").join("agent").join("sessions");
    headed(folders(&root), instant, &[USER, OPENED], |line| {
        if text(line, "customType") == Some(OPENED) {
            return rfc3339_milliseconds(text(line, "timestamp")?);
        }
        pi_message(line)
    })
}

/// Droid dates a message when it writes it, and names the interface it came from.
pub(super) fn droid(home: &Path, instant: u64) -> Vec<Message> {
    let root = home.join(".factory").join("sessions");
    headed(folders(&root), instant, &[USER], |line| {
        let typed = text(line.get("message")?, "userMessageSource")? == "cli_tui";
        (typed.then(|| rfc3339_milliseconds(text(line, "timestamp")?))).flatten()
    })
}

/// Command Code writes a message only with the first answer to it, and dates it when its turn
/// starts.
pub(super) fn command_code(home: &Path, instant: u64) -> Vec<Message> {
    let root = home.join(".commandcode").join("projects");
    headed(folders(&root), instant, &[USER], |line| {
        let message = line.get("message")?;
        let about = message.get("meta")?;
        let typed = text(message, "role")? == "user"
            && matches!(text(about, "source")?, "user" | "steering" | "followup")
            && !marked(about, &["isMeta", "isAutomated"]);
        typed.then(|| about.get("createdAt")?.as_u64()).flatten()
    })
}

/// CodeBuddy Code gives a message its id at Enter, a UUID that tells the time. What its commands
/// write into a session is marked, and where one of them opened another session, that one is named.
pub(super) fn codebuddy(home: &Path, instant: u64) -> Vec<Message> {
    let root = home.join(".codebuddy").join("projects");
    read(records(folders(&root), ".jsonl", instant), |path| {
        lines(path, &[USER], |line| {
            if text(line, "type")? != "message" || text(line, "role")? != "user" {
                return None;
            }
            let others = ["skipRun", "isMeta", "isCompactInternal", "teammateMessage"];
            let session = if line
                .get("providerData")
                .is_some_and(|by| marked(by, &others))
            {
                let said = text(line.get("content")?.get(0)?, "text")?;
                let opened = said.strip_prefix("<local-command-stdout>change session ")?;
                opened.split('<').next()?.trim()
            } else {
                text(line, "sessionId")?
            };
            Some(Message {
                at: uuid_time(text(line, "id")?)?,
                session: named(session)?,
                directory: text(line, "cwd").map(str::to_owned),
            })
        })
    })
}

/// Letta Code keeps most conversations with the account, and notes every request it sends in a log
/// of the run, in a folder named for the agent: one with messages, or one with what tools gave. It
/// also names there the conversation that comes to its screen, but for the one an agent begins
/// with, which has no id of its own.
pub(super) fn letta(home: &Path, instant: u64) -> Vec<Message> {
    let logs = letta_folders(home);
    letta_noted(records(logs, ".log", instant))
}

/// The folders with the logs of Letta Code, one for each agent.
pub(in crate::sessions) fn letta_folders(home: &Path) -> Vec<PathBuf> {
    folders(&home.join(".letta").join("logs").join("debug"))
}

/// What each of `logs` names, in its order. The conversation a run starts in is dated at no time,
/// as nobody pressed Enter there for it.
pub(in crate::sessions) fn letta_noted(logs: Vec<PathBuf>) -> Vec<Message> {
    read(logs, |path| {
        let end = tail_text(path, END_BYTES).unwrap_or_default();
        let mut noted: Vec<Message> = Vec::new();
        for line in end.lines() {
            if let Some(sent) = letta_message(line) {
                noted.push(sent);
            } else if let Some(mut shown) = letta_shown(line)
                && noted
                    .last()
                    .is_none_or(|last| last.session != shown.session)
            {
                if noted.is_empty() {
                    shown.at = 0;
                }
                noted.push(shown);
            } else if line.contains(" [debug] log truncated after ") {
                // It writes nothing more, whatever comes to its screen.
                noted.clear();
            }
        }
        noted
    })
}

fn letta_shown(line: &str) -> Option<Message> {
    let (at, conversation) = line.split_once(" [conversations] retrieve(")?;
    let conversation = named(conversation.strip_suffix(") [syncConversationModel]")?)?;
    Some(message(rfc3339_milliseconds(at)?, &conversation, None))
}

fn letta_message(line: &str) -> Option<Message> {
    let (at, request) = line.split_once(" [send-message-stream] request_start ")?;
    let about = |name: &str| {
        (request.split(' ')).find_map(|word| word.strip_prefix(name)?.strip_prefix('='))
    };
    let typed = about("messages")?.starts_with("message:");
    let session = letta_session(about("conversation_id")?, about("agent_id")?)?;
    typed
        .then(|| Some(message(rfc3339_milliseconds(at)?, &session, None)))
        .flatten()
}

/// The session of a `conversation` of `agent`. The one an agent begins with has no id of its own.
pub(super) fn letta_session(conversation: &str, agent: &str) -> Option<String> {
    if conversation == "default" {
        Some(format!("default:{}", named(agent)?))
    } else {
        named(conversation)
    }
}

/// Muse dates a message when its turn starts, one typed while it works when it is queued.
pub(super) fn muse(home: &Path, instant: u64) -> Vec<Message> {
    let root = home.join(".local").join("share").join("muse");
    let years = folders(&root.join("sessions"));
    let mut days: Vec<PathBuf> = (years.iter().flat_map(|year| folders(year)))
        .flat_map(|month| folders(&month))
        .collect();
    days.sort_unstable();
    let latest = days.iter().rev().take(MUSE_DAYS);
    let sessions = latest.flat_map(|day| folders(day));
    read(records(sessions, "session.jsonl", instant), |path| {
        let folder = path.parent().and_then(Path::file_name);
        let Some(session) = folder.and_then(|id| named(id.to_str()?)) else {
            return Vec::new();
        };
        lines(path, &["\"run\""], |line| {
            let event = line.get("payload")?.get("event")?;
            let typed = match text(event, "kind")? {
                "started" => event.get("prompt").is_some(),
                "inbox_item_queued" => text(event.get("source")?, "source")? == "user_steer",
                _ => false,
            };
            let at = typed.then(|| line.get("recorded_at")?.as_u64()).flatten()? / 1_000;
            Some(message(at, &session, None))
        })
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SnowSession {
    id: String,
    project_path: Option<String>,
    messages: Vec<SnowMessage>,
}

#[derive(Deserialize)]
struct SnowMessage {
    role: String,
    timestamp: Option<u64>,
}

/// Snow CLI dates a message when it writes the session, one that waited when it is sent on.
pub(super) fn snow(home: &Path, instant: u64) -> Vec<Message> {
    let projects = folders(&home.join(".snow").join("sessions"));
    let days = projects.iter().flat_map(|project| folders(project));
    read(records(days, ".json", instant), |path| {
        let Some(kept) = json_file_within::<SnowSession>(path, MAXIMUM_BYTES) else {
            return Vec::new();
        };
        let Some(session) = named(&kept.id) else {
            return Vec::new();
        };
        let typed = kept
            .messages
            .iter()
            .filter(|message| message.role == "user");
        let times = typed.filter_map(|message| message.timestamp);
        (times.map(|at| message(at, &session, kept.project_path.as_deref()))).collect()
    })
}

/// Cursor writes the list of what was entered in a chat anew at each Enter, so the time of the file is
/// that of the last one.
pub(super) fn cursor(home: &Path, instant: u64) -> Vec<Message> {
    let chats = folders(&home.join(".cursor").join("chats"));
    (chats.iter().flat_map(|directory| folders(directory)))
        .filter_map(|chat| {
            let (written, _) = state(&chat.join("prompt_history.json"))?;
            if !since(written, instant) {
                return None;
            }
            let about: Value = json_file(&chat.join("meta.json"))?;
            let session = named(chat.file_name()?.to_str()?)?;
            Some(message(written, &session, text(&about, "cwd")))
        })
        .collect()
}

/// Gemini writes a message into its session only once it has chosen a model for it, which may take
/// seconds, but what was entered into `logs.json` at once. What only its session holds is its own.
/// A session that is opened again is named anew in its file, where the next time is that of it.
pub(super) fn gemini(home: &Path, instant: u64) -> Vec<Message> {
    let projects = folders(&home.join(".gemini").join("tmp")).into_iter();
    let messages = projects.map(|project| {
        let files = records([project.join("chats")], ".jsonl", instant);
        logged(project.join("logs.json"), &files, |path| {
            let begun = leading_lines(path, 1).into_iter().next()?;
            let main = text(&begun, "kind").is_none_or(|kind| kind == "main");
            let session = (main.then(|| named(text(&begun, "sessionId")?))).flatten()?;
            let directory = std::fs::read_to_string(project.join(".project_root")).ok();
            let sent = lines(path, &[USER], |line| {
                let said = text(line.get("content")?.get(0)?, "text")?;
                let typed = text(line, "type")? == "user";
                let at = rfc3339_milliseconds(text(line, "timestamp")?)?;
                typed.then(|| (words(said), at))
            });
            let set = lines(path, &["\"$set\""], |line| {
                let set = line.get("$set")?;
                match text(set, "lastUpdated") {
                    Some(at) => rfc3339_milliseconds(at).map(Some),
                    None => set.get("sessionId").map(|_| None),
                }
            });
            let opened = set.windows(2).filter_map(|pair| match pair {
                [None, at] => *at,
                _ => None,
            });
            Some(Logs {
                session,
                directory,
                sent,
                counts: false,
                opened: opened.collect(),
            })
        })
    });
    messages.flatten().collect()
}

/// Qoder CLI writes a message into its session when its turn starts, but what was entered into
/// `logs.json` at once.
pub(super) fn qoder(home: &Path, instant: u64) -> Vec<Message> {
    let projects = QODER_EDITIONS.into_iter().flat_map(|(edition, _)| {
        let home = home.join(edition);
        let projects = folders(&home.join("projects")).into_iter();
        projects.filter_map(move |project| {
            let log = home.join("tmp").join(project.file_name()?);
            Some((project, log.join("logs.json")))
        })
    });
    let messages = projects.map(|(project, log)| {
        logged(log, &records([project], ".jsonl", instant), |path| {
            let begun = leading_lines(path, 1).into_iter().next()?;
            let directory = begun
                .get("directories")
                .and_then(|own| own.get(0)?.as_str());
            let sent = lines(path, &[USER], |line| {
                let input = line.get("humanInput")?;
                let typed = text(line.get("origin")?, "kind")? == "human"
                    && text(input, "mode")? == "prompt"
                    && !marked(line, &["isMeta", "isSidechain"]);
                let at = rfc3339_milliseconds(text(line, "timestamp")?)?;
                (typed.then(|| Some((words(text(input, "text")?), at)))).flatten()
            });
            let session = named(text(&begun, "sessionId")?)?;
            Some(Logs {
                session,
                directory: directory.map(str::to_owned),
                sent,
                counts: true,
                opened: Vec::new(),
            })
        })
    });
    messages.flatten().collect()
}

/// What an Agent notes of a line that was entered.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Logged {
    /// The session its process began with, which it may have left.
    session_id: Option<String>,
    message: Option<String>,
    timestamp: Option<String>,
}

/// What the file of a session gives.
struct Logs {
    session: String,
    directory: Option<String>,
    /// Its messages by a hash of their words, with the time each was sent on.
    sent: Vec<(u64, u64)>,
    /// Whether one that was never noted as entered counts by that time.
    counts: bool,
    /// When it was opened again.
    opened: Vec<u64>,
}

/// The messages that `logs` gives of the sessions in `files`, each dated by the line with its words
/// in the list `log` of what was entered. Of several lines alike only one entered in the process
/// that began with the session tells.
fn logged(log: PathBuf, files: &[PathBuf], logs: impl Fn(&Path) -> Option<Logs>) -> Vec<Message> {
    if files.is_empty() {
        return Vec::new();
    }
    let states: Vec<(u64, u64)> = (files.iter().chain([&log]))
        .filter_map(|path| state(path))
        .collect();
    let last = states.iter().map(|(written, _)| *written).max();
    let lengths = states.iter().map(|(_, length)| length).sum();
    remembered(log, (last.unwrap_or(0), lengths), |log| {
        let entered: Vec<Logged> = json_file_within(log, MAXIMUM_BYTES).unwrap_or_default();
        let mut entered: Vec<(u64, u64, String)> = (entered.into_iter())
            .filter_map(|line| {
                let at = rfc3339_milliseconds(&line.timestamp?)?;
                Some((words(&line.message?), at, line.session_id?))
            })
            .collect();
        let mut all: Vec<(u64, u64, Message, bool)> = Vec::new();
        let mut opened = Vec::new();
        for of in files.iter().filter_map(|path| logs(path)) {
            let message = |at| message(at, &of.session, of.directory.as_deref());
            opened.extend(of.opened.iter().copied().map(message));
            let sent = of.sent.iter();
            all.extend(sent.map(|(words, at)| (*at, *words, message(*at), of.counts)));
        }
        all.sort_unstable_by_key(|(at, ..)| *at);
        let dated = all
            .into_iter()
            .filter_map(|(at, said, mut message, counts)| {
                let alike = |line: &(u64, u64, String)| {
                    line.0 == said && line.1 <= at && at - line.1 <= ENTERED_MILLISECONDS
                };
                let own = |line: &(u64, u64, String)| alike(line) && line.2 == message.session;
                let mut lines = entered.iter().filter(|line| alike(line));
                let only = lines.next().is_some() && lines.next().is_none();
                let line = (entered.iter().position(own))
                    .or_else(|| only.then(|| entered.iter().position(alike)).flatten());
                let Some(line) = line else {
                    return counts.then_some(message);
                };
                message.at = entered.remove(line).1;
                Some(message)
            });
        opened.extend(dated);
        opened.sort_unstable();
        opened
    })
}

/// A hash of the words of a message, which are not kept.
fn words(said: &str) -> u64 {
    let mut hasher = DefaultHasher::new();
    said.trim().hash(&mut hasher);
    hasher.finish()
}

fn message(at: u64, session: &str, directory: Option<&str>) -> Message {
    Message {
        at,
        session: session.to_owned(),
        directory: directory.map(str::to_owned),
    }
}

/// The folders in `root`.
fn folders(root: &Path) -> Vec<PathBuf> {
    (listed(root).into_iter())
        .filter(|(_, _, metadata)| metadata.is_dir())
        .map(|(_, folder, _)| folder)
        .collect()
}

/// The files of `folders` whose names end in `ending` written at or after `instant`, the last ones.
fn records(folders: impl IntoIterator<Item = PathBuf>, ending: &str, instant: u64) -> Vec<PathBuf> {
    let mut files: Vec<(u64, PathBuf)> = (folders.into_iter())
        .flat_map(|folder| listed(&folder))
        .filter(|(name, _, metadata)| metadata.is_file() && name.ends_with(ending))
        .filter_map(|(_, path, metadata)| Some((modified(&metadata)?, path)))
        .filter(|(written, _)| since(*written, instant))
        .collect();
    files.sort_unstable_by(|left, right| right.cmp(left));
    files.truncate(MAXIMUM_SESSIONS);
    files.into_iter().map(|(_, path)| path).collect()
}

/// What a place held when it was read last, with its state then.
type Remembered = HashMap<PathBuf, ((u64, u64), Vec<Message>)>;

static REMEMBERED: Mutex<Option<Remembered>> = Mutex::new(None);

/// The last messages that `messages` gives of `place`, asked again only once its `state` changed.
fn remembered(
    place: PathBuf,
    state: (u64, u64),
    messages: impl FnOnce(&Path) -> Vec<Message>,
) -> Vec<Message> {
    // What is remembered holds no invariant a panicking reader could break.
    let mut remembered = REMEMBERED.lock().unwrap_or_else(PoisonError::into_inner);
    let remembered = remembered.get_or_insert_default();
    if let Some((_, held)) = remembered.get(&place).filter(|(held, _)| *held == state) {
        return held.clone();
    }
    let mut held = messages(&place);
    held.drain(..held.len().saturating_sub(MAXIMUM_MESSAGES));
    if remembered.len() >= MAXIMUM_REMEMBERED {
        remembered.clear();
    }
    remembered.insert(place, (state, held.clone()));
    held
}

/// What tells that the file at `path` changed: its time and its length.
fn state(path: &Path) -> Option<(u64, u64)> {
    let metadata = std::fs::metadata(path).ok()?;
    Some((modified(&metadata)?, metadata.len()))
}

/// What `messages` gives of each of `files`.
fn read(files: Vec<PathBuf>, messages: impl Fn(&Path) -> Vec<Message>) -> Vec<Message> {
    (files.into_iter())
        .filter_map(|path| Some((state(&path)?, path)))
        .flat_map(|(state, path)| remembered(path, state, &messages))
        .collect()
}

/// The messages that `dated` gives the time of, in the sessions in `folders` whose header names them and
/// their directory. Their lines hold one of `marks`.
fn headed(
    folders: impl IntoIterator<Item = PathBuf>,
    instant: u64,
    marks: &[&str],
    dated: fn(&Value) -> Option<u64>,
) -> Vec<Message> {
    read(records(folders, ".jsonl", instant), |path| {
        let Some((session, directory)) = header(path) else {
            return Vec::new();
        };
        let times = lines(path, marks, dated).into_iter();
        (times.map(|at| message(at, &session, Some(&directory)))).collect()
    })
}

/// What `find` gives of the lines that hold one of `marks` at the end of the JSON Lines file at `path`.
fn lines<T>(path: &Path, marks: &[&str], find: impl Fn(&Value) -> Option<T>) -> Vec<T> {
    let end = tail_text(path, END_BYTES).unwrap_or_default();
    end.lines()
        .filter(|line| marks.iter().any(|mark| line.contains(mark)))
        .filter_map(|line| find(&serde_json::from_str(line).ok()?))
        .collect()
}

/// Whether `value` has one of `marks` set.
fn marked(value: &Value, marks: &[&str]) -> bool {
    let set = |mark: &Value| !mark.is_null() && mark.as_bool() != Some(false);
    marks.iter().any(|mark| value.get(mark).is_some_and(set))
}

/// The Unix milliseconds a UUID of version 7 begins with.
fn uuid_time(id: &str) -> Option<u64> {
    let (high, low) = (id.get(..8)?, id.get(8..13)?.strip_prefix('-')?);
    let timed = id.get(13..15)? == "-7";
    (timed.then(|| u64::from_str_radix(&format!("{high}{low}"), 16).ok())).flatten()
}
