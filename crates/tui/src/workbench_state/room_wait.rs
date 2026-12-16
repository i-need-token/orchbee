//! The panes the Server had no room to show live. The Server holds a bounded number of viewers
//! on each window's lane, and a machine a bounded number for all windows together; an attach past
//! either is answered busy. Such a pane waits without a viewer, shown as not live and why, and
//! tries again once room may have freed: every waiting pane at once after this window let a viewer
//! go, the panes of an Area once it takes the focus, and otherwise the first pane in line after
//! each of [`ROOM_PROBE_PAUSES`], which finds the room another window left. A focus parked for
//! room tries again through the same-Tab switch a reselection would take; any other pane through
//! its lane's reconcile.
//!
//! The focused Area's panes come first: while one of them is setting up the companion lane
//! attaches none of its own, while one waits for room on a machine it attaches none there, and one
//! the Server had no room for takes the viewer of the companion lane's last pane on that machine.

use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkerId};
use std::time::Duration;

use super::{
    AttachTarget, CarrierFailure, ClientPhase, OperationDeadlines, PaneFault, PaneKey, PaneRecord,
    PaneRef, WorkbenchClientState,
};

/// The pauses before each probe while panes wait for room; the last repeats for as long as one
/// waits.
const ROOM_PROBE_PAUSES: [Duration; 3] = [
    Duration::from_secs(1),
    Duration::from_secs(2),
    Duration::from_secs(5),
];

/// When the panes that wait for room try again.
#[derive(Debug, Default)]
pub(super) struct RoomProbe {
    /// A viewer of this window left since the last probe: every waiting pane tries again.
    freed: bool,
    /// The probes since room last showed up, which pick the next pause.
    spent: usize,
    /// When the next probe is due, set once a pane is seen waiting.
    due: Option<Instant>,
    /// When a focus parked for room last tried again. Its switch lets the Tab's own viewers go,
    /// so a freed viewer lets it try again only once the current pause has passed since.
    focus_tried: Option<Instant>,
}

impl RoomProbe {
    /// A viewer of this window left, so the Server may have room again.
    pub(super) const fn note_freed(&mut self) {
        self.freed = true;
    }

    /// Room showed up: the next probe comes after the first pause.
    pub(super) const fn note_attached(&mut self) {
        self.spent = 0;
        self.due = None;
        self.focus_tried = None;
    }
}

/// What a probe for room lets try again.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct RoomRetry {
    /// Panes that wait for room attach again through their lanes' reconciles.
    pub(crate) panes: bool,
    /// The focus, parked for room, attaches again through a same-Tab switch.
    pub(crate) focus: bool,
}

/// What the focused Area's panes still claim of the Server's room ahead of the companion lane's.
#[derive(Debug, Default)]
pub(super) struct RoomClaim {
    /// Its focus is being set up, or another of its panes is attaching.
    attaching: bool,
    /// The machines a pane of it waits for room on.
    waiting: Vec<WorkerId>,
}

impl RoomClaim {
    /// Whether the companion pane `record` waits behind the focused Area instead of attaching.
    pub(super) fn withholds(&self, record: &PaneRecord) -> bool {
        self.attaching || self.starves(record)
    }

    /// Whether the companion pane `record` holds no viewer because a pane of the focused Area
    /// waits for room on its machine.
    pub(super) fn starves(&self, record: &PaneRecord) -> bool {
        self.waiting.contains(record.binding.worker_id())
    }
}

impl WorkbenchClientState {
    /// Lets the panes that wait for room try again when room may have freed: every one once a
    /// viewer of this window left, else the first in line once the probe is due, the focus before
    /// the focused Area's other panes and those before the companion lane's. A pane of the focused
    /// Area that will opens a reconcile episode when none is live; the focus tries again at most
    /// once a pause.
    pub(crate) fn probe_room(&mut self, now: Instant) -> Result<RoomRetry, CarrierFailure> {
        let freed = std::mem::take(&mut self.room_probe.freed);
        let focus = self.focus_waits_for_room();
        if !focus && !self.focus_room_waiters() && !self.companions.waits_for_room() {
            self.room_probe.due = None;
            return Ok(RoomRetry::default());
        }
        let pause = ROOM_PROBE_PAUSES[self.room_probe.spent.min(ROOM_PROBE_PAUSES.len() - 1)];
        let due = now >= *self.room_probe.due.get_or_insert(now + pause);
        let focus = focus
            && (due
                || (freed
                    && self
                        .room_probe
                        .focus_tried
                        .is_none_or(|tried| now >= tried + pause)));
        let (revived, companions) = if freed {
            (
                self.revive_focus_room(false),
                self.companions.revive_waiting(false, |_| true),
            )
        } else if due && !focus {
            let revived = self.revive_focus_room(true);
            let claim = self.focus_room_claim();
            let companions = !revived
                && self
                    .companions
                    .revive_waiting(true, |record| !claim.withholds(record));
            (revived, companions)
        } else {
            (false, false)
        };
        if due || focus {
            self.room_probe.due = None;
            self.room_probe.spent += 1;
        }
        if focus {
            self.room_probe.focus_tried = Some(now);
        }
        if revived
            && self
                .reconcile_deadlines
                .is_none_or(|deadlines| deadlines.total() <= now)
        {
            self.reconcile_deadlines =
                Some(OperationDeadlines::from_sample(now).ok_or(CarrierFailure::Deadline)?);
        }
        Ok(RoomRetry {
            panes: revived || companions,
            focus,
        })
    }

