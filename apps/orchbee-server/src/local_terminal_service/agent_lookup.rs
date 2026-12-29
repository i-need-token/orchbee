//! Answers the Workbench `workbench.agent-lookup` read: what an Agent offers before a run or beside
//! one on the machine the request names, from the Agent itself or its own files there, read for the
//! request. A model list and the person's own commands are kept for a minute; a list of earlier
//! conversations is read for each request and kept by nothing. Words the Agent's or the person's
//! files hold are never logged. Another machine takes as long as its network does, and longer while
//! its node has to start, so a lookup belongs on a thread that may wait.
//! `../../docs/agent-interface.md#agent-lookups` owns where each answer comes from.
mod commands;
mod lately;
mod models;

use lately::Lately;
use orchbee_agent_records::Agent;
use orchbee_workbench_protocol::{
    AgentCommandList, AgentConversationName, AgentConversationPlace, AgentConversationProvider,
    AgentLookup, AgentLookupFailure as Failure, AgentLookupKind, AgentLookupOutcome as Outcome,
    AgentLookupRequest, AgentLookupResult, AgentStartOptions, ProtocolVersion, WorkbenchPlacement,
};
use std::time::Duration;

use super::LocalTerminalService;
use crate::agent_files::Unsaid;

/// How long a machine may take to read an Agent's files, one that starts its process for it included.
const READS_WITHIN: Duration = Duration::from_secs(10);

/// What the lookups keep between requests.
#[derive(Default)]
pub(super) struct AgentLookups {
    /// By the machine and the `--settings` values.
    models: Lately<(WorkbenchPlacement, Vec<String>), models::Listed>,
    /// The person's own, by the machine and the folder.
    commands: Lately<(WorkbenchPlacement, String), AgentCommandList>,
}

impl LocalTerminalService {
    /// Answers `request`; `offered` says the asking Client named the capability its kind needs.
    pub(crate) fn execute_agent_lookup(
        &self,
        request: AgentLookupRequest,
        offered: bool,
    ) -> AgentLookupResult {
        let outcome = match self.workbench_session_matches(&request.session_id) {
            None => Err(Failure::Unavailable),
            Some(false) => Err(Failure::Denied),
            Some(true) if !offered => Err(Failure::Unsupported),
            Some(true) => self.looked_up(&request.lookup),
        };
        AgentLookupResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome: outcome.unwrap_or_else(|reason| Outcome::Failed { reason }),
        }
    }

    fn looked_up(&self, lookup: &AgentLookup) -> Result<Outcome, Failure> {
        let agent = lookup.provider_id.agent().id();
        let machine = &lookup.machine;
        if lookup.kind == AgentLookupKind::Conversations {
            let provider = conversation_provider(agent).ok_or(Failure::Unsupported)?;
            self.reached(machine)?;
            return self.earlier_conversations(machine, provider, lookup.folder.as_str());
        }
        if agent != "antigravity" {
            return Err(Failure::Unsupported);
        }
        self.reached(machine)?;
        Ok(match lookup.kind {
            AgentLookupKind::Commands => {
                let folder = lookup.folder.as_str();
                let key = (machine.clone(), folder.to_owned());
                Outcome::Commands {
                    commands: commands::agy(self.agent_lookups.commands.read(key, || {
                        (self.agent_files).commands(
                            machine,
                            Agent::Antigravity,
                            folder,
                            READS_WITHIN,
                        )
                    })),
                }
            }
            AgentLookupKind::StartOptions | AgentLookupKind::Conversations => {
                Outcome::StartOptions {
                    options: AgentStartOptions {
                        takes: lookup.provider_id.takes().to_vec(),
                        models: self.agy_models(machine, lookup.provider_id),
                        modes: lookup.provider_id.modes().to_vec(),
                    },
                }
            }
        })
    }

    /// Has the node of another machine serve, as the start this looks ahead to would.
    fn reached(&self, machine: &WorkbenchPlacement) -> Result<(), Failure> {
        if *machine == WorkbenchPlacement::Local {
            return Ok(());
        }
        (self.reach_placement(machine))
            .map(drop)
            .map_err(|_| Failure::Unavailable)
    }

    /// The conversations `provider` held in `folder` on `machine`, each with where it is open now.
    fn earlier_conversations(
        &self,
        machine: &WorkbenchPlacement,
        provider: AgentConversationProvider,
        folder: &str,
    ) -> Result<Outcome, Failure> {
        let (mut list, taken) = (self.agent_files)
            .earlier(machine, provider, folder, READS_WITHIN)
            .map_err(|unsaid| match unsaid {
                Unsaid::Unread => Failure::Unsupported,
                Unsaid::Yet | Unsaid::Failed => Failure::Unavailable,
            })?;
        let open = self.open_conversations(machine);
        for row in &mut list.conversations {
            let conversation = AgentConversationName {
                provider,
                conversation_id: row.id.clone(),
            };
            row.open_in = match open.terminal_of(&conversation, None) {
                Some(presentation_id) => {
                    Some(AgentConversationPlace::Presentation { presentation_id })
                }
                None => (taken.contains(&row.id)).then_some(AgentConversationPlace::Outside {}),
            };
        }
        Ok(Outcome::Conversations {
            conversations: list,
        })
    }
}

/// The Agent whose records name its earlier conversations, for the Agent `agent`.
fn conversation_provider(agent: &str) -> Option<AgentConversationProvider> {
    match agent {
        "claude-code" => Some(AgentConversationProvider::ClaudeCode),
        "codex" => Some(AgentConversationProvider::Codex),
        "antigravity" => Some(AgentConversationProvider::Antigravity),
        _ => None,
    }
}
