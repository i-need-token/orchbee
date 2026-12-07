//! The physical attention round over the lane's connection; the read itself is the shared one.
use super::{
    Arc, AtomicBool, Instant, LaneFailure, LaneObservation, LocalClient, LocalClientOrigin,
    LocalOperationClock,
};
use orchbee_local_ipc::LocalIo;
use orchbee_tui::workbench_client::agent_read_port::physical_attention::{self, PhysicalRound};

pub(super) fn read_round(
    origin: &LocalClientOrigin,
    clock: &LocalOperationClock,
    slot: &mut Option<LocalClient>,
    deadline: Instant,
    wake: LocalIo<'_>,
    shutdown: &Arc<AtomicBool>,
) -> Result<PhysicalRound, LaneFailure> {
    let client = super::ensure_live_lane(origin, clock, slot, deadline, wake)?;
    let result = physical_attention::read(
        &mut LaneObservation {
            client,
            clock,
            wake,
            shutdown,
        },
        deadline,
    );
    if result.is_err() {
        super::drop_disconnected_lane(slot);
    }
    result
}
