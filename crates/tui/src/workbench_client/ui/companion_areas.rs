//! The visible Areas of Tabs this window does not focus. Every pane their shown Tabs draw keeps a
//! live viewer, sized to where the window draws it, in the state's companion lane; the focus
//! decides only where keys go. Moving the focus to one of those Areas trades the two lanes'
//! viewers, so nothing detaches or attaches on the way. `apps/orchbee/docs/workbench-client-runtime.md`
//! owns the rules.

use std::sync::Arc;

use orchbee_terminal_protocol::TerminalTextFrame;
use orchbee_workbench_protocol::{
    ClientPanelDirection, WorkbenchPanelId, WorkbenchTabId, WorkbenchTerminalContextId,
};

use super::super::mailbox::{AdmissionError, CommandMailbox, QueuedCommand, Tagged};
use super::{ClientProjectionStatus, WorkbenchClientUi, WorkbenchClientView};
use crate::read_only_view::ReadOnlyTarget;
use crate::workbench_projection::{ClientContextLocation, ClientPanel, ShownContent};
use crate::workbench_state::{CarrierFailure, ClientPhaseKind, CompanionLeaves};

impl WorkbenchClientUi {
    /// Follows the Area of Tabs the focus shows in its place in the layout of `areas`: the layout
    /// keeps it from now on when the window is too small for every Area. A folded Area the focus
    /// shows over the layout changes nothing.
    pub fn observe_layout_focus(&mut self, areas: &crate::tui_layout::ShellAreas) {
        self.layout_areas = Some(*areas);
        let placed = {
            let view = self.view();
            view.docked_layout(areas)
                .zip(view.shown_area_id())
                .is_some_and(|(layout, focused)| layout.place(focused).is_some())
        };
        if placed && let Some(state) = self.state.as_mut() {
            state.note_layout_focus();
        }
    }

    /// `Ctrl+b Z`: maximizes the Area of Tabs this window focuses in its layout over the others,
    /// or restores them; on a floating window, expands it over the layout or returns it to its
    /// box.
    pub(super) fn toggle_area_zoom(&mut self) -> super::ClientActionDisposition {
        if self
            .state
            .as_ref()
            .is_some_and(|state| state.cache().shows_floating_area())
        {
            return self.resize_floating_area();
        }
        if self
            .state
            .as_mut()
            .is_some_and(crate::workbench_state::WorkbenchClientState::toggle_area_maximize)
        {
            return super::ClientActionDisposition::LayoutChanged;
        }
        self.note_action_menu_unavailable();
        super::ClientActionDisposition::KeepNavigator
    }

    /// `Ctrl+b` and an arrow at the focused Panel's edge: focuses the Area of Tabs beside the
    /// focused one on `direction`'s side, the one that shares the most of that edge.
    pub(super) fn cross_area(
        &mut self,
        direction: crate::client_view::PanelDirection,
    ) -> super::ClientActionDisposition {
        use crate::client_view::PanelDirection;
        let direction = match direction {
            PanelDirection::Left => ClientPanelDirection::Left,
            PanelDirection::Right => ClientPanelDirection::Right,
            PanelDirection::Up => ClientPanelDirection::Up,
            PanelDirection::Down => ClientPanelDirection::Down,
        };
        // A maximized Area covers the others but still has them beside it: reaching one
        // restores the layout.
        let target = self.layout_areas.and_then(|areas| {
            let view = self.view();
            let layout = view.restored_layout(&areas)?;
            let from = layout.place(view.shown_area_id()?)?;
            area_beyond(&layout, from, direction).cloned()
        });
        let location = target.and_then(|area| {
            let state = self.state.as_ref()?;
            state
                .cache()
                .location_of(&area)
                .filter(|location| state.selectable_location(location))
        });
        if let Some(location) = location {
            self.select_location(location);
        }
        super::ClientActionDisposition::KeepNavigator
    }
}

/// The Area of Tabs of `layout` that a move of the focus past the `direction` edge of the place
/// `from` reaches: the nearest beyond that edge, then the one that shares the most of it.
pub(super) fn area_beyond(
    layout: &crate::tui_layout::DockedLayout,
    from: ratatui::layout::Rect,
    direction: ClientPanelDirection,
) -> Option<&WorkbenchTerminalContextId> {
    layout
        .places
        .iter()
        .filter_map(|(area, place)| {
            let (gap, overlap) = match direction {
                ClientPanelDirection::Left => (
                    from.x.checked_sub(place.right())?,
                    span_overlap((from.y, from.bottom()), (place.y, place.bottom())),
                ),
                ClientPanelDirection::Right => (
                    place.x.checked_sub(from.right())?,
                    span_overlap((from.y, from.bottom()), (place.y, place.bottom())),
                ),
                ClientPanelDirection::Up => (
                    from.y.checked_sub(place.bottom())?,
                    span_overlap((from.x, from.right()), (place.x, place.right())),
                ),
                ClientPanelDirection::Down => (
                    place.y.checked_sub(from.bottom())?,
                    span_overlap((from.x, from.right()), (place.x, place.right())),
                ),
            };
            (overlap > 0).then_some((gap, std::cmp::Reverse(overlap), area))
        })
        .min_by_key(|(gap, overlap, _)| (*gap, *overlap))
        .map(|(_, _, area)| area)
}

/// How many cells the spans `a` and `b`, each a start and an end, share.
fn span_overlap(a: (u16, u16), b: (u16, u16)) -> u16 {
    a.1.min(b.1).saturating_sub(a.0.max(b.0))
}

impl<'a> WorkbenchClientView<'a> {
    /// The Area of Tabs the current Workspace's layout splits that this window focused last in
    /// its place.
    pub(crate) fn layout_focus(&self) -> Option<&WorkbenchTerminalContextId> {
        self.state.as_ref()?.layout_focus()
    }

    /// Whether this window maximized an Area of Tabs of the current Workspace's layout over the
    /// others.
    pub(crate) fn area_maximized(&self) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.maximized_area().is_some())
    }

    /// The name of the current Workspace's Area of Tabs `terminal_context_id`: the label of the
    /// Tab it shows in this window, with every Tab it holds.
    pub(crate) fn area_title(
        &self,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) -> Option<(String, Vec<WorkbenchTabId>)> {
        let state = self.state.as_ref()?;
        let area = state.companion_area(&state.area_location(terminal_context_id)?)?;
        Some((
            area.tab().display_label(area.shown()).into_owned(),
            area.tabs()
                .iter()
                .map(|shown| shown.tab_id().clone())
                .collect(),
        ))
    }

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

    /// Whether `panel` of the visible Area of Tabs at `location`, while it shows `tab`, holds no
    /// viewer because the Server had no room for one.
    pub(crate) fn companion_waits_for_room(
        &self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
    ) -> bool {
        self.state
            .as_ref()
            .is_some_and(|state| state.companion_waits_for_room(location, tab, panel))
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
