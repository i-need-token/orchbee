//! The visible Areas of Tabs this window does not focus. Each holds a live viewer for every pane
//! its shown Tab draws, sized to where the window draws it, so the focus decides only where keys
//! go: moving it to one of them hands that Area's viewers to the focus lane and gives the Area it
//! left the focus lane's, with no viewer detached or attached on the way.
//!
//! The companion lane is kept apart from the focus lane's records, which every membership, switch
//! and setup flow reads as one epoch. Its anchors take the generation the mailbox last minted
//! without advancing it, so the focus lane's generation order is never disturbed, and every event
//! for an incarnation this lane holds, or dropped before its setup finished, settles here.

use std::collections::VecDeque;

use orchbee_client_exchange::time::Instant;
use orchbee_client_server_protocol::Geometry;
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTabId, WorkerId};

use super::{
    AttachedPane, AttachmentKey, ClientPhase, ControllerMode, CreateTerminalProvenance,
    FrameIdentity, OperationDeadlines, PaneFault, PaneKey, PaneRecord, PaneRef,
    REFUSED_ATTACH_PAUSES, ReadyAttachment, ReconcileTarget, RefusalRetry, SelectedTab,
    SetupEventDisposition, WorkbenchClientState,
};
use crate::workbench_projection::{
    ClientContextLocation, ClientPanel, ClientTab, ShownContent, project_native_context_tabs,
};

/// What the window draws of one visible Area of Tabs it does not focus: the Tab it shows and each
/// leaf's `(panel_id, panel_index, geometry)`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CompanionLeaves {
    pub(crate) location: ClientContextLocation,
    pub(crate) tab: WorkbenchTabId,
    pub(crate) leaves: Vec<(WorkbenchPanelId, usize, Geometry)>,
}

/// A visible Area of Tabs this window does not focus, as it draws there: its Tabs, the one it
/// shows, which this window showed there last, and the Panel of that Tab it focused there last.
#[derive(Clone, Debug)]
pub(crate) struct CompanionArea {
    pub(crate) location: ClientContextLocation,
    tabs: Vec<ClientTab>,
    shown: usize,
    pub(crate) active_panel: Option<usize>,
}

impl CompanionArea {
    /// The Area's Tabs in their order.
    pub(crate) fn tabs(&self) -> &[ClientTab] {
        &self.tabs
    }

    /// The index among the Area's Tabs of the one it shows.
    pub(crate) const fn shown(&self) -> usize {
        self.shown
    }

    /// The Tab the Area shows.
    pub(crate) fn tab(&self) -> &ClientTab {
        &self.tabs[self.shown]
    }
}

/// The most pane viewers the companion lane holds at once, so the focused Area keeps room under
/// the Host's viewer and controller bounds. A pane past it shows its Area's card instead.
const MAXIMUM_COMPANION_PANES: usize = 12;

/// How many dropped incarnations the lane remembers, so a setup proof that lands after its record
/// left settles as superseded instead of as a protocol fault.
const TOMBSTONES: usize = 64;

/// The visible unfocused Areas, their anchors and the pane records under them.
#[derive(Debug, Default)]
pub(crate) struct CompanionLane {
    /// Each visible unfocused Area with the anchor its shown Tab's viewers carry.
    areas: Vec<(ClientContextLocation, AttachmentKey)>,
    /// Every record under those anchors, and departing records of anchors no longer shown that
    /// still hold a viewer.
    records: Vec<PaneRecord>,
    deadlines: Option<OperationDeadlines>,
    /// The incarnations the last admitted reconcile snapshot named.
    admitted: Vec<PaneRef>,
    tombstones: VecDeque<PaneRef>,
}

/// What the companion lane asks the executor for: the anchors it manages, the incarnations it
/// wants attached and the episode's deadline.
pub(crate) struct CompanionReconcile {
    pub(crate) anchors: Vec<AttachmentKey>,
    pub(crate) targets: Vec<ReconcileTarget>,
    pub(crate) deadlines: OperationDeadlines,
}

/// A focus move between visible Areas that kept every viewer: the focus lane's new admission and
/// the companion lane's, which the mailbox installs together.
pub(crate) struct AreaSwap {
    pub(crate) desired: PaneKey,
    pub(crate) focus_panes: Vec<PaneRef>,
    pub(crate) companion_anchors: Vec<AttachmentKey>,
    pub(crate) companion_panes: Vec<PaneRef>,
}

