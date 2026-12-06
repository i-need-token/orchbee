//! The port to plugin overlays, a native-only extension: the owner that closes a plugin's overlay
//! Panel once its process ended. A host without plugins supplies none.

// module-layer: workflow

use crate::workbench_state::WorkbenchClientState;
use orchbee_client_exchange::time::Instant;
use std::io;

/// The owner of one Session's plugin overlay jobs.
pub trait PluginOverlays {
    /// Settles the job under way and starts the next one that is due; true when an overlay's close
    /// may have been submitted.
    fn tick(&mut self, state: &mut WorkbenchClientState) -> bool;
    /// Ends the job under way and waits for its lane; the owner runs no further job.
    fn close(&mut self);
    /// Process exit: asks the lane to stop without waiting.
    fn request_stop(&mut self);
    /// Process exit: observes the lane's end against the shared deadline.
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()>;
}
