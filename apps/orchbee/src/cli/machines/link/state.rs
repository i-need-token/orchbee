//! The link's shared state: the connection state machine, the table of live channels, the remote
//! nodes whose terminals' commands and File Bar processes it relays, and why the link ended, under one lock that no thread
//! holds across I/O. The carrier's threads wait on one signal; each channel's workers wait on
//! their channel's own.

use super::{super::capacity::Sampler, arrivals::Arrivals};
use orchbee_machine_hub_client::LocalStream;
use orchbee_machine_protocol::{ByeReason, Connection, ResetReason, link};
use std::{
    collections::{BTreeMap, VecDeque},
    net::{Shutdown, TcpStream},
    path::PathBuf,
    sync::{
        Arc, Condvar, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::Instant,
};

/// Why the link ended; the first cause is kept.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum End {
    /// Standard input ended or failed.
    InputClosed,
    /// The hub sent `bye`.
    Hub,
    /// 90 seconds passed without a received frame.
    Idle,
    /// Standard output failed.
    OutputFailed,
    /// The hub broke the contract.
    Violation,
}

/// A node as this link's table names it: its installation and Session.
pub(super) type Key = (String, String);

/// What one served node holds: its runtime folder, and its connections and channels, each oldest
/// first.
pub(super) struct Waiting {
    /// The node's runtime folder, which names the endpoints its `files` channels bind.
    pub(super) runtime: PathBuf,
    /// Commands that connected, with when they did.
    pub(super) commands: VecDeque<(LocalStream, Instant)>,
    /// `relay` channels the hub opened that no command took yet.
    pub(super) channels: VecDeque<u32>,
}

/// Everything the link's threads share.
pub(super) struct State {
    pub(super) connection: Connection<link::Link>,
    pub(super) channels: Table,
    pub(super) end: Option<End>,
    /// When the reader last took a frame, for the idle rule.
    pub(super) last_received: Instant,
    /// The writer stopped: `bye` was written, nothing was left, or standard output failed.
    pub(super) writer_done: bool,
    /// What answers `capacity`, while the hub negotiated it.
    pub(super) capacity: Option<Arc<Sampler>>,
    /// The hub negotiated `node`, so its `node` channels start remote nodes.
    pub(super) node: bool,
    /// The hub negotiated `install` and `facts` said this helper serves it.
    pub(super) installs: bool,
    /// The nodes a `node` channel of this link serves, with the commands their terminals ran and
    /// the `relay` channels waiting for one.
    pub(super) nodes: BTreeMap<Key, Waiting>,
    /// The connections to the ports this link's `listen` channels hold that no channel took yet.
    pub(super) arrivals: Arrivals,
}

impl State {
    pub(super) fn new(
        connection: Connection<link::Link>,
        capacity: Option<Arc<Sampler>>,
        node: bool,
    ) -> Self {
        Self {
            connection,
            channels: Table::default(),
            end: None,
            last_received: Instant::now(),
            writer_done: false,
            capacity,
            node,
            installs: false,
            nodes: BTreeMap::new(),
            arrivals: Arrivals::default(),
        }
    }

    /// Whether the link still runs.
    pub(super) fn running(&self) -> bool {
        self.end.is_none()
    }

    /// Records `entry` with one worker running `work`, or resets the channel `unavailable` when no
    /// thread starts, which leaves nothing begun. True when the worker runs.
    pub(super) fn start_worker(
        &mut self,
        channel: u32,
        mut entry: Entry,
        work: impl FnOnce() + Send + 'static,
    ) -> bool {
        entry.workers = 1;
        self.channels.insert(channel, entry);
        if thread::Builder::new()
            .name("orchbee-link-channel".into())
            .spawn(work)
            .is_err()
        {
            self.channels.remove(channel);
            let _reset = self.connection.reset(channel, ResetReason::Unavailable);
            return false;
        }
        true
    }

    /// Closes `channel` with `outcome` unless it already ended, then ends it at this end.
    pub(super) fn settle(&mut self, channel: u32, outcome: link::Outcome) {
        if self.channels.live(channel).is_some() {
            let _closed = self.connection.close(channel, outcome);
        }
        self.channels.finish(channel);
    }

