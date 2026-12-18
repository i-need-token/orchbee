//! Answers the Workbench `workbench.agent-lookup` read: what an Agent offers before a run or beside
//! one, from the Agent itself or its own files, read for the request. A model list and a command
//! list are kept for a minute. Words the Agent's or the person's files hold are never logged.
//! `../../docs/agent-interface.md#agent-lookups` owns where each answer comes from.
mod commands;
mod models;

use orchbee_workbench_protocol::{
    AgentLookupFailure as Failure, AgentLookupKind, AgentLookupOutcome as Outcome,
    AgentLookupRequest, AgentLookupResult, AgentStartOptions, ProtocolVersion, WorkbenchPlacement,
};

use super::LocalTerminalService;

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
        let outcome = match self.workbench_session_matches(&request.session_id) {
            None => Outcome::Failed {
                reason: Failure::Unavailable,
            },
            Some(false) => Outcome::Failed {
                reason: Failure::Denied,
            },
            Some(true) if !offered || lookup.provider_id.agent().id() != "antigravity" => {
                Outcome::Failed {
                    reason: Failure::Unsupported,
                }
            }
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
