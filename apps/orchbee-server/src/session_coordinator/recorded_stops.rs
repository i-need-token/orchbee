//! Hands the stops recorded for a remote node's terminals to a Worker of the node, step by step,
//! and retires each binding once that Worker disposed its terminal. It sends nothing to a Worker.

use orchbee_capability_node_protocol::{
    LeaseExpiresAtUnixMilliseconds, TerminalId, TerminalLifecycleAction, TerminalLifecycleRequest,
};

use super::SessionCoordinator;
use crate::terminal_coordinator::{RecordedStop, WorkerPlacement};

impl SessionCoordinator {
    /// The recorded stops of the bindings `held` holds, but those of `skip`, that `on` has not
    /// tried, each now marked tried on its generation.
    pub(crate) fn claim_recorded_stops(
        &mut self,
        held: WorkerPlacement,
        on: WorkerPlacement,
        skip: &[TerminalId],
    ) -> Vec<RecordedStop> {
        self.terminals.claim_recorded_stops(held, on, skip)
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
