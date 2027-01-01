//! What the files the Agents keep say about the conversations they hold: of each published run on
//! whichever machine, as they were read outside every lock before a capture, and of one on this
//! computer, as `orchbee-agent-records` reads them in the home folder of the Server's own account.
//! The capture rule decides what an entry is worth.

use super::{ProcessSourceEntry, RunProbe};
use crate::agent_files::RunSession;
use orchbee_agent_records::{self as files, Found};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_workbench_protocol::AgentConversationAbsence as Absence;

impl From<RunSession> for ProcessSourceEntry {
    /// What the run's own files say, with the session whose id is one its Agent takes.
    fn from(told: RunSession) -> Self {
        Self {
            anchor: told.run,
            read: told.read,
            session: told.session.and_then(|held| {
                let provider = AgentResumeProvider::from_provider_id(told.agent.id())?;
                let session = RetainedAgentSession::new(provider, &held.id)?;
                Some((
                    held.source,
                    session.in_config_directory(held.config_directory),
                ))
            }),
        }
    }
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
