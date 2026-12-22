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
//!   question started has no record until the first message. A run that exits lets go of its lock a
//!   few seconds before its process ends, and still counts as in that conversation until then. One
//!   that has open what the person deletes, which takes the conversation's database and folder and
//!   leaves the lock, stays in it, and nothing can be sent there. As a
//!   subagent starts, Antigravity notes it in its conversation's folder as
//!   `.system_generated/subagents/<id>.json` and gives it a folder of its own beside the
//!   conversation's, whose transcript is the subagent's record and which notes the subagents it
//!   starts itself in the same way. A conversation forked from another comes with the parts of the
//!   other's transcript it goes on from, as `forks` finds them, before its own first message too, and
//!   the other's subagents are its own.

use super::super::{RunAnchor, RunProbe};
use super::forks::{self, Earlier, Forks};
use super::{claude, codex, identity, listed, unix_milliseconds};
use orchbee_agent_records::{Unnamed, antigravity::open_conversation};
use orchbee_server::AgentResumeProvider;
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationEarlier,
    AgentConversationProvider as Provider, MAXIMUM_AGENT_CONVERSATION_PATH_BYTES,
};
use std::{
    collections::HashSet,
    path::Path,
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

/// What one conversation stream keeps between two locations.
#[derive(Debug, Default)]
pub(crate) struct RecordMemory {
    codex: codex::Headers,
    forks: Forks,
    antigravity: LastOpen,
}

/// The conversation an Antigravity run was last found in.
#[derive(Debug, Default)]
struct LastOpen {
    held: Option<(RunAnchor, String)>,
    /// Since when the run holds no conversation's lock.
    let_go: Option<Instant>,
}

impl LastOpen {
    /// The conversation `run` is in at `now`, when it holds the lock of `open`.
    fn conversation(
        &mut self,
        run: RunAnchor,
        open: Result<String, Absence>,
        now: Instant,
    ) -> Result<String, Absence> {
        match (open, &self.held) {
            (Err(Absence::NotStarted), Some((held, last))) if *held == run => {
                let since = *self.let_go.get_or_insert(now);
                if now.saturating_duration_since(since) < LEAVING {
                    Ok(last.clone())
                } else {
                    Err(Absence::NotStarted)
                }
            }
            (open, _) => {
                self.let_go = None;
                if let Ok(id) = &open {
                    self.held = Some((run, id.clone()));
                }
                open
            }
        }
    }
}

/// The record the published run `probe` writes now, or that of the subagent `subagent` of its
/// conversation, or why none is named.
pub(crate) fn locate(
    probe: &RunProbe,
    subagent: Option<&str>,
    memory: &mut RecordMemory,
) -> AgentConversation {
    let mut conversation = find(probe, subagent, memory);
    if let AgentConversation::Located {
        agent_started_at, ..
    } = &mut conversation
    {
        *agent_started_at = unix_milliseconds(probe.anchor.created);
    }
    conversation
}

fn find(probe: &RunProbe, subagent: Option<&str>, memory: &mut RecordMemory) -> AgentConversation {
    let Some(home) = std::env::home_dir() else {
        return absent(Absence::NotFound);
    };
    let conversation = match probe.provider {
        AgentResumeProvider::ClaudeCode => claude_code(probe),
        AgentResumeProvider::Codex => {
            match codex::current(&home, &probe.run(), &mut memory.codex) {
                Ok((id, record)) => located(Provider::Codex, &id, Some(&record), None, &[]),
                Err(reason) => absent(absence(reason)),
            }
        }
        AgentResumeProvider::Antigravity => antigravity(&home, probe, memory),
        _ => absent(Absence::UnsupportedAgent),
    };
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
            antigravity_subagent(&home, &conversations, subagent)
        }
        AgentConversation::Located {
            provider: Provider::Codex,
            conversation_id,
            ..
        } => match codex::subagent(&home, &conversation_id, subagent, &mut memory.codex) {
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
    matches!(
        provider,
        AgentResumeProvider::ClaudeCode
            | AgentResumeProvider::Codex
            | AgentResumeProvider::Antigravity
    )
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

/// A located record, when its identity and paths are what the Panel Agent protocol carries;
/// [`locate`] adds when the Agent started.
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
                record,
                directory,
                agent_started_at: None,
                earlier,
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
        } => located(
            Provider::ClaudeCode,
            &session,
            Some(&transcript),
            Some(&transcript.with_extension("")),
            &[],
        ),
    }
}

fn antigravity(home: &Path, probe: &RunProbe, memory: &mut RecordMemory) -> AgentConversation {
    let root = home.join(".gemini").join("antigravity-cli");
    let open = antigravity_conversation(&root, probe);
    let id = match (memory.antigravity).conversation(probe.anchor, open, Instant::now()) {
        Ok(id) if deleted(&root, &id) => return absent(Absence::Deleted),
        Ok(id) => id,
        Err(reason) => return absent(reason),
    };
    let record = forks::transcript(&root, &id);
    let earlier = memory.forks.before(&root, &id, record.as_deref());
    if record.is_none() && earlier.is_empty() {
        return absent(Absence::NotStarted);
    }
    located(
        Provider::Antigravity,
        &id,
        record.as_deref(),
        Some(&root.join("brain").join(&id)),
        &earlier,
    )
}

/// The record of `subagent` while the notes of an Antigravity conversation, or of one it was forked
/// from, lead to it: `conversations` names them all.
fn antigravity_subagent(home: &Path, conversations: &[&str], subagent: &str) -> AgentConversation {
    let root = home.join(".gemini").join("antigravity-cli");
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
/// before its first.
pub(crate) fn antigravity_open(probe: &RunProbe) -> Result<Option<String>, Absence> {
    let home = std::env::home_dir()
        .filter(|_| probe.provider == AgentResumeProvider::Antigravity)
        .ok_or(Absence::NotFound)?;
    match antigravity_conversation(&home.join(".gemini").join("antigravity-cli"), probe) {
        Ok(id) => Ok(Some(id)),
        Err(Absence::NotStarted) => Ok(None),
        Err(reason) => Err(reason),
    }
}

/// Whether the person deleted the Antigravity conversation `id`.
pub(crate) fn antigravity_deleted(id: &str) -> bool {
    std::env::home_dir().is_some_and(|home| {
        identity(id) && deleted(&home.join(".gemini").join("antigravity-cli"), id)
    })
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

/// The conversation whose presence lock the run's processes hold open.
fn antigravity_conversation(root: &Path, probe: &RunProbe) -> Result<String, Absence> {
    open_conversation(root, &probe.processes).map_err(absence)
}
