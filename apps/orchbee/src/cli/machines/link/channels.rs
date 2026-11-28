//! The workers that serve the link's channels. A `session` channel relays a Session's Client
//! endpoint through two workers, a `route` channel runs one routed command after the opener's
//! `end`, an `ensure-session` channel starts a Session, a `node` channel starts a remote node and
//! relays its Worker's connection as a `session` channel relays, and an `install` channel receives
//! a release. Workers commit link data only below a per-channel mark and wait on their channel's
//! signal.

use super::{
    node,
    state::{End, Entry, Shared, State, Step, Work, next},
};
use crate::{
    cli::machines::routing,
    local_activation::{self, ActivationCause, StartupFailure},
};
use orchbee_local_runtime::SessionName;
use orchbee_machine_hub_client::LocalStream;
use orchbee_machine_protocol::{
    Delivery, MAXIMUM_CREDIT, MAXIMUM_DATA_PAYLOAD_BYTES, Message, ResetReason, link,
};
use std::{
    io::{self, Read, Write},
    net::Shutdown,
    sync::{
        Arc, Condvar, MutexGuard, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

/// Channels the table keeps, counting closed ones whose workers still settle; beyond it an `open`
/// is reset `unavailable`.
const MAXIMUM_ENTRIES: usize = 512;
/// A channel's workers commit link data only while fewer of its bytes wait to be written.
const UNWRITTEN_MARK: usize = 64 * 1024;
/// One read of a Session endpoint, and the most one commit adds.
const CHUNK_BYTES: usize = MAXIMUM_DATA_PAYLOAD_BYTES;
/// How long a `session` channel waits for its Session's endpoint to take the connection.
const CONNECT_WINDOW: Duration = Duration::from_secs(20);
/// How long an `ensure-session` channel waits for its Session to report ready.
const START_WINDOW: Duration = Duration::from_secs(30);
/// How long a `node` channel waits for its node's Worker to connect.
const NODE_WINDOW: Duration = Duration::from_secs(20);

/// Applies one delivery of the state machine.
pub(super) fn deliver(link: &Arc<Shared>, state: &mut State, delivery: Delivery<link::Link>) {
    match delivery {
        Delivery::Open { channel, open, .. } => open_channel(link, state, channel, open),
        Delivery::Data { channel, bytes } => {
            let length = bytes.len();
            if let Some(entry) = state.channels.live(channel) {
                match entry.work {
                    Work::Session | Work::Node | Work::Install => {
                        entry.inbound.push_back(bytes);
                        entry.signal.notify_all();
                    }
                    Work::Route => {
                        entry.request.extend_from_slice(&bytes);
                        let _taken = state.connection.take(channel, length);
                    }
                    Work::Start => {}
                }
            }
        }
        Delivery::End { channel } => {
            let Some(entry) = state.channels.live(channel) else {
                return;
            };
            match entry.work {
                Work::Session | Work::Node | Work::Install => {
                    entry.opener_ended = true;
                    entry.signal.notify_all();
                }
                Work::Route => start_route(link, state, channel),
                Work::Start => {}
            }
        }
        Delivery::Writable { channel } => state.channels.signal(channel),
        Delivery::Reset { channel, .. } | Delivery::TooLarge { channel } => {
            state.channels.finish(channel);
        }
        Delivery::Message(Message::Bye { .. }) => state.end(End::Hub),
        // The last reading answers at once; a fact the sampler could not read stays absent.
        Delivery::Message(Message::Request {
            id,
            request: link::Request::Capacity,
            ..
        }) => {
            let capacity = state
                .capacity
                .as_ref()
                .and_then(|sampler| sampler.latest())
                .map(|sample| sample.capacity)
                .unwrap_or_default();
            let _replied = state.connection.reply(id, link::Reply::Capacity(capacity));
        }
        // The hub accepts and closes nothing here, and the state machine answers its requests.
        Delivery::Message(_)
        | Delivery::Accept { .. }
        | Delivery::Close { .. }
        | Delivery::Pong => {}
    }
}

fn open_channel(link: &Arc<Shared>, state: &mut State, channel: u32, open: link::Channel) {
    if state.channels.len() >= MAXIMUM_ENTRIES {
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        return;
    }
    match open {
        link::Channel::Session { session } => {
            let Ok(name) = SessionName::parse(session.as_str()) else {
                let _reset = state.connection.reset(channel, ResetReason::InvalidSession);
                return;
            };
            let worker = link.clone();
            // Connecting changes nothing yet: the channel is begun once its pipe writer runs.
            let _started = start_worker(state, channel, Entry::new(Work::Session), move || {
                relay_endpoint(&worker, channel, &name);
            });
        }
        link::Channel::Route => {
            if state.connection.accept(channel).is_ok() {
                state.channels.insert(channel, Entry::new(Work::Route));
            }
        }
        link::Channel::EnsureSession { session } => {
            let Ok(name) = SessionName::parse(session.as_str()) else {
                let _reset = state.connection.reset(channel, ResetReason::InvalidSession);
                return;
            };
            if state.connection.accept(channel).is_err() {
                return;
            }
            let worker = link.clone();
            // The start runs at once, so the channel is begun with its worker.
            if start_worker(state, channel, Entry::new(Work::Start), move || {
                start_session(&worker, channel, &name);
            }) {
                state.channels.begin(channel);
            }
        }
        link::Channel::Node(node) if state.node => {
            let worker = link.clone();
            // Starting the node changes none of its terminals: the channel is begun once its pipe
            // writer runs, as a `session` channel is.
            let _started = start_worker(state, channel, Entry::new(Work::Node), move || {
                relay_node(&worker, channel, &node);
            });
        }
        // The hub negotiated no capability `node`.
        link::Channel::Node(_) => {
            let _reset = state.connection.reset(channel, ResetReason::Unsupported);
        }
        link::Channel::Install(open) => {
            if !open.fits() {
                let _reset = state.connection.reset(channel, ResetReason::TooLarge);
                return;
            }
            // One install at a time, and only on a link whose `facts` offered them.
            if !state.installs || state.channels.installs() > 0 {
                let _reset = state.connection.reset(channel, ResetReason::Unavailable);
                return;
            }
            if state.connection.accept(channel).is_err() {
                return;
            }
            let _widened = state.connection.widen(channel, MAXIMUM_CREDIT);
            let entry = Entry::new(Work::Install);
            let cancel = entry.cancel.clone();
            let worker = link.clone();
            // Until the opener's `end` only the store's private download folder changes, and it
            // is emptied again, so the channel is begun later.
            let _started = start_worker(state, channel, entry, move || {
                super::install::receive(&worker, channel, &open, cancel);
            });
        }
    }
}

/// Records `entry` with one worker running `work`, or resets the channel `unavailable` when no
/// thread starts, which leaves nothing begun. True when the worker runs.
fn start_worker(
    state: &mut State,
    channel: u32,
    mut entry: Entry,
    work: impl FnOnce() + Send + 'static,
) -> bool {
    entry.workers = 1;
    state.channels.insert(channel, entry);
    if thread::Builder::new()
        .name("orchbee-link-channel".into())
        .spawn(work)
        .is_err()
    {
        state.channels.remove(channel);
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        return false;
    }
    true
}

fn wait<'a>(signal: &Condvar, state: MutexGuard<'a, State>) -> MutexGuard<'a, State> {
    signal.wait(state).unwrap_or_else(PoisonError::into_inner)
}

