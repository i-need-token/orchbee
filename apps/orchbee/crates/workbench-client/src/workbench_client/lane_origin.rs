//! The port through which the UI opens the lanes that carry its longer operations to the Session's
//! Server, beside the requests and streams of the Workbench port. Each lane the UI opens here
//! instead of over the Client Connection is one that a host other than the native application can
//! supply.

// module-layer: workflow

use super::{
    agent_read_port::AgentReadLane, client_control::ClientControlOrigin,
    connection::ClientConnection, mailbox::CommandMailbox, plugin_overlay_port::PluginOverlays,
    worktree_port::WorktreeLane,
};
use crate::{
    agent_board::start::jobs::StartOrigin, independent_popup::PopupOrigin,
    local_client::LocalOperationClock, terminal_copy_query::driver::CopyQueryLaneOrigin,
    terminal_link_activation::driver::LinkLaneOrigin, workbench_port::WorkbenchPort,
};
use std::{io, sync::Arc, time::Instant};

/// The Server that the UI's lanes reach. A feature outside the Workbench Client owns its lane
/// factory beside its lane, and this port takes each such factory as a supertrait.
pub(super) trait LaneOrigin:
    WorkbenchPort
    + StartOrigin
    + CopyQueryLaneOrigin
    + LinkLaneOrigin
    + PopupOrigin
    + ClientControlOrigin
{
    /// The owner of this Session's plugin overlays, whose deadlines `clock` measures; none under a
    /// host without plugins.
    fn plugin_overlays(&self, clock: &LocalOperationClock) -> Option<Box<dyn PluginOverlays>>;
    /// Opens a lane for Agent and Panel reads, whose deadlines `clock` measures.
    fn agent_read_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn AgentReadLane>>;
    /// Opens a lane for Worktree queries and operations, whose deadlines `clock` measures.
    fn worktree_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn WorktreeLane>>;
    /// Starts a connection over `mailbox` that observes the retained close status, or recovers a
    /// retired membership when `membership`, until `deadline`.
    fn status_recovery(
        &self,
        mailbox: Arc<CommandMailbox>,
        clock: LocalOperationClock,
        deadline: Instant,
        membership: bool,
    ) -> io::Result<Box<dyn ClientConnection>>;
}
