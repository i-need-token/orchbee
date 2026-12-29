//! The `workbench.agent-lookup` requests of one Client connection, whose answers wait for the Agent's
//! machine, and for the Agent itself where it lists its models.

use super::{WorkbenchClientConnection, late_answers::Admitted, unavailable_or_denied};
use orchbee_workbench_protocol::{
    AgentLookupKind, AgentLookupRequest, WorkbenchRequest, WorkbenchResponse,
};
use std::sync::Arc;

impl WorkbenchClientConnection<'_> {
    /// Answers `request`, waiting for what it asks.
    pub(super) fn agent_lookup(&self, request: &AgentLookupRequest) -> WorkbenchResponse {
        match self.agent_lookup_work(request) {
            Ok(work) => work(),
            Err(refused) => *refused,
        }
    }

    /// What answers `request`, or the answer that refuses it before anything is asked.
    pub(super) fn agent_lookup_work(&self, request: &AgentLookupRequest) -> Admitted {
        if !self.service.policy.read {
            let request = WorkbenchRequest::AgentLookup(request.clone());
            return Err(Box::new(unavailable_or_denied(request, true)));
        }
        // A lookup runs only for a Client that reads its answer.
        let offered = match request.lookup.kind {
            AgentLookupKind::StartOptions => self.named.agent_start_choices,
            AgentLookupKind::Commands => self.named.agent_command_list,
            AgentLookupKind::Conversations => self.named.agent_earlier_conversations,
        };
        let (terminals, request) = (Arc::clone(&self.service.terminals), request.clone());
        Ok(Box::new(move || {
            WorkbenchResponse::AgentLookup(terminals.execute_agent_lookup(request, offered))
        }))
    }
}
