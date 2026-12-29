//! Answers the Workbench `workbench.agent-lookup` read: what an Agent offers before a run or beside
//! one, from the Agent itself or its own files, read for the request. A model list and a command
//! list are kept for a minute; a list of earlier conversations is read for each request and kept
//! by nothing. Words the Agent's or the person's files hold are never logged.
//! `../../docs/agent-interface.md#agent-lookups` owns where each answer comes from.
mod commands;
mod models;

use orchbee_workbench_protocol::{
    AgentConversationName, AgentConversationProvider, AgentLookupFailure as Failure,
    AgentLookupKind, AgentLookupOutcome as Outcome, AgentLookupRequest, AgentLookupResult,
    AgentStartOptions, ProtocolVersion, WorkbenchPlacement,
};

use super::LocalTerminalService;
use crate::session_coordinator::earlier_conversations;

/// What the lookups keep between requests.
#[derive(Default)]
pub(super) struct AgentLookups {
    models: models::ModelCache,
    commands: commands::CommandCache,
}

impl LocalTerminalService {
    /// Answers `request`; `offered` says the asking Client named the capability its kind needs.
    pub(crate) fn execute_agent_lookup(
        &self,
        request: AgentLookupRequest,
        offered: bool,
    ) -> AgentLookupResult {
        let lookup = &request.lookup;
        let here = lookup.machine == WorkbenchPlacement::Local;
        let agent = lookup.provider_id.agent().id();
        let outcome = match self.workbench_session_matches(&request.session_id) {
            None => Outcome::Failed {
                reason: Failure::Unavailable,
            },
            Some(false) => Outcome::Failed {
                reason: Failure::Denied,
            },
            Some(true) if !offered => Outcome::Failed {
                reason: Failure::Unsupported,
            },
            // The records of an Agent's earlier conversations are read on this machine only.
            Some(true) if lookup.kind == AgentLookupKind::Conversations => {
                match conversation_provider(agent).filter(|_| here) {
                    Some(provider) => {
                        let mut list = earlier_conversations(provider, lookup.folder.as_str());
                        let open = self.open_conversations(&WorkbenchPlacement::Local);
                        for row in &mut list.conversations {
                            let conversation = AgentConversationName {
                                provider,
                                conversation_id: row.id.clone(),
                            };
                            row.open_in = open.place(&conversation);
                        }
                        Outcome::Conversations {
                            conversations: list,
                        }
                    }
                    None => Outcome::Failed {
                        reason: Failure::Unsupported,
                    },
                }
            }
            Some(true) if agent != "antigravity" => Outcome::Failed {
                reason: Failure::Unsupported,
            },
            Some(true) => match lookup.kind {
                AgentLookupKind::StartOptions if here => Outcome::StartOptions {
                    options: AgentStartOptions {
                        takes: lookup.provider_id.takes().to_vec(),
                        models: self.agy_models(lookup.provider_id),
                        modes: lookup.provider_id.modes().to_vec(),
                    },
                },
                AgentLookupKind::Commands => Outcome::Commands {
                    commands: self
                        .agent_lookups
                        .commands
                        .agy(here.then_some(&lookup.folder)),
                },
                AgentLookupKind::StartOptions | AgentLookupKind::Conversations => Outcome::Failed {
                    reason: Failure::Unsupported,
                },
            },
        };
        AgentLookupResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome,
        }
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
