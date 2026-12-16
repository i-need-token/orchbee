//! The visible Areas of Tabs this window does not focus. Every pane their shown Tabs draw keeps a
//! live viewer, sized to where the window draws it, in the state's companion lane; the focus
//! decides only where keys go. Moving the focus to one of those Areas trades the two lanes'
//! viewers, so nothing detaches or attaches on the way. `apps/orchbee/docs/workbench-client-runtime.md`
//! owns the rules.

use std::sync::Arc;

use orchbee_terminal_protocol::TerminalTextFrame;
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTabId};

use super::super::mailbox::{AdmissionError, CommandMailbox, QueuedCommand, Tagged};
use super::{ClientProjectionStatus, WorkbenchClientUi, WorkbenchClientView};
use crate::read_only_view::ReadOnlyTarget;
use crate::workbench_projection::{ClientContextLocation, ClientPanel, ShownContent};
use crate::workbench_state::{CarrierFailure, ClientPhaseKind, CompanionLeaves};

impl<'a> WorkbenchClientView<'a> {
    /// What `panel` of the visible Area of Tabs at `location` shows in this window.
    pub(crate) fn companion_content<'p>(
        &self,
        location: &ClientContextLocation,
        panel: &'p ClientPanel,
    ) -> Option<ShownContent<'p>> {
        self.state.as_ref()?.companion_content(location, panel)
    }

    /// The frame the live viewer of `panel` drew last, in the visible Area of Tabs at `location`
    /// while it shows `tab` without the focus.
    pub(crate) fn companion_frame(
        &self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
    ) -> Option<&'a TerminalTextFrame> {
        let key = self.state.as_ref()?.companion_pane(location, tab, panel)?;
        self.panes
            .iter()
            .find(|projection| projection.key == key)
            .filter(|projection| projection.status == ClientProjectionStatus::FrameAvailable)
            .and_then(|projection| projection.value.frame())
    }

    /// The terminal `panel` of the visible Area of Tabs at `location` shows, as a read-only view
    /// reads it, while that Area shows `tab` and keeps no viewer of its own coming for the pane.
    pub(crate) fn companion_read_only_target(
        &self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        panel: &ClientPanel,
    ) -> Option<ReadOnlyTarget> {
        self.state
            .as_ref()?
            .companion_view_target(location, tab, panel)
    }
}

impl WorkbenchClientUi {
    /// Brings the companion lane to the visible Areas of Tabs the next frame draws without the
    /// focus: their panes' viewers attach, resize to where they draw, and leave with them.
    pub fn observe_companion_panes(&mut self, observed: &[CompanionLeaves]) {
        // An armed membership recovery owns the mailbox, and a status-only close carrier holds
        // no pane set: the companion lane waits for them as the focus lane's observation does.
        if self.retirement_failure.is_some() || self.retired_membership_attempt_active() {
            return;
        }
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return;
        };
        let sampled_at = self.clock.now();
        let generation = mailbox.attachment_generation();
        let resizes = {
            let Some(state) = self.state.as_mut() else {
                return;
            };
            if state.close_status_only() || state.phase_kind() == ClientPhaseKind::Starting {
                return;
            }
            state.sync_companions(observed, generation, sampled_at);
            state.admit_companion_geometries()
        };
        for (key, geometry) in resizes {
            match mailbox.try_enqueue(QueuedCommand::Resize(Tagged::new(key.clone(), geometry))) {
                Ok(_serial) => {
                    let Some(state) = self.state.as_mut() else {
                        return;
                    };
                    if !state.record_admitted_geometry(&key, geometry) {
                        self.retire(CarrierFailure::Protocol);
                        return;
                    }
                    if let Some(viewport) = self
                        .projections
                        .iter_mut()
                        .find(|projection| projection.key == key)
                        .and_then(|projection| projection.viewport.as_mut())
                    {
                        let effect =
                            viewport.resize(geometry.columns(), geometry.rows(), sampled_at);
                        self.settle_viewport_effect(&mailbox, &key, effect);
                        if self.retirement_failure.is_some() {
                            return;
                        }
                    }
                }
                Err(AdmissionError::Full | AdmissionError::Busy) => {}
                Err(AdmissionError::Closed(closed)) => {
                    self.retire(closed.failure());
                    return;
                }
                Err(
                    AdmissionError::BootstrapPending
                    | AdmissionError::StaleAttachment
                    | AdmissionError::AttachmentGenerationExhausted
                    | AdmissionError::RefreshGenerationExhausted
                    | AdmissionError::Build(_),
                ) => {
                    self.retire(CarrierFailure::Protocol);
                    return;
                }
            }
        }
        self.schedule_companion_reconcile(&mailbox);
    }

    /// Enqueues the companion lane's snapshot while it owes the executor work; a companion
    /// reconcile already queued takes the newer snapshot in its place.
    pub(super) fn schedule_companion_reconcile(&mut self, mailbox: &Arc<CommandMailbox>) {
        if self.retired_membership_attempt_active() {
            return;
        }
        let now = self.clock.now();
        let Some(state) = self.state.as_mut() else {
            return;
        };
        if state.phase_kind() == ClientPhaseKind::Starting || state.close_status_only() {
            return;
        }
        let Some(reconcile) = state.companion_reconcile(now) else {
            return;
        };
        let named = reconcile
            .targets
            .iter()
            .map(|target| target.pane_ref().clone())
            .collect();
        match mailbox.try_enqueue_companion_reconcile(
            reconcile.anchors,
            reconcile.targets,
            reconcile.deadlines,
        ) {
            Ok(_) => state.note_companions_admitted(named),
            Err(AdmissionError::Full | AdmissionError::Busy) => {}
            Err(AdmissionError::Closed(closed)) => self.retire(closed.failure()),
            Err(
                AdmissionError::BootstrapPending
                | AdmissionError::StaleAttachment
                | AdmissionError::AttachmentGenerationExhausted
                | AdmissionError::RefreshGenerationExhausted
                | AdmissionError::Build(_),
            ) => self.retire(CarrierFailure::Protocol),
        }
    }

    /// Moves the focus to the visible Area of Tabs at `location` with every viewer kept, when the
    /// state can hand that Area's viewers to the focus lane now; `None` leaves the move to a
    /// context selection.
    pub(super) fn swap_area_focus(&mut self, location: &ClientContextLocation) -> Option<u64> {
        let mailbox = self.mailbox.as_ref().map(Arc::clone)?;
        let now = self.clock.now();
        let swap = self.state.as_mut()?.swap_area_focus(location, now)?;
        if let Err(closed) = mailbox.swap_area_focus(swap) {
            self.retire(closed.failure());
            return None;
        }
        Some(mailbox.attachment_generation())
    }

    /// Takes the visible Area at `location` out of the companion lane before a context selection
    /// lands there, so its viewers leave ahead of the focus lane's attaches to the same terminals.
    pub(super) fn retire_companion_area(&mut self, location: &ClientContextLocation) {
        let Some(mailbox) = self.mailbox.as_ref().map(Arc::clone) else {
            return;
        };
        let now = self.clock.now();
        if self
            .state
            .as_mut()
            .is_some_and(|state| state.retire_companion_area(location, now))
        {
            self.schedule_companion_reconcile(&mailbox);
        }
    }
}