    /// The Server had no room for the viewer of the focus `key`, parked without one by its
    /// setup: it waits for room, shown as not live, and takes the room of a companion pane on
    /// its machine.
    pub(crate) fn note_focus_without_room(&mut self, key: &PaneRef) {
        let parked = matches!(&self.phase, ClientPhase::RetryableAttachUnavailable(selected)
            if &selected.key == key.pane() && self.desired.as_ref() == Some(key.pane()));
        let Some(record) = self
            .panes
            .iter_mut()
            .find(|record| &record.key == key.pane() && record.incarnation == key.incarnation())
            .filter(|record| parked && !record.attached())
        else {
            return;
        };
        record.waits_for_room = true;
        self.claim_companion_room(key);
    }

    /// Whether the focus is parked without its viewer because the Server had no room for one.
    fn focus_waits_for_room(&self) -> bool {
        matches!(&self.phase, ClientPhase::RetryableAttachUnavailable(selected)
            if self.desired.as_ref() == Some(&selected.key))
            && self
                .focus_record()
                .is_some_and(|record| !record.attached() && record.waits_for_room)
    }

    /// The same-Tab attach target that lets a focus parked for room try again, with its panel
    /// still focused; `None` while the focus does not wait for room or a reselection would not
    /// switch now.
    pub(crate) fn target_for_room_reattach(
        &mut self,
        generation: u64,
        deadlines: OperationDeadlines,
    ) -> Option<AttachTarget> {
        if !self.focus_waits_for_room() {
            return None;
        }
        self.target_for_focus_reattach(generation, deadlines)
    }

    /// Whether a pane of the focused Area other than its focus waits for room, parked until it
    /// tries again.
    fn focus_room_waiters(&self) -> bool {
        let Some(desired) = self.desired.as_ref() else {
            return false;
        };
        self.panes.iter().any(|record| {
            record.key.anchor() == desired.anchor()
                && &record.key != desired
                && !record.departing
                && !record.attached()
                && record.fault == Some(PaneFault::NoRoom)
        })
    }

    /// Lets the focused Area's panes that wait for room try again, or only the first of them;
    /// the focus itself tries again through a switch. Returns whether one will.
    pub(super) fn revive_focus_room(&mut self, first_only: bool) -> bool {
        let Some(desired) = self.desired.clone() else {
            return false;
        };
        let mut revived = false;
        for record in &mut self.panes {
            if record.key.anchor() == desired.anchor()
                && record.key != desired
                && !record.departing
                && !record.attached()
                && record.fault == Some(PaneFault::NoRoom)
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

    /// What the focused Area's panes still claim of the Server's room: its focus while a
    /// selection sets it up, its other panes that are attaching, and the machines its panes wait
    /// for room on, its focus included.
    pub(super) fn focus_room_claim(&self) -> RoomClaim {
        let mut claim = RoomClaim {
            attaching: matches!(
                self.phase,
                ClientPhase::Starting(_) | ClientPhase::Switching(_)
            ),
            waiting: Vec::new(),
        };
        let Some(desired) = self.desired.as_ref() else {
            return claim;
        };
        for record in &self.panes {
            if record.key.anchor() != desired.anchor()
                || record.departing
                || !record.attachable()
                || record.attached()
            {
                continue;
            }
            if record.waits_for_room {
                let worker = record.binding.worker_id();
                if !claim.waiting.contains(worker) {
                    claim.waiting.push(worker.clone());
                }
            } else if &record.key != desired && record.retryable() {
                claim.attaching = true;
            }
        }
        claim
    }

    /// Whether `panel` of the focused Area waits for room on the Server, shown as not live.
    pub(crate) fn pane_waits_for_room(&self, panel: &WorkbenchPanelId) -> bool {
        let Some(anchor) = self.desired.as_ref().map(PaneKey::anchor) else {
            return false;
        };
        self.pane_record(&PaneKey::new(anchor.clone(), panel.clone()))
            .is_some_and(|record| !record.departing && !record.attached() && record.waits_for_room)
    }

    /// A pane of the focused Area the Server had no room for takes the viewer of the companion
    /// lane's last pane on the same machine, unless one the lane gave up earlier still holds its
    /// viewer.
    pub(super) fn claim_companion_room(&mut self, key: &PaneRef) {
        if self.desired.as_ref().map(PaneKey::anchor) != Some(key.pane().anchor()) {
            return;
        }
        let Some(worker) = self
            .panes
            .iter()
            .find(|record| &record.key == key.pane() && record.incarnation == key.incarnation())
            .map(|record| record.binding.worker_id().clone())
        else {
            return;
        };
        self.companions.give_up_for(&worker);
    }
}
