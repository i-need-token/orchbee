//! Locates the record an Agent writes now for one published run, for a Client that shows its
//! conversation, from the same sources that name the run's session: the run table, else the
//! session store, read again each time a Client's conversation stream asks, never otherwise. It
//! names files and reads no conversation: a run table entry, a session store index and the leading
//! line of a Codex record, each bounded as the other sources bound them. A run the sources cannot
//! tell apart from another names nothing.
//!
//! A stream may instead ask for a subagent of that conversation by the subagent's own identity,
//! which Codex and Antigravity record apart, a subagent's own subagents included: its record is
//! named only while the Agent's own files tie the subagent to the conversation the run writes now,
//! and is otherwise absent for the reason the conversation is, or not found.
//!
//! Either record comes with the time the run's own Agent process started. An Agent started again
//! on the same conversation writes on in the same record, which can still show as running what the
//! earlier process took down with it.
//!
//! A conversation the Agent is not in is found by its own identity ([`locate_known`]): the one a
//! resume brings the Agent back to, until a run is found in it, and the one an Agent that left was
//! in. A run that a resume started counts as coming back while it has opened no conversation yet,
//! as an Agent shows its prompt before it has read the one it was started on.
//!
//! - Claude Code: the transcript its run table entry names, and the folder beside it that holds its
//!   subagents' records and large tool results; before the first message there is none.
//! - Codex: the record of the thread `codex` names for the run, so the view follows `/new` and
//!   `/resume`; before the first message there is none. A subagent's thread has a record of its
//!   own, whose leading line names as its `session_id` the user thread at the top of the threads
//!   that started it.
//! - Antigravity: `brain/<id>/.system_generated/logs/transcript_full.jsonl`, else the shorter
//!   `transcript.jsonl` beside it, of the conversation the run holds open. Antigravity creates a
//!   conversation's presence lock, `presence/<id>.lock`, when the conversation starts, at its first
//!   message or side question or at once on `/clear` and `/fork`, never removes or writes it, and
//!   holds it open and locked while it runs that conversation, also after `/resume` returns to an
//!   older one. Every Antigravity process of the account shares these folders, so the conversation
//!   is the one whose lock the run's own processes hold open, as session resume reads it: none
//!   before the first message or side question, and nothing while they hold several; one a side
//!   question started has no record until the first message.
//!
//!   Only the first of two runs that open the same conversation gets its lock. The other holds
//!   none, neither once the first has left nor with its next message, though it writes on in the
//!   same record. It is in the conversation it was last [`Found`] in, which its command line names
//!   or a person's intent led it to, until it holds a lock again. A run that exits lets go of its
//!   lock a few seconds before its process ends, and still counts as in that conversation until
//!   then; one that goes on without a lock is in a conversation nothing names. One that has open
//!   what the person deletes, which takes the conversation's database and folder and leaves the
//!   lock, stays in it, and nothing can be sent there.
//!
//!   As a subagent starts, Antigravity notes it in its conversation's folder as
//!   `.system_generated/subagents/<id>.json` and gives it a folder of its own beside the
//!   conversation's, whose transcript is the subagent's record and which notes the subagents it
//!   starts itself in the same way. A conversation forked from another comes with the parts of the
//!   other's transcript it goes on from, as `forks` finds them, before its own first message too,
//!   and the other's subagents are its own. One the person went back in comes with where it ends
//!   now, until its transcript tells so with the next step.

use super::super::{RunAnchor, RunProbe};
use super::forks::{self, Earlier, Forks};
use super::{claude, codex, identity, listed, unix_milliseconds};
use orchbee_agent_records::{Unnamed, antigravity};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationEarlier,
    AgentConversationName, AgentConversationPresence as Presence,
    AgentConversationProvider as Provider, MAXIMUM_AGENT_CONVERSATION_PATH_BYTES,
};
use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

#[cfg(test)]
mod tests;

/// How far below a conversation its Antigravity subagents are followed: those it started itself are
/// one step down.
const MAXIMUM_SUBAGENT_DEPTH: usize = 8;
/// How long an Antigravity run that let go of its conversation's lock still counts as in it. One
/// that exits needs a few seconds until its process ends.
const LEAVING: Duration = Duration::from_secs(10);
/// How long the Session may take to see whether an Agent runs in a terminal, as after its Server
/// started, before one that it cannot tell counts as none.
const SETTLES: Duration = Duration::from_secs(5);

/// The conversation an Agent run was found in.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Found {
    pub(crate) conversation: AgentConversationName,
    /// Another Antigravity had it open first and holds its lock, so no file tells that this run is in
    /// it.
    pub(crate) shared: bool,
}