/// Commits `bytes` as `channel`'s data in pieces of at most one chunk, each only while fewer than
/// the mark's bytes of the channel wait to be written and within the hub's credit. False when the
/// channel ended first.
fn commit(link: &Shared, channel: u32, bytes: &[u8]) -> bool {
    let mut offset = 0;
    let mut state = link.lock();
    loop {
        let Some(entry) = state.channels.live(channel) else {
            return false;
        };
        let signal = entry.signal.clone();
        let Some(rest) = bytes.get(offset..).filter(|rest| !rest.is_empty()) else {
            return true;
        };
        if state.connection.queued_bytes(channel) < UNWRITTEN_MARK {
            let piece = rest.get(..CHUNK_BYTES).unwrap_or(rest);
            match state.connection.write(channel, piece) {
                Ok(0) => {}
                Ok(written) => {
                    offset += written;
                    link.wake();
                    continue;
                }
                Err(_) => return false,
            }
        }
        state = wait(&signal, state);
    }
}

/// The `session` worker that connects and then relays the endpoint's bytes to the link.
fn relay_endpoint(link: &Arc<Shared>, channel: u32, name: &SessionName) {
    relay(link, channel, connect(name));
}

/// The `node` worker that starts the node and then relays its Worker's bytes to the link.
fn relay_node(link: &Arc<Shared>, channel: u32, node: &orchbee_machine_protocol::Node) {
    let started = node::start(node, Instant::now() + NODE_WINDOW, || {
        link.lock().channels.live(channel).is_some()
    });
    relay(link, channel, started);
}

/// Relays `stream`'s bytes to the link once the channel adopted it, or resets the channel with the
/// reason no stream came.
fn relay(link: &Arc<Shared>, channel: u32, stream: Result<LocalStream, ResetReason>) {
    let stream = match stream {
        Ok(stream) => stream,
        Err(reason) => {
            let mut state = link.lock();
            if state.channels.live(channel).is_some() {
                let _reset = state.connection.reset(channel, reason);
            }
            state.channels.release(channel);
            link.wake();
            return;
        }
    };
    if !adopt(link, channel, &stream) {
        let _closed = stream.shutdown(Shutdown::Both);
        link.lock().channels.release(channel);
        link.wake();
        return;
    }
    let mut buffer = vec![0; CHUNK_BYTES];
    let outcome = loop {
        match (&stream).read(&mut buffer) {
            Ok(0) => break link::Outcome::Ended,
            Ok(read) => {
                if !buffer
                    .get(..read)
                    .is_some_and(|bytes| commit(link, channel, bytes))
                {
                    break link::Outcome::Ended;
                }
            }
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(_) => break link::Outcome::Failed,
        }
    };
    let mut state = link.lock();
    state.settle(channel, outcome);
    state.channels.release(channel);
    link.wake();
}

