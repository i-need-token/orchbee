//! One Client connection's File Bar streams. A stream's OBFB record is checked only for its
//! operation, the capability it needs, its Workspace and its grant class, then travels to
//! `orchbee-files` unchanged; Put records are never parsed. A request that needs a capability the
//! connection's handshake answer did not list closes as unsupported, as on a Server without it. A
//! connection holds at most 24 File Bar streams, 16 of them carrying Puts or read chunks, and a
//! stream stops counting once its Result is written, as the Client counts it, not once its close
//! follows. Its dispatcher writes a File Bar record only when no terminal or Workbench record waits, but at
//! least one every 100 milliseconds, so neither starves the other. A request goes to the bar of
//! its Workspace's machine, and a Put to the bar of the request that brings its transfer. An
//! `fs.follow` opens only for a file the connection's [`FollowAdmission`] admits for its
//! Presentation, and ends, closed as cancelled, at the first pass after it no longer does.

use super::{Call, FileBar, FileBars, answer, mailbox::Mailbox, mailbox::Outbound};
use orchbee_connection_handshake::CapabilitySet;
use orchbee_files_protocol::{
    CallId, ConnectionId, ErrorCode, FilesError, FilesRecord, FilesRequest, GrantClass, LaneId,
    Operation, OperationStream, RecordPlace, RequestError, TransferId, decode_files_record,
    parse_request,
};
use orchbee_server::SessionChangeSignal;
use orchbee_workbench_protocol::{
    MultiplexLaneId, MultiplexStreamId, StreamCloseReason, StreamFrameKind, StreamMode,
};
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    sync::Arc,
    time::{Duration, Instant},
};

/// File Bar streams one connection may hold open.
const MAXIMUM_STREAMS: usize = 24;
/// Of those, the streams that carry a Put or a read chunk.
const MAXIMUM_DATA_STREAMS: usize = 16;
/// The longest a File Bar record waits behind terminal and Workbench records.
const PRIORITY_INTERVAL: Duration = Duration::from_millis(100);
/// The record bytes one pass of the dispatcher writes while nothing else waits.
const PASS_BYTES: usize = 1024 * 1024;
/// The transfers on a machine's bar whose Puts a connection still routes there, the latest kept.
const MAXIMUM_TRANSFERS: usize = 64;

/// Which files a connection may follow with `fs.follow`: those of the Agent conversations it shows.
pub(crate) trait FollowAdmission: Send + Sync {
    /// Whether the connection shows a conversation of the Presentation `presentation` whose record
    /// is `path`, or whose folder holds it.
    fn admits(&self, presentation: &str, path: &str) -> bool;
}

/// One open `fs.follow`: the Presentation it names and the file it follows.
struct Followed {
    presentation: String,
    path: String,
}

struct Open {
    call: CallId,
    lane: MultiplexLaneId,
    data: bool,
    /// Its Result is written, so the Client no longer counts it, though its close may still wait.
    answered: bool,
    /// The bar the call went to.
    bar: Arc<FileBar>,
}

/// The File Bar streams of one Client connection, owned by its dispatcher. Dropping it ends
/// everything the connection held in `orchbee-files`.
pub(crate) struct Relay {
    bars: Arc<FileBars>,
    connection: ConnectionId,
    grant: Option<GrantClass>,
    /// The capabilities the connection's handshake answer lists.
    capabilities: CapabilitySet,
    mailbox: Arc<Mailbox>,
    streams: BTreeMap<MultiplexStreamId, Open>,
    lanes: BTreeSet<MultiplexLaneId>,
    /// The bars a call went to, which then hold state for this connection.
    used: Vec<Arc<FileBar>>,
    /// The transfers whose Puts go to a machine's bar, with that bar; any other goes to this
    /// computer's.
    transfers: VecDeque<(TransferId, Arc<FileBar>)>,
    last_delivery: Option<Instant>,
    yielded: bool,
    /// What admits a follow; none admits any without it.
    follows: Option<Arc<dyn FollowAdmission>>,
    followed: BTreeMap<MultiplexStreamId, Followed>,
}

impl FileBars {
    /// The File Bar streams of the Client connection `connection`, which holds `grant` and whose
    /// handshake answer lists `capabilities`.
    pub(crate) fn relay(
        self: &Arc<Self>,
        connection: ConnectionId,
        grant: Option<GrantClass>,
        capabilities: CapabilitySet,
    ) -> Relay {
        Relay::new(Arc::clone(self), connection, grant, capabilities)
    }
}

impl Relay {
    fn new(
        bars: Arc<FileBars>,
        connection: ConnectionId,
        grant: Option<GrantClass>,
        capabilities: CapabilitySet,
    ) -> Self {
        Self {
            bars,
            connection,
            grant,
            capabilities,
            mailbox: Arc::default(),
            streams: BTreeMap::new(),
            lanes: BTreeSet::new(),
            used: Vec::new(),
            transfers: VecDeque::new(),
            last_delivery: None,
            yielded: false,
            follows: None,
            followed: BTreeMap::new(),
        }
    }

