//! What this window asked the Server to do with a row and still awaits: an end, a forward, or a
//! forward's end. Several can be on their way at once. A failure is said at the row; what came of
//! an end, and of a request whose answer was lost, the list says.

use super::super::WorkbenchClientUi;
use crate::processes_page::values::{Act, RowKey};
use crate::workbench_port::PendingReply;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    ProcessesAction, ProcessesFailure, ProcessesOutcome, ProcessesRequest, ProtocolVersion,
    WorkbenchContentId, WorkbenchRequest, WorkbenchResponse,
};
use std::time::Duration;

/// How long one request waits for its answer.
const REPLY: Duration = Duration::from_secs(30);

pub(super) struct Asked {
    content: WorkbenchContentId,
    row: RowKey,
    /// What the person asked for, which a forward may only be a step of.
    act: Act,
    request: ProcessesRequest,
    reply: Box<dyn PendingReply>,
    pub(super) deadline: Instant,
}

impl WorkbenchClientUi {
    /// Sends `action` for `act` on `row` of the page `content`, unless the same is on its way. The
    /// row says so when it cannot go out.
    pub(super) fn ask_processes(
        &mut self,
        content: &WorkbenchContentId,
        row: &RowKey,
        act: Act,
        action: ProcessesAction,
    ) {
        let asked = &self.processes.asked;
        if asked
            .iter()
            .any(|asked| asked.row == *row && asked.request.action == action)
        {
            return;
        }
        let sent = self.send_processes(content, row, act, action).is_some();
        let Some(page) = self.processes.pages.get_mut(content) else {
            return;
        };
        if !sent {
            page.note_failed(row.clone(), act, ProcessesFailure::Unavailable);
        } else if matches!(act, Act::Stop | Act::EndProcess) {
            page.note_ending(row.clone(), act);
        }
    }

    fn send_processes(
        &mut self,
        content: &WorkbenchContentId,
        row: &RowKey,
        act: Act,
        action: ProcessesAction,
    ) -> Option<()> {
        let request = ProcessesRequest {
            protocol_version: ProtocolVersion,
            request_id: self
                .mailbox
                .as_ref()?
                .allocate_workbench_request_id()
                .ok()?,
            session_id: self.state.as_ref()?.cache().session_id().clone(),
            action,
        };
        let deadline = self.clock.now() + REPLY;
        let reply = self
            .processes
            .origin
            .as_ref()?
            .request(&WorkbenchRequest::Processes(request.clone()), deadline)
            .ok()?;
        self.processes.asked.push(Asked {
            content: content.clone(),
            row: row.clone(),
            act,
            request,
            reply,
            deadline,
        });
        Some(())
    }

    /// Settles the answers that came.
    pub(super) fn settle_processes_requests(&mut self) {
        let mut at = 0;
        while let Some(asked) = self.processes.asked.get(at) {
            let Some(reply) = asked.reply.poll() else {
                at += 1;
                continue;
            };
            let asked = self.processes.asked.remove(at);
            self.settle_asked(&asked, reply);
            self.processes.changed = true;
        }
    }

    fn settle_asked(&mut self, asked: &Asked, reply: Result<WorkbenchResponse, bool>) {
        let outcome = match reply {
            Ok(WorkbenchResponse::Processes(result)) if result.answers(&asked.request) => {
                Some(result.outcome)
            }
            Err(false) => Some(ProcessesOutcome::Failed {
                reason: ProcessesFailure::Unavailable,
            }),
            // It may have been done all the same.
            Ok(_) | Err(true) => None,
        };
        // What runs in the terminal changed since it was listed, so nobody was asked yet.
        let asks = matches!(
            outcome,
            Some(ProcessesOutcome::Failed {
                reason: ProcessesFailure::EndsTerminal,
            })
        ) && self.ask_before_ending(&asked.content, &asked.row, true);
        let now = self.clock.now();
        let page = self.processes.pages.get_mut(&asked.content);
        match outcome {
            Some(ProcessesOutcome::Failed { reason }) => {
                if let Some(page) = page {
                    if asks || reason == ProcessesFailure::Gone {
                        page.forget_action(&asked.row);
                    } else {
                        page.note_failed(asked.row.clone(), asked.act, reason);
                    }
                }
            }
            Some(ProcessesOutcome::Forwarded { forward }) => {
                if asked.act == Act::OpenInSystemBrowser {
                    self.browse_forwarded(forward.local_port);
                }
            }
            Some(ProcessesOutcome::Ended { .. }) | None => {
                if let Some(page) = page {
                    page.note_ended(&asked.row, now);
                }
            }
            Some(ProcessesOutcome::Current { .. } | ProcessesOutcome::Unforwarded {}) => {}
        }
    }
}
