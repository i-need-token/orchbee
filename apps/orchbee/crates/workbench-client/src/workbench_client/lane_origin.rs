//! The port through which the UI reaches its Server: it opens the lanes that carry its requests and
//! watches for canonical changes. Each lane the UI opens here instead of over the Client Connection
//! is one that a host other than the native application can supply.

// module-layer: workflow

use super::worktree_port::WorktreeLane;
use crate::local_client::LocalOperationClock;
use std::io;

/// The Server that the UI's lanes reach.
pub(super) trait LaneOrigin {
    /// Watches the Server for canonical changes.
    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>>;
    /// Opens a lane for Worktree queries and operations, whose deadlines `clock` measures.
    fn worktree_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn WorktreeLane>>;
}

/// A watch on the Server's canonical changes.
pub(super) trait ChangeWatch {
    /// Whether a change arrived since the last call.
    fn changed(&self) -> io::Result<bool>;
}
