//! Routes a Worker's unsolicited viewer messages to the Client connection that owns the viewer: the
//! hint that a viewer holds something to Poll, and the record a pushed viewer sends instead. A hint
//! moves no record and proves nothing: Poll stays the only way to take one, and a hint without a
//! route is dropped, which costs that viewer only its Client's fallback poll. A pushed record waits
//! in its viewer's mailbox until its Client polls; one without a route belongs to a viewer already
//! released, and is dropped.

use orchbee_capability_node_protocol::{
    OperationId, PUSHED_BYTES_AHEAD, PUSHED_FRAMES_AHEAD, ViewerDelivery,
};
use orchbee_server::SessionChangeSignal;
use orchbee_workbench_protocol::MultiplexViewerId;
use std::{
    collections::{BTreeMap, VecDeque},
    sync::{Arc, Mutex, OnceLock, PoisonError},
};

/// Every routed viewer of one Session, across its Worker generations.
#[derive(Debug, Default)]
pub(crate) struct ViewerReadyRoutes(Mutex<BTreeMap<[u8; 16], Route>>);

#[derive(Debug)]
struct Route {
    connection: Arc<ConnectionViewerReady>,
    pushed: Option<Arc<PushedViewer>>,
}

impl ViewerReadyRoutes {
    /// Lives until the returned route drops, so a connection can route a viewer before asking the
    /// Worker to attach it. The Worker can report the first frame ahead of its own reply. A pushed
    /// viewer's route holds its mailbox.
    pub(crate) fn route(
        self: &Arc<Self>,
        attachment: OperationId,
        connection: Arc<ConnectionViewerReady>,
        delivery: ViewerDelivery,
    ) -> ViewerReadyRoute {
        let pushed = (delivery == ViewerDelivery::Pushed).then(|| {
            Arc::new(PushedViewer {
                connection: Arc::clone(&connection),
                viewer: viewer_id(attachment),
                mailbox: Mutex::default(),
            })
        });
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(
                attachment.as_bytes(),
                Route {
                    connection,
                    pushed: pushed.clone(),
                },
            );
        ViewerReadyRoute {
            routes: Arc::clone(self),
            attachment: attachment.as_bytes(),
            pushed,
        }
    }

    /// A pushed viewer hinted is closed or moved: only its Worker's answer to a Poll tells the
    /// Client, so its next Poll goes there.
    pub(crate) fn deliver(&self, attachment: OperationId) {
        match self.find(attachment) {
            Some((_, Some(pushed))) => pushed.forward(),
            Some((connection, None)) => {
                if let Some(viewer) = viewer_id(attachment) {
                    connection.deliver(viewer);
                }
            }
            None => {}
        }
    }

    /// A record for a viewer whose records are hinted breaks the attach's terms; it is dropped and
    /// recorded, and the hint it stood for still goes out, so the viewer's Poll finds the Worker's
    /// state.
    pub(crate) fn push(&self, attachment: OperationId, record: Vec<u8>) {
        match self.find(attachment) {
            Some((_, Some(pushed))) => pushed.receive(record),
            Some((connection, None)) => {
                crate::fault_records::worker_reply_dropped(
                    crate::fault_records::DroppedReply::Unmatched,
                    "viewer",
                    "none",
                );
                if let Some(viewer) = viewer_id(attachment) {
                    connection.deliver(viewer);
                }
            }
            None => {}
        }
    }

    fn find(
        &self,
        attachment: OperationId,
    ) -> Option<(Arc<ConnectionViewerReady>, Option<Arc<PushedViewer>>)> {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(&attachment.as_bytes())
            .map(|route| (Arc::clone(&route.connection), route.pushed.clone()))
    }
}

fn viewer_id(attachment: OperationId) -> Option<MultiplexViewerId> {
    MultiplexViewerId::new(u128::from_be_bytes(attachment.as_bytes()))
}

