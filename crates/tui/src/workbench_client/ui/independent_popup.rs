//! Adapts Client popup controls, capture context, and surface geometry to the exact active
//! popup and its correlated completion. It does not own the popup's physical launch or
//! authorize input to another presentation.

use super::{WorkbenchClientNotice, WorkbenchClientUi};
use orchbee_workbench_protocol::{
    ClientPopupSource, ClientViewCompletionOutcome, ClientViewControl,
    ClientViewControlReason as Reason, ClientViewIntent, ClientViewPhase, SessionId, Snapshot,
    WorkbenchRequestId, WorkbenchRevision,
};
use ratatui::layout::Rect;
use std::time::Duration;

/// How long the notice of a lost popup stays on the status line.
const NOTICE: Duration = Duration::from_secs(5);

impl super::WorkbenchClientView<'_> {
    pub(crate) fn popup(&self) -> Option<crate::independent_popup::PopupView<'_>> {
        self.popup?.view()
    }
    pub(crate) fn popup_capture_claim(&self) -> bool {
        self.popup.is_some_and(|popup| popup.captured())
    }
    pub(crate) fn popup_input_context(
        &self,
    ) -> Option<crate::independent_popup::PopupInputContext> {
        self.popup?.input_context()
    }
}
impl WorkbenchClientUi {
    pub(in crate::workbench_client) fn popup_capture_claim(&self) -> bool {
        self.view().popup_capture_claim()
    }
    pub(in crate::workbench_client) fn popup_captured(&self) -> bool {
        self.popup_capture_claim()
    }
    pub fn popup_surface(
        &mut self,
        surface: crate::independent_popup::PopupSurface,
        pixels: (u16, u16),
    ) {
        self.popup.observe_surface(surface, pixels);
    }
    /// Takes what the popup's run published, and says so when the popup went without being closed.
    pub(super) fn follow_popup(&mut self) -> bool {
        let changed = self.popup.tick();
        if changed && self.popup.failed() {
            self.command_notice.set(
                self.clock
                    .now()
                    .checked_add(NOTICE)
                    .map(|until| (WorkbenchClientNotice::PopupLost, until)),
            );
        }
        changed
    }
    pub(in crate::workbench_client) fn popup_input(
        &mut self,
        id: &WorkbenchRequestId,
        item: &crate::terminal_events::DecodedItem,
    ) {
        self.popup.input(id, item);
    }
    pub(in crate::workbench_client) fn popup_mouse(
        &mut self,
        id: &WorkbenchRequestId,
        content: Rect,
        event: crate::terminal_events::MouseEvent,
    ) {
        self.popup.mouse(id, content, event);
    }
    pub(in crate::workbench_client) fn activate_drawn_popup_close(
        &mut self,
        target: &crate::independent_popup::DrawnPopupClose,
    ) -> bool {
        self.popup.activate_drawn_close(target)
    }
    pub(in crate::workbench_client) fn begin_popup_control(
        &mut self,
        command: &ClientViewControl,
        snapshot: Option<&Snapshot>,
    ) -> Result<(), Reason> {
        match &command.intent {
            ClientViewIntent::PopupClose {} => {
                self.popup.begin_close();
                Ok(())
            }
            ClientViewIntent::CommandPopupOpen { .. } | ClientViewIntent::PopupOpen { .. } => {
                let source = command.intent.popup_source().ok_or(Reason::Unsupported)?;
                let session =
                    self.admit_popup_source(source, command.minimum_workbench_revision, snapshot)?;
                match &command.intent {
                    ClientViewIntent::CommandPopupOpen { spec } => self.popup.begin_configured(
                        session,
                        command.operation_id.clone(),
                        spec.as_ref().clone(),
                    ),
                    ClientViewIntent::PopupOpen { spec } => self.popup.begin_open(
                        session,
                        command.operation_id.clone(),
                        spec.as_ref().clone(),
                    ),
                    // This handler implements its own ClientView intent subset; other intents belong to their feature handlers.
                    _ => Err(Reason::Unsupported),
                }
            }
            // This handler implements its own ClientView intent subset; other intents belong to their feature handlers.
            _ => Err(Reason::Unsupported),
        }
    }
    /// Admits a popup aimed at `source`: no other surface owns the input it would take, the view
    /// is Ready at `minimum` or later, and `source` still names the selected Panel and its
    /// displayed member. Every popup opening, requested remotely or by a local action, passes here.
    pub(in crate::workbench_client) fn admit_popup_source(
        &self,
        source: &ClientPopupSource,
        minimum: WorkbenchRevision,
        snapshot: Option<&Snapshot>,
    ) -> Result<SessionId, Reason> {
        if self.popup_modal_open() {
            return Err(Reason::ModalOpen);
        }
        let (session, view) = self
            .control_observation(false)
            .ok_or(Reason::ProjectionUnavailable)?;
        if view.phase != ClientViewPhase::Ready || view.workbench_revision < minimum {
            return Err(Reason::Busy);
        }
        let selected = view.selection.ok_or(Reason::ProjectionUnavailable)?;
        if selected.terminal_context_id != source.terminal_context_id
            || selected.tab_id.as_ref() != Some(&source.tab_id)
            || selected.panel_id.as_ref() != Some(&source.panel_id)
        {
            return Err(Reason::StaleView);
        }
        let member = self.client_presentation(
            &source.panel_id,
            minimum,
            snapshot.ok_or(Reason::ProjectionUnavailable)?,
        )?;
        if !member
            .presentation
            .as_ref()
            .is_some_and(|current| current.same_member(&source.member))
        {
            return Err(Reason::StaleView);
        }
        Ok(session)
    }
    /// Whether another popup, a dialog, a history view, or a native surface that captures input,
    /// such as the action menu or copy mode, owns the input a new popup would take; Client
    /// overlays and modes are reported by the caller that observes them.
    pub(in crate::workbench_client) fn popup_modal_open(&self) -> bool {
        self.control_modal()
            || crate::tui_composition::project_capture(
                crate::tui_composition::ClientCaptureClaims::default(),
                self.capture_claims(),
            )
            .is_some()
    }
    pub(in crate::workbench_client) fn popup_control_outcome(
        &self,
        command: &ClientViewControl,
    ) -> Option<ClientViewCompletionOutcome> {
        self.popup.completion(
            &command.operation_id,
            command.intent.popup_source().is_some(),
        )
    }
}

#[cfg(test)]
mod tests;
