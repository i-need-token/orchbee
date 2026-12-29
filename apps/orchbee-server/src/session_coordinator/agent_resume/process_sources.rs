//! The files the Agents on this computer keep, as `orchbee-agent-records` reads them in the home
//! folder of the Server's own account: what each published run's own files say about the
//! conversation it holds, read outside every lock before a capture. The capture rule decides what an
//! entry is worth.

use super::{ProcessSourceEntry, RunProbe};
use orchbee_agent_records::{self as files, Found};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_workbench_protocol::AgentConversationAbsence as Absence;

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

/// The conversation the Antigravity run `probe` has open, which may have no record yet, and none
/// before its first or where nothing names it.
pub(crate) fn antigravity_open(probe: &RunProbe) -> Result<Option<Found>, Absence> {
    files::antigravity_open(&std::env::home_dir().ok_or(Absence::NotFound)?, probe)
}

/// The program of the edition of Qoder CLI that holds the conversation `id`.
pub(crate) fn qoder_program(id: &str) -> &'static str {
    files::qoder_program(&std::env::home_dir().unwrap_or_default(), id)
}