/// Accepts the connected channel and starts its second worker, which writes the hub's bytes to
/// the endpoint. False when the channel ended while connecting or no thread starts.
fn adopt(link: &Arc<Shared>, channel: u32, stream: &LocalStream) -> bool {
    let Ok(writer) = stream.try_clone() else {
        return false;
    };
    let Ok(closer) = stream.try_clone() else {
        return false;
    };
    let mut state = link.lock();
    if state.channels.live(channel).is_none() || state.connection.accept(channel).is_err() {
        return false;
    }
    let worker = link.clone();
    let started = thread::Builder::new()
        .name("orchbee-link-channel".into())
        .spawn(move || relay_link(&worker, channel, &writer));
    let Some(entry) = state.channels.live(channel) else {
        return false;
    };
    entry.endpoint = Some(closer);
    if started.is_ok() {
        entry.workers += 1;
        // The writer may now pass the hub's bytes to the Session.
        state.channels.begin(channel);
    } else {
        // No byte reached the Session, so the reset still claims no effect truthfully.
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        state.channels.finish(channel);
    }
    link.wake();
    started.is_ok()
}

/// Connects to `name`'s Client endpoint as a local Client of the same user would.
fn connect(name: &SessionName) -> Result<LocalStream, ResetReason> {
    let reason = |error: io::Error| match error.kind() {
        io::ErrorKind::NotFound | io::ErrorKind::ConnectionRefused => {
            ResetReason::SessionNotRunning
        }
        _ => ResetReason::Unavailable,
    };
    let endpoint = local_activation::session_client_endpoint(name).map_err(reason)?;
    let stream =
        LocalStream::connect_before(&endpoint, Instant::now() + CONNECT_WINDOW).map_err(reason)?;
    stream
        .require_same_user()
        .map_err(|_| ResetReason::Unavailable)?;
    Ok(stream)
}

/// The `session` worker that writes the hub's bytes to the endpoint and returns credit for them.
fn relay_link(link: &Shared, channel: u32, mut stream: &LocalStream) {
    loop {
        match next(link, channel) {
            Step::Write(bytes) => {
                if let Err(error) = stream.write_all(&bytes) {
                    // A Session that closed its end is the other worker's `ended`; any other
                    // write error is the endpoint's I/O failure.
                    if error.kind() == io::ErrorKind::BrokenPipe {
                        let _closed = stream.shutdown(Shutdown::Both);
                    } else {
                        link.lock().settle(channel, link::Outcome::Failed);
                    }
                    break;
                }
                let _taken = link.lock().connection.take(channel, bytes.len());
                link.wake();
            }
            // Everything the hub sent is delivered: closing the endpoint ends the other worker's
            // read, which closes the channel `ended`.
            Step::OpenerEnded => {
                let _closed = stream.shutdown(Shutdown::Both);
                break;
            }
            Step::Gone => break,
        }
    }
    link.lock().channels.release(channel);
    link.wake();
}

/// Takes `channel`'s request packet and starts its command, which begins the channel, or resets
/// it `unavailable` when no worker starts and so nothing ran.
fn start_route(link: &Arc<Shared>, state: &mut State, channel: u32) {
    let Some(entry) = state.channels.live(channel) else {
        return;
    };
    let request = std::mem::take(&mut entry.request);
    let cancel = entry.cancel.clone();
    entry.workers = 1;
    let worker = link.clone();
    if thread::Builder::new()
        .name("orchbee-link-route".into())
        .spawn(move || run_route(&worker, channel, &request, &cancel))
        .is_err()
    {
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        state.channels.release(channel);
    } else {
        state.channels.begin(channel);
    }
}

/// Runs one routed command, ending it when its channel or the link ends, and sends its reply.
fn run_route(link: &Shared, channel: u32, request: &[u8], cancel: &AtomicBool) {
    let reply = routing::answer_packet(request, || cancel.load(Ordering::Acquire));
    if commit(link, channel, &reply) {
        link.lock().settle(channel, link::Outcome::Replied);
    }
    link.lock().channels.release(channel);
    link.wake();
}

/// Starts `name` as `server start` would and closes the channel with what became of it.
fn start_session(link: &Shared, channel: u32, name: &SessionName) {
    let outcome =
        match local_activation::activate_named_session(name, Instant::now() + START_WINDOW) {
            // The admitted Client only proved readiness; dropping it disconnects it.
            Ok(started) => link::Outcome::Ready {
                started: started.spawned,
            },
            // A start that ran out of time, or whose Server may have been spawned, is unconfirmed.
            Err(failure)
                if matches!(failure.failure, StartupFailure::TimedOut)
                    || matches!(failure.cause, Some(ActivationCause::SpawnIo)) =>
            {
                link::Outcome::Unknown
            }
            Err(_) => link::Outcome::Failed,
        };
    let mut state = link.lock();
    state.settle(channel, outcome);
    state.channels.release(channel);
    link.wake();
}
