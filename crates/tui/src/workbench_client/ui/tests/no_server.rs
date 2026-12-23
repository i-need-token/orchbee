//! A lane origin whose Session never answers, as a native origin without a promoted connection
//! is: its requests and streams cannot open, and a copy query or Worktree lane takes its first job
//! and stays connecting.

use crate::agent_board::start::jobs::{RunRequest, StartOrigin, StartRun};
use crate::independent_popup::{PopupLaunch, PopupOrigin, PopupRun};
use crate::read_only_view::{ReadOnlyLaunch, ReadOnlyRun, ReadOnlyViewOrigin};
use crate::terminal_copy_query::Outcome;
use crate::terminal_copy_query::driver::{CopyQueryLane, CopyQueryLaneOrigin, Job, Refusal};
use crate::terminal_link_activation::driver::{LinkLane, LinkLaneOrigin};
use crate::workbench_client::agent_read_port::AgentReadLane;
use crate::workbench_client::client_control::{
    ClientControlOrigin, ClientControlRun, ControlHandoff,
};
use crate::workbench_client::connection::ClientConnection;
use crate::workbench_client::lane_origin::LaneOrigin;
use crate::workbench_client::mailbox::CommandMailbox;
use crate::workbench_client::plugin_overlay_port::PluginOverlays;
use crate::workbench_client::worktree_port::{self, WorktreeLane};
use crate::workbench_port::{ChangeWatch, PendingReply, RecordStream, WorkbenchPort};
use orchbee_connection_handshake::{CapabilityName, CapabilitySet};
use orchbee_workbench_protocol::{SessionId, StreamMode, WorkbenchRequest, WorkbenchRequestId};
use std::cell::{Cell, RefCell};
use std::io;
use std::sync::Arc;
use std::time::Instant;

pub(in crate::workbench_client::ui) struct NoServer {
    local: bool,
    capabilities: Option<CapabilitySet>,
    requests: Cell<u128>,
    worktree: RefCell<Option<Box<dyn WorktreeLane>>>,
}

impl NoServer {
    /// An origin on this computer when `local`, else on another.
    pub(in crate::workbench_client::ui) const fn new(local: bool) -> Self {
        Self {
            local,
            capabilities: None,
            requests: Cell::new(0),
            worktree: RefCell::new(None),
        }
    }

    /// An origin on this computer whose Server's handshake listed `capabilities`.
    pub(in crate::workbench_client::ui) fn serving(capabilities: &[&str]) -> Self {
        let names = capabilities
            .iter()
            .map(|name| CapabilityName::new(*name).unwrap());
        Self {
            capabilities: Some(CapabilitySet::new(names).unwrap()),
            ..Self::new(true)
        }
    }

    /// The origin whose first Worktree lane is `lane`; later ones stay connecting.
    pub(in crate::workbench_client::ui) fn with_worktree_lane(
        self,
        lane: Box<dyn WorktreeLane>,
    ) -> Self {
        *self.worktree.borrow_mut() = Some(lane);
        self
    }
}

fn not_connected<T>() -> io::Result<T> {
    Err(io::ErrorKind::NotConnected.into())
}

impl WorkbenchPort for NoServer {
    fn is_local(&self) -> bool {
        self.local
    }
    fn session_capabilities(&self) -> Option<CapabilitySet> {
        self.capabilities.clone()
    }
    fn request_id(&self) -> Result<WorkbenchRequestId, ()> {
        let next = self.requests.get() + 1;
        self.requests.set(next);
        WorkbenchRequestId::parse(&format!("{next:032x}")).map_err(|_| ())
    }
    fn request(
        &self,
        _request: &WorkbenchRequest,
        _deadline: Instant,
    ) -> io::Result<Box<dyn PendingReply>> {
        not_connected()
    }
    fn subscribe(
        &self,
        _request: &WorkbenchRequest,
        _mode: StreamMode,
    ) -> io::Result<Box<dyn RecordStream>> {
        not_connected()
    }
    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>> {
        not_connected()
    }
    fn watch_publications(&self) -> io::Result<Box<dyn ChangeWatch>> {
        not_connected()
    }
}

/// A copy query lane still connecting: it takes one job and never answers.
#[derive(Default)]
struct Connecting {
    busy: Cell<bool>,
}

impl CopyQueryLane for Connecting {
    fn send(&self, _job: Job) -> Result<(), Refusal> {
        if self.busy.replace(true) {
            return Err(Refusal::Busy);
        }
        Ok(())
    }
    fn take_outcome(&self) -> Option<Outcome> {
        None
    }
    fn finished(&self) -> bool {
        false
    }
    fn interrupt(&mut self) {}
    fn stop_before(&mut self, _deadline: Instant) -> io::Result<()> {
        Ok(())
    }
    fn close(self: Box<Self>) {}
}

/// A Worktree lane still connecting: it takes one job and never answers.
#[derive(Default)]
struct ConnectingWorktree {
    busy: Cell<bool>,
}

impl WorktreeLane for ConnectingWorktree {
    fn idle(&self) -> bool {
        !self.busy.get()
    }
    fn submit(&self, _job: worktree_port::Job) -> bool {
        !self.busy.replace(true)
    }
    fn take(&self) -> Option<worktree_port::Reply> {
        None
    }
    fn failed(&self) -> bool {
        false
    }
    fn close(&mut self) -> bool {
        true
    }
    fn request_stop(&mut self) {}
    fn stop_before(&mut self, _deadline: Instant) -> io::Result<()> {
        Ok(())
    }
}

impl CopyQueryLaneOrigin for NoServer {
    fn copy_query_lane(&self) -> io::Result<Box<dyn CopyQueryLane>> {
        Ok(Box::new(Connecting::default()))
    }
}

impl LinkLaneOrigin for NoServer {
    fn link_lane(&self) -> io::Result<Box<dyn LinkLane>> {
        not_connected()
    }
}

impl StartOrigin for NoServer {
    fn start_run(&self, _run: RunRequest) -> io::Result<Box<dyn StartRun>> {
        not_connected()
    }
}

impl PopupOrigin for NoServer {
    fn popup_run(&self, _launch: PopupLaunch) -> io::Result<Box<dyn PopupRun>> {
        not_connected()
    }
}

impl ReadOnlyViewOrigin for NoServer {
    fn read_only_run(&self, _launch: ReadOnlyLaunch) -> io::Result<Box<dyn ReadOnlyRun>> {
        not_connected()
    }
}

impl ClientControlOrigin for NoServer {
    fn client_control_run(
        &self,
        _handoff: ControlHandoff,
        _session_id: SessionId,
    ) -> io::Result<Box<dyn ClientControlRun>> {
        not_connected()
    }
}

impl LaneOrigin for NoServer {
    fn plugin_overlays(&self) -> Option<Box<dyn PluginOverlays>> {
        None
    }
    fn agent_read_lane(&self) -> io::Result<Box<dyn AgentReadLane>> {
        not_connected()
    }
    fn worktree_lane(&self) -> io::Result<Box<dyn WorktreeLane>> {
        Ok(self
            .worktree
            .borrow_mut()
            .take()
            .unwrap_or_else(|| Box::new(ConnectingWorktree::default())))
    }
    fn status_recovery(
        &self,
        _mailbox: Arc<CommandMailbox>,
        _deadline: Instant,
        _membership: bool,
    ) -> io::Result<Box<dyn ClientConnection>> {
        not_connected()
    }
}
