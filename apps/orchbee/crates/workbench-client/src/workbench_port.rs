//! The port through which the Client's features reach the Session's Server: one-shot Workbench
//! requests, Workbench streams, and the watch on canonical changes. A feature that reaches the
//! Server here instead of over the Client Connection runs under any host that supplies the port.

// module-layer: workflow

use crate::local_client::LocalOperationClock;
use orchbee_connection_handshake::CapabilitySet;
use orchbee_workbench_protocol::{StreamMode, WorkbenchRequest, WorkbenchResponse};
use std::{io, time::Instant};

/// The Session's Server, as the Client's features reach it.
pub(crate) trait WorkbenchPort {
    /// The capabilities the Session's handshake answer listed on the current connection; a
    /// reconnect replaces them. `None` while no connection has answered.
    fn session_capabilities(&self) -> Option<CapabilitySet>;
    /// Sends `request` once and awaits its one reply until `deadline`, which `clock` measures.
    fn request(
        &self,
        request: &WorkbenchRequest,
        deadline: Instant,
        clock: LocalOperationClock,
    ) -> io::Result<Box<dyn PendingReply>>;
    /// Opens the stream that answers `request` in `mode`; dropping the stream ends it.
    fn subscribe(
        &self,
        request: &WorkbenchRequest,
        mode: StreamMode,
    ) -> io::Result<Box<dyn RecordStream>>;
    /// Watches the Server for canonical changes.
    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>>;
}

/// A request sent through [`WorkbenchPort::request`]; dropping it abandons the reply.
pub(crate) trait PendingReply {
    /// The reply, once it arrived. `Err(submitted)` once the deadline passed, the reply could not
    /// be read, or the stream ended first; `submitted` says whether the Server may have received
    /// the request.
    fn poll(&self) -> Option<Result<WorkbenchResponse, bool>>;
}

/// A stream opened through [`WorkbenchPort::subscribe`].
pub(crate) trait RecordStream {
    /// The next event that arrived, if any.
    fn poll(&self) -> io::Result<Option<StreamEvent>>;
}

/// What a [`RecordStream`] delivers.
pub(crate) enum StreamEvent {
    /// One encoded record.
    Record(Vec<u8>),
    /// Records were lost; the next record starts afresh.
    Gap,
    /// The stream ended.
    Disconnected,
}

/// A watch on the Server's canonical changes.
pub(crate) trait ChangeWatch {
    /// Whether a change arrived since the last call.
    fn changed(&self) -> io::Result<bool>;
}