impl Found {
    /// In the Antigravity conversation `id`, which another one had open first.
    pub(crate) fn shared(id: &str) -> Self {
        Self {
            conversation: antigravity_name(id.to_owned()),
            shared: true,
        }
    }
}

/// What a run's conversation was located as.
pub(crate) struct Location {
    pub(crate) conversation: AgentConversation,
    /// The conversation the run is in, also where that has no record yet; none for one that is in
    /// none, comes back to one or cannot be told.
    pub(crate) found: Option<Found>,
}

/// What one conversation stream keeps between two locations.
#[derive(Debug, Default)]
pub(crate) struct RecordMemory {
    codex: codex::Headers,
    forks: Forks,
    let_go: LetGo,
    /// The transcript a conversation of Claude Code's was last found in by its identity.
    claude: Option<(String, PathBuf)>,
    last: Option<AgentConversationName>,
    /// Since when the Session has not told whether an Agent runs in the terminal.
    unsettled: Option<Instant>,
}

impl RecordMemory {
    /// The conversation a run was last located in.
    pub(crate) fn last(&self) -> Option<&AgentConversationName> {
        self.last.as_ref()
    }

    /// Whether to wait at `now` for the Session to see whether an Agent runs in the terminal, which
    /// it has when `settled`.
    pub(crate) fn settles(&mut self, settled: bool, now: Instant) -> bool {
        if settled {
            self.unsettled = None;
            return false;
        }
        let since = *self.unsettled.get_or_insert(now);
        now.saturating_duration_since(since) < SETTLES
    }
}

/// Since when an Antigravity run holds no lock any more.
#[derive(Debug, Default)]
struct LetGo(Option<(RunAnchor, Instant)>);

impl LetGo {
    /// Whether `run`, which let go of its conversation's lock and holds none at `now`, may only be on
    /// its way out.
    fn leaves(&mut self, run: RunAnchor, now: Instant) -> bool {
        let since = match self.0 {
            Some((left, since)) if left == run => since,
            _ => now,
        };
        self.0 = Some((run, since));
        now.saturating_duration_since(since) < LEAVING
    }
}

/// Where an Antigravity run is, as its own lock and what was found of it before tell.
#[derive(Debug, Eq, PartialEq)]
enum Stand {
    /// In this conversation, whose lock another holds where it is `shared`.
    In { id: String, shared: bool },
    /// It let go of the lock of this one and took none since.
    LetGo(String),
    /// In none yet, but started to open this one.
    Opens(String),
    /// In none.
    Nowhere,
    /// Its locks cannot be read, or are several.
    Untold,
}

/// Where the run `probe` is that holds the lock of `held`; `taken` tells whether another held that of
/// the conversation its command line names, none where that one is not there.
fn stand(probe: &RunProbe, held: Result<Option<String>, Absence>, taken: Option<bool>) -> Stand {
    let Ok(held) = held else {
        return Stand::Untold;
    };
    match (held, &probe.found, &probe.named) {
        (Some(id), ..) => Stand::In { id, shared: false },
        (
            None,
            Some(Found {
                conversation,
                shared,
            }),
            _,
        ) => {
            let id = conversation.conversation_id.clone();
            if *shared {
                Stand::In { id, shared: true }
            } else {
                Stand::LetGo(id)
            }
        }
        (None, None, Some(named)) => match taken {
            Some(true) => Stand::In {
                id: named.clone(),
                shared: true,
            },
            Some(false) => Stand::Opens(named.clone()),
            None => Stand::Nowhere,
        },
        (None, None, None) => Stand::Nowhere,
    }
}