impl CompanionLane {
    pub(super) fn record(&self, key: &PaneRef) -> Option<&PaneRecord> {
        self.records
            .iter()
            .find(|record| &record.key == key.pane() && record.incarnation == key.incarnation())
    }

    pub(super) fn record_mut(&mut self, key: &PaneRef) -> Option<&mut PaneRecord> {
        self.records
            .iter_mut()
            .find(|record| &record.key == key.pane() && record.incarnation == key.incarnation())
    }

    fn anchor_of(&self, location: &ClientContextLocation) -> Option<&AttachmentKey> {
        self.areas
            .iter()
            .find(|(shown, _)| shown == location)
            .map(|(_, anchor)| anchor)
    }

    fn anchors(&self) -> Vec<AttachmentKey> {
        let mut anchors: Vec<AttachmentKey> = self.areas.iter().map(|(_, a)| a.clone()).collect();
        for record in &self.records {
            if !anchors.contains(record.key.anchor()) {
                anchors.push(record.key.anchor().clone());
            }
        }
        anchors
    }

    fn targets(&self) -> impl Iterator<Item = &PaneRecord> {
        self.records.iter().filter(|record| Self::wants(record))
    }

    /// Whether the lane wants `record` attached now: a pane whose attach found nothing to serve its
    /// terminal [waits for its next turn](Self::retry_unavailable).
    fn wants(record: &PaneRecord) -> bool {
        !record.departing
            && record.attachable()
            && record.retryable()
            && record.fault != Some(PaneFault::AttachUnavailable)
    }

    fn tombstone(&mut self, key: PaneRef) {
        if self.tombstones.len() == TOMBSTONES {
            self.tombstones.pop_front();
        }
        self.tombstones.push_back(key);
    }

    /// A departing record that never held a viewer leaves now; a setup proof that still lands for
    /// it settles as superseded.
    fn drop_unattached_departing(&mut self) {
        let dropped: Vec<PaneRef> = self
            .records
            .iter()
            .filter(|record| record.departing && !record.attached())
            .map(PaneRecord::pane_ref)
            .collect();
        self.records
            .retain(|record| !record.departing || record.attached());
        for key in dropped {
            self.tombstone(key);
        }
    }

    /// A change of what the lane wants opens a new convergence episode once the last one ended,
    /// which re-arms the panes the last one parked.
    fn open_episode(&mut self, sampled_at: Instant) {
        if self
            .deadlines
            .is_none_or(|deadlines| deadlines.total() <= sampled_at)
        {
            self.reattach(sampled_at);
        }
    }

    /// Opens a new convergence episode in which the panes that found nothing to serve them, or not
    /// in time, try again, and those that lost their viewer while they held the focus.
    fn reattach(&mut self, sampled_at: Instant) {
        self.deadlines = OperationDeadlines::from_sample(sampled_at);
        for record in &mut self.records {
            if matches!(
                record.fault,
                Some(
                    PaneFault::ConvergenceExpired
                        | PaneFault::AttachUnavailable
                        | PaneFault::ViewerLost
                )
            ) {
                record.fault = None;
                record.refusal = RefusalRetry::default();
            }
        }
    }

    /// Has a pane whose attach found nothing to serve its terminal, as while its machine is away,
    /// ask again after each of [`REFUSED_ATTACH_PAUSES`]. After them it parks like a pane the
    /// episode did not attach, until something serves its terminal again.
    fn retry_unavailable(&mut self, now: Instant) {
        for record in &mut self.records {
            if record.fault != Some(PaneFault::AttachUnavailable) {
                continue;
            }
            let Some(pause) = REFUSED_ATTACH_PAUSES.get(record.refusal.spent) else {
                record.fault = Some(PaneFault::ConvergenceExpired);
                continue;
            };
            if now >= *record.refusal.due.get_or_insert(now + *pause) {
                record.fault = None;
                record.refusal = RefusalRetry {
                    spent: record.refusal.spent + 1,
                    due: None,
                };
            }
        }
    }