#[derive(Debug)]
pub(crate) struct ViewerReadyRoute {
    routes: Arc<ViewerReadyRoutes>,
    attachment: [u8; 16],
    pushed: Option<Arc<PushedViewer>>,
}

impl ViewerReadyRoute {
    /// The mailbox of a viewer whose Worker pushes its records.
    pub(crate) const fn pushed(&self) -> Option<&Arc<PushedViewer>> {
        self.pushed.as_ref()
    }
}

impl Drop for ViewerReadyRoute {
    fn drop(&mut self) {
        self.routes
            .0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(&self.attachment);
    }
}

/// One pushed viewer's mailbox: the records its Worker pushed and its Client has not polled, and
/// what the Worker's answers to the Server's own requests for it left for the Client's next
/// request. It holds no more than the Worker keeps of the viewer outside: the frames it
/// acknowledged to its Host ahead of the Client's feedback, within their budget, and one record
/// more.
#[derive(Debug)]
pub(crate) struct PushedViewer {
    connection: Arc<ConnectionViewerReady>,
    viewer: Option<MultiplexViewerId>,
    mailbox: Mutex<Mailbox>,
}

#[derive(Debug, Default)]
struct Mailbox {
    /// Oldest first.
    records: VecDeque<Vec<u8>>,
    /// The Worker hinted, or the Server could not send its own Poll: the next Poll asks the Worker.
    forward: bool,
    failure: Option<PushedFailure>,
}

/// How a request the Server sent for a pushed viewer on its own failed, which the Client's next
/// request on that viewer settles as it would have settled that request's own failure.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum PushedFailure {
    /// The Host refused it: the Client hears the refusal and attaches again.
    HostRejected,
    /// Anything else leaves the viewer's state unknown, so it is released.
    Lost,
}

/// What a pushed viewer's Client holds of its projection when it polls.
#[derive(Clone, Copy, Debug)]
pub(crate) struct ClientProjection {
    /// A frame whose feedback has not come: the next frame or blocked notice waits for it.
    pub(crate) holds_frame: bool,
    /// Only a snapshot can apply next.
    pub(crate) needs_snapshot: bool,
}

/// What a pushed viewer's Poll finds, first to last.
#[derive(Debug, Eq, PartialEq)]
pub(crate) enum PushedPoll {
    Failed(PushedFailure),
    Record(Vec<u8>),
    /// Only the Worker can answer this Poll.
    Forward,
    Empty,
}

impl PushedViewer {
    /// A record past what the Worker may keep of the viewer outside means the Worker and the
    /// Server no longer agree on what is outside.
    pub(crate) fn receive(&self, record: Vec<u8>) {
        {
            let mut mailbox = self.lock();
            mailbox.records.push_back(record);
            if !within_outside(&mailbox.records) {
                mailbox.records.pop_back();
                mailbox.failure.get_or_insert(PushedFailure::Lost);
            }
        }
        self.wake();
    }

    pub(crate) fn forward(&self) {
        self.lock().forward = true;
        self.wake();
    }

    /// Puts back the Poll only the Worker can answer after a Poll that carried it went unanswered
    /// as busy. The Client sends a busy Poll again by itself, so nothing wakes it.
    pub(crate) fn restore_forward(&self) {
        self.lock().forward = true;
    }

    /// The first failure stands until the Client's next request settles it.
    pub(crate) fn fail(&self, failure: PushedFailure) {
        self.lock().failure.get_or_insert(failure);
        self.wake();
    }

    /// The oldest record `client` can take. A frame or blocked notice waits while the Client holds
    /// a frame, and whatever came after it waits too. A delta that waited while the Client asked
    /// for a snapshot is dropped: it went out before the Worker abandoned it for that snapshot.
    pub(crate) fn poll(&self, client: ClientProjection) -> PushedPoll {
        let mut mailbox = self.lock();
        if let Some(failure) = mailbox.failure.take() {
            return PushedPoll::Failed(failure);
        }
        while let Some(kind) = mailbox.records.front().map(|record| slot_kind(record)) {
            match kind {
                Some(42) if client.needs_snapshot => {
                    mailbox.records.pop_front();
                }
                Some(_) if client.holds_frame => return PushedPoll::Empty,
                _ => break,
            }
        }
        if let Some(record) = mailbox.records.pop_front() {
            return PushedPoll::Record(record);
        }
        if std::mem::take(&mut mailbox.forward) {
            return PushedPoll::Forward;
        }
        PushedPoll::Empty
    }

