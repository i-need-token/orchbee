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
use super::usage_port::UsageLane;
use super::worktree_port::WorktreeLane;
use super::{agent_read_lane, usage_lane, worktree_lane};
use crate::agent_board::start::jobs::{RunRequest, StartOrigin, StartRun};
use crate::independent_popup::{PopupLaunch, PopupOrigin, PopupRun, lane as popup_lane};
use crate::local_client::{
    LocalClientOrigin, LocalOperationClock,
    multiplex::{self, Subscription},
    subscription::{ChangeSubscription, Request},
};
use crate::read_only_view::{
    ReadOnlyLaunch, ReadOnlyRun, ReadOnlyViewOrigin, lane as read_only_lane,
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
use orchbee_workbench_protocol::{
    SessionId, StreamMode, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
};
use std::{io, sync::Arc, time::Instant};

/// The Session's Server over the Client Connection that `origin` reaches, with `clock`, that
/// connection's operation clock, which the host also gives the UI.
pub(super) struct NativeLaneOrigin {
    origin: LocalClientOrigin,
    clock: LocalOperationClock,
}

impl NativeLaneOrigin {
    pub(super) const fn new(origin: LocalClientOrigin, clock: LocalOperationClock) -> Self {
        Self { origin, clock }
    }
}

impl WorkbenchPort for NativeLaneOrigin {
    fn is_local(&self) -> bool {
        self.origin.is_local()
    }

    fn session_capabilities(&self) -> Option<CapabilitySet> {
        self.origin.session_capabilities()
    }

    fn request_id(&self) -> Result<WorkbenchRequestId, ()> {
        crate::machine_observation::request_id()
    }

    fn request(
        &self,
        request: &WorkbenchRequest,
        deadline: Instant,
    ) -> io::Result<Box<dyn PendingReply>> {
        Ok(Box::new(NativeReply(self.origin.request(
            request,
            deadline,
            self.clock.clone(),
        )?)))
    }

    fn subscribe(
        &self,
        request: &WorkbenchRequest,
        mode: StreamMode,
    ) -> io::Result<Box<dyn RecordStream>> {
        Ok(Box::new(NativeStream(
            self.origin.subscribe(request, mode)?,
        )))
    }

    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Ok(Box::new(NativeChangeWatch(self.origin.watch_changes()?)))
    }

    fn watch_publications(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Ok(Box::new(NativeChangeWatch(
            self.origin.watch_publications()?,
        )))
    }
}

impl CopyQueryLaneOrigin for NativeLaneOrigin {
    fn copy_query_lane(&self) -> io::Result<Box<dyn CopyQueryLane>> {
        Ok(Box::new(copy_query_lane::Lane::spawn(
            self.origin.clone(),
            self.clock.clone(),
        )?))
    }
}

impl LinkLaneOrigin for NativeLaneOrigin {
    fn link_lane(&self) -> io::Result<Box<dyn LinkLane>> {
        Ok(Box::new(link_lane::Lane::spawn(
            self.origin.clone(),
            self.clock.clone(),
        )?))
    }
}

impl StartOrigin for NativeLaneOrigin {
    fn start_run(&self, run: RunRequest) -> io::Result<Box<dyn StartRun>> {
        Ok(Box::new(agent_start_lane::Run::spawn(
            self.origin.clone(),
            self.clock.clone(),
            run,
        )?))
    }
}

impl PopupOrigin for NativeLaneOrigin {
    fn popup_run(&self, launch: PopupLaunch) -> io::Result<Box<dyn PopupRun>> {
        Ok(Box::new(popup_lane::Run::spawn(
            self.origin.clone(),
            self.clock.clone(),
            launch,
        )?))
    }
}

impl ReadOnlyViewOrigin for NativeLaneOrigin {
    fn read_only_run(&self, launch: ReadOnlyLaunch) -> io::Result<Box<dyn ReadOnlyRun>> {
        Ok(Box::new(read_only_lane::Run::spawn(
            self.origin.clone(),
            self.clock.clone(),
            launch,
        )?))
    }
}

impl ClientControlOrigin for NativeLaneOrigin {
    fn client_control_run(
        &self,
        handoff: ControlHandoff,
        session_id: SessionId,
    ) -> io::Result<Box<dyn ClientControlRun>> {
        Ok(Box::new(client_control::lane::Run::spawn(
            self.origin.clone(),
            handoff,
            self.clock.clone(),
            session_id,
        )?))
    }
}

impl LaneOrigin for NativeLaneOrigin {
    fn plugin_overlays(&self) -> Option<Box<dyn PluginOverlays>> {
        let mut overlays = plugin_overlays::Driver::new(self.clock.clone());
        overlays.set_origin(self.origin.clone());
        Some(Box::new(overlays))
    }

    fn agent_read_lane(&self) -> io::Result<Box<dyn AgentReadLane>> {
        Ok(Box::new(agent_read_lane::Lane::spawn(
            self.origin.clone(),
            self.clock.clone(),
        )?))
    }

    fn worktree_lane(&self) -> io::Result<Box<dyn WorktreeLane>> {
        Ok(Box::new(worktree_lane::Lane::spawn(
            self.origin.clone(),
            self.clock.clone(),
        )?))
    }

    fn usage_lane(&self, done: Arc<dyn Fn() + Send + Sync>) -> io::Result<Box<dyn UsageLane>> {
        Ok(Box::new(usage_lane::Lane::spawn(
            self.origin.clone(),
            self.clock.clone(),
            done,
        )?))
    }

    fn status_recovery(
        &self,
        mailbox: Arc<CommandMailbox>,
        deadline: Instant,
        membership: bool,
    ) -> io::Result<Box<dyn ClientConnection>> {
        Ok(Box::new(ConnectionRun::recover(
            self.origin.clone(),
            self.clock.clone(),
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

#[cfg(test)]
mod tests;