/// The record the published run `probe` writes now, or that of the subagent `subagent` of its
/// conversation, or why none is named. A run that comes back to a conversation names that one until
/// it has opened one.
pub(crate) fn locate(
    probe: &RunProbe,
    subagent: Option<&str>,
    memory: &mut RecordMemory,
) -> Location {
    let Some(home) = std::env::home_dir() else {
        return Location {
            conversation: absent(Absence::NotFound),
            found: None,
        };
    };
    let mut returns = probe.returns.as_ref().and_then(name);
    let mut found = None;
    let conversation = match probe.provider {
        AgentResumeProvider::ClaudeCode => claude_code(probe),
        AgentResumeProvider::Codex => {
            match codex::current(&home, &probe.run(), &mut memory.codex) {
                Ok((id, record)) => located(Provider::Codex, &id, Some(&record), None, &[]),
                Err(reason) => absent(absence(reason)),
            }
        }
        AgentResumeProvider::Antigravity => {
            let root = antigravity_root(&home);
            match antigravity_stand(&root, probe) {
                Stand::In { id, shared } => {
                    let record = antigravity_record(&root, &id, memory);
                    let conversation = antigravity_name(id);
                    found = Some(Found {
                        conversation,
                        shared,
                    });
                    record
                }
                Stand::LetGo(id) if memory.let_go.leaves(probe.anchor, Instant::now()) => {
                    antigravity_record(&root, &id, memory)
                }
                Stand::Opens(id) => {
                    returns = returns.or(Some(antigravity_name(id)));
                    absent(Absence::NotStarted)
                }
                Stand::Nowhere => absent(Absence::NotStarted),
                Stand::LetGo(_) | Stand::Untold => absent(Absence::NotFound),
            }
        }
        _ => absent(Absence::UnsupportedAgent),
    };
    match (&conversation, returns) {
        (
            AgentConversation::Located {
                provider,
                conversation_id,
                ..
            },
            _,
        ) => {
            let conversation = AgentConversationName {
                provider: *provider,
                conversation_id: conversation_id.clone(),
            };
            memory.last = Some(conversation.clone());
            found.get_or_insert(Found {
                conversation,
                shared: false,
            });
        }
        (
            AgentConversation::Absent {
                reason: Absence::NotStarted | Absence::NotFound,
            },
            Some(back),
        ) if found.is_none() => {
            let known = locate_known(&back, Presence::Returning, subagent, memory);
            return Location {
                conversation: known.unwrap_or(absent(Absence::Returning)),
                found,
            };
        }
        (AgentConversation::Absent { .. }, _) => {}
    }
    let mut conversation = part(&home, conversation, subagent, memory);
    if let AgentConversation::Located {
        agent_started_at, ..
    } = &mut conversation
    {
        *agent_started_at = unix_milliseconds(probe.anchor.created);
    }
    Location {
        conversation,
        found,
    }
}

/// The record of the conversation `known`, or that of the subagent `subagent` of it, while the Agent
/// is not in it, as `presence` says; none for a conversation without a record.
pub(crate) fn locate_known(
    known: &AgentConversationName,
    presence: Presence,
    subagent: Option<&str>,
    memory: &mut RecordMemory,
) -> Option<AgentConversation> {
    let id = known.conversation_id.as_str();
    let home = std::env::home_dir().filter(|_| identity(id))?;
    let conversation = match known.provider {
        Provider::ClaudeCode => {
            let kept = memory.claude.take();
            let transcript = kept
                .filter(|(of, transcript)| of == id && transcript.is_file())
                .map(|(_, transcript)| transcript)
                .or_else(|| claude::recorded(id))?;
            memory.claude = Some((id.to_owned(), transcript.clone()));
            claude_transcript(id, &transcript)
        }
        Provider::Codex => {
            let record = codex::recorded(&home, id, &mut memory.codex)?;
            located(Provider::Codex, id, Some(&record), None, &[])
        }
        Provider::Antigravity => antigravity_record(&antigravity_root(&home), id, memory),
    };
    if matches!(conversation, AgentConversation::Absent { .. }) {
        return None;
    }
    let mut part = part(&home, conversation, subagent, memory);
    if let AgentConversation::Located { agent, .. } = &mut part {
        *agent = presence;
    }
    Some(part)
}

/// The conversation a retained `session` is, where this build locates its Agent's records.
pub(crate) fn name(session: &RetainedAgentSession) -> Option<AgentConversationName> {
    Some(AgentConversationName {
        provider: recording(session.provider())?,
        conversation_id: session.session_id().to_owned(),
    })
}

/// `conversation`, or the record of its subagent `subagent` where one is asked for.
fn part(
    home: &Path,
    conversation: AgentConversation,
    subagent: Option<&str>,
    memory: &mut RecordMemory,
) -> AgentConversation {
    let Some(subagent) = subagent else {
        return conversation;
    };
    match conversation {
        AgentConversation::Located {
            provider: Provider::Antigravity,
            conversation_id,
            earlier,
            ..
        } => {
            let earlier = earlier.iter().map(|part| part.conversation_id.as_str());
            let conversations: Vec<_> = earlier.chain([conversation_id.as_str()]).collect();
            antigravity_subagent(home, &conversations, subagent)
        }
        AgentConversation::Located {
            provider: Provider::Codex,
            conversation_id,
            ..
        } => match codex::subagent(home, &conversation_id, subagent, &mut memory.codex) {
            Some(record) => located(Provider::Codex, subagent, Some(&record), None, &[]),
            None => absent(Absence::NotFound),
        },
        AgentConversation::Located {
            provider: Provider::ClaudeCode,
            ..
        } => absent(Absence::NotFound),
        AgentConversation::Absent { reason } => absent(reason),
    }
}

