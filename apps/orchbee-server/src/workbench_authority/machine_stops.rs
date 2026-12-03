//! The Presentations whose terminal a machine stopped for good, such as each whose remote node that
//! machine's person reclaimed: its program ended there, it keeps what it last showed, nothing
//! starts it again, and it is named until it closes. The Session's terminal runtime names them to
//! Clients, and the checkpoint keeps them, so a Server that starts again reopens none of them
//! either. Recording one keeps the Workbench revision; the count of the changes lets the saver
//! notice them and say when a checkpoint that holds them is on disk.

use super::{WorkbenchAuthority, terminal_membership};
use orchbee_workbench_protocol::{
    Snapshot, TERMINAL_RUNTIME_STOPS_MAX, TerminalPresentationId, TerminalRuntimeStop,
    TerminalRuntimeStopReason, WorkbenchMachineId,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

/// A stopped Presentation's machine, and why it stopped the terminal.
type MachineStop = (WorkbenchMachineId, TerminalRuntimeStopReason);

/// Each stopped Presentation, and the count of their changes.
#[derive(Debug, Default)]
pub(super) struct MachineStops {
    stops: BTreeMap<TerminalPresentationId, MachineStop>,
    /// Advances on each change since this authority was built; one built from a checkpoint starts
    /// at zero, as the checkpoint already holds its stops.
    changes: u64,
}

/// A stop as the checkpoint's `machineStops` list holds it.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct StoredMachineStop {
    presentation_id: TerminalPresentationId,
    machine: WorkbenchMachineId,
    reason: StoredReason,
}

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum StoredReason {
    Reclaimed,
    Removed,
}

impl From<TerminalRuntimeStopReason> for StoredReason {
    fn from(reason: TerminalRuntimeStopReason) -> Self {
        match reason {
            TerminalRuntimeStopReason::Reclaimed => Self::Reclaimed,
            TerminalRuntimeStopReason::Removed => Self::Removed,
        }
    }
}

impl From<StoredReason> for TerminalRuntimeStopReason {
    fn from(reason: StoredReason) -> Self {
        match reason {
            StoredReason::Reclaimed => Self::Reclaimed,
            StoredReason::Removed => Self::Removed,
        }
    }
}

impl MachineStops {
    /// The rows a checkpoint of `snapshot` writes: each member's stop, in identity order.
    pub(super) fn capture(&self, snapshot: &Snapshot) -> Vec<StoredMachineStop> {
        let members = members(snapshot);
        self.stops
            .iter()
            .filter(|(presentation, _)| members.contains(*presentation))
            .map(|(presentation, (machine, reason))| StoredMachineStop {
                presentation_id: presentation.clone(),
                machine: machine.clone(),
                reason: (*reason).into(),
            })
            .collect()
    }

    /// The stops `rows` keep for `snapshot`: each names a distinct member, and there are at most
    /// [`TERMINAL_RUNTIME_STOPS_MAX`]; `None` for anything else, which refuses the whole document.
    pub(super) fn admit(rows: &[StoredMachineStop], snapshot: &Snapshot) -> Option<Self> {
        let members = members(snapshot);
        let mut stops = BTreeMap::new();
        for row in rows {
            let stop = (row.machine.clone(), row.reason.into());
            if stops.len() >= TERMINAL_RUNTIME_STOPS_MAX
                || !members.contains(&row.presentation_id)
                || stops.insert(row.presentation_id.clone(), stop).is_some()
            {
                return None;
            }
        }
        Some(Self { stops, changes: 0 })
    }
}

impl WorkbenchAuthority {
    /// Records that `machine` stopped the terminal of each of `presentations` for `reason`. A
    /// Presentation that is no member is left out, as is one past [`TERMINAL_RUNTIME_STOPS_MAX`],
    /// which a Session's terminals never reach, and the stops of Presentations that closed go.
    /// Returns the count of the changes after it, unchanged when nothing changed.
    pub fn record_machine_stops(
        &mut self,
        machine: &WorkbenchMachineId,
        presentations: impl IntoIterator<Item = TerminalPresentationId>,
        reason: TerminalRuntimeStopReason,
    ) -> u64 {
        let members = members(self.snapshot());
        let held = &mut self.machine_stops;
        let before = held.stops.len();
        held.stops
            .retain(|presentation, _| members.contains(presentation));
        let mut changed = held.stops.len() != before;
        for presentation in presentations {
            let stop = (machine.clone(), reason);
            let room = held.stops.len() < TERMINAL_RUNTIME_STOPS_MAX;
            if !members.contains(&presentation)
                || held.stops.get(&presentation) == Some(&stop)
                || (!room && !held.stops.contains_key(&presentation))
            {
                continue;
            }
            held.stops.insert(presentation, stop);
            changed = true;
        }
        if changed {
            held.changes = held.changes.saturating_add(1);
        }
        held.changes
    }

    /// Each member Presentation whose terminal a machine stopped, in identity order.
    #[must_use]
    pub fn machine_stops(&self) -> Vec<TerminalRuntimeStop> {
        let members = members(self.snapshot());
        self.machine_stops
            .stops
            .iter()
            .filter(|(presentation, _)| members.contains(*presentation))
            .map(|(presentation, (machine, reason))| TerminalRuntimeStop {
                presentation_id: presentation.clone(),
                machine: machine.clone(),
                reason: *reason,
            })
            .collect()
    }

    /// Whether a machine stopped `presentation`'s terminal.
    #[must_use]
    pub fn machine_stopped(&self, presentation: &TerminalPresentationId) -> bool {
        self.machine_stops.stops.contains_key(presentation)
    }

    /// The count of the changes of the stops since this authority was built.
    #[must_use]
    pub const fn machine_stop_changes(&self) -> u64 {
        self.machine_stops.changes
    }
}

/// Every Presentation of `snapshot`, primary and child.
fn members(snapshot: &Snapshot) -> BTreeSet<TerminalPresentationId> {
    let mut members = BTreeSet::new();
    for context in &snapshot.terminal_contexts {
        for tab in &context.tabs {
            terminal_membership::visit_panel_presentations(&tab.root, &mut |_, presentation| {
                members.insert(presentation.presentation_id.clone());
            });
        }
    }
    members
}
