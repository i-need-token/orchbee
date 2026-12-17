//! The `tcp` channel: a page's connection made from this machine. One worker resolves the
//! destination here and connects within the window, then reads the connection and commits link
//! data below the per-channel mark; the other writes the hub's bytes to the connection and returns
//! their credit. Each direction ends on its own: the opener's `end` shuts the connection's sending
//! side, and the connection's end of input sends `end`; the channel closes `ended` once both ended
//! and `failed` when the connection fails. An `inbound` channel's connection is relayed the same
//! way. Nothing here records the destination or the bytes.
//! `docs/machines.md#link-helper` owns how the helper meets the contract; `schemas/machine` owns
//! the channel.

use super::{
    endpoint,
    state::{Entry, Shared, State, Step, Work, next},
};
use orchbee_machine_protocol::{
    MAXIMUM_DATA_PAYLOAD_BYTES, MAXIMUM_TCP_CHANNELS, ResetReason, TcpDestination, link,
};
use std::{
    io::{self, Read, Write},
    net::{Shutdown, SocketAddr, TcpStream, ToSocketAddrs},
    sync::{Arc, PoisonError},
    thread,
    time::{Duration, Instant},
};

/// How long resolving and connecting may take together; a page's own connect gives up later.
const CONNECT_WINDOW: Duration = Duration::from_secs(20);
/// The least one address's attempt is given.
const LEAST_ATTEMPT: Duration = Duration::from_millis(50);

/// A `tcp` channel the hub opened, connected on a worker of its own.
pub(super) fn open(
    link: &Arc<Shared>,
    state: &mut State,
    channel: u32,
    destination: TcpDestination,
) {
    // Connecting writes none of the page's bytes: the channel is begun once its writer runs.
    carry(link, state, channel, move |link| {
        connect(&destination, || {
            link.lock().channels.live(channel).is_some()
        })
    });
}

/// Relays the connection `reach` gives, or resets `channel`, a `tcp` or an `inbound`, with the
/// reason it gives none; `reach` runs on the channel's worker. A link already holding the bound of
/// these channels resets it `capacity`.
pub(super) fn carry(
    link: &Arc<Shared>,
    state: &mut State,
    channel: u32,
    reach: impl FnOnce(&Arc<Shared>) -> Result<TcpStream, ResetReason> + Send + 'static,
) {
    if state.channels.tcp() >= MAXIMUM_TCP_CHANNELS {
        let _reset = state.connection.reset(channel, ResetReason::Capacity);
        return;
    }
    let worker = link.clone();
    let _started = state.start_worker(channel, Entry::new(Work::Tcp), move || {
        let reached = reach(&worker);
        serve(&worker, channel, reached);
    });
}

/// Accepts the channel of a connection that came, and relays it until both directions ended.
fn serve(link: &Arc<Shared>, channel: u32, reached: Result<TcpStream, ResetReason>) {
    let connection = match reached {
        Ok(connection) => connection,
        Err(reason) => {
            let mut state = link.lock();
            if state.channels.live(channel).is_some() {
                let _reset = state.connection.reset(channel, reason);
            }
            state.channels.release(channel);
            drop(state);
            link.wake();
            return;
        }
    };
    // Pages exchange small requests and replies; nothing gains from holding them back.
    let _immediate = connection.set_nodelay(true);
    if !attach(link, channel, &connection) {
        let _closed = connection.shutdown(Shutdown::Both);
        link.lock().channels.release(channel);
        link.wake();
        return;
    }
    read(link, channel, &connection);
}

/// Resolves `destination` on this machine and connects to its addresses in order within the
/// window, each attempt given an even share of what is left. A refusal at any address outranks a
/// timeout, which outranks an unreachable address, since each says more about the destination.
/// `live` stops the attempts once the channel ended.
fn connect(
    destination: &TcpDestination,
    live: impl Fn() -> bool,
) -> Result<TcpStream, ResetReason> {
    let deadline = Instant::now() + CONNECT_WINDOW;
    // The system's resolver gives no reason a caller can tell apart, so any failure is the name's.
    let addresses: Vec<SocketAddr> = (destination.host.as_str(), destination.port.get())
        .to_socket_addrs()
        .map_err(|_| ResetReason::Unresolved)?
        .collect();
    if addresses.is_empty() {
        return Err(ResetReason::Unresolved);
    }
    let mut reason = None;
    for (index, address) in addresses.iter().enumerate() {
        if !live() {
            // The channel is over; no reset follows.
            return Err(ResetReason::Cancelled);
        }
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return Err(rank(reason, ResetReason::Timeout));
        }
        let attempts = u32::try_from(addresses.len() - index).unwrap_or(u32::MAX);
        let share = (left / attempts).max(LEAST_ATTEMPT).min(left);
        match TcpStream::connect_timeout(address, share) {
            Ok(connection) => return Ok(connection),
            Err(error) => reason = Some(rank(reason, classify(&error))),
        }
    }
    Err(reason.unwrap_or(ResetReason::Unreachable))
}

