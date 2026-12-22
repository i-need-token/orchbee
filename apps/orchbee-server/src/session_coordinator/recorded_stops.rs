//! Hands the stops recorded for a remote node's terminals to a Worker of the node, step by step,
//! and retires each binding once that Worker disposed its terminal. It sends nothing to a Worker.

use std::time::Instant;

use orchbee_capability_node_protocol::{
    LeaseExpiresAtUnixMilliseconds, TerminalId, TerminalLifecycleAction, TerminalLifecycleRequest,
    WorkerId,
};

use super::SessionCoordinator;
use crate::terminal_coordinator::{RecordedStop, WorkerPlacement};

impl SessionCoordinator {
    /// The recorded stops of the bindings `held` holds, but those of `skip`, that may be tried at
    /// `now` on `on`; each is the caller's to carry out until it is released or deferred.
    pub(crate) fn claim_recorded_stops(
        &mut self,
        held: WorkerPlacement,
        on: WorkerPlacement,
        skip: &[TerminalId],
        now: Instant,
    ) -> Vec<RecordedStop> {
        self.terminals.claim_recorded_stops(held, on, skip, now)
    }

    /// Gives back `stop`, which its Worker did not finish, to be tried there again from `again` on;
    /// `taken` says whether that Worker took a step of this try.
    pub(crate) fn defer_recorded_stop(&mut self, stop: &RecordedStop, taken: bool, again: Instant) {
        self.terminals.defer_recorded_stop(stop, taken, again);
    }

    /// When the first of the deferred stops of the bindings `on` holds may be tried there again.
    pub(crate) fn recorded_stop_due(&self, on: WorkerPlacement) -> Option<Instant> {
        self.terminals.recorded_stop_due(on)
    }

    /// Whether a recorded stop still waits on the Worker named `worker_id`, of any generation.
    pub(crate) fn holds_recorded_stop(&self, worker_id: WorkerId) -> bool {
        self.terminals.holds_recorded_stop(worker_id)
    }

    /// Step `ordinal` of `stop`, while its binding still holds that stop.
    pub(crate) fn recorded_stop_request(
        &mut self,
        stop: &RecordedStop,
        ordinal: u8,
        action: TerminalLifecycleAction,
        expiry: LeaseExpiresAtUnixMilliseconds,
    ) -> Option<TerminalLifecycleRequest> {
        self.terminals
            .recorded_stop_request(stop, ordinal, action, expiry)
    }

    /// Retires the binding of `stop` once its Worker disposed the terminal, and has that Worker
    /// told to forget it unless it `retired` it already; whether the binding still held the stop.
    pub(crate) fn release_recorded_stop(&mut self, stop: &RecordedStop, retired: bool) -> bool {
        self.terminals.release_recorded_stop(stop, retired)
    }
}
