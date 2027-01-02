//! The session stores Agents keep as a table of an SQLite database, which is read from its files alone:
//!
//! - MiniMax Code: the table `local_runtime_sessions` of `~/.minimax/v2/sqlite/runtime-state.sqlite`,
//!   and every turn in `local_runtime_turn_ingress`.
//! - OpenCode 1.x, Kilo, MiMo Code and DevEco Code: the table `session` of
//!   `~/.local/share/opencode/opencode.db`, `kilo/kilo.db`, `mimocode/mimocode.db` and
//!   `deveco/deveco-stable.db` there, and every message in `message`. OpenCode 2.x has `session_v2` and
//!   `session_message` in their place, and the messages it has not sent on yet in `session_inbox`.
//! - Mastracode: the threads in `mastra_threads` of `mastra.db`, and every message in
//!   `mastra_messages`.
//! - Devin CLI: the table `sessions` of `sessions.db`, and every message in `message_nodes`.
//! - Hermes: every message in `messages` of `state.db`.
//! - MothX: the process that holds a session in `session_runtime_leases` of `sessions/sessions.db`.
//! - OpenClaw: in `~/.openclaw/state/openclaw.sqlite` the processes that have the database of an
//!   agent open, in `agent_database_leases`, and the conversations that came to a screen last, in
//!   `config_machine_state`; in each of those databases its conversations, in `session_nodes`.

use super::{LEAVING_MILLISECONDS, Message, Place, Titled, named};
use crate::{
    RunAnchor, RunProbe,
    files::{data_folder, leading_lines, listed, modified, same_directory},
    sessions::{amp_notes::digest, process_started},
    sqlite::{Database, Row},
    times::{rfc3339_milliseconds, since, unix_milliseconds},
};
use serde::Deserialize;
use std::{
    collections::BTreeMap,
    io,
    path::{Path, PathBuf},
    time::Duration,
};

/// How often a read that a write of the Agent ran into is tried again at once.
const TRIES: usize = 3;
/// The most read of one database, its log included.
const MAXIMUM_BYTES: u64 = 64 * 1024 * 1024;
/// At most this many rows of a table are read for the messages in them, the last ones.
const MAXIMUM_MESSAGE_ROWS: usize = 4_096;
/// At most this many of Mastracode's, Devin's and Hermes' are, whole up to this many bytes: what
/// tells when a message was sent stands behind its text.
const MAXIMUM_WHOLE_ROWS: usize = 256;
const WHOLE_ROW_BYTES: usize = 256 * 1024;
/// How long a program of MiniMax Code may go on after it last renewed its lease, by its own rule.
const MINIMAX_LEASE_MILLISECONDS: u64 = 10_000;
/// How long an OpenCode that starts may take to get to its directory's earlier sessions.
const OPENCODE_START_MILLISECONDS: u64 = 10_000;