    /// After the Client's feedback on a frame, a record that waited for it is ready.
    pub(crate) fn feedback_taken(&self) {
        if !self.lock().records.is_empty() {
            self.wake();
        }
    }

    pub(crate) fn take_failure(&self) -> Option<PushedFailure> {
        self.lock().failure.take()
    }

    /// A pause drops the records of the Worker's frame slot, frames or a blocked projection, that
    /// the Client has not polled; the Worker abandoned them with the pause. Lifecycle and event
    /// records survive a pause.
    pub(crate) fn drop_slot_records(&self) {
        self.lock()
            .records
            .retain(|record| slot_kind(record).is_none());
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Mailbox> {
        self.mailbox.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn wake(&self) {
        if let Some(viewer) = self.viewer {
            self.connection.deliver(viewer);
        }
    }
}

/// Whether `records` fit what a Worker keeps of one pushed viewer outside: at most
/// `PUSHED_FRAMES_AHEAD` frames ahead, which hold at most `PUSHED_BYTES_AHEAD` bytes once more than
/// one is ahead, and one record more. After its Client refused a frame, the deltas the Server drops
/// count as frames ahead, and a delta abandoned after it went out holds back every frame, so it and
/// the next record share the place. Either way, at most `PUSHED_FRAMES_AHEAD` and one records are
/// outside, and beside their two largest they hold at most `PUSHED_BYTES_AHEAD` bytes.
fn within_outside(records: &VecDeque<Vec<u8>>) -> bool {
    let mut lengths = records.iter().map(Vec::len).collect::<Vec<_>>();
    lengths.sort_unstable_by(|left, right| right.cmp(left));
    records.len() <= PUSHED_FRAMES_AHEAD + 1
        && lengths.iter().skip(2).sum::<usize>() <= PUSHED_BYTES_AHEAD
}

/// The kind of `record` when it comes from a viewer's frame slot: a snapshot (41), a delta (42), or
/// the projection's blocked notice (49).
fn slot_kind(record: &[u8]) -> Option<u16> {
    orchbee_terminal_protocol::decode_transport_envelope(record)
        .ok()
        .map(|envelope| envelope.kind)
        .filter(|kind| matches!(kind, 41 | 42 | 49))
}

/// One Client connection's unsent hints. A viewer appears once however often it is hinted, so the
/// set is bounded by the connection's viewers.
#[derive(Debug, Default)]
pub(crate) struct ConnectionViewerReady {
    ready: Mutex<Vec<MultiplexViewerId>>,
    signal: OnceLock<Arc<SessionChangeSignal>>,
}

impl ConnectionViewerReady {
    /// Names the connection loop to wake. A hint delivered earlier is sent on its first pass.
    pub(crate) fn bind(&self, signal: &Arc<SessionChangeSignal>) {
        let _bound = self.signal.set(Arc::clone(signal));
    }

    fn deliver(&self, viewer: MultiplexViewerId) {
        {
            let mut ready = self.ready.lock().unwrap_or_else(PoisonError::into_inner);
            if ready.contains(&viewer) {
                return;
            }
            ready.push(viewer);
        }
        if let Some(signal) = self.signal.get() {
            signal.wake();
        }
    }

    pub(crate) fn take(&self) -> Vec<MultiplexViewerId> {
        std::mem::take(&mut *self.ready.lock().unwrap_or_else(PoisonError::into_inner))
    }
}

#[cfg(test)]
mod tests;