/// Whether this build locates the records of `provider`.
pub(crate) const fn locates(provider: AgentResumeProvider) -> bool {
    recording(provider).is_some()
}

/// The Agent whose records those of `provider` are, where this build locates them.
const fn recording(provider: AgentResumeProvider) -> Option<Provider> {
    match provider {
        AgentResumeProvider::ClaudeCode => Some(Provider::ClaudeCode),
        AgentResumeProvider::Codex => Some(Provider::Codex),
        AgentResumeProvider::Antigravity => Some(Provider::Antigravity),
        _ => None,
    }
}

const fn absent(reason: Absence) -> AgentConversation {
    AgentConversation::Absent { reason }
}

/// The Panel Agent protocol's reason for a run whose conversation is not named.
const fn absence(reason: Unnamed) -> Absence {
    match reason {
        Unnamed::NotFound => Absence::NotFound,
        Unnamed::NotStarted => Absence::NotStarted,
        Unnamed::SharedDirectory => Absence::SharedDirectory,
    }
}

/// A located record, when its identity and paths are what the Panel Agent protocol carries, of an
/// Agent that is in it; [`locate`] adds when that Agent started, and [`locate_known`] where the
/// Agent is instead.
fn located(
    provider: Provider,
    id: &str,
    record: Option<&Path>,
    directory: Option<&Path>,
    earlier: &[Earlier],
) -> AgentConversation {
    // Whether each path that is there can be carried, and none for one that is not.
    let path = |path: Option<&Path>| match path {
        Some(path) => carried(path).map(Some),
        None => Some(None),
    };
    let earlier: Option<Vec<_>> = earlier.iter().map(carried_earlier).collect();
    match (path(record), path(directory), earlier) {
        (Some(record), Some(directory), Some(earlier)) if identity(id) => {
            AgentConversation::Located {
                provider,
                conversation_id: id.to_owned(),
                agent: Presence::Here,
                record,
                directory,
                agent_started_at: None,
                earlier,
                also_open_in: None,
                ends_at: None,
            }
        }
        _ => absent(Absence::NotFound),
    }
}

fn carried(path: &Path) -> Option<String> {
    path.to_str()
        .filter(|text| {
            (1..=MAXIMUM_AGENT_CONVERSATION_PATH_BYTES).contains(&text.len())
                && !text.contains('\0')
        })
        .map(str::to_owned)
}

fn carried_earlier(part: &Earlier) -> Option<AgentConversationEarlier> {
    Some(AgentConversationEarlier {
        conversation_id: part.conversation.clone(),
        record: carried(&part.record)?,
        directory: carried(&part.folder)?,
        bytes: part.bytes,
    })
}

fn claude_code(probe: &RunProbe) -> AgentConversation {
    match claude::held(&probe.processes) {
        claude::Held::Unknown => absent(Absence::NotFound),
        claude::Held::Unwritten => absent(Absence::NotStarted),
        claude::Held::Written {
            session,
            transcript,
        } => claude_transcript(&session, &transcript),
    }
}

/// The conversation `id` of Claude Code, whose record is `transcript`.
fn claude_transcript(id: &str, transcript: &Path) -> AgentConversation {
    located(
        Provider::ClaudeCode,
        id,
        Some(transcript),
        Some(&transcript.with_extension("")),
        &[],
    )
}

fn antigravity_root(home: &Path) -> PathBuf {
    home.join(".gemini").join("antigravity-cli")
}

const fn antigravity_name(conversation_id: String) -> AgentConversationName {
    AgentConversationName {
        provider: Provider::Antigravity,
        conversation_id,
    }
}

/// The record of the conversation `id` under agy's folder `root`.
fn antigravity_record(root: &Path, id: &str, memory: &mut RecordMemory) -> AgentConversation {
    if deleted(root, id) {
        return absent(Absence::Deleted);
    }
    let record = forks::transcript(root, id);
    let earlier = memory.forks.before(root, id, record.as_deref());
    if record.is_none() && earlier.is_empty() {
        return absent(Absence::NotStarted);
    }
    let mut conversation = located(
        Provider::Antigravity,
        id,
        record.as_deref(),
        Some(&root.join("brain").join(id)),
        &earlier,
    );
    if let AgentConversation::Located { ends_at, .. } = &mut conversation {
        *ends_at = memory.forks.end(root, id, record.as_deref());
    }
    conversation
}