    /// Ends the link once: a channel on which nothing began is reset when the link can still carry
    /// it, every begun one ends without a result, and `bye` is queued last.
    pub(super) fn end(&mut self, end: End) {
        if self.end.is_some() {
            return;
        }
        self.end = Some(end);
        let farewell = match end {
            End::InputClosed | End::Hub => Some(ByeReason::Done),
            End::Idle => Some(ByeReason::Idle),
            End::OutputFailed | End::Violation => None,
        };
        self.channels
            .end_all(&mut self.connection, farewell.is_some());
        if let Some(reason) = farewell {
            let _queued = self.connection.bye(reason);
        }
    }
}

/// The state under its lock, and the signal that wakes the writer, the reader's pause, and the
/// supervisor.
pub(super) type Shared = super::super::shared_carrier::Shared<State>;

/// What a channel's workers do.
#[derive(Clone, Copy, Eq, PartialEq)]
pub(super) enum Work {
    Session,
    Route,
    Start,
    Node,
    Relay,
    Files,
    Install,
    /// A `tcp` or an `inbound` channel, whose connection is relayed the same way.
    Tcp,
    Listen,
}

/// One channel the hub opened, from `open` until its last worker settles.
pub(super) struct Entry {
    pub(super) work: Work,
    /// Wakes this channel's workers: data, credit, a written frame, the opener's `end`, the end.
    pub(super) signal: Arc<Condvar>,
    /// The channel is over at the link: closed by this end, reset by either end, or the link ended.
    gone: bool,
    /// An effect may have started: a `session`'s, a `node`'s or a `relay`'s pipe writer runs after
    /// its `accept`, a `route`'s command runs after the opener's `end`, an `ensure-session`'s start
    /// runs. Never reset then.
    begun: bool,
    /// Set with `gone`: a running routed command ends.
    pub(super) cancel: Arc<AtomicBool>,
    /// The Session's, the node Worker's or the command's connection, to close it when the channel
    /// ends.
    pub(super) endpoint: Option<LocalStream>,
    /// `tcp` and `inbound`: the connection the channel relays, to close it when the channel ends.
    pub(super) connection: Option<TcpStream>,
    /// `session`, `node`, `relay`, `install`, `tcp` and `inbound`: the hub's bytes for the endpoint,
    /// the worker or the connection, bounded by the credit this end granted.
    pub(super) unwritten: VecDeque<Vec<u8>>,
    /// `session`, `node`, `relay`, `install`, `tcp` and `inbound`: the opener sent `end`.
    pub(super) opener_ended: bool,
    /// `route`: the request packet until the opener's `end`, bounded by the state machine.
    pub(super) request: Vec<u8>,
    /// Workers that still run for this channel.
    pub(super) workers: u8,
}

impl Entry {
    pub(super) fn new(work: Work) -> Self {
        Self {
            work,
            signal: Arc::new(Condvar::new()),
            gone: false,
            begun: false,
            cancel: Arc::new(AtomicBool::new(false)),
            endpoint: None,
            connection: None,
            unwritten: VecDeque::new(),
            opener_ended: false,
            request: Vec::new(),
            workers: 0,
        }
    }

    /// Marks the channel over and releases what blocks its workers.
    fn finish(&mut self) {
        self.gone = true;
        self.cancel.store(true, Ordering::Release);
        self.unwritten.clear();
        if let Some(endpoint) = self.endpoint.take() {
            let _closed = endpoint.shutdown(Shutdown::Both);
        }
        if let Some(connection) = self.connection.take() {
            let _closed = connection.shutdown(Shutdown::Both);
        }
        self.signal.notify_all();
    }
}

/// The live channels of the link.
#[derive(Default)]
pub(super) struct Table {
    entries: BTreeMap<u32, Entry>,
}

impl Table {
    /// The channels kept, counting closed ones whose workers still settle.
    pub(super) fn len(&self) -> usize {
        self.entries.len()
    }

