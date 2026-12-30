//! Closes one Tab, a set of Tabs or a Panel without its confirmation when the Server finds nothing
//! running in it.
//!
//! The confirmation opens first and stays hidden while the Server decides: the Client sends the
//! conditional close, and the Server reads every live terminal that close would end. Accepted,
//! the close goes on as a confirmed one; when the Server answers that the user must confirm, the
//! armed confirmation presents. A set of several Tabs asks the same way with one conditional Start
//! of the whole set. The rules are the Server's; see `docs/native-tab-close-sets.md`. A Controlling
//! Client asks, and so does one whose selected leaf has no terminal it could attach, as when its
//! machine stopped it or it failed or is held, since no Client controls that leaf. A ReadOnly Client
//! always presents the confirmation and sends nothing, and so does one whose lost viewer may attach
//! again, which cannot tell who controls that terminal.
//!
//! While `terminal.confirm_close` is off nobody is asked, so the confirmed close goes out at once,
//! from every Client, and only one that cannot go out presents the confirmation. The Server still
//! refuses a close that would lose unsaved changes.

use super::held_intent::{CloseSubmission, ConfirmedClose};
use super::{ActionBuildError, WorkbenchClientUi};
use crate::workbench_client::mailbox::{CloseAdmissionError, MutationAdmissionError};
use crate::workbench_state::{
    ClientPhaseKind, CloseConfirmationToken, ControllerMode, OPERATION_TOTAL,
    PanelCloseConfirmationToken, WorkbenchClientState,
};
use std::sync::Arc;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Target {
    Tab(CloseConfirmationToken),
    Panel(PanelCloseConfirmationToken),
}

impl WorkbenchClientUi {
    /// Asks the Server whether the just-opened confirmation of `target` may close unasked, keeping
    /// it hidden until the answer. A close the Client cannot send presents the confirmation.
    pub(super) fn begin_idle_close(&mut self, target: Target) {
        if !self.preferences.confirm_close {
            self.close_unasked(target);
            return;
        }
        let asks = self.state.as_ref().is_some_and(|state| {
            matches!(
                state.controller_mode(),
                Some(ControllerMode::Controlling(_))
            ) || state.phase_kind() == ClientPhaseKind::SelectedWithoutAttachment
        });
        if !self.idle_close || !asks {
            return;
        }
        let Some(deadline) = self.clock.now().checked_add(OPERATION_TOTAL) else {
            return;
        };
        let (Some(mailbox), Some(state)) =
            (self.mailbox.as_ref().map(Arc::clone), self.state.as_mut())
        else {
            return;
        };
        let closed = match target {
            Target::Tab(token) => match mailbox.try_enqueue_close_for(
                state,
                deadline,
                &self.clock,
                |state, request_id, asked_at| {
                    state.plan_close_if_idle(token, request_id, deadline, asked_at)
                },
                WorkbenchClientState::begin_close_exchange,
            ) {
                Err(CloseAdmissionError::Closed(closed)) => Some(closed),
                _ => None,
            },
            Target::Panel(token) => match mailbox.try_enqueue_panel_for(
                state,
                deadline,
                &self.clock,
                |state, request_id| {
                    state
                        .plan_panel_close_if_idle(token, request_id, deadline)
                        .map_err(|_| ActionBuildError::Busy)
                },
                |state, operation| {
                    state
                        .begin_panel_close_if_idle(operation)
                        .map_err(|_| ActionBuildError::Busy)
                },
            ) {
                Err(MutationAdmissionError::Closed(closed)) => Some(closed),
                _ => None,
            },
        };
        if let Some(closed) = closed {
            self.retire(closed.failure());
        }
    }

    /// Submits the just-opened confirmation of `target` as if the person had confirmed it, which
    /// `terminal.confirm_close` off stands for.
    fn close_unasked(&mut self, target: Target) {
        let Some(state) = self.state.as_mut() else {
            return;
        };
        let close = match target {
            Target::Tab(token) => {
                state.waive_close_question(token);
                ConfirmedClose::Tab(token)
            }
            Target::Panel(token) => {
                state.waive_panel_close_question(token);
                ConfirmedClose::Panel(token)
            }
        };
        if self.submit_confirmed_close(close) == CloseSubmission::Waiting {
            self.invalidate_close_display();
        }
    }
}