    /// Whether a pane of the lane the Server had no room for is parked until it tries again.
    pub(super) fn waits_for_room(&self) -> bool {
        self.records.iter().any(|record| {
            !record.departing && !record.attached() && record.fault == Some(PaneFault::NoRoom)
        })
    }

    /// Lets the lane's panes that wait for room and that `allowed` admits try again, or only the
    /// first of them. Returns whether one will.
    pub(super) fn revive_waiting(
        &mut self,
        first_only: bool,
        allowed: impl Fn(&PaneRecord) -> bool,
    ) -> bool {
        let mut revived = false;
        for record in &mut self.records {
            if !record.departing
                && !record.attached()
                && record.fault == Some(PaneFault::NoRoom)
                && allowed(record)
            {
                record.fault = None;
                revived = true;
                if first_only {
                    break;
                }
            }
        }
        revived
    }

    /// Gives up the viewer of the lane's last pane on `worker` for a pane of the focused Area the
    /// Server had no room for: the pane leaves the lane's targets, so the reconcile detaches it,
    /// and then waits for room as that one did. None is given up while one given up earlier still
    /// holds its viewer. Returns whether one was.
    pub(super) fn give_up_for(&mut self, worker: &WorkerId) -> bool {
        if self
            .records
            .iter()
            .any(|record| record.attached() && record.fault == Some(PaneFault::NoRoom))
        {
            return false;
        }
        let Some(record) = self.records.iter_mut().rev().find(|record| {
            !record.departing && record.attached() && record.binding.worker_id() == worker
        }) else {
            return false;
        };
        record.fault = Some(PaneFault::NoRoom);
        record.waits_for_room = true;
        true
    }
}

impl WorkbenchClientState {
    /// Whether the companion lane holds the exact incarnation `key`, or dropped it before its
    /// setup could finish: every event for it settles in this lane.
    pub(crate) fn companion_holds(&self, key: &PaneRef) -> bool {
        self.companions.record(key).is_some() || self.companions.tombstones.contains(key)
    }

    /// The live viewer of `panel` in the visible unfocused Area at `location`, while it shows the
    /// Tab `tab`: the incarnation a window draws there.
    pub(crate) fn companion_pane(
        &self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
    ) -> Option<PaneRef> {
        let anchor = self.companions.anchor_of(location)?;
        if anchor.tab_id() != tab {
            return None;
        }
        self.companions
            .records
            .iter()
            .find(|record| {
                record.key.anchor() == anchor && record.key.panel() == panel && !record.departing
            })
            .filter(|record| record.attached())
            .map(PaneRecord::pane_ref)
    }

    /// The Area of Tabs at `location` as this window draws it while it does not focus it.
    pub(crate) fn companion_area(&self, location: &ClientContextLocation) -> Option<CompanionArea> {
        let tabs = self.cache.area_tabs(location.terminal_context_id()?)?;
        let shown = self
            .navigation_memory
            .tab(location)
            .and_then(|remembered| tabs.iter().position(|tab| tab.tab_id() == remembered))
            .unwrap_or(0);
        let tab = tabs.get(shown)?;
        // Holds `shown` to a Tab the Area has, which `CompanionArea::tab` reads.
        let active_panel = Some(self.navigation_memory.panel_index(location, tab))
            .filter(|index| tab.panel(*index).is_some());
        Some(CompanionArea {
            location: location.clone(),
            tabs,
            shown,
            active_panel,
        })
    }

