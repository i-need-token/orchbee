//! The native lane origin: the Workbench port and the UI's lanes over this Session's Client
//! Connection.

// module-layer: composition

use super::agent_read_port::AgentReadLane;
use super::agent_start_lane;
use super::client_control::{self, ClientControlOrigin, ClientControlRun, ControlHandoff};
use super::connection::{ClientConnection, native::Run as ConnectionRun};
use super::lane_origin::LaneOrigin;
use super::mailbox::CommandMailbox;
use super::plugin_overlay_port::PluginOverlays;
use super::plugin_overlays;
use super::worktree_port::WorktreeLane;
use super::{agent_read_lane, worktree_lane};
use crate::agent_board::start::jobs::{RunRequest, StartOrigin, StartRun};
use crate::independent_popup::{PopupLaunch, PopupOrigin, PopupRun, lane as popup_lane};
use crate::local_client::{
    LocalClientOrigin, LocalOperationClock,
    multiplex::{self, Subscription},
    subscription::{ChangeSubscription, Request},
};
use crate::terminal_copy_query::{
    driver::{CopyQueryLane, CopyQueryLaneOrigin},
    lane as copy_query_lane,
};
use crate::terminal_link_activation::{
    driver::{LinkLane, LinkLaneOrigin},
    lane as link_lane,
};
use crate::workbench_port::{ChangeWatch, PendingReply, RecordStream, StreamEvent, WorkbenchPort};
use orchbee_connection_handshake::CapabilitySet;
use orchbee_workbench_protocol::{SessionId, StreamMode, WorkbenchRequest, WorkbenchResponse};
use std::{io, sync::Arc, time::Instant};

pub(super) struct NativeLaneOrigin(LocalClientOrigin);

impl NativeLaneOrigin {
    pub(super) fn new(origin: LocalClientOrigin) -> Self {
        Self(origin)
    }
}

impl WorkbenchPort for NativeLaneOrigin {
    fn is_local(&self) -> bool {
        self.0.is_local()
    }

    fn session_capabilities(&self) -> Option<CapabilitySet> {
        self.0.session_capabilities()
    }

    fn request(
        &self,
        request: &WorkbenchRequest,
        deadline: Instant,
        clock: LocalOperationClock,
    ) -> io::Result<Box<dyn PendingReply>> {
        Ok(Box::new(NativeReply(
            self.0.request(request, deadline, clock)?,
        )))
    }

    fn subscribe(
        &self,
        request: &WorkbenchRequest,
        mode: StreamMode,
    ) -> io::Result<Box<dyn RecordStream>> {
        Ok(Box::new(NativeStream(self.0.subscribe(request, mode)?)))
    }

    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Ok(Box::new(NativeChangeWatch(self.0.watch_changes()?)))
    }

    fn watch_publications(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Ok(Box::new(NativeChangeWatch(self.0.watch_publications()?)))
    }
}

impl CopyQueryLaneOrigin for NativeLaneOrigin {
    fn copy_query_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn CopyQueryLane>> {
        Ok(Box::new(copy_query_lane::Lane::spawn(
            self.0.clone(),
            clock.clone(),
        )?))
    }
}

impl LinkLaneOrigin for NativeLaneOrigin {
    fn link_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn LinkLane>> {
        Ok(Box::new(link_lane::Lane::spawn(
            self.0.clone(),
            clock.clone(),
        )?))
    }
}

impl StartOrigin for NativeLaneOrigin {
    fn start_run(&self, run: RunRequest) -> io::Result<Box<dyn StartRun>> {
        Ok(Box::new(agent_start_lane::Run::spawn(self.0.clone(), run)?))
    }
}

impl PopupOrigin for NativeLaneOrigin {
    fn popup_run(&self, launch: PopupLaunch) -> io::Result<Box<dyn PopupRun>> {
        Ok(Box::new(popup_lane::Run::spawn(self.0.clone(), launch)?))
    }
}

impl ClientControlOrigin for NativeLaneOrigin {
    fn client_control_run(
        &self,
        handoff: ControlHandoff,
        clock: &LocalOperationClock,
        session_id: SessionId,
    ) -> io::Result<Box<dyn ClientControlRun>> {
        Ok(Box::new(client_control::lane::Run::spawn(
            self.0.clone(),
            handoff,
            clock.clone(),
            session_id,
        )?))
    }
}

impl LaneOrigin for NativeLaneOrigin {
    fn plugin_overlays(&self, clock: &LocalOperationClock) -> Option<Box<dyn PluginOverlays>> {
        let mut overlays = plugin_overlays::Driver::new(clock.clone());
        overlays.set_origin(self.0.clone());
        Some(Box::new(overlays))
    }

    fn agent_read_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn AgentReadLane>> {
        Ok(Box::new(agent_read_lane::Lane::spawn(
            self.0.clone(),
            clock.clone(),
        )?))
    }

    fn worktree_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn WorktreeLane>> {
        Ok(Box::new(worktree_lane::Lane::spawn(
            self.0.clone(),
            clock.clone(),
        )?))
    }

    fn status_recovery(
        &self,
        mailbox: Arc<CommandMailbox>,
        clock: LocalOperationClock,
        deadline: Instant,
        membership: bool,
    ) -> io::Result<Box<dyn ClientConnection>> {
        Ok(Box::new(ConnectionRun::recover(
            self.0.clone(),
            clock,
            mailbox,
            deadline,
            membership,
        )?))
    }
}

struct NativeReply(Request);

impl PendingReply for NativeReply {
    fn poll(&self) -> Option<Result<WorkbenchResponse, bool>> {
        self.0.poll()
    }
}

struct NativeStream(Subscription);

impl RecordStream for NativeStream {
    fn poll(&self) -> io::Result<Option<StreamEvent>> {
        Ok(self.0.poll()?.map(|event| match event {
            multiplex::StreamEvent::Record(bytes) => StreamEvent::Record(bytes),
            multiplex::StreamEvent::Gap => StreamEvent::Gap,
            multiplex::StreamEvent::Disconnected => StreamEvent::Disconnected,
        }))
    }
}

struct NativeChangeWatch(ChangeSubscription);

impl ChangeWatch for NativeChangeWatch {
    fn changed(&self) -> io::Result<bool> {
        self.0.changed()
    }

    fn on_change(&self, listener: Box<dyn Fn() + Send + Sync>) {
        self.0.on_change(listener);
    }
}
