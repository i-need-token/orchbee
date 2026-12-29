//! The port through which the UI opens the lanes that carry its longer operations to the Session's
//! Server, beside the requests and streams of the Workbench port. Each lane the UI opens here
//! instead of over the Client Connection is one that a host other than the native application can
//! supply.

// module-layer: workflow

use super::{
    agent_read_port::AgentReadLane, client_control::ClientControlOrigin,
    connection::ClientConnection, mailbox::CommandMailbox, plugin_overlay_port::PluginOverlays,
    usage_port::UsageLane, worktree_port::WorktreeLane,
};
use crate::{
    agent_board::start::jobs::StartOrigin, independent_popup::PopupOrigin,
    read_only_view::ReadOnlyViewOrigin, terminal_copy_query::driver::CopyQueryLaneOrigin,
    terminal_link_activation::driver::LinkLaneOrigin, workbench_port::WorkbenchPort,
};
use orchbee_client_exchange::time::Instant;
use std::{io, sync::Arc};

/// The Server that the UI's lanes reach. A feature outside the Workbench Client owns its lane
/// factory beside its lane, and this port takes each such factory as a supertrait. Its lanes
/// measure their deadlines with the host's clock, as [`WorkbenchPort`] does.
pub trait LaneOrigin:
    WorkbenchPort
    + StartOrigin
    + CopyQueryLaneOrigin
    + LinkLaneOrigin
    + PopupOrigin
    + ReadOnlyViewOrigin
    + ClientControlOrigin
{
    /// The owner of this Session's plugin overlays; none under a host without plugins.
    fn plugin_overlays(&self) -> Option<Box<dyn PluginOverlays>>;
    /// Opens a lane for Agent and Panel reads.
    fn agent_read_lane(&self) -> io::Result<Box<dyn AgentReadLane>>;
    /// Opens a lane for Worktree queries and operations.
    fn worktree_lane(&self) -> io::Result<Box<dyn WorktreeLane>>;
    /// Opens a lane that asks for what the Agents used, or adds it up, and calls `done` when it has
    /// a reply.
    fn usage_lane(&self, done: Arc<dyn Fn() + Send + Sync>) -> io::Result<Box<dyn UsageLane>>;
    /// Starts a connection over `mailbox` that observes the retained close status, or recovers a
    /// retired membership when `membership`, until `deadline`.
    fn status_recovery(
        &self,
        mailbox: Arc<CommandMailbox>,
        deadline: Instant,
        membership: bool,
    ) -> io::Result<Box<dyn ClientConnection>>;
}
