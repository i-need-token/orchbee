//! The `workbench.processes` requests of one Client connection. Each `watch` stream holds an
//! interest in what runs in the Session's terminals while it stays open, released when the stream
//! closes or fails or the connection ends; the Server reads the machines only while one is held.

use super::{WorkbenchClientConnection, unavailable_or_denied};
use crate::session_processes::Interest;
use orchbee_workbench_protocol::{
    ProcessesAction, ProcessesFailure, ProcessesOutcome, ProcessesRequest, ProcessesResult,
    ProtocolVersion, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
};
use std::{
    collections::HashMap,
    sync::{Mutex, PoisonError},
};

/// The open `watch` streams of one Client connection, by request.
#[derive(Default)]
pub(super) struct ProcessWatches(Mutex<HashMap<WorkbenchRequestId, Interest>>);

impl ProcessWatches {
    fn hold(&self, request: &WorkbenchRequestId, interest: impl FnOnce() -> Interest) {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .entry(request.clone())
            .or_insert_with(interest);
    }

    /// Releases the interest the stream `request` held, which closed.
    pub(super) fn end(&self, request: &WorkbenchRequestId) {
        let ended = self
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(request);
        drop(ended);
    }
}

impl WorkbenchClientConnection<'_> {
    pub(super) fn processes(&self, request: ProcessesRequest) -> WorkbenchResponse {
        let policy = &self.service.policy;
        let permitted = if request.action.reads() {
            policy.read
        } else {
            policy.manage_terminal_lifecycle
        };
        if !permitted {
            return unavailable_or_denied(WorkbenchRequest::Processes(request), true);
        }
        let terminals = &self.service.terminals;
        let outcome = match terminals.workbench_session_matches(&request.session_id) {
            Some(true) => {
                if let ProcessesAction::Watch { others, .. } = &request.action {
                    self.process_watches.hold(&request.request_id, || {
                        terminals.processes_interest(*others)
                    });
                }
                terminals.execute_processes(&request.action)
            }
            Some(false) => ProcessesOutcome::Failed {
                reason: ProcessesFailure::Denied,
            },
            None => ProcessesOutcome::Failed {
                reason: ProcessesFailure::Unavailable,
            },
        };
        WorkbenchResponse::Processes(ProcessesResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome,
        })
    }
}
