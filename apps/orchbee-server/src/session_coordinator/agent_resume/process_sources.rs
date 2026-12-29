//! The files the Agents on this computer keep, as `orchbee-agent-records` reads them in the home
//! folder of the Server's own account: what each published run's own files say about the
//! conversation it holds, read outside every lock before a capture, and for a conversation view the
//! record of that conversation and what the run's files say of the run itself. The capture rule
//! decides what an entry is worth.

use super::{ProcessSourceEntry, RunProbe};
use crate::session_coordinator::HostAgentRun;
use orchbee_agent_records::{
    self as files, AntigravityRun, Found, Location, RecordMemory as Records, RunAnchor,
};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_workbench_protocol::{
    AgentConversation, AgentConversationAbsence as Absence, AgentConversationList,
    AgentConversationName, AgentConversationPresence as Presence, AgentConversationProvider,
};
use std::time::{Duration, Instant};

/// How long the Session may take to see whether an Agent runs in a terminal, as after its Server
/// started, before one that it cannot tell counts as none.
const SETTLES: Duration = Duration::from_secs(5);

/// What one conversation stream keeps between two locations.
#[derive(Debug, Default)]
pub(crate) struct RecordMemory {
    records: Records,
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

/// The entry each probe's own files give, if any, whose id is one its Agent takes.
pub(crate) fn read(probes: &[RunProbe]) -> Vec<ProcessSourceEntry> {
    let Some(home) = std::env::home_dir() else {
        return Vec::new();
    };
    probes
        .iter()
        .filter_map(|probe| {
            let (kind, id) = files::session(&home, probe)?;
            let provider = AgentResumeProvider::from_provider_id(probe.agent.id())?;
            Some(ProcessSourceEntry {
                anchor: probe.anchor,
                session: RetainedAgentSession::new(provider, &id)?,
                kind,
            })
        })
        .collect()
}

/// The record the published run `probe` writes now, or that of the subagent `subagent` of its
/// conversation, or why none is named.
pub(crate) fn locate(
    probe: &RunProbe,
    subagent: Option<&str>,
    memory: &mut RecordMemory,
) -> Location {
    let Some(home) = std::env::home_dir() else {
        return Location {
            conversation: AgentConversation::Absent {
                reason: Absence::NotFound,
            },
            found: None,
            recorded: false,
        };
    };
    let location = files::locate(&home, probe, subagent, &mut memory.records);
    if let Some(found) = location.found.as_ref().filter(|_| location.recorded) {
        memory.last = Some(found.conversation.clone());
    }
    location
}

/// The record of the conversation `known`, or that of the subagent `subagent` of it, while the Agent
/// is not in it, as `presence` says; none for a conversation without a record.
pub(crate) fn locate_known(
    known: &AgentConversationName,
    presence: Presence,
    subagent: Option<&str>,
    memory: &mut RecordMemory,
) -> Option<AgentConversation> {
    let home = std::env::home_dir()?;
    files::locate_known(&home, known, presence, subagent, &mut memory.records)
}

/// The conversation the Antigravity run `probe` has open, which may have no record yet, and none
/// before its first or where nothing names it.
pub(crate) fn antigravity_open(probe: &RunProbe) -> Result<Option<Found>, Absence> {
    files::antigravity_open(&std::env::home_dir().ok_or(Absence::NotFound)?, probe)
}

/// Whether an Antigravity has the conversation `id` open now that holds its lock: on macOS and Linux
/// only one of the runs `among` counts.
pub(crate) fn antigravity_taken(id: &str, among: &[RunAnchor]) -> bool {
    std::env::home_dir().is_some_and(|home| files::antigravity_taken(&home, id, among))
}

/// Whether the person deleted the Antigravity conversation `id`.
pub(crate) fn antigravity_deleted(id: &str) -> bool {
    std::env::home_dir().is_some_and(|home| files::antigravity_deleted(&home, id))
}

/// What `run`'s own files say of it, and only with `asks` where the system has to tell its log.
pub(crate) fn antigravity_run(run: HostAgentRun, asks: bool) -> Option<AntigravityRun> {
    files::antigravity_run(&std::env::home_dir()?, anchor(run), asks)
}

/// Whether `run` started so lately that its log may not be there yet.
pub(crate) fn antigravity_starting(run: HostAgentRun) -> bool {
    files::antigravity_starting(anchor(run))
}

fn anchor(run: HostAgentRun) -> RunAnchor {
    RunAnchor {
        pid: run.pid(),
        created: run.created(),
    }
}

/// The conversations `provider` held in `folder` on this machine, the most recently active first.
pub(crate) fn earlier_conversations(
    provider: AgentConversationProvider,
    folder: &str,
) -> AgentConversationList {
    std::env::home_dir().map_or_else(
        || AgentConversationList {
            conversations: Vec::new(),
            more: false,
        },
        |home| files::earlier_conversations(&home, provider, folder),
    )
}

/// The program of the edition of Qoder CLI that holds the conversation `id`.
pub(crate) fn qoder_program(id: &str) -> &'static str {
    files::qoder_program(&std::env::home_dir().unwrap_or_default(), id)
}
