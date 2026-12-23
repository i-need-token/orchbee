//! A content a command placed in the layout, as its receipt tells: where it sits, which windows
//! show it once they drew the commit, and whether a window's keyboard moved to it. All of it
//! observes the commit, and none undoes or repeats it.

use super::{
    Failure, FailureKind,
    client_control::{Answer, exchange as control},
    command_interrupt::ArmedSignals,
    mutation, query,
};
use crate::local_client::LocalClient;
use orchbee_workbench_protocol::{
    ClientKind, ClientViewAction, ClientViewAvailability, ClientViewControl,
    ClientViewControlReason, ClientViewControlStatus, ClientViewIntent, ClientViewOutcome,
    ClientViewPhase, ClientViewRecord, SessionId, WorkbenchContentId, WorkbenchPanelId,
    WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId, Workspace,
};
use serde_json::{Value, json};
use std::{
    thread,
    time::{Duration, Instant},
};

/// The longest a receipt waits for the windows to draw the commit before it reports them.
const WINDOWS_CATCH_UP: Duration = Duration::from_millis(1_500);

/// Where a commit holds the content.
pub(super) struct PlacedContent {
    pub(super) revision: WorkbenchRevision,
    pub(super) content: WorkbenchContentId,
    pub(super) context: WorkbenchTerminalContextId,
    pub(super) tab: WorkbenchTabId,
    pub(super) panel: WorkbenchPanelId,
}

impl PlacedContent {
    pub(super) fn read(receipt: &mutation::Receipt) -> Result<Self, Failure> {
        let internal = || Failure::new(FailureKind::InternalFailure);
        let id = |name| receipt.id_value(name).ok_or_else(internal);
        Ok(Self {
            revision: receipt.committed_revision().ok_or_else(internal)?,
            content: WorkbenchContentId::parse(id("contentId")?).map_err(|_| internal())?,
            context: WorkbenchTerminalContextId::parse(id("terminalContextId")?)
                .map_err(|_| internal())?,
            tab: WorkbenchTabId::parse(id("tabId")?).map_err(|_| internal())?,
            panel: WorkbenchPanelId::parse(id("panelId")?).map_err(|_| internal())?,
        })
    }

    /// The Session's current windows once each drew the commit, or as they stand when that takes
    /// too long; `None` when they could not be read.
    pub(super) fn windows(
        &self,
        client: &mut LocalClient,
        session: &SessionId,
        deadline: Instant,
        signals: &mut ArmedSignals,
    ) -> Option<Vec<ClientViewRecord>> {
        let until = deadline.min(Instant::now() + WINDOWS_CATCH_UP);
        loop {
            let reply =
                control::exchange(client, session, ClientViewAction::List {}, until, signals);
            let ClientViewOutcome::Listed { clients } = reply.ok()?.outcome else {
                return None;
            };
            let current: Vec<_> = clients
                .into_iter()
                .filter(|window| window.availability == ClientViewAvailability::Current)
                .collect();
            let drawn = current.iter().all(|window| {
                window.view.phase == ClientViewPhase::Unavailable
                    || window.view.workbench_revision >= self.revision
            });
            if drawn || Instant::now() + Duration::from_millis(50) >= until {
                return Some(current);
            }
            thread::sleep(Duration::from_millis(50));
        }
    }

    /// How `window` shows the content, which `workspace` holds: among the Tabs it shows, in the
    /// background of the Workspace it shows, or not known before it drew the commit. A window on
    /// another Workspace is not listed.
    pub(super) fn shown(&self, window: &ClientViewRecord, workspace: &Workspace) -> Option<Value> {
        let selected = &window.view.selection.as_ref()?.terminal_context_id;
        if selected != &self.context && !workspace.holds_terminal_context(selected) {
            return None;
        }
        let shows = if window.view.workbench_revision < self.revision {
            "unknown"
        } else if window
            .view
            .shown_tab_ids
            .as_ref()
            .is_some_and(|shown| shown.ids().contains(&self.tab))
            || window
                .view
                .selection
                .as_ref()
                .is_some_and(|selection| selection.tab_id.as_ref() == Some(&self.tab))
        {
            "shown"
        } else {
            "background"
        };
        Some(json!({
            "clientId": window.client_id.as_str(),
            "kind": window.client_kind.map(kind_token),
            "shows": shows,
        }))
    }