/// What `session` finds in the rows of `table` in the database at `path`; nothing where that cannot
/// be read as it stood at one time.
fn sessions(path: &Path, table: &str, session: impl Fn(&Row<'_>) -> Option<String>) -> Vec<String> {
    read(path, |database| every(database, table, &session))
}

/// What `of` finds in the rows of `table` in `database`, when it has one.
fn every<T>(
    database: &Database,
    table: &str,
    of: impl Fn(&Row<'_>) -> Option<T>,
) -> io::Result<Vec<T>> {
    let mut found = Vec::new();
    if let Some(table) = database.table(table)? {
        database.rows(&table, i64::MIN, |row| {
            found.extend(of(row));
            true
        })?;
    }
    Ok(found)
}

/// What `read` gives of the database at `path`; nothing where that cannot be read as it stood at one
/// time.
fn read<T>(path: &Path, read: impl Fn(&Database) -> io::Result<Vec<T>>) -> Vec<T> {
    for _ in 0..TRIES {
        let Ok(database) = Database::open_within(path, MAXIMUM_BYTES) else {
            break;
        };
        let found = read(&database);
        if database.unchanged() {
            return found.unwrap_or_default();
        }
    }
    Vec::new()
}

/// The time `row` has in `column`, in Unix milliseconds.
fn time(row: &Row<'_>, column: &str) -> Option<u64> {
    u64::try_from(row.integer(column)?).ok()
}

/// Whether the time `row` has in `column` is not before `instant`.
fn dated(row: &Row<'_>, column: &str, instant: u64) -> bool {
    time(row, column).is_some_and(|time| since(time, instant))
}

/// The sessions a person holds in the interface of `program`, which stems from OpenCode 1.x. An
/// OpenCode that starts where a repository was made since takes the directory's earlier sessions into
/// the new project, which gives each a new time.
pub(super) fn opencode(home: &Path, program: &str, place: &Place<'_>) -> Vec<String> {
    let taken_in = place.started + OPENCODE_START_MILLISECONDS;
    sessions(&opencode_database(home, program), "session", |row| {
        let held = dated(row, "time_updated", place.alone())
            && (dated(row, "time_created", place.started) || dated(row, "time_updated", taken_in));
        let (session, directory) = held.then(|| opencode_held(row)).flatten()?;
        same_directory(&directory, place.directory).then_some(session)
    })
}

/// Whether the database of `program`, which stems from OpenCode 1.x, was read and holds no `session`.
pub(super) fn opencode_lacks(home: &Path, program: &str, session: &str) -> bool {
    let holds = || -> io::Result<bool> {
        let database = Database::open_within(&opencode_database(home, program), MAXIMUM_BYTES)?;
        let Some(table) = database.table("session")? else {
            return Ok(true);
        };
        let mut holds = false;
        database.rows(&table, i64::MIN, |row| {
            holds |= row.text("id") == Some(session);
            !holds
        })?;
        Ok(holds)
    };
    holds().is_ok_and(|holds| !holds)
}

/// Released builds of DevEco Code name theirs after the channel they come from.
fn opencode_database(home: &Path, program: &str) -> PathBuf {
    let folder = home.join(".local").join("share").join(program);
    let stable = folder.join(format!("{program}-stable.db"));
    if stable.is_file() {
        return stable;
    }
    folder.join(format!("{program}.db"))
}

/// The session in `row` and its directory when a person holds it in the interface. A subagent's has a
/// parent, one of `opencode run` has permissions of its own, and one of Kilo's editor extension has
/// metadata. DevEco Code's helpers work in copies that only their titles tell.
fn opencode_held(row: &Row<'_>) -> Option<(String, String)> {
    let title = row.text("title").unwrap_or_default();
    let held = ["parent_id", "permission", "metadata"]
        .iter()
        .all(|column| row.text(column).is_none())
        && row.integer("time_archived").is_none()
        && !title.ends_with(" subagent)")
        && title != "semantic-selection";
    let directory = held.then(|| row.text("directory")).flatten()?;
    Some((named(row.text("id")?)?, directory.to_owned()))
}

/// The sessions a person holds in the interface of `program`, which stems from OpenCode, with their
/// titles.
pub(super) fn opencode_titles(home: &Path, program: &str) -> Vec<Titled> {
    read(&opencode_database(home, program), |database| {
        let titled = |row: &Row<'_>| {
            let title = row.text("title")?.to_owned();
            let (session, directory) = opencode_held(row)?;
            Some(Titled {
                session,
                directory,
                title,
            })
        };
        let mut found = every(database, "session", titled)?;
        found.extend(every(database, "session_v2", titled)?);
        Ok(found)
    })
}

/// The messages the interface of `program`, which stems from OpenCode, sent since `instant`. The id of
/// a message tells when Enter sent it, also of one that waited for the Agent. In a session made from
/// another one the messages before have ids younger than their dates: those of its making.
pub(super) fn opencode_messages(home: &Path, program: &str, instant: u64) -> Vec<Message> {
    read(&opencode_database(home, program), |database| {
        let mut held = BTreeMap::new();
        for table in ["session", "session_v2"] {
            held.extend(every(database, table, opencode_held)?);
        }
        let mut messages = Vec::new();
        for table in ["message", "session_message", "session_inbox"] {
            let Some(table) = database.table(table)? else {
                continue;
            };
            let mut left = MAXIMUM_MESSAGE_ROWS;
            database.rows_back(&table, 0, |row| {
                let Some(stored) = time(row, "time_created") else {
                    return true;
                };
                let sent = row.text("id").and_then(|id| opencode_time(id, stored));
                let person = match row.text("type") {
                    Some(kind) => kind == "user",
                    None => {
                        (row.text("data")).is_some_and(|data| data.contains(r#""role":"user""#))
                    }
                };
                if person
                    && let Some(at) = sent.filter(|sent| *sent <= stored)
                    && let Some((session, directory)) =
                        (row.text("session_id")).and_then(|id| held.get_key_value(id))
                {
                    messages.push(Message {
                        at,
                        session: session.clone(),
                        directory: Some(directory.clone()),
                    });
                }
                left -= 1;
                left > 0 && since(stored.max(sent.unwrap_or(0)), instant)
            })?;
        }
        Ok(messages)
    })
}

/// The Unix milliseconds in the message id `id`, which a row of the time `stored` has: times 4,096 and
/// with a counter, as 16 hex digits after `msg_g`, or the lower 12 of them after `msg_`.
fn opencode_time(id: &str, stored: u64) -> Option<u64> {
    const SPAN: u64 = 1 << 36;
    let digits = id.strip_prefix("msg_")?;
    if let Some(digits) = digits.strip_prefix('g') {
        return Some(u64::from_str_radix(digits.get(..16)?, 16).ok()? >> 12);
    }
    let lower = u64::from_str_radix(digits.get(..12)?, 16).ok()? >> 12;
    let since = (lower + SPAN - stored % SPAN) % SPAN;
    Some(if since < SPAN / 2 {
        stored + since
    } else {
        (stored + since).checked_sub(SPAN)?
    })
}

fn minimax_database(home: &Path) -> PathBuf {
    let root = home.join(".minimax").join("v2");
    root.join("sqlite").join("runtime-state.sqlite")
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MinimaxTurn {
    source: String,
    plugin_hook_session: MinimaxHolder,
}

#[derive(Deserialize)]
struct MinimaxHolder {
    ownership: MinimaxClaim,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MinimaxClaim {
    /// `turn-lease:<process id>:` and more.
    claim_id: String,
}

/// The conversation of the last turn a person began in one of `processes`, the run's: MiniMax Code
/// notes with each turn which process holds it. The turns of subagents have a source of their own.
pub(in crate::sessions) fn minimax_turn(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let started = unix_milliseconds(processes.first()?.created)?;
    let turns = read(&minimax_database(home), |database| {
        let mut held = Vec::new();
        if let Some(table) = database.table("local_runtime_turn_ingress")? {
            database.rows_back(&table, 0, |row| {
                let own = || {
                    let turn = row.text("input_metadata_json")?;
                    let turn: MinimaxTurn = serde_json::from_str(turn).ok()?;
                    let claim = turn.plugin_hook_session.ownership.claim_id;
                    let (process, _) = claim.strip_prefix("turn-lease:")?.split_once(':')?;
                    let started = process_started(processes, process.parse().ok()?)?;
                    (turn.source == "api" && dated(row, "accepted_at_ms", started))
                        .then(|| named(row.text("session_id")?))
                        .flatten()
                };
                held.extend(own());
                held.is_empty() && dated(row, "accepted_at_ms", started)
            })?;
        }
        Ok(held)
    });
    turns.into_iter().next()
}

/// The conversations a person holds there. Rows of earlier releases tell that in no column of their
/// own and do not count, nor does one marked interrupted: a MiniMax Code that starts marks so, with
/// a new time, each one that another left at work.
pub(super) fn minimax(home: &Path, place: &Place<'_>) -> Vec<String> {
    let root = home.join(".minimax").join("v2");
    let Some(alone) = minimax_alone(&root.join("runtime-owner-leases"), place) else {
        return Vec::new();
    };
    sessions(&minimax_database(home), "local_runtime_sessions", |row| {
        let held = row.integer("columnar_version") == Some(3)
            && dated(row, "updated_at_ms", alone)
            && same_directory(row.text("workspace_dir")?, place.directory)
            && row.text("session_kind") == Some("conversation")
            && row.text("visibility") == Some("visible")
            && row.text("parent_session_id").is_none()
            && row.integer("archived") == Some(0)
            && row.text("status") != Some("interrupted");
        held.then(|| named(row.text("session_id")?)).flatten()
    })
}

/// Since when only the run can have written a conversation of MiniMax Code's: its desktop
/// application, its ACP server and `mcode exec` keep theirs in the same table, and no row tells
/// which program wrote it. Each program holds a lease while it runs, `<instance>.owner`, whose first
/// line is its process id, beside a `.lock` whose time it renews every few seconds; one that ends
/// takes both away. None where the run has no lease, and so keeps its conversations elsewhere.
fn minimax_alone(leases: &Path, place: &Place<'_>) -> Option<u64> {
    let time = |path: &Path| modified(&std::fs::metadata(path).ok()?);
    let mut alone = place.alone().max(time(leases)? + LEAVING_MILLISECONDS);
    let mut leased = false;
    for (name, lease, metadata) in listed(leases) {
        if !name.ends_with(".owner") {
            continue;
        }
        let renewed = time(&leases.join(format!("{name}.lock"))).max(modified(&metadata))?;
        let process = leading_lines(&lease, 1)
            .first()
            .and_then(serde_json::Value::as_u64);
        let held_by = |processes: &[RunAnchor]| {
            process
                .and_then(|process| process_started(processes, process))
                .is_some_and(|started| since(renewed, started))
        };
        if held_by(place.processes) {
            leased = true;
        } else if !held_by(place.others) {
            alone = alone.max(renewed + MINIMAX_LEASE_MILLISECONDS);
        }
    }
    leased.then_some(alone)
}

#[derive(Deserialize)]
struct MastracodeContent {
    metadata: MastracodeAbout,
}

#[derive(Deserialize)]
struct MastracodeAbout {
    signal: MastracodeSignal,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct MastracodeSignal {
    accepted_at: String,
}

/// What a thread holds since Mastracode 0.45.0, the first with a command that opens one again: an
/// earlier one takes the words of that command for a prompt.
const MASTRACODE_OPENS: &[u8] = b"modelPersistenceVersion";

fn mastracode_database(home: &Path) -> PathBuf {
    let elsewhere = if cfg!(target_os = "macos") {
        "Library/Application Support/mastracode"
    } else {
        ".local/share/mastracode"
    };
    data_folder(home, "mastracode", elsewhere).join("mastra.db")
}

/// The threads that Mastracode can open again.
fn mastracode_threads(database: &Database) -> io::Result<Vec<String>> {
    every(database, "mastra_threads", |row| {
        let about = row.bytes("metadata")?;
        (about.windows(MASTRACODE_OPENS.len()))
            .any(|part| part == MASTRACODE_OPENS)
            .then(|| named(row.text("id")?))
            .flatten()
    })
}

/// Whether Mastracode can open `thread` again.
pub(in crate::sessions) fn mastracode_opens(home: &Path, thread: &str) -> bool {
    let threads = read(&mastracode_database(home), mastracode_threads);
    threads.iter().any(|opens| opens == thread)
}

/// Mastracode notes with each message of the person when it took it. The directory of a thread stands
/// there in no form read here.
pub(super) fn mastracode(home: &Path, instant: u64) -> Vec<Message> {
    read(&mastracode_database(home), |database| {
        let threads = mastracode_threads(database)?;
        let mut messages = Vec::new();
        if let Some(table) = database.table("mastra_messages")? {
            let mut left = MAXIMUM_WHOLE_ROWS;
            database.rows_back(&table, WHOLE_ROW_BYTES, |row| {
                let sent = || {
                    let person = row.text("role")? == "signal" && row.text("type")? == "user";
                    let content = person.then(|| row.text("content")).flatten()?;
                    let content: MastracodeContent = serde_json::from_str(content).ok()?;
                    let thread = row.text("thread_id")?;
                    Some(Message {
                        at: rfc3339_milliseconds(&content.metadata.signal.accepted_at)?,
                        session: threads.iter().find(|opens| *opens == thread)?.clone(),
                        directory: None,
                    })
                };
                messages.extend(sent());
                left -= 1;
                let stored = row.text("createdAt").and_then(rfc3339_milliseconds);
                left > 0 && stored.is_none_or(|stored| since(stored, instant))
            })?;
        }
        Ok(messages)
    })
}

#[derive(Deserialize)]
struct DevinMessage {
    role: String,
    metadata: DevinAbout,
}

#[derive(Deserialize)]
struct DevinAbout {
    is_user_input: Option<bool>,
    created_at: String,
}

/// Devin CLI marks what the person typed and dates it when it takes it. Its helpers have sessions of
/// their own, which are hidden.
pub(super) fn devin(home: &Path, instant: u64) -> Vec<Message> {
    let folder = data_folder(home, "devin", ".local/share/devin").join("cli");
    read(&folder.join("sessions.db"), |database| {
        let shown = every(database, "sessions", |row| {
            let directory = row.text("working_directory")?.to_owned();
            let shown = row.integer("hidden").unwrap_or(0) == 0;
            (shown.then(|| Some((named(row.text("id")?)?, directory)))).flatten()
        })?;
        let shown: BTreeMap<String, String> = shown.into_iter().collect();
        let mut messages = Vec::new();
        if let Some(table) = database.table("message_nodes")? {
            let mut left = MAXIMUM_WHOLE_ROWS;
            database.rows_back(&table, WHOLE_ROW_BYTES, |row| {
                let sent = || {
                    let (session, directory) = shown.get_key_value(row.text("session_id")?)?;
                    let stored = row.text("chat_message")?;
                    let message: DevinMessage = serde_json::from_str(stored).ok()?;
                    let typed = message.role == "user" && message.metadata.is_user_input?;
                    (typed.then(|| rfc3339_milliseconds(&message.metadata.created_at)))
                        .flatten()
                        .map(|at| Message {
                            at,
                            session: session.clone(),
                            directory: Some(directory.clone()),
                        })
                };
                messages.extend(sent());
                left -= 1;
                // Its time there is in whole seconds.
                let stored = time(row, "created_at").map(|stored| (stored + 1) * 1_000);
                left > 0 && stored.is_none_or(|stored| since(stored, instant))
            })?;
        }
        Ok(messages)
    })
}

/// Hermes dates a message when its turn starts, and marks what it tells the Agent by itself, as the
/// end of a process. Each profile has a database of its own.
pub(super) fn hermes(home: &Path, instant: u64) -> Vec<Message> {
    let own = if cfg!(windows) {
        home.join("AppData").join("Local").join("hermes")
    } else {
        home.join(".hermes")
    };
    let profiles = listed(&own.join("profiles")).into_iter();
    let homes = profiles.map(|(_, profile, _)| profile).chain([own]);
    let messages = homes.map(|home| {
        read(&home.join("state.db"), |database| {
            let mut messages = Vec::new();
            if let Some(table) = database.table("messages")? {
                let mut left = MAXIMUM_WHOLE_ROWS;
                database.rows_back(&table, WHOLE_ROW_BYTES, |row| {
                    let at = row.real("timestamp").and_then(|seconds| {
                        let at = Duration::try_from_secs_f64(seconds).ok()?;
                        u64::try_from(at.as_millis()).ok()
                    });
                    let typed = row.text("role") == Some("user")
                        && row.text("display_kind").is_none()
                        && row.integer("_compressed_summary").unwrap_or(0) == 0;
                    let session = row.text("session_id").filter(|_| typed).and_then(named);
                    messages.extend(at.zip(session).map(|(at, session)| Message {
                        at,
                        session,
                        directory: None,
                    }));
                    left -= 1;
                    left > 0 && at.is_none_or(|at| since(at, instant))
                })?;
            }
            Ok(messages)
        })
    });
    messages.flatten().collect()
}

/// The session of the last turn MothX began in one of `processes`, the run's. It notes with each turn
/// which process holds it, to the second; the runs of its interface have names of their own.
pub(in crate::sessions) fn mothx_turn(home: &Path, processes: &[RunAnchor]) -> Option<String> {
    let database = data_folder(home, "mothx", ".mothx")
        .join("sessions")
        .join("sessions.db");
    let turns = read(&database, |database| {
        every(database, "session_runtime_leases", |row| {
            let process = u64::try_from(row.integer("owner_pid")?).ok()?;
            let begun = time(row, "acquired_at")?.checked_mul(1_000)?;
            let own = row.text("run_id")?.starts_with("tui_")
                && since(begun, process_started(processes, process)?);
            own.then(|| Some((begun, named(row.text("session_id")?)?)))
                .flatten()
        })
    });
    turns.into_iter().max().map(|(_, session)| session)
}

/// What the state that all programs of OpenClaw share tells.
struct OpenClaw {
    open: Vec<OpenClawDatabase>,
    shown: Vec<OpenClawShown>,
}

/// An agent's database that a process has open. Only one process can have it at a time: a Gateway,
/// or an interface that works without one.
struct OpenClawDatabase {
    agent: String,
    path: PathBuf,
    process: u64,
    opened: u64,
}

/// The conversation that came last to the screen of an interface, of all that show this agent
/// through one Gateway, or of the one that shows it without.
struct OpenClawShown {
    agent: String,
    conversation: String,
    at: u64,
    alone: bool,
}

fn openclaw_state(home: &Path) -> Option<OpenClaw> {
    let state = home.join(".openclaw").join("state").join("openclaw.sqlite");
    let state = read(&state, |database| {
        let open = every(database, "agent_database_leases", |row| {
            Some(OpenClawDatabase {
                agent: row.text("agent_id")?.to_owned(),
                path: PathBuf::from(row.text("path")?),
                process: u64::try_from(row.integer("owner_pid")?).ok()?,
                opened: time(row, "opened_at")?,
            })
        })?;
        let shown = every(database, "config_machine_state", |row| {
            let place = row.text("state_key")?.strip_prefix("tui.lastSession.")?;
            let conversation: String = serde_json::from_str(row.text("value_json")?).ok()?;
            let agent = conversation.split(':').nth(1)?.to_owned();
            let alone = digest(&format!("per-sender\n{agent}\nlocal embedded"));
            Some(OpenClawShown {
                alone: place.starts_with(&alone),
                at: time(row, "updated_at_ms")?,
                agent,
                conversation,
            })
        })?;
        Ok(vec![OpenClaw { open, shown }])
    });
    state.into_iter().next()
}

/// The conversation on the screen of the interface `probe`, where no other can have noted it: of
/// one without a Gateway, or of the only one there is.
pub(in crate::sessions) fn openclaw_conversation(home: &Path, probe: &RunProbe) -> Option<String> {
    let started = unix_milliseconds(probe.anchor.created)?;
    let state = openclaw_state(home)?;
    let own = |open: &&OpenClawDatabase| {
        process_started(&probe.processes, open.process).is_some_and(|own| since(open.opened, own))
    };
    let open: Vec<&OpenClawDatabase> = state.open.iter().filter(own).collect();
    let mut shown = state.shown;
    if let Some(first) = open.first() {
        shown.retain(|shown| shown.alone && open.iter().any(|open| open.agent == shown.agent));
        if shown.is_empty() {
            // Older ones note none, and open the conversation written last by themselves.
            let conversations = openclaw_conversations(&first.path, "updated_at");
            return conversations.into_iter().max().map(|(_, key)| key);
        }
    } else if probe.others.is_empty() {
        shown.retain(|shown| !shown.alone);
    } else {
        return None;
    }
    let last = shown.into_iter().max_by_key(|shown| shown.at)?;
    since(last.at, started).then_some(last.conversation)
}

/// The conversations in the agent's database at `path`, each with the time it has in `column`.
fn openclaw_conversations(path: &Path, column: &str) -> Vec<(u64, String)> {
    read(path, |database| {
        every(database, "session_nodes", |row| {
            Some((time(row, column)?, row.text("session_key")?.to_owned()))
        })
    })
}

/// The last message of each conversation that a Gateway has, which dates it as it takes it, and the
/// conversations that came to the screen of an interface. A person may also write from elsewhere,
/// as from a telephone, so no message counts as what an interface was started with: its directory
/// is that of its agent, where none runs.
pub(super) fn openclaw(home: &Path, instant: u64) -> Vec<Message> {
    let Some(state) = openclaw_state(home) else {
        return Vec::new();
    };
    let shown = state.shown.into_iter().filter(|shown| !shown.alone);
    let shown = shown.map(|shown| Message {
        at: shown.at,
        session: shown.conversation,
        directory: None,
    });
    let sent = state.open.iter().flat_map(|open| {
        let directory = open.path.parent().and_then(Path::to_str);
        let messages = openclaw_conversations(&open.path, "last_interaction_at").into_iter();
        messages.map(move |(at, session)| Message {
            at,
            session,
            directory: Some(directory.unwrap_or_default().to_owned()),
        })
    });
    (shown.chain(sent))
        .filter(|message| since(message.at, instant))
        .collect()
}
