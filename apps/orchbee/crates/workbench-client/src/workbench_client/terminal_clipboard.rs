//! The clipboard effect port, and the single joined native adapter behind it; platform-specific
//! ownership stays outside copy state.

// module-layer: workflow

use super::terminal_effects::Job;
use std::{io, time::Instant};

/// Writes copied text to the clipboard of the host the Client runs on.
pub(super) trait ClipboardWriter {
    /// Delivers or settles `job`; returns it when the outer terminal's writer must deliver it.
    fn submit(&mut self, job: Job) -> Option<Job>;
    /// Abandons undelivered writes and waits for the writer to end.
    fn close(&mut self);
    /// Abandons undelivered writes without waiting.
    fn request_stop(&mut self);
    /// Process exit: a delivery still running at the deadline is abandoned.
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()>;
}

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub(super) use windows::Writer;

#[cfg(not(windows))]
mod unix;
#[cfg(not(windows))]
pub(super) use unix::Writer;
