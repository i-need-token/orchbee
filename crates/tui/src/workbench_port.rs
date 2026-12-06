//! The port through which the Client's features reach the Session's Server: one-shot Workbench
//! requests, Workbench streams, and the watches on its changes. A feature that reaches the Server
//! here instead of over the Client Connection runs under any host that supplies the port.

// module-layer: workflow

use orchbee_client_exchange::time::Instant;
use orchbee_connection_handshake::CapabilitySet;
use orchbee_workbench_protocol::{
    StreamMode, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
};
use std::io;

/// The Session's Server, as the Client's features reach it. It measures every deadline it is
/// given with the host's clock, the one the UI reads.
pub trait WorkbenchPort {
    /// Whether the Session runs on this computer, so the Client may resolve what its Worker would
    /// start here, such as the system shell.
    fn is_local(&self) -> bool;
    /// The capabilities the Session's handshake answer listed on the current connection; a
    /// reconnect replaces them. `None` while no connection has answered.
    fn session_capabilities(&self) -> Option<CapabilitySet>;
    /// A fresh id for a request sent here; `Err` when the host cannot draw one.
    #[expect(
        clippy::result_unit_err,
        reason = "application-private boundary whose callers only branch on failure"
    )]
    fn request_id(&self) -> Result<WorkbenchRequestId, ()>;
    /// Sends `request` once and awaits its one reply until `deadline`.
    fn request(
        &self,
        request: &WorkbenchRequest,
        deadline: Instant,
    ) -> io::Result<Box<dyn PendingReply>>;
    /// Opens the stream that answers `request` in `mode`; dropping the stream ends it.
    fn subscribe(
        &self,
        request: &WorkbenchRequest,
        mode: StreamMode,
    ) -> io::Result<Box<dyn RecordStream>>;
    /// Watches the Server for canonical changes.
    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>>;
    /// Watches the Server for changes of the Workbench snapshot itself: unlike
    /// [`Self::watch_changes`], a commit that leaves the snapshot as it was, such as an Agent
    /// report, is not one.
    fn watch_publications(&self) -> io::Result<Box<dyn ChangeWatch>>;
}

/// A request sent through [`WorkbenchPort::request`]; dropping it abandons the reply.
pub trait PendingReply {
    /// The reply, once it arrived. `Err(submitted)` once the deadline passed, the reply could not
    /// be read, or the stream ended first; `submitted` says whether the Server may have received
    /// the request.
    fn poll(&self) -> Option<Result<WorkbenchResponse, bool>>;
}

/// A stream opened through [`WorkbenchPort::subscribe`].
pub trait RecordStream {
    /// The next event that arrived, if any.
    fn poll(&self) -> io::Result<Option<StreamEvent>>;
}

/// What a [`RecordStream`] delivers.
pub enum StreamEvent {
    /// One encoded record.
    Record(Vec<u8>),
    /// Records were lost; the next record starts afresh.
    Gap,
    /// The stream ended.
    Disconnected,
}

/// A watch opened through [`WorkbenchPort::watch_changes`] or
/// [`WorkbenchPort::watch_publications`]; dropping it ends the watch.
pub trait ChangeWatch {
    /// Whether a change arrived since the last call.
    fn changed(&self) -> io::Result<bool>;
    /// Calls `listener` after each change arrives and when the watch ends, from whichever thread
    /// delivers it, so it must not block. The first listener stays.
    fn on_change(&self, listener: Box<dyn Fn() + Send + Sync>);
}
