//! The page host's lanes: the Workbench port over the page, whose requests the page answers before
//! they return and whose streams and watches read what the page's streams sent, and the Agent read
//! lane over the page. The page runs no Agent start, popup, read-only view, copy query, link,
//! Worktree, usage or client control lane and no status recovery, so opening one answers that it is
//! unsupported, and it has no plugin overlays.

use super::agent_reads::PageAgentReads;
use super::page::{Page, PageStream};
use crate::agent_board::start::jobs::{RunRequest, StartOrigin, StartRun};
use crate::independent_popup::{PopupLaunch, PopupOrigin, PopupRun};
use crate::read_only_view::{ReadOnlyLaunch, ReadOnlyRun, ReadOnlyViewOrigin};
use crate::terminal_copy_query::driver::{CopyQueryLane, CopyQueryLaneOrigin};
use crate::terminal_link_activation::driver::{LinkLane, LinkLaneOrigin};
use crate::time::Clock;
use crate::workbench_client::{
    agent_read_port::AgentReadLane,
    client_control::{ClientControlOrigin, ClientControlRun, ControlHandoff},
    connection::ClientConnection,
    lane_origin::LaneOrigin,
    mailbox::CommandMailbox,
    plugin_overlay_port::PluginOverlays,
    usage_port::UsageLane,
    worktree_port::WorktreeLane,
};
use crate::workbench_port::{ChangeWatch, PendingReply, RecordStream, StreamEvent, WorkbenchPort};
use orchbee_client_exchange::time::Instant;
use orchbee_connection_handshake::CapabilitySet;
use orchbee_workbench_protocol::{
    SessionId, StreamMode, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
    parse_workbench_response,
};
use std::{
    cell::{Cell, RefCell},
    io,
    rc::Rc,
    sync::Arc,
};

/// The lanes to the Session that a page plays.
pub(super) struct PageLanes {
    page: Rc<dyn Page>,
    /// The page's clock, which the requests' deadlines run on.
    clock: Clock,
    /// The capabilities the page's Session serves.
    session: CapabilitySet,
    /// The request identity minted last; the lanes count down from below the host's own streams,
    /// for the machine sidebar's and the Agent reads' requests too.
    minted: Rc<Cell<u128>>,
}

impl PageLanes {
    /// The lanes to the Session that `page` plays, which serves `session`.
    pub(super) fn new(page: Rc<dyn Page>, clock: Clock, session: CapabilitySet) -> Self {
        Self {
            page,
            clock,
            session,
            minted: Rc::new(Cell::new(super::MACHINE_CHANGES)),
        }
    }

    /// The count that numbers the lanes' requests, for the host's other reads of the page.
    pub(super) fn minted(&self) -> Rc<Cell<u128>> {
        Rc::clone(&self.minted)
    }

    /// A watch over the snapshot stream of request identity `identity` in `mode`.
    fn watch(&self, identity: u128, mode: StreamMode) -> io::Result<Box<dyn ChangeWatch>> {
        let stream = self
            .page
            .subscribe(&super::snapshot_read(identity)?, mode)
            .ok_or_else(unsupported_error)?;
        Ok(Box::new(Changes(RefCell::new(stream))))
    }
}

impl WorkbenchPort for PageLanes {
    fn is_local(&self) -> bool {
        // The page's Session runs in the page, not on this computer.
        false
    }

    fn session_capabilities(&self) -> Option<CapabilitySet> {
        Some(self.session.clone())
    }

    fn request_id(&self) -> Result<WorkbenchRequestId, ()> {
        super::mint(&self.minted)
    }

    fn request(
        &self,
        request: &WorkbenchRequest,
        deadline: Instant,
    ) -> io::Result<Box<dyn PendingReply>> {
        if self.clock.now() >= deadline {
            return Err(io::ErrorKind::TimedOut.into());
        }
        let answer = self.page.workbench(&super::request_payload(request)?);
        // An answer that is not a response came after the page received the request.
        let reply = parse_workbench_response(answer.as_bytes()).map_err(|_| true);
        Ok(Box::new(Answered(Cell::new(Some(reply)))))
    }

