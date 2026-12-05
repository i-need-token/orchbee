//! Starts a dedicated retained-close observation connection through the lane origin only after
//! the prior Client connection is absent, preserving its recovery mailbox seed. It does not replay
//! close mutations or replace the Server's retained status authority.

// module-layer: composition

use super::WorkbenchClient;
use crate::workbench_state;

impl WorkbenchClient {
    pub(super) fn start_status_recovery(&mut self) -> bool {
        if self.connection.is_some() {
            return false;
        }
        let Some(lanes) = self.lanes.clone() else {
            return false;
        };
        let Some(native) = self.backend.native_mut() else {
            return false;
        };
        let (mailbox, clock, deadline, membership) = if let Some((mailbox, clock)) =
            native.begin_status_recovery()
        {
            let Some(deadline) = clock.now().checked_add(workbench_state::OPERATION_TOTAL) else {
                native.close(workbench_state::CarrierFailure::Deadline);
                native.finalize_retirement(
                    None,
                    None,
                    workbench_state::CloseWorkerReturn::Returned(None),
                );
                native.release_mailbox();
                return true;
            };
            (mailbox, clock, deadline, false)
        } else if let Some((mailbox, clock, deadline)) = native.begin_retired_membership_recovery()
        {
            (mailbox, clock, deadline, true)
        } else {
            return false;
        };
        match lanes.status_recovery(mailbox, clock, deadline, membership) {
            Ok(connection) => self.connection = Some(connection),
            Err(_) => {
                native.finish_retired_peer_join(None, true);
                native.close(workbench_state::CarrierFailure::WorkerExited);
                native.finalize_retirement(
                    None,
                    None,
                    workbench_state::CloseWorkerReturn::Returned(None),
                );
                native.release_mailbox();
            }
        }
        true
    }
}
