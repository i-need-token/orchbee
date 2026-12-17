//! Await retained Close completion; recovery closes only an unchanged workflow-owned Tab.
use super::{Change, Destination, Engine, error, ownership};
use crate::{
    cli::{Failure, FailureKind, mutation, query, stale_retry},
    local_client::LocalClient,
};
use orchbee_workbench_protocol::{
    ProtocolVersion, SessionId, WorkbenchAction, WorkbenchRequestId, WorkbenchRevision,
    WorkbenchTabCloseRead, WorkbenchTabCloseReadOutcome, WorkbenchTabCloseStatus, WorkbenchTabId,
    WorkbenchTerminalContextId,
};
use serde_json::json;
use std::time::{Duration, Instant};

impl Engine<'_> {
    pub(super) fn close_old(&mut self) -> Result<(), Failure> {
        let Destination::Tab(tab) = &self.destination else {
            return Ok(());
        };
        let Some(old) = &tab.old else {
            return Ok(());
        };
        let (context, old) = (tab.context.clone(), old.tab_id.clone());
        let receipt = self.submit(
            "replace",
            WorkbenchAction::TabClose {
                terminal_context_id: context.clone(),
                tab_id: old.clone(),
                leave_confirmed: false,
            },
        )?;
        let close = receipt
            .close_request_id()
            .and_then(|id| WorkbenchRequestId::parse(id).ok())
            .ok_or_else(|| error(FailureKind::ProtocolInvalid, "invalid-receipt"))?;
        let revision = self.closed(&close, |engine| {
            read_close(
                &mut engine.client,
                &engine.snapshot.session_id,
                &context,
                &old,
                &close,
                engine.deadline,
                engine.signals.poll_fd(),
            )
        })?;
        if let Destination::Tab(tab) = &mut self.destination {
            tab.old = None;
        }
        self.refresh(revision)
    }
    /// Follows the accepted Close `close` through `read` until it finishes, and returns the revision
    /// it finished at. The receipt keeps its last status beside its request, which the accepted step
    /// already recorded, so a signal or the deadline loses neither.
    pub(super) fn closed(
        &mut self,
        close: &WorkbenchRequestId,
        read: impl Fn(&mut Self) -> Result<WorkbenchTabCloseStatus, Failure>,
    ) -> Result<WorkbenchRevision, Failure> {
        loop {
            self.check()?;
            let status = match read(self) {
                Ok(status) => status,
                Err(failure) => {
                    self.check()?;
                    return Err(failure);
                }
            };
            self.receipt.record(
                "replace-status",
                json!({"closeRequestId":close,"status":status}),
            );
            match status {
                WorkbenchTabCloseStatus::Closed { revision } => return Ok(revision),
                WorkbenchTabCloseStatus::Closing { .. } => {
                    self.check()?;
                    self.pause();
                }
                WorkbenchTabCloseStatus::OutcomeUnknown { .. } => {
                    return Err(error(FailureKind::OutcomeUnknown, "close-incomplete"));
                }
                WorkbenchTabCloseStatus::CleanupBlocked { .. }
                | WorkbenchTabCloseStatus::DisposedAwaitingPublication { .. } => {
                    return Err(error(FailureKind::ServiceUnavailable, "close-incomplete"));
                }
            }
        }
    }
    /// Closes the new Tab of an application that failed before that Tab was ready.
    pub(super) fn recover(&mut self) {
        if !matches!(self.receipt.change, Change::Tab { new: Some(_), .. }) {
            return;
        }
        let result = self.recover_known();
        if let Err(failure) = result {
            self.receipt.recovery["failure"] = failure.observation();
            self.receipt.recovery["outcome"] = json!("incomplete");
        }
    }
    fn recover_known(&mut self) -> Result<(), Failure> {
        let expected = self
            .owned
            .first()
            .ok_or_else(|| error(FailureKind::Denied, "ownership-unverified"))?;
        if Instant::now() >= self.total_deadline {
            return Err(error(FailureKind::Timeout, "recovery-expired"));
        }
        let context = &expected.context;
        let mut owned = expected.tab.clone();
        let mut retries = 0;
        let mut refused = None;
        let (mut client, snapshot, receipt) = loop {
            if Instant::now() >= self.total_deadline {
                return Err(error(FailureKind::Timeout, "recovery-expired"));
            }
            // A latched user cancellation cannot interrupt the bounded compensating Close itself.
            // A fresh admission avoids replaying on a retired or uncertain original connection.
            let (mut client, snapshot) = query::stream_snapshot(self.total_deadline, None)?;
            if snapshot.session_id != self.snapshot.session_id {
                return Err(error(FailureKind::Denied, "ownership-unverified"));
            }
            // A launch that failed after the last owned read leaves its failure on the binding,
            // and its files and pages what they reported.
            let fresh = ownership::unchanged_owned(&snapshot, context, &owned)?;
            // A Close refused only because the Session moved on goes again, as the engine's
            // steps do.
            if let Some(failure) = refused.take()
                && fresh == owned
            {
                retries += 1;
                if retries > stale_retry::RETRIES {
                    return Err(failure);
                }
            }
            owned = fresh;
            let result = mutation::submit_action(
                &mut client,
                &snapshot,
                WorkbenchAction::TabClose {
                    terminal_context_id: context.clone(),
                    tab_id: owned.tab_id.clone(),
                    leave_confirmed: false,
                },
                self.total_deadline,
                None,
            );
            match &result {
                Ok(receipt) => self.receipt.record("rollback", receipt.document()),
                Err(failure) => self.receipt.record("rollback", failure.document()),
            }
            match result {
                Ok(receipt) => break (client, snapshot, receipt),
                Err(failure) if stale_retry::stale(&failure) => refused = Some(failure),
                Err(failure) => return Err(failure),
            }
        };
        let close = receipt
            .close_request_id()
            .and_then(|id| WorkbenchRequestId::parse(id).ok())
            .ok_or_else(|| error(FailureKind::ProtocolInvalid, "invalid-receipt"))?;
        self.receipt.recovery = json!({"outcome":"closing","closeRequestId":close});
        loop {
            if Instant::now() >= self.total_deadline {
                return Err(error(FailureKind::Timeout, "recovery-expired"));
            }
            let status = read_close(
                &mut client,
                &snapshot.session_id,
                context,
                &owned.tab_id,
                &close,
                self.total_deadline,
                None,
            )?;
            self.receipt.recovery =
                json!({"outcome":"closing","closeRequestId":close,"status":status});
            match status {
                WorkbenchTabCloseStatus::Closed { .. } => {
                    self.receipt.recovery["outcome"] = json!("closed");
                    return Ok(());
                }
                WorkbenchTabCloseStatus::Closing { .. } => std::thread::sleep(
                    Duration::from_millis(30).min(
                        self.total_deadline
                            .saturating_duration_since(Instant::now()),
                    ),
                ),
                WorkbenchTabCloseStatus::OutcomeUnknown { .. } => {
                    return Err(error(FailureKind::OutcomeUnknown, "close-incomplete"));
                }
                WorkbenchTabCloseStatus::CleanupBlocked { .. }
                | WorkbenchTabCloseStatus::DisposedAwaitingPublication { .. } => {
                    return Err(error(FailureKind::ServiceUnavailable, "close-incomplete"));
                }
            }
        }
    }
}
fn read_close(
    client: &mut LocalClient,
    session: &SessionId,
    context: &WorkbenchTerminalContextId,
    tab: &WorkbenchTabId,
    close: &WorkbenchRequestId,
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<WorkbenchTabCloseStatus, Failure> {
    let outcome = client
        .submit_workbench_tab_close_read_with_wake(
            WorkbenchTabCloseRead {
                protocol_version: ProtocolVersion,
                request_id: query::request_id()?,
                session_id: session.clone(),
                terminal_context_id: context.clone(),
                tab_id: tab.clone(),
            },
            Some(close),
            deadline,
            wake,
        )
        .map_err(|_| error(FailureKind::ServiceUnavailable, "close-incomplete"))?;
    match outcome {
        WorkbenchTabCloseReadOutcome::Available { status, .. } => Ok(status),
        WorkbenchTabCloseReadOutcome::NotClosing { .. }
        | WorkbenchTabCloseReadOutcome::Denied { .. }
        | WorkbenchTabCloseReadOutcome::Unavailable { .. } => {
            Err(error(FailureKind::ServiceUnavailable, "close-incomplete"))
        }
    }
}