/// The record of `subagent` while the notes of an Antigravity conversation, or of one it was forked
/// from, lead to it: `conversations` names them all.
fn antigravity_subagent(home: &Path, conversations: &[&str], subagent: &str) -> AgentConversation {
    let root = antigravity_root(home);
    let brain = root.join("brain");
    if !identity(subagent)
        || conversations.contains(&subagent)
        || !conversations
            .iter()
            .any(|conversation| antigravity_started(&brain, conversation, subagent))
    {
        return absent(Absence::NotFound);
    }
    match forks::transcript(&root, subagent) {
        Some(record) => located(
            Provider::Antigravity,
            subagent,
            Some(&record),
            Some(&brain.join(subagent)),
            &[],
        ),
        None => absent(Absence::NotStarted),
    }
}

/// Whether `conversation`, or a subagent below it no deeper than [`MAXIMUM_SUBAGENT_DEPTH`], notes
/// `subagent` as one it started. The notes of each are read once, so notes that lead back end.
fn antigravity_started(brain: &Path, conversation: &str, subagent: &str) -> bool {
    let notes = |id: &str| brain.join(id).join(".system_generated").join("subagents");
    let note = format!("{subagent}.json");
    let mut reached = HashSet::from([conversation.to_owned()]);
    let mut level = vec![conversation.to_owned()];
    for _ in 0..MAXIMUM_SUBAGENT_DEPTH {
        if level.iter().any(|id| notes(id).join(&note).is_file()) {
            return true;
        }
        level = level
            .iter()
            .flat_map(|id| listed(&notes(id)))
            .filter_map(|(name, _, metadata)| {
                let id = name.strip_suffix(".json")?;
                (metadata.is_file() && identity(id) && reached.insert(id.to_owned()))
                    .then(|| id.to_owned())
            })
            .collect();
    }
    false
}

/// The conversation the Antigravity run `probe` has open, which may have no record yet, and none
/// before its first or where nothing names it.
pub(crate) fn antigravity_open(probe: &RunProbe) -> Result<Option<Found>, Absence> {
    let home = std::env::home_dir()
        .filter(|_| probe.provider == AgentResumeProvider::Antigravity)
        .ok_or(Absence::NotFound)?;
    match antigravity_stand(&antigravity_root(&home), probe) {
        Stand::In { id, shared } => Ok(Some(Found {
            conversation: antigravity_name(id),
            shared,
        })),
        Stand::LetGo(_) | Stand::Opens(_) | Stand::Nowhere => Ok(None),
        Stand::Untold => Err(Absence::NotFound),
    }
}

/// Whether an Antigravity has the conversation `id` open now that holds its lock: on macOS and Linux
/// only one of the runs `among` counts.
pub(crate) fn antigravity_taken(id: &str, among: &[RunAnchor]) -> bool {
    std::env::home_dir()
        .is_some_and(|home| identity(id) && antigravity::taken(&antigravity_root(&home), id, among))
}

/// Whether the person deleted the Antigravity conversation `id`.
pub(crate) fn antigravity_deleted(id: &str) -> bool {
    std::env::home_dir().is_some_and(|home| identity(id) && deleted(&antigravity_root(&home), id))
}

/// Whether the person deleted the conversation `id`: Antigravity makes a conversation's database and
/// folder before its lock, and removes only those two. What cannot be looked for counts as there.
fn deleted(root: &Path, id: &str) -> bool {
    let there =
        |folder: &str, name: &str| (root.join(folder).join(name).try_exists()).unwrap_or(true);
    there("presence", &format!("{id}.lock"))
        && !there("conversations", &format!("{id}.db"))
        && !there("brain", id)
}

/// Where the Antigravity run `probe` is.
fn antigravity_stand(root: &Path, probe: &RunProbe) -> Stand {
    // Looked for before the run's own lock, so that one it takes meanwhile counts as its own.
    let named = probe.named.as_deref().filter(|_| probe.found.is_none());
    let taken = named.and_then(|id| {
        let database = root.join("conversations").join(format!("{id}.db"));
        (identity(id) && database.is_file()).then(|| antigravity::taken(root, id, &probe.others))
    });
    let held = match antigravity::open_conversation(root, &probe.processes) {
        Ok(id) => Ok(Some(id)),
        Err(Unnamed::NotStarted) => Ok(None),
        Err(reason) => Err(absence(reason)),
    };
    stand(probe, held, taken)
}