    fn subscribe(
        &self,
        request: &WorkbenchRequest,
        mode: StreamMode,
    ) -> io::Result<Box<dyn RecordStream>> {
        let stream = self
            .page
            .subscribe(&super::request_payload(request)?, mode)
            .ok_or_else(unsupported_error)?;
        Ok(Box::new(Records(RefCell::new(stream))))
    }

    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>> {
        self.watch(super::CHANGES, StreamMode::Invalidations)
    }

    fn watch_publications(&self) -> io::Result<Box<dyn ChangeWatch>> {
        self.watch(super::PUBLICATIONS, StreamMode::State)
    }
}

/// A reply the page gave before its request returned.
struct Answered(Cell<Option<Result<WorkbenchResponse, bool>>>);

impl PendingReply for Answered {
    fn poll(&self) -> Option<Result<WorkbenchResponse, bool>> {
        self.0.take()
    }
}

/// A page stream's records, framed as a Server frames them; a record that is not a response reads
/// as lost.
struct Records(RefCell<Box<dyn PageStream>>);

impl RecordStream for Records {
    fn poll(&self) -> io::Result<Option<StreamEvent>> {
        Ok(self.0.borrow_mut().next().map(|record| {
            super::framed_response(&record).map_or(StreamEvent::Gap, StreamEvent::Record)
        }))
    }
}

/// A page stream read as a watch: any record is a change.
struct Changes(RefCell<Box<dyn PageStream>>);

impl ChangeWatch for Changes {
    fn changed(&self) -> io::Result<bool> {
        let mut stream = self.0.borrow_mut();
        let mut changed = false;
        while stream.next().is_some() {
            changed = true;
        }
        Ok(changed)
    }

    fn on_change(&self, _listener: Box<dyn Fn() + Send + Sync>) {
        // The page host reads its streams each time the page ticks, so no wait needs waking.
    }
}

fn unsupported_error() -> io::Error {
    io::ErrorKind::Unsupported.into()
}

fn unsupported<T>() -> io::Result<T> {
    Err(unsupported_error())
}

impl StartOrigin for PageLanes {
    fn start_run(&self, _run: RunRequest) -> io::Result<Box<dyn StartRun>> {
        unsupported()
    }
}

impl PopupOrigin for PageLanes {
    fn popup_run(&self, _launch: PopupLaunch) -> io::Result<Box<dyn PopupRun>> {
        unsupported()
    }
}

impl ReadOnlyViewOrigin for PageLanes {
    fn read_only_run(&self, _launch: ReadOnlyLaunch) -> io::Result<Box<dyn ReadOnlyRun>> {
        unsupported()
    }
}

impl CopyQueryLaneOrigin for PageLanes {
    fn copy_query_lane(&self) -> io::Result<Box<dyn CopyQueryLane>> {
        unsupported()
    }
}

impl LinkLaneOrigin for PageLanes {
    fn link_lane(&self) -> io::Result<Box<dyn LinkLane>> {
        unsupported()
    }
}

impl ClientControlOrigin for PageLanes {
    fn client_control_run(
        &self,
        _handoff: ControlHandoff,
        _session_id: SessionId,
    ) -> io::Result<Box<dyn ClientControlRun>> {
        unsupported()
    }
}

impl LaneOrigin for PageLanes {
    fn plugin_overlays(&self) -> Option<Box<dyn PluginOverlays>> {
        None
    }

    fn agent_read_lane(&self) -> io::Result<Box<dyn AgentReadLane>> {
        Ok(Box::new(PageAgentReads::new(
            Rc::clone(&self.page),
            self.clock.clone(),
            Rc::clone(&self.minted),
        )))
    }

    fn worktree_lane(&self) -> io::Result<Box<dyn WorktreeLane>> {
        unsupported()
    }

    fn usage_lane(&self, _done: Arc<dyn Fn() + Send + Sync>) -> io::Result<Box<dyn UsageLane>> {
        unsupported()
    }

    fn status_recovery(
        &self,
        _mailbox: Arc<CommandMailbox>,
        _deadline: Instant,
        _membership: bool,
    ) -> io::Result<Box<dyn ClientConnection>> {
        unsupported()
    }
}