    /// The Panel of `tab`, a Tab of the Area of Tabs at `location`, that names it: the one this
    /// window focused there last, as the focused Area's Tabs name themselves.
    pub(crate) fn companion_naming_panel<'p>(
        &self,
        location: &ClientContextLocation,
        tab: &'p ClientTab,
    ) -> Option<&'p ClientPanel> {
        tab.panel(self.navigation_memory.panel_index(location, tab))
    }

    /// What `panel` of the Area of Tabs at `location` shows in this window.
    pub(crate) fn companion_content<'p>(
        &self,
        location: &ClientContextLocation,
        panel: &'p ClientPanel,
    ) -> Option<ShownContent<'p>> {
        self.navigation_memory.shown(location, panel)
    }

    /// Whether this window holds the control of the terminal `panel` of the Area of Tabs at
    /// `location` shows while it shows `tab`, which sizes it and takes its input: the grant of the
    /// viewer that draws it, in the focus lane for the Area this window focuses and in the
    /// companion lane for another; `false` without a viewer, `None` while one sets up.
    pub(crate) fn holds_control(
        &self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
    ) -> Option<bool> {
        let record = if location == self.cache.location() {
            self.pane_by_panel(panel)
                .filter(|record| record.key.anchor().tab_id() == tab)
        } else {
            self.companions
                .anchor_of(location)
                .filter(|anchor| anchor.tab_id() == tab)
                .and_then(|anchor| {
                    self.companions.records.iter().find(|record| {
                        record.key.anchor() == anchor
                            && record.key.panel() == panel
                            && !record.departing
                    })
                })
        };
        let Some(record) = record else {
            return Some(false);
        };
        match (record.attached(), record.mode()) {
            (true, Some(ControllerMode::Controlling(_))) => Some(true),
            (true, Some(ControllerMode::ReadOnly)) => Some(false),
            _ => None,
        }
    }

    /// Whether the companion lane keeps a viewer coming for `panel` of the visible Area at
    /// `location` while it shows `tab`: its own viewer draws the pane once it attaches.
    fn companion_tracks(
        &self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
    ) -> bool {
        self.companions
            .anchor_of(location)
            .filter(|anchor| anchor.tab_id() == tab)
            .is_some_and(|anchor| {
                self.companions.records.iter().any(|record| {
                    record.key.anchor() == anchor
                        && record.key.panel() == panel
                        && !record.departing
                        && (record.retryable() || record.waits_for_room)
                })
            })
    }

    /// Whether `panel` of the visible Area at `location`, while it shows `tab`, holds no viewer
    /// because the Server had no room for one: its own wait, or that of a pane of the focused
    /// Area on its machine, which takes its viewer first.
    pub(crate) fn companion_waits_for_room(
        &self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
    ) -> bool {
        let claim = self.focus_room_claim();
        self.companions
            .anchor_of(location)
            .filter(|anchor| anchor.tab_id() == tab)
            .is_some_and(|anchor| {
                self.companions.records.iter().any(|record| {
                    record.key.anchor() == anchor
                        && record.key.panel() == panel
                        && !record.departing
                        && !record.attached()
                        && (record.waits_for_room || (record.retryable() && claim.starves(record)))
                })
            })
    }

    /// The terminal `panel` of the visible Area at `location` shows, as a read-only view reads it,
    /// while that Area shows `tab` and the lane keeps no viewer of its own coming for the pane.
    pub(crate) fn companion_view_target(
        &self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        panel: &ClientPanel,
    ) -> Option<crate::read_only_view::ReadOnlyTarget> {
        if self.companion_tracks(location, tab, panel.panel_id()) {
            return None;
        }
        self.terminal_target(self.navigation_memory.shown(location, panel))
    }

    /// Whether the focus lane still holds a record under one of `tabs`: its viewers belong to the
    /// focus lane until that lane's cleanup disposes them, so no companion viewer joins them.
    fn focus_lane_holds(&self, tabs: &[ClientTab]) -> bool {
        self.panes.iter().any(|record| {
            tabs.iter()
                .any(|tab| tab.tab_id() == record.key.anchor().tab_id())
        })
    }

    /// Brings the companion lane to what the window draws: each visible unfocused Area in
    /// `observed`, with its shown Tab's leaves. A new or re-shown Area mints its anchor at
    /// `generation`, the mailbox's latest, and a leaf no Area draws any more departs. Returns
    /// whether the lane changed.
    pub(crate) fn sync_companions(
        &mut self,
        observed: &[CompanionLeaves],
        generation: u64,
        sampled_at: Instant,
    ) -> bool {
        let mut changed = false;
        let mut shown: Vec<(ClientContextLocation, AttachmentKey, Vec<WorkbenchPanelId>)> =
            Vec::new();
        for area in observed {
            // The Area a context selection lands in takes its viewers in the focus lane.
            if &area.location == self.cache.location()
                || shown
                    .iter()
                    .any(|(location, ..)| location == &area.location)
                || self
                    .context_selection
                    .as_ref()
                    .is_some_and(|selection| selection.lands_in(&area.location))
            {
                continue;
            }
            let Some(tabs) = area
                .location
                .terminal_context_id()
                .and_then(|context| self.cache.area_tabs(context))
            else {
                continue;
            };
            if self.focus_lane_holds(&tabs) {
                continue;
            }
            let Some(tab_index) = tabs.iter().position(|tab| tab.tab_id() == &area.tab) else {
                continue;
            };
            let tab = &tabs[tab_index];
            let anchor = match self.companions.anchor_of(&area.location) {
                Some(anchor) if anchor.tab_id() == &area.tab => anchor.clone(),
                _ => {
                    changed = true;
                    AttachmentKey::new(generation, area.tab.clone())
                }
            };
            for (panel_id, panel_index, geometry) in &area.leaves {
                let pane = PaneKey::new(anchor.clone(), panel_id.clone());
                if let Some(record) = self
                    .companions
                    .records
                    .iter_mut()
                    .find(|record| record.key == pane)
                {
                    if record.departing {
                        record.departing = false;
                        changed = true;
                    }
                    record.index = tab_index;
                    record.panel_index = *panel_index;
                    record.observed_geometry = *geometry;
                    continue;
                }
                let live = self
                    .companions
                    .records
                    .iter()
                    .filter(|record| !record.departing)
                    .count();
                if live >= MAXIMUM_COMPANION_PANES {
                    continue;
                }
                let Some(panel) = tab.panel(*panel_index) else {
                    continue;
                };
                let Some(member) = self.companion_member(&area.location, panel) else {
                    continue;
                };
                let Some(binding) = member.binding().cloned() else {
                    continue;
                };
                let provenance = CreateTerminalProvenance::BindingOnly.observed_for(member);
                let incarnation = self.next_incarnation;
                self.next_incarnation += 1;
                self.companions.records.push(PaneRecord::new(
                    PaneRef::new(pane, incarnation),
                    tab_index,
                    *panel_index,
                    self.cache.session_id().clone(),
                    binding,
                    provenance,
                    *geometry,
                ));
                changed = true;
            }
            shown.push((
                area.location.clone(),
                anchor,
                area.leaves
                    .iter()
                    .map(|(panel_id, ..)| panel_id.clone())
                    .collect(),
            ));
        }
        for record in &mut self.companions.records {
            let drawn = shown.iter().any(|(_, anchor, panels)| {
                record.key.anchor() == anchor && panels.contains(record.key.panel())
            });
            if !drawn && !record.departing {
                record.mark_departing();
                changed = true;
            }
        }
        self.companions.drop_unattached_departing();
        self.companions.areas = shown
            .into_iter()
            .map(|(location, anchor, _)| (location, anchor))
            .collect();
        if changed {
            self.companions.open_episode(sampled_at);
        }
        changed
    }

    /// Takes the visible Area at `location` out of the companion lane ahead of a context selection
    /// that lands there through the focus lane, so its viewers leave before that lane attaches the
    /// same terminals. Returns whether the lane held it.
    pub(crate) fn retire_companion_area(
        &mut self,
        location: &ClientContextLocation,
        sampled_at: Instant,
    ) -> bool {
        let Some(anchor) = self.companions.anchor_of(location).cloned() else {
            return false;
        };
        self.companions.areas.retain(|(shown, _)| shown != location);
        for record in &mut self.companions.records {
            if record.key.anchor() == &anchor && !record.departing {
                record.mark_departing();
            }
        }
        self.companions.drop_unattached_departing();
        self.companions.open_episode(sampled_at);
        true
    }

    /// Has the lane's panes attach again once the Server or a machine serves its terminals again:
    /// the outage parked them, and no change of the lane would return them.
    pub(crate) fn reattach_companions(&mut self, sampled_at: Instant) {
        self.companions.reattach(sampled_at);
    }

    /// The terminal member `panel` of the Area at `location` shows in this window; `None` while
    /// it shows a file.
    fn companion_member<'p>(
        &self,
        location: &ClientContextLocation,
        panel: &'p ClientPanel,
    ) -> Option<&'p crate::workbench_projection::ClientPresentation> {
        match self.navigation_memory.shown(location, panel)? {
            ShownContent::Terminal { member, .. } => Some(member),
            ShownContent::File(_) | ShownContent::Web(_) | ShownContent::Processes(_) => None,
        }
    }

    /// The snapshot the executor reconciles the companion lane to, while the lane owes it work:
    /// a departing viewer to dispose, a pane to attach, or a snapshot the executor has not seen.
    /// An episode whose deadline passed parks what it did not attach until the lane changes.
    pub(crate) fn companion_reconcile(
        &mut self,
        sampled_at: Instant,
    ) -> Option<CompanionReconcile> {
        self.companions.retry_unavailable(sampled_at);
        // The focused Area's panes take their viewers first: while they claim room, the lane
        // keeps the viewers it holds and attaches none they would compete with.
        let claim = self.focus_room_claim();
        let targets: Vec<ReconcileTarget> = self
            .companions
            .targets()
            .filter(|record| record.attached() || !claim.withholds(record))
            .map(ReconcileTarget::new)
            .collect();
        let named: Vec<PaneRef> = targets
            .iter()
            .map(|target| target.pane_ref().clone())
            .collect();
        let pending = |record: &PaneRecord| {
            CompanionLane::wants(record) && !record.attached() && !claim.withholds(record)
        };
        let owed = self
            .companions
            .records
            .iter()
            .any(|record| (record.departing && record.attached()) || pending(record));
        if !owed && named == self.companions.admitted {
            return None;
        }
        let deadlines = match self.companions.deadlines {
            Some(deadlines) if deadlines.total() > sampled_at => deadlines,
            Some(_) if named == self.companions.admitted => {
                for record in &mut self.companions.records {
                    if pending(record) {
                        record.fault = Some(PaneFault::ConvergenceExpired);
                    }
                }
                return None;
            }
            _ => {
                let deadlines = OperationDeadlines::from_sample(sampled_at)?;
                self.companions.deadlines = Some(deadlines);
                deadlines
            }
        };
        Some(CompanionReconcile {
            anchors: self.companions.anchors(),
            targets,
            deadlines,
        })
    }

    /// Records the snapshot the mailbox admitted with its reconcile.
    pub(crate) fn note_companions_admitted(&mut self, admitted: Vec<PaneRef>) {
        self.companions.admitted = admitted;
    }

    /// The resizes the companion lane's controlling viewers owe for where the window draws them.
    pub(crate) fn admit_companion_geometries(&self) -> Vec<(PaneRef, Geometry)> {
        self.companions
            .records
            .iter()
            .filter(|record| {
                !record.departing
                    && record.attached()
                    && matches!(record.mode(), Some(ControllerMode::Controlling(_)))
                    && record.last_admitted_geometry != Some(record.observed_geometry)
            })
            .map(|record| (record.pane_ref(), record.observed_geometry))
            .collect()
    }

    /// The companion lane's viewers a poll may serve.
    pub(super) fn companion_pollable(&self) -> impl Iterator<Item = PaneRef> + '_ {
        self.companions
            .records
            .iter()
            .filter(|record| record.projected() && !record.departing && record.mode().is_some())
            .map(PaneRecord::pane_ref)
    }

    /// An `Attached` proof for a companion incarnation: installed while its record still wants
    /// it, superseded otherwise, so the executor disposes the viewer.
    pub(crate) fn settle_companion_attached(&mut self, key: &PaneRef) -> SetupEventDisposition {
        let waited = match self.companions.record_mut(key) {
            Some(record) if !record.departing && !record.attached() => {
                record.attachment = Some(AttachedPane::installed());
                record.fault = None;
                record.refusal = RefusalRetry::default();
                std::mem::take(&mut record.waits_for_room)
            }
            _ => {
                return SetupEventDisposition::Superseded {
                    desired: key.pane().clone(),
                };
            }
        };
        if waited {
            self.room_probe.note_attached();
        }
        SetupEventDisposition::Applied
    }

    /// A companion viewer's controller mode and the geometry its setup or a resize applied.
    pub(crate) fn settle_companion_configuration(
        &mut self,
        key: &PaneRef,
        mode: ControllerMode,
        applied_geometry: Option<Geometry>,
    ) -> SetupEventDisposition {
        let consistent =
            matches!(&mode, ControllerMode::Controlling(_)) == applied_geometry.is_some();
        match self
            .companions
            .record_mut(key)
            .filter(|record| !record.departing && consistent)
            .and_then(|record| record.attachment.as_mut())
        {
            Some(attachment) => {
                attachment.mode = Some(mode);
                attachment.last_accepted_geometry = applied_geometry;
                attachment.void_frames();
                SetupEventDisposition::Applied
            }
            None => SetupEventDisposition::Superseded {
                desired: key.pane().clone(),
            },
        }
    }

    /// A companion viewer accepted the frame its pane drew.
    pub(crate) fn settle_companion_feedback(
        &mut self,
        key: &PaneRef,
        frame: FrameIdentity,
    ) -> SetupEventDisposition {
        if self.companions.record(key).is_some() && self.mark_feedback_accepted(key, frame) {
            SetupEventDisposition::Applied
        } else {
            SetupEventDisposition::Superseded {
                desired: key.pane().clone(),
            }
        }
    }

    /// The executor disposed a companion viewer: a departing record leaves, and a record the
    /// window still draws attaches again on the lane's next reconcile.
    pub(crate) fn settle_companion_detached(&mut self, key: &PaneRef) {
        let Some(position) = self.companions.records.iter().position(|record| {
            &record.key == key.pane() && record.incarnation == key.incarnation()
        }) else {
            return;
        };
        if self.companions.records[position].departing {
            self.companions.records.remove(position);
        } else {
            self.companions.records[position].attachment = None;
        }
        self.room_probe.note_freed();
    }

    /// A companion viewer's fault. A lost viewer attaches again on the next reconcile, as a pane
    /// the Area still draws; a lost grant leaves it view-only; an attach failure parks it, but one
    /// the Server had no room for waits for room, and one that found nothing to serve its terminal
    /// for its next turn.
    pub(crate) fn settle_companion_fault(&mut self, key: &PaneRef, fault: PaneFault) {
        let Some(record) = self.companions.record_mut(key) else {
            return;
        };
        match fault {
            PaneFault::ViewerLost => {
                record.attachment = None;
                self.room_probe.note_freed();
            }
            PaneFault::ControlLost => {
                if let Some(attachment) = &mut record.attachment {
                    attachment.mode = Some(ControllerMode::ReadOnly);
                    attachment.last_accepted_geometry = None;
                }
                record.fault = Some(fault);
            }
            PaneFault::AttachRejected
            | PaneFault::AttachUnavailable
            | PaneFault::CapacityExceeded
            | PaneFault::NoRoom
            | PaneFault::ConvergenceExpired
            | PaneFault::MachineStopped => {
                if !record.attached() && record.fault != Some(PaneFault::MachineStopped) {
                    record.fault = Some(fault);
                    record.waits_for_room |= fault == PaneFault::NoRoom;
                }
            }
        }
    }

    /// Moves the focus to the visible unfocused Area at `location` with every viewer kept: the
    /// Area's viewers become the focus lane, and the Area the focus leaves takes the focus lane's
    /// as a companion. Refused, changing nothing, unless the state is quiet, the focus lane holds
    /// only its own epoch, and the pane the focus lands on holds its live viewer, shows no
    /// terminal, or parked on a failed attach.
    pub(crate) fn swap_area_focus(
        &mut self,
        location: &ClientContextLocation,
        now: Instant,
    ) -> Option<AreaSwap> {
        if location == self.cache.location() || !self.context_selection_available() {
            return None;
        }
        let old_anchor = self
            .desired
            .as_ref()
            .map(|desired| desired.anchor().clone());
        if self
            .panes
            .iter()
            .any(|record| Some(record.key.anchor()) != old_anchor.as_ref())
        {
            return None;
        }
        let anchor = self.companions.anchor_of(location)?.clone();
        // A Tab preferred there since the Area last drew holds no viewer yet.
        if self
            .navigation_memory
            .tab(location)
            .is_some_and(|remembered| remembered != anchor.tab_id())
        {
            return None;
        }
        let candidate =
            project_native_context_tabs(self.cache.canonical_snapshot(), location).ok()?;
        let index = candidate.tab_index(anchor.tab_id())?;
        let tab = &candidate.tabs()[index];
        let panel_index = self.navigation_memory.panel_index(location, tab);
        let panel = tab.panel(panel_index)?;
        let desired = PaneKey::new(anchor.clone(), panel.panel_id().clone());
        let selected = SelectedTab::new_panel(desired.clone(), index, panel_index);
        let record = self
            .companions
            .records
            .iter()
            .find(|record| record.key == desired && !record.departing);
        let shows_terminal = self
            .companion_member(location, panel)
            .is_some_and(|member| member.binding().is_some());
        let phase = match record {
            Some(record) if record.fault == Some(PaneFault::MachineStopped) => {
                ClientPhase::SelectedWithoutAttachment(selected)
            }
            Some(record) if record.projected() => {
                ClientPhase::Ready(ReadyAttachment::new(selected, record.mode()?.clone()))
            }
            Some(record) if !record.attached() && !record.retryable() && !record.attachable() => {
                ClientPhase::SelectedWithoutAttachment(selected)
            }
            // A pane without its viewer takes one through an ordinary selection, whose setup
            // attaches the focus before any other pane; one still attaching hands over once its
            // viewer is live.
            Some(_) => return None,
            // A Panel that shows a file or an unbound member holds no viewer to wait for.
            None if !shows_terminal => ClientPhase::SelectedWithoutAttachment(selected),
            None => return None,
        };
        let latest_geometry = record.map(|record| record.observed_geometry);
        let provenance = self.retained_provenance(&candidate);
        let retained = self.prepare_retained_contexts(&candidate, None);
        self.remember_current_navigation();
        let old_location = self.cache.location().clone();
        let overlay_focus = self.focus_panel_id().cloned();
        let zoomed = self.zoomed_panels();
        // The lanes trade records: the Area's become the focus lane's, the focus lane's the
        // Area's, each keeping its incarnation, attachment and frames.
        let (incoming, kept): (Vec<PaneRecord>, Vec<PaneRecord>) =
            std::mem::take(&mut self.companions.records)
                .into_iter()
                .partition(|record| record.key.anchor() == &anchor);
        let outgoing = std::mem::replace(&mut self.panes, incoming);
        self.companions.records = kept;
        self.companions.records.extend(outgoing);
        self.companions.areas.retain(|(shown, _)| shown != location);
        if let Some(old_anchor) = old_anchor {
            self.companions.areas.push((old_location, old_anchor));
        }
        // A pane that lost its viewer waited in the focus lane for a switch, which nothing makes for
        // it here: this lane's own reconcile attaches it.
        self.companions.reattach(now);
        self.prepare_tab_groups();
        self.refresh_panel_leaving(&candidate);
        self.cache = candidate;
        self.provenance = provenance;
        if let Some(retained) = retained {
            self.retained_contexts = retained;
        }
        self.desired = Some(desired.clone());
        self.phase = phase;
        if let Some(geometry) = latest_geometry {
            self.latest_geometry = geometry;
        }
        // A pane this Area was giving up for the one the focus left keeps its viewer, and the
        // Area's panes that wait for room try again, now that it holds the focus.
        for record in &mut self.panes {
            if record.attached() && record.fault == Some(PaneFault::NoRoom) {
                record.fault = None;
                record.waits_for_room = false;
            }
        }
        self.revive_focus_room(false);
        // The focus lane's records that still owe an attach open its episode now: no change of
        // leaves will.
        self.reconcile_deadlines = self
            .reconcile_pending()
            .then(|| OperationDeadlines::from_sample(now))
            .flatten();
        self.release_zoom_of_removed_panels(&zoomed);
        self.prune_plugin_overlays(overlay_focus.as_ref());
        self.prune_zoomed_tabs();
        self.prune_navigation_memory();
        self.observe_floating_windows();
        if let Some(selected) = self.active().cloned() {
            self.navigation_memory.remember(&self.cache, &selected);
        }
        let focus_panes = self
            .panes
            .iter()
            .filter(|record| !record.departing && record.attachable() && record.retryable())
            .map(PaneRecord::pane_ref)
            .collect();
        let companion_panes: Vec<PaneRef> = self
            .companions
            .targets()
            .map(PaneRecord::pane_ref)
            .collect();
        self.companions.admitted.clone_from(&companion_panes);
        Some(AreaSwap {
            desired,
            focus_panes,
            companion_anchors: self.companions.anchors(),
            companion_panes,
        })
    }
}
