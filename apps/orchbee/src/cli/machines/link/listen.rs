//! The `listen` channel: a port of this machine's 127.0.0.1 at which programs here reach the
//! opener's computer. One worker accepts each connection a program makes, keeps it and names it in
//! the channel's data; the other closes the connections nobody took in time, and wakes the first
//! once the channel ended, which closes the port. An `inbound` channel takes a connection kept here
//! and relays it as a `tcp` channel relays one. Nothing here records a port or the bytes.
//! `docs/machines.md#link-helper` owns how the helper meets the contract; `schemas/machine` owns
//! the channels.

use super::{
    endpoint,
    state::{Entry, Shared, State, Work},
    tcp,
};
use orchbee_machine_protocol::{
    CONNECTION_ID_BYTES, ConnectionId, MAXIMUM_LISTEN_CHANNELS, ResetReason, link,
};
use std::{
    io,
    net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream},
    sync::{Arc, PoisonError},
    thread,
    time::{Duration, Instant},
};

/// The most connections to one port kept here; the system's queue holds more.
const MAXIMUM_WAITING: usize = 16;
/// How long the wake of a port's accept may take.
const WAKE: Duration = Duration::from_secs(1);

/// A `listen` channel the hub opened, whose port a worker of its own holds; a link already holding
/// the bound of them resets it `capacity`.
pub(super) fn open(link: &Arc<Shared>, state: &mut State, channel: u32) {
    if state.channels.listeners() >= MAXIMUM_LISTEN_CHANNELS {
        let _reset = state.connection.reset(channel, ResetReason::Capacity);
        return;
    }
    let worker = link.clone();
    // Nothing can reach the port before the channel names it, so the channel begins with its
    // `accept`.
    let _started = state.start_worker(channel, Entry::new(Work::Listen), move || {
        hold(&worker, channel);
    });
}

/// An `inbound` channel the hub opened for the connection `id`; one that waits no more resets it
/// `unavailable`.
pub(super) fn carry(link: &Arc<Shared>, state: &mut State, channel: u32, id: ConnectionId) {
    tcp::carry(link, state, channel, move |link| {
        let mut state = link.lock();
        let (listener, connection) = state.arrivals.take(&id).ok_or(ResetReason::Unavailable)?;
        // The port has room for another.
        state.channels.signal(listener);
        Ok(connection)
    });
}

/// Holds a free port until the channel ends or the port takes no more connections, which closes
/// the channel `failed`.
fn hold(link: &Arc<Shared>, channel: u32) {
    let listening = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
        .and_then(|listener| Ok((listener.local_addr()?, listener)));
    if let Ok((address, listener)) = listening {
        if begin(link, channel, address) {
            let port = address.port().to_be_bytes();
            if endpoint::commit(link, channel, &port) {
                accept(link, channel, &listener);
            }
        }
    } else {
        let mut state = link.lock();
        if state.channels.live(channel).is_some() {
            let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        }
        state.channels.finish(channel);
    }
    let mut state = link.lock();
    state.settle(channel, link::Outcome::Failed);
    state.arrivals.close(channel);
    state.channels.release(channel);
    drop(state);
    link.wake();
}

/// Starts the watcher of the port at `address` and accepts the channel, which begins it. False when
/// the channel ended first or no watcher starts, which resets it while nothing could reach the
/// port.
fn begin(link: &Arc<Shared>, channel: u32, address: SocketAddr) -> bool {
    let mut state = link.lock();
    if state.channels.live(channel).is_none() {
        return false;
    }
    let worker = link.clone();
    let started = thread::Builder::new()
        .name("orchbee-link-channel".into())
        .spawn(move || watch(&worker, channel, &address));
    if started.is_err() {
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        state.channels.finish(channel);
        return false;
    }
    let accepted = state.connection.accept(channel).is_ok();
    if let Some(entry) = state.channels.live(channel) {
        entry.workers += 1;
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

/// Closes the port's connections nobody took in time until the channel ends, then wakes the port's
/// accept, which finds it ended and closes the port.
fn watch(link: &Shared, channel: u32, address: &SocketAddr) {
    let mut state = link.lock();
    while let Some(entry) = state.channels.live(channel) {
        let signal = entry.signal.clone();
        let now = Instant::now();
        let before = state.arrivals.count(channel);
        state.arrivals.expire(channel, now);
        if state.arrivals.count(channel) < before {
            // The port has room again.
            signal.notify_all();
        }
        state = match state.arrivals.due(channel) {
            Some(due) => {
                signal
                    .wait_timeout(state, due.saturating_duration_since(now))
                    .unwrap_or_else(PoisonError::into_inner)
                    .0
            }
            None => signal.wait(state).unwrap_or_else(PoisonError::into_inner),
        };
    }
    drop(state);
    let _woken = TcpStream::connect_timeout(address, WAKE);
    link.lock().channels.release(channel);
    link.wake();
}

/// Keeps each connection a program makes to the port and names it in the channel's data, until the
/// channel ends or the port takes no more.
fn accept(link: &Shared, channel: u32, listener: &TcpListener) {
    while room(link, channel) {
        match listener.accept() {
            Ok((connection, _)) => {
                if !arrive(link, channel, connection) {
                    return;
                }
            }
            // A program that left before its connection was taken from the system's queue.
            Err(error)
                if matches!(
                    error.kind(),
                    io::ErrorKind::ConnectionAborted
                        | io::ErrorKind::ConnectionReset
                        | io::ErrorKind::Interrupted
                ) => {}
            Err(_) => return,
        }
    }
}

/// Waits until the port may keep another connection; false once the channel ended.
fn room(link: &Shared, channel: u32) -> bool {
    let mut state = link.lock();
    loop {
        let Some(entry) = state.channels.live(channel) else {
            return false;
        };
        let signal = entry.signal.clone();
        if state.arrivals.count(channel) < MAXIMUM_WAITING {
            return true;
        }
        state = signal.wait(state).unwrap_or_else(PoisonError::into_inner);
    }
}

/// Keeps `connection` and then names it, so that the `inbound` channel its name brings finds it;
/// false once the channel ended.
fn arrive(link: &Shared, channel: u32, connection: TcpStream) -> bool {
    let mut id = [0; CONNECTION_ID_BYTES];
    if getrandom::fill(&mut id).is_err() {
        return false;
    }
    let mut state = link.lock();
    if state.channels.live(channel).is_none() {
        return false;
    }
    state.arrivals.keep(
        ConnectionId::from_bytes(id),
        channel,
        connection,
        Instant::now(),
    );
    // The watcher now has a connection to watch.
    state.channels.signal(channel);
    drop(state);
    endpoint::commit(link, channel, &id)
}