    /// Lets the connection follow the files `admission` admits.
    pub(crate) fn admitting_follows(mut self, admission: Arc<dyn FollowAdmission>) -> Self {
        self.follows = Some(admission);
        self
    }

    /// Lets File Bar records wake the dispatcher that waits on `signal`.
    pub(crate) fn bind(&self, signal: &Arc<SessionChangeSignal>) {
        self.mailbox.bind(signal);
    }

    /// Takes the File Bar stream the Client opened with `record`; the error is the close that
    /// refuses it at once.
    pub(crate) fn open(
        &mut self,
        stream: MultiplexStreamId,
        lane: MultiplexLaneId,
        mode: StreamMode,
        record: Vec<u8>,
    ) -> Result<(), StreamCloseReason> {
        if self.streams.values().filter(|open| !open.answered).count() >= MAXIMUM_STREAMS {
            return Err(StreamCloseReason::Capacity);
        }
        let (place, events) = match mode {
            StreamMode::Request => (RecordPlace::RequestOpen, false),
            StreamMode::Events => (RecordPlace::EventsOpen, true),
            StreamMode::State | StreamMode::Invalidations => {
                return Err(StreamCloseReason::InvalidRequest);
            }
        };
        let mut follow = None;
        let (bar, workspace, needed, data) = match decode_files_record(&record, place) {
            Ok(FilesRecord::Request(json)) => {
                let request = parse_request(&json).map_err(|error| match error {
                    RequestError::Unsupported => StreamCloseReason::Unsupported,
                    RequestError::Invalid => StreamCloseReason::InvalidRequest,
                })?;
                if !self.capabilities.contains(request.capability().name()) {
                    return Err(StreamCloseReason::Unsupported);
                }
                if let FilesRequest::FsFollow(request) = &request {
                    follow = Some(Followed {
                        presentation: request.workspace_id.to_string(),
                        path: request.path.as_str().to_owned(),
                    });
                }
                let operation = request.operation();
                if (operation.stream() == OperationStream::Events) != events {
                    return Err(StreamCloseReason::InvalidRequest);
                }
                let bar = self.bars.of(request.workspace());
                if let Some(transfer) = brought(&request) {
                    self.remember(transfer, &bar);
                }
                (
                    bar,
                    Some(request.workspace()),
                    operation.grant(),
                    operation == Operation::FsReadChunk,
                )
            }
            Ok(FilesRecord::Put(put)) => (
                self.put_bar(put.transfer),
                None,
                GrantClass::Lifecycle,
                true,
            ),
            Ok(_) | Err(_) => return Err(StreamCloseReason::InvalidRequest),
        };
        let carrying = self
            .streams
            .values()
            .filter(|open| open.data && !open.answered);
        if data && carrying.count() >= MAXIMUM_DATA_STREAMS {
            return Err(StreamCloseReason::Capacity);
        }
        let lane_id = LaneId::new(lane.value()).ok_or(StreamCloseReason::InvalidRequest)?;
        let id = bar.next_call();
        self.streams.insert(
            stream,
            Open {
                call: id,
                lane,
                data,
                answered: false,
                bar: Arc::clone(&bar),
            },
        );
        self.lanes.insert(lane);
        // Lifecycle covers every operation, TerminalCreate those that need no more.
        let held = self
            .grant
            .filter(|held| *held == GrantClass::Lifecycle || needed == GrantClass::TerminalCreate);
        let admitted = follow.as_ref().is_none_or(|follow| self.admits(follow));
        let Some(grant) = held.filter(|_| admitted) else {
            answer(&self.mailbox, stream, FilesError::new(ErrorCode::Denied));
            return Ok(());
        };
        if let Some(follow) = follow {
            self.followed.insert(stream, follow);
        }
        if !self.used.iter().any(|used| Arc::ptr_eq(used, &bar)) {
            self.used.push(Arc::clone(&bar));
        }
        bar.submit(Call {
            id,
            connection: self.connection,
            lane: lane_id,
            workspace,
            // The grant held, not the one needed: the process offers Git's prompts only to a
            // subscriber that may answer them.
            grant,
            record,
            events,
            mutation: needed == GrantClass::Lifecycle,
            stream,
            mailbox: Arc::clone(&self.mailbox),
        });
        Ok(())
    }

    /// Ends the File Bar stream the Client cancelled; false when `stream` is none of them.
    pub(crate) fn cancel(&mut self, stream: MultiplexStreamId) -> bool {
        let Some(open) = self.streams.remove(&stream) else {
            return false;
        };
        self.followed.remove(&stream);
        self.mailbox.forget(stream);
        open.bar.cancel(open.call);
        true
    }