/// The reason one failed attempt gives.
fn classify(error: &io::Error) -> ResetReason {
    match error.kind() {
        io::ErrorKind::ConnectionRefused => ResetReason::Refused,
        io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock => ResetReason::Timeout,
        _ => ResetReason::Unreachable,
    }
}

/// The more telling of the reason so far and the next attempt's.
fn rank(so_far: Option<ResetReason>, next: ResetReason) -> ResetReason {
    const fn weight(reason: ResetReason) -> u8 {
        match reason {
            ResetReason::Refused => 2,
            ResetReason::Timeout => 1,
            _ => 0,
        }
    }
    match so_far {
        Some(reason) if weight(reason) >= weight(next) => reason,
        _ => next,
    }
}

/// Starts the writer of the connected channel and accepts it, which begins it. False when the
/// channel ended first or no writer starts, which resets it while nothing was written.
fn attach(link: &Arc<Shared>, channel: u32, connection: &TcpStream) -> bool {
    let mut state = link.lock();
    if state.channels.live(channel).is_none() {
        return false;
    }
    let (Ok(writer), Ok(closer)) = (connection.try_clone(), connection.try_clone()) else {
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        state.channels.finish(channel);
        return false;
    };
    let worker = link.clone();
    let started = thread::Builder::new()
        .name("orchbee-link-channel".into())
        .spawn(move || write(&worker, channel, &writer));
    if started.is_err() {
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        state.channels.finish(channel);
        return false;
    }
    let accepted = state.connection.accept(channel).is_ok();
    if let Some(entry) = state.channels.live(channel) {
        entry.workers += 1;
        entry.connection = Some(closer);
    }
    if accepted {
        state.channels.begin(channel);
    } else {
        state.channels.finish(channel);
    }
    drop(state);
    link.wake();
    accepted
}

/// Reads the connection into the channel. Its end of input sends `end`; the channel then closes
/// `ended` once the writer is done with the opener's bytes, unless something ended it before.
fn read(link: &Arc<Shared>, channel: u32, mut connection: &TcpStream) {
    let mut buffer = vec![0; MAXIMUM_DATA_PAYLOAD_BYTES];
    let outcome = loop {
        match connection.read(&mut buffer) {
            Ok(0) => break link::Outcome::Ended,
            Ok(read) => {
                if !buffer
                    .get(..read)
                    .is_some_and(|bytes| endpoint::commit(link, channel, bytes))
                {
                    break link::Outcome::Ended;
                }
            }
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(_) => break link::Outcome::Failed,
        }
    };
    let mut state = link.lock();
    if outcome == link::Outcome::Ended
        && let Some(entry) = state.channels.live(channel)
    {
        let signal = entry.signal.clone();
        let _ended = state.connection.end(channel);
        link.wake();
        // The opener may still send: the writer carries its bytes until its own `end`.
        while state
            .channels
            .live(channel)
            .is_some_and(|entry| entry.workers > 1)
        {
            state = signal.wait(state).unwrap_or_else(PoisonError::into_inner);
        }
    }
    state.settle(channel, outcome);
    state.channels.release(channel);
    drop(state);
    link.wake();
}

/// Writes the hub's bytes to the connection and returns their credit; the opener's `end` shuts the
/// connection's sending side.
fn write(link: &Shared, channel: u32, mut connection: &TcpStream) {
    loop {
        match next(link, channel) {
            Step::Write(bytes) => {
                if let Err(error) = connection.write_all(&bytes) {
                    // A peer that stopped reading ends the reader's input as well; any other
                    // failure is the connection's.
                    if error.kind() == io::ErrorKind::BrokenPipe {
                        let _closed = connection.shutdown(Shutdown::Both);
                    } else {
                        link.lock().settle(channel, link::Outcome::Failed);
                    }
                    break;
                }
                let _taken = link.lock().connection.take(channel, bytes.len());
                link.wake();
            }
            Step::OpenerEnded => {
                let _ended = connection.shutdown(Shutdown::Write);
                break;
            }
            Step::Gone => break,
        }
    }
    link.lock().channels.release(channel);
    link.wake();
}