    /// Moves the keyboard of `window` to the content once that window drew it, while `wanted` holds
    /// of its view. A focus that does not apply leaves the content where it is: the receipt says
    /// why, and the command still succeeds.
    pub(super) fn focus(
        &self,
        client: &mut LocalClient,
        session: &SessionId,
        window: &ClientViewRecord,
        wanted: impl Fn(&ClientViewRecord) -> bool,
        deadline: Instant,
        signals: &mut ArmedSignals,
    ) -> Focus {
        let mut window = window.clone();
        for _ in 0..3 {
            if !wanted(&window) {
                return Focus::NotMoved("focus-changed");
            }
            if window.view.workbench_revision < self.revision
                || window.view.phase != ClientViewPhase::Ready
            {
                return Focus::NotMoved("client-not-ready");
            }
            let Ok(operation_id) = query::request_id() else {
                return Focus::NotMoved("internal-failure");
            };
            let answer = control::submit_control(
                client,
                session,
                ClientViewControl {
                    operation_id,
                    client_id: window.client_id.clone(),
                    expected_view_revision: window.view_revision,
                    minimum_workbench_revision: self.revision,
                    intent: ClientViewIntent::ContentFocus {
                        terminal_context_id: self.context.clone(),
                        tab_id: self.tab.clone(),
                        panel_id: self.panel.clone(),
                        content_id: self.content.clone(),
                    },
                },
                deadline,
                signals,
            );
            match answer {
                Ok(answer) if applied(&answer) => return Focus::Moved,
                Ok(answer) if answer.stale_refusal() => {}
                Ok(answer) => return Focus::NotMoved(refused(&answer)),
                Err(failure) => return Focus::NotMoved(failure.kind.as_str()),
            }
            let action = ClientViewAction::Get {
                client_id: window.client_id.clone(),
            };
            match control::exchange(client, session, action, deadline, signals)
                .map(|reply| reply.outcome)
            {
                Ok(ClientViewOutcome::Found { client }) => window = *client,
                _ => return Focus::NotMoved("client-not-found"),
            }
        }
        Focus::NotMoved("stale-view")
    }
}

/// How moving a window's keyboard to a content ended: moved, or why not.
pub(super) enum Focus {
    Moved,
    NotMoved(&'static str),
}

/// A receipt's `focus`; `requested` says that a window was to be asked.
pub(super) fn focus_json(requested: bool, focus: Option<Focus>) -> Value {
    let (moved, reason) = match focus {
        Some(Focus::Moved) => (true, None),
        Some(Focus::NotMoved(reason)) => (false, Some(reason)),
        None => (false, None),
    };
    json!({
        "requested": requested,
        "moved": requested && moved,
        "reason": reason.filter(|_| requested),
    })
}

fn applied(answer: &Answer) -> bool {
    answer.exit_code() == 0
        && matches!(
            answer.reply.as_ref().map(|reply| &reply.outcome),
            Some(ClientViewOutcome::Operation { operation })
                if matches!(operation.status, ClientViewControlStatus::Applied { .. })
        )
}

/// Why a window did not apply a control: its own reason, else how the wait ended.
fn refused(answer: &Answer) -> &'static str {
    match control::refusal_reason(answer.reply.as_ref().map(|reply| &reply.outcome)) {
        Some(reason) => reason_token(reason),
        None => match answer.exit_code() {
            7 => "timeout",
            8 => "outcome-unknown",
            130 => "cancelled",
            5 => "transport-loss",
            _ => "not-applied",
        },
    }
}

/// A window's reason as the receipt names it, in the protocol's words.
const fn reason_token(reason: ClientViewControlReason) -> &'static str {
    match reason {
        ClientViewControlReason::Busy => "busy",
        ClientViewControlReason::ModalOpen => "modal-open",
        ClientViewControlReason::InsufficientSpace => "insufficient-space",
        ClientViewControlReason::StaleView => "stale-view",
        ClientViewControlReason::TargetUnavailable => "target-unavailable",
        ClientViewControlReason::ProjectionUnavailable => "projection-unavailable",
        ClientViewControlReason::Interrupted => "interrupted",
        ClientViewControlReason::ClientDisconnected => "client-disconnected",
        ClientViewControlReason::Expired => "expired",
        ClientViewControlReason::Unsupported => "unsupported",
        ClientViewControlReason::PeekBusy => "peek-busy",
        ClientViewControlReason::AgentPagesDisabled => "agent-pages-disabled",
    }
}

const fn kind_token(kind: ClientKind) -> &'static str {
    match kind {
        ClientKind::Desktop => "desktop",
        ClientKind::Tui => "tui",
    }
}
