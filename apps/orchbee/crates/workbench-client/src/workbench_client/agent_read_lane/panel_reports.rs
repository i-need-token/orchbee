//! The Panel report round over the lane's connection; the read itself is the shared one.
use super::{
    Arc, AtomicBool, Instant, LaneFailure, LaneObservation, LocalClient, LocalClientOrigin,
    LocalOperationClock,
};
use orchbee_tui::workbench_client::agent_read_port::panel_reports::{self, Round, Scope};

pub(super) fn read_round(
    origin: &LocalClientOrigin,
    clock: &LocalOperationClock,
    client_slot: &mut Option<LocalClient>,
    scope: Scope,
    deadline: Instant,
    wake: orchbee_local_ipc::LocalIo<'_>,
    shutdown: &Arc<AtomicBool>,
) -> Result<Round, LaneFailure> {
    let client = super::ensure_live_lane(origin, clock, client_slot, deadline, wake)?;
    let result = panel_reports::read(
        &mut LaneObservation {
            client,
            clock,
            wake,
            shutdown,
        },
        scope,
        deadline,
    );
    if result.is_err() {
        super::drop_disconnected_lane(client_slot);
    }
    result
}

#[cfg(test)]
mod tests;
