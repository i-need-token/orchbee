//! The port through which the UI opens the lanes that carry its longer operations to the Session's
//! Server, beside the requests and streams of the Workbench port. Each lane the UI opens here
//! instead of over the Client Connection is one that a host other than the native application can
//! supply.

// module-layer: workflow

use super::{
    agent_read_port::AgentReadLane, plugin_overlay_port::PluginOverlays,
    worktree_port::WorktreeLane,
};
use crate::{local_client::LocalOperationClock, workbench_port::WorkbenchPort};
use std::io;

/// The Server that the UI's lanes reach.
pub(super) trait LaneOrigin: WorkbenchPort {
    /// The owner of this Session's plugin overlays, whose deadlines `clock` measures; none under a
    /// host without plugins.
    fn plugin_overlays(&self, clock: &LocalOperationClock) -> Option<Box<dyn PluginOverlays>>;
    /// Opens a lane for Agent and Panel reads, whose deadlines `clock` measures.
    fn agent_read_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn AgentReadLane>>;
    /// Opens a lane for Worktree queries and operations, whose deadlines `clock` measures.
    fn worktree_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn WorktreeLane>>;
}