    fn admits(&self, follow: &Followed) -> bool {
        self.follows
            .as_ref()
            .is_some_and(|follows| follows.admits(&follow.presentation, &follow.path))
    }

    /// Ends each follow whose file the connection no longer shows, as closed by the Server.
    fn revoke_follows(&mut self) -> Vec<Outbound> {
        let revoked: Vec<_> = self
            .followed
            .iter()
            .filter(|(_, follow)| !self.admits(follow))
            .map(|(stream, _)| *stream)
            .collect();
        revoked
            .into_iter()
            .filter(|stream| self.cancel(*stream))
            .map(|stream| Outbound::Close {
                stream,
                reason: StreamCloseReason::Cancelled,
            })
            .collect()
    }

    /// Ends the File Bar streams of a lane the Client closed, with every transfer on it, and
    /// returns them.
    pub(crate) fn close_lane(&mut self, lane: MultiplexLaneId) -> Vec<MultiplexStreamId> {
        let closed: Vec<_> = self
            .streams
            .iter()
            .filter(|(_, open)| open.lane == lane)
            .map(|(stream, _)| *stream)
            .collect();
        for stream in &closed {
            self.cancel(*stream);
        }
        if self.lanes.remove(&lane)
            && let Some(lane) = LaneId::new(lane.value())
        {
            for bar in &self.used {
                bar.lane_closed(self.connection, lane);
            }
        }
        closed
    }

    /// Routes the Puts of `transfer` to `bar` from now on, when that is a machine's.
    fn remember(&mut self, transfer: TransferId, bar: &Arc<FileBar>) {
        self.transfers.retain(|(known, _)| *known != transfer);
        if Arc::ptr_eq(bar, self.bars.local()) {
            return;
        }
        if self.transfers.len() >= MAXIMUM_TRANSFERS {
            self.transfers.pop_front();
        }
        self.transfers.push_back((transfer, Arc::clone(bar)));
    }

    /// The bar the request that brings `transfer` went to.
    fn put_bar(&self, transfer: TransferId) -> Arc<FileBar> {
        self.transfers
            .iter()
            .find(|(known, _)| *known == transfer)
            .map_or_else(|| Arc::clone(self.bars.local()), |(_, bar)| Arc::clone(bar))
    }

    /// The File Bar frames and closes to write now: everything that fits one pass when nothing
    /// else waits (`others_wait` false), otherwise one record once 100 milliseconds passed since
    /// the last.
    pub(crate) fn take(&mut self, now: Instant, others_wait: bool) -> Vec<Outbound> {
        let mut delivered = self.revoke_follows();
        let due = self
            .last_delivery
            .is_none_or(|at| now.duration_since(at) >= PRIORITY_INTERVAL);
        self.yielded = others_wait;
        let frames = match (others_wait, due) {
            (false, _) => usize::MAX,
            (true, true) => 1,
            (true, false) => return delivered,
        };
        for item in self.mailbox.take(frames, PASS_BYTES) {
            let open = match &item {
                Outbound::Frame { stream, kind, .. } => {
                    self.streams.get_mut(stream).is_some_and(|open| {
                        open.answered |= *kind == StreamFrameKind::Result;
                        true
                    })
                }
                Outbound::Close { stream, .. } => {
                    self.followed.remove(stream);
                    self.streams.remove(stream).is_some()
                }
            };
            // Anything for a stream the Client already closed is dropped.
            if open {
                delivered.push(item);
            }
        }
        if delivered
            .iter()
            .any(|item| matches!(item, Outbound::Frame { .. }))
        {
            self.last_delivery = Some(now);
        }
        delivered
    }

    /// How long the dispatcher may wait before File Bar records are due, `None` while none wait.
    pub(crate) fn due(&self, now: Instant) -> Option<Duration> {
        if self.mailbox.is_empty() {
            return None;
        }
        if !self.yielded {
            return Some(Duration::ZERO);
        }
        Some(self.last_delivery.map_or(Duration::ZERO, |at| {
            PRIORITY_INTERVAL.saturating_sub(now.duration_since(at))
        }))
    }
}

impl Drop for Relay {
    fn drop(&mut self) {
        for bar in &self.used {
            let calls: Vec<_> = self
                .streams
                .values()
                .filter(|open| Arc::ptr_eq(&open.bar, bar))
                .map(|open| open.call)
                .collect();
            bar.connection_lost(self.connection, &calls);
        }
    }
}

/// The transfer whose Puts follow `request`, for a request that brings any.
const fn brought(request: &FilesRequest) -> Option<TransferId> {
    match request {
        FilesRequest::FsWrite(write) => Some(write.transfer),
        FilesRequest::FsImportFile(file) => Some(file.transfer),
        FilesRequest::GitStageContent(stage) => Some(stage.transfer),
        _ => None,
    }
}

#[cfg(test)]
mod tests;
