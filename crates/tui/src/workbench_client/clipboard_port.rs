//! The clipboard effect port: the UI submits copied text here, through the adapter its host
//! supplies. Without one, a copy settles as unsupported.

// module-layer: workflow

use super::terminal_effects::Job;
use orchbee_client_exchange::time::Instant;
use std::io;

/// Writes copied text to the clipboard of the host the Client runs on.
pub trait ClipboardWriter {
    /// Delivers or settles `job`; returns it when the outer terminal's writer must deliver it.
    fn submit(&mut self, job: Job) -> Option<Job>;
    /// Abandons undelivered writes and waits for the writer to end.
    fn close(&mut self);
    /// Abandons undelivered writes without waiting.
    fn request_stop(&mut self);
    /// Process exit: a delivery still running at the deadline is abandoned.
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()>;
}
