//! Server-owned recent-focus order for exact physical terminals, published through Observe. A
//! terminal whose controller departs stays vacant at its last size; no Viewer is promoted into it.
use super::{
    LocalTerminalService,
    controller_connection::{self, ControlTarget, ReservationPhase},
    viewer_connection::ViewerAttachment,
};
use orchbee_client_server_protocol::{
    TerminalControlOutcome as Outcome, TerminalControlState, ViewerId,
};
use std::collections::BTreeMap;

#[derive(Default)]
pub(super) struct FocusRegistry {
    terminals: BTreeMap<ControlTarget, Vec<ViewerId>>,
}
impl FocusRegistry {
    pub(super) fn remove(&mut self, target: ControlTarget, viewer: &ViewerId) {
        if let Some(rows) = self.terminals.get_mut(&target) {
            rows.retain(|row| row != viewer);
            if rows.is_empty() {
                self.terminals.remove(&target);
            }
        }
    }
    fn record(&mut self, target: ControlTarget, viewer: ViewerId) -> bool {
        if !self.terminals.contains_key(&target) && self.terminals.len() >= 256 {
            return false;
        }
        let rows = self.terminals.entry(target).or_default();
        if let Some(index) = rows.iter().position(|row| *row == viewer) {
            rows.remove(index);
        } else if rows.len() >= 8 {
            return false;
        }
        rows.insert(0, viewer);
        true
    }
}

impl LocalTerminalService {
    pub(super) fn control_observation(
        &self,
        viewer: &ViewerAttachment<'_>,
        activate: bool,
    ) -> Outcome {
        let target = ControlTarget::from(viewer.target);
        let Ok(owners) = self.controllers.lock() else {
            return Outcome::OutcomeUnknown {};
        };
        let Ok(mut focus) = self.controller_focus.lock() else {
            return Outcome::OutcomeUnknown {};
        };
        if activate && !focus.record(target, viewer.attachment_id.clone()) {
            return Outcome::Unavailable {
                reason: orchbee_client_server_protocol::ControlUnavailableReason::ServerBusy,
            };
        }
        let owner = owners
            .get(&target)
            .filter(|owner| owner.phase == ReservationPhase::Active);
        let id = |bytes| format!("{:032x}", u128::from_be_bytes(bytes));
        Outcome::Observed {
            state: Box::new(TerminalControlState {
                geometry: owner
                    .filter(|owner| id(owner.viewer_id.as_bytes()) == viewer.attachment_id.as_str())
                    .and(viewer.controller.as_ref())
                    .and_then(controller_connection::ControllerLease::geometry),
                sequence: owner
                    .filter(|owner| id(owner.viewer_id.as_bytes()) == viewer.attachment_id.as_str())
                    .and(viewer.controller.as_ref())
                    .map_or(0, controller_connection::ControllerLease::sequence),
                controller: owner
                    .and_then(|owner| ViewerId::parse(&id(owner.viewer_id.as_bytes())).ok()),
                controller_id: owner
                    .filter(|owner| id(owner.viewer_id.as_bytes()) == viewer.attachment_id.as_str())
                    .and_then(|owner| {
                        orchbee_client_server_protocol::ControllerId::parse(&id(owner
                            .controller_id
                            .as_bytes()))
                        .ok()
                    }),
                recent_focus: focus.terminals.get(&target).cloned().unwrap_or_default(),
            }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Timestamp ownership is an independent oracle for the ordered production registry.
    #[test]
    fn bounded_focus_and_departure_traces_preserve_recent_live_viewers_and_physical_scope() {
        for encoded in 0..6_usize.pow(4) {
            let mut trace = encoded;
            let mut actual = FocusRegistry::default();
            let mut oracle = BTreeMap::<(ControlTarget, ViewerId), usize>::new();
            for tick in 1..=4 {
                let event = trace % 6;
                trace /= 6;
                let viewer = ViewerId::parse(&format!("{:032x}", event % 3 + 1)).unwrap();
                let target = ControlTarget {
                    worker: [1; 16],
                    generation: tick as u64 % 2 + 1,
                    host_epoch: [2; 16],
                    terminal: [3; 16],
                };
                if event < 3 {
                    assert!(actual.record(target, viewer.clone()));
                    oracle.insert((target, viewer), tick);
                } else {
                    actual.remove(target, &viewer);
                    oracle.remove(&(target, viewer));
                }
                for generation in [1, 2] {
                    let scope = ControlTarget {
                        generation,
                        ..target
                    };
                    let mut expected: Vec<_> = oracle
                        .iter()
                        .filter(|((target, _), _)| *target == scope)
                        .collect();
                    expected.sort_by_key(|(_, at)| std::cmp::Reverse(**at));
                    let expected: Vec<_> = expected.iter().map(|((_, viewer), _)| viewer).collect();
                    let observed: Vec<_> = actual
                        .terminals
                        .get(&scope)
                        .map_or(&[][..], Vec::as_slice)
                        .iter()
                        .collect();
                    assert_eq!(
                        observed, expected,
                        "trace {encoded}, tick {tick}, generation {generation}"
                    );
                }
            }
        }
    }
}
