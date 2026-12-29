//! The `workbench.usage` requests of one Client connection, whose answers wait for the machine asked.

use super::{WorkbenchClientConnection, late_answers::Admitted, unavailable_or_denied};
use crate::local_terminal_service::LocalTerminalService;
use orchbee_workbench_protocol::{
    ProtocolVersion, UsageRequest, UsageResult, WorkbenchRequest, WorkbenchResponse,
};
use std::sync::Arc;

impl WorkbenchClientConnection<'_> {
    /// Answers `request`, waiting for the machine it asks.
    pub(super) fn usage(&self, request: UsageRequest) -> WorkbenchResponse {
        match self.refused_usage(&request) {
            Some(refused) => refused,
            None => answered(&self.service.terminals, request),
        }
    }

    /// What answers `request` once its machine did, or the answer that refuses it before.
    pub(super) fn usage_work(&self, request: &UsageRequest) -> Admitted {
        if let Some(refused) = self.refused_usage(request) {
            return Err(Box::new(refused));
        }
        let (terminals, request) = (Arc::clone(&self.service.terminals), request.clone());
        Ok(Box::new(move || answered(&terminals, request)))
    }

    /// The answer that refuses `request` before any machine is asked.
    fn refused_usage(&self, request: &UsageRequest) -> Option<WorkbenchResponse> {
        let refused = |denied| {
            Some(unavailable_or_denied(
                WorkbenchRequest::Usage(request.clone()),
                denied,
            ))
        };
        if !self.named.workbench_usage || !self.service.policy.read {
            return refused(true);
        }
        match self
            .service
            .terminals
            .workbench_session_matches(&request.session_id)
        {
            Some(true) => None,
            Some(false) => refused(true),
            None => refused(false),
        }
    }
}

/// The answer to `request` once its machine gave one, or why it did not.
fn answered(terminals: &LocalTerminalService, request: UsageRequest) -> WorkbenchResponse {
    WorkbenchResponse::Usage(UsageResult {
        protocol_version: ProtocolVersion,
        outcome: terminals.execute_usage(&request.action),
        request_id: request.request_id,
        session_id: request.session_id,
    })
}
