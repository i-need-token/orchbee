//! The files the Agents on this computer keep, as `orchbee-agent-records` reads them in the home
//! folder of the Server's own account: what each published run's own files say about the
//! conversation it holds, read outside every lock before a capture. The capture rule decides what an
//! entry is worth.

use super::{ProcessSourceEntry, RunProbe};
use orchbee_agent_records::{self as files, Found, Seen};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_workbench_protocol::AgentConversationAbsence as Absence;

/// What each probe's own files say, with the session whose id is one its Agent takes.
pub(crate) fn read(probes: &[(RunProbe, Seen)]) -> Vec<ProcessSourceEntry> {
    let Some(home) = std::env::home_dir() else {
        return Vec::new();
    };
    (probes.iter().zip(files::sessions(&home, probes)))
        .map(|((probe, _), session)| ProcessSourceEntry {
            anchor: probe.anchor,
            session: session.and_then(|(source, id)| {
                let provider = AgentResumeProvider::from_provider_id(probe.agent.id())?;
                Some((source, RetainedAgentSession::new(provider, &id)?))
            }),
        })
        .collect()
}

/// The conversation the Antigravity run `probe` has open, which may have no record yet, and none
/// before its first or where nothing names it.
pub(crate) fn antigravity_open(probe: &RunProbe) -> Result<Option<Found>, Absence> {
    files::antigravity_open(&std::env::home_dir().ok_or(Absence::NotFound)?, probe)
}

/// Whether the Agent of `session` may be started with it, by its files on this computer.
pub(crate) fn opens(session: &RetainedAgentSession) -> bool {
    let agent = files::Agent::from_id(session.provider().provider_id());
    (std::env::home_dir().zip(agent))
        .is_none_or(|(home, agent)| files::opens(&home, agent, session.session_id()))
}

/// The program of the edition of Qoder CLI that holds the conversation `id`.
pub(crate) fn qoder_program(id: &str) -> &'static str {
    files::qoder_program(&std::env::home_dir().unwrap_or_default(), id)
}