    /// Records a channel the hub opened.
    pub(super) fn insert(&mut self, channel: u32, entry: Entry) {
        self.entries.insert(channel, entry);
    }

    /// Wakes `channel`'s workers.
    pub(super) fn signal(&self, channel: u32) {
        if let Some(entry) = self.entries.get(&channel) {
            entry.signal.notify_all();
        }
    }

    /// Routed commands still running.
    pub(super) fn commands(&self) -> usize {
        self.running(Work::Route)
    }

    /// Session starts still running.
    pub(super) fn starts(&self) -> usize {
        self.running(Work::Start)
    }

    /// Installs still running; a link serves one at a time.
    pub(super) fn installs(&self) -> usize {
        self.running(Work::Install)
    }

    /// `tcp` and `inbound` channels kept, counting closed ones whose workers still settle.
    pub(super) fn tcp(&self) -> usize {
        self.kept(Work::Tcp)
    }

    /// `listen` channels kept, counting closed ones whose port still closes.
    pub(super) fn listeners(&self) -> usize {
        self.kept(Work::Listen)
    }

    fn kept(&self, work: Work) -> usize {
        self.entries
            .values()
            .filter(|entry| entry.work == work)
            .count()
    }

    fn running(&self, work: Work) -> usize {
        self.entries
            .values()
            .filter(|entry| entry.work == work && entry.workers > 0)
            .count()
    }

    /// Ends every channel because the link ended. With `reset`, one still open on which nothing
    /// began is reset `stopping`; a begun one gets no further frame and ends without a result as
    /// the carrier closes, since a responder's `reset` would claim that it caused nothing. Every
    /// routed command ends.
    fn end_all(&mut self, connection: &mut Connection<link::Link>, reset: bool) {
        for (channel, entry) in &mut self.entries {
            if reset && !entry.gone && !entry.begun {
                let _reset = connection.reset(*channel, ResetReason::Stopping);
            }
            entry.finish();
        }
        self.entries.retain(|_, entry| entry.workers > 0);
    }

    /// Marks `channel` begun: an effect may have started on it, so it is never reset again.
    pub(super) fn begin(&mut self, channel: u32) {
        if let Some(entry) = self.live(channel) {
            entry.begun = true;
        }
    }

    /// `channel`'s entry while the channel is not over.
    pub(super) fn live(&mut self, channel: u32) -> Option<&mut Entry> {
        self.entries.get_mut(&channel).filter(|entry| !entry.gone)
    }

    /// Ends `channel` at this end, and forgets it once no worker runs.
    pub(super) fn finish(&mut self, channel: u32) {
        if let Some(entry) = self.entries.get_mut(&channel) {
            entry.finish();
            if entry.workers == 0 {
                self.entries.remove(&channel);
            }
        }
    }

    /// One worker of `channel` left, which wakes the others; the last one ends the channel and
    /// forgets it.
    pub(super) fn release(&mut self, channel: u32) {
        if let Some(entry) = self.entries.get_mut(&channel) {
            entry.workers = entry.workers.saturating_sub(1);
            if entry.workers == 0 {
                entry.finish();
                self.entries.remove(&channel);
            } else {
                entry.signal.notify_all();
            }
        }
    }

    /// Forgets a channel that never got a worker.
    pub(super) fn remove(&mut self, channel: u32) {
        self.entries.remove(&channel);
    }
}

/// What a worker that takes the hub's bytes does next.
pub(super) enum Step {
    Write(Vec<u8>),
    OpenerEnded,
    Gone,
}

/// Waits on `channel`'s signal for the hub's next bytes, its `end`, or the end of the channel.
pub(super) fn next(link: &Shared, channel: u32) -> Step {
    let mut state = link.lock();
    loop {
        let Some(entry) = state.channels.live(channel) else {
            return Step::Gone;
        };
        if let Some(bytes) = entry.unwritten.pop_front() {
            return Step::Write(bytes);
        }
        if entry.opener_ended {
            return Step::OpenerEnded;
        }
        let signal = entry.signal.clone();
        state = signal.wait(state).unwrap_or_else(PoisonError::into_inner);
    }
}

#[cfg(test)]
mod tests;
