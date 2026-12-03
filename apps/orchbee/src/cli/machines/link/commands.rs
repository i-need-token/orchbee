//! The commands a remote node's terminals run, which reach the Session through `relay` channels.
//! While a `node` channel serves a node, the helper serves the node's Client endpoint, the one a
//! terminal's `orchbee` finds there as it finds a local Session's, and hands each connection to the
//! oldest `relay` channel waiting for that node. A connection no channel takes within the hold ends
//! unread, and the channels still waiting when the node's channel ends are reset `unavailable`.
//! `docs/machines.md#link-helper` owns how the helper meets the contract; `schemas/machine` owns
//! the channel.

use super::{
    endpoint,
    state::{Entry, Key, Shared, State, Waiting, Work},
};
use orchbee_machine_hub_client::{LocalListener, LocalStream};
use orchbee_machine_protocol::{Relay, ResetReason};
use std::{
    collections::VecDeque,
    io,
    net::Shutdown,
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

/// How long a command's connection waits for a `relay` channel: its Client wants the Session's
/// handshake answer within two seconds of connecting.
const HOLD: Duration = Duration::from_secs(2);
/// How often the endpoint looks again for a connection, a connection held too long, or its end.
const POLL: Duration = Duration::from_millis(10);
/// How often an endpoint another listener still holds is bound again: the helper of a link that
/// was lost, until it notices.
const REBIND: Duration = Duration::from_millis(100);

/// The key of the node `relay` names.
pub(super) fn key(relay: &Relay) -> Key {
    (
        relay.installation.as_str().to_owned(),
        relay.session.as_str().to_owned(),
    )
}

/// The node's endpoint while it is served; dropping it closes the endpoint, ends every connection
/// still held, and resets every channel still waiting.
pub(super) struct Serving {
    link: Arc<Shared>,
    key: Key,
    stop: Arc<AtomicBool>,
    thread: Option<thread::JoinHandle<()>>,
}

impl Drop for Serving {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(thread) = self.thread.take() {
            let _joined = thread.join();
        }
        let mut state = self.link.lock();
        if let Some(waiting) = state.nodes.remove(&self.key) {
            for (command, _) in waiting.commands {
                let _closed = command.shutdown(Shutdown::Both);
            }
            for channel in waiting.channels {
                // Nothing began on a waiting channel, so the reset still claims no effect.
                if state.channels.live(channel).is_some() {
                    let _reset = state.connection.reset(channel, ResetReason::Unavailable);
                }
                state.channels.finish(channel);
            }
        }
        drop(state);
        self.link.wake();
    }
}

/// Serves the endpoint of the node `key` names, at `endpoint`, until the answer drops; `None` when
/// no thread starts, and the node's terminals then reach nothing. Its `files` channels bind their
/// endpoints for `runtime`, the node's runtime folder, meanwhile.
pub(super) fn serve(
    link: &Arc<Shared>,
    key: Key,
    endpoint: PathBuf,
    runtime: PathBuf,
) -> Option<Serving> {
    link.lock().nodes.insert(
        key.clone(),
        Waiting {
            runtime,
            commands: VecDeque::new(),
            channels: VecDeque::new(),
        },
    );
    let stop = Arc::new(AtomicBool::new(false));
    let thread = {
        let link = link.clone();
        let key = key.clone();
        let stop = stop.clone();
        thread::Builder::new()
            .name("orchbee-link-commands".into())
            .spawn(move || accept(&link, &key, &endpoint, &stop))
    };
    let mut serving = Serving {
        link: link.clone(),
        key,
        stop,
        thread: None,
    };
    // A failed start drops the guard, which forgets the node again.
    serving.thread = Some(thread.ok()?);
    Some(serving)
}

/// A `relay` channel the hub opened: given the oldest command its node holds, or kept until one
/// connects. A node this link does not serve resets it `unavailable`.
pub(super) fn open(link: &Arc<Shared>, state: &mut State, channel: u32, relay: &Relay) {
    let key = key(relay);
    let Some(waiting) = state.nodes.get_mut(&key) else {
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        return;
    };
    let now = Instant::now();
    let command = loop {
        match waiting.commands.pop_front() {
            Some((command, connected)) if now.saturating_duration_since(connected) < HOLD => {
                break Some(command);
            }
            Some((command, _)) => {
                let _closed = command.shutdown(Shutdown::Both);
            }
            None => break None,
        }
    };
    match command {
        Some(command) => {
            state.channels.insert(channel, Entry::new(Work::Relay));
            start(link, state, channel, command);
        }
        None => {
            waiting.channels.push_back(channel);
            state.channels.insert(channel, Entry::new(Work::Relay));
        }
    }
}

/// Starts the worker that relays `command` over the waiting channel `channel`, or resets the
/// channel `unavailable` when no thread starts, which ends the command unread.
fn start(link: &Arc<Shared>, state: &mut State, channel: u32, command: LocalStream) {
    let Some(entry) = state.channels.live(channel) else {
        let _closed = command.shutdown(Shutdown::Both);
        return;
    };
    entry.workers = 1;
    let worker = link.clone();
    let started = thread::Builder::new()
        .name("orchbee-link-channel".into())
        .spawn(move || endpoint::relay(&worker, channel, Ok(command)));
    if started.is_err() {
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        state.channels.release(channel);
    }
}

/// Takes the node's commands until `stop`, binding its endpoint again while another listener holds
/// it, and ends each connection held past the hold.
fn accept(link: &Arc<Shared>, key: &Key, endpoint: &Path, stop: &AtomicBool) {
    let mut listener = None;
    while !stop.load(Ordering::Acquire) {
        let Some(bound) = &listener else {
            match bind(endpoint) {
                Ok(bound) => listener = Some(bound),
                Err(_) => thread::sleep(REBIND),
            }
            continue;
        };
        match bound.accept() {
            Ok((command, ())) => hand(link, key, command),
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            // Nothing waits, or a connection failed its peer proof and was dropped unread.
            Err(_) => {
                expire(link, key);
                thread::sleep(POLL);
            }
        }
    }
}

/// Gives `command` to the oldest channel waiting for the node, or holds it until one opens.
fn hand(link: &Arc<Shared>, key: &Key, command: LocalStream) {
    let mut state = link.lock();
    let State {
        nodes, channels, ..
    } = &mut *state;
    let Some(waiting) = nodes.get_mut(key) else {
        let _closed = command.shutdown(Shutdown::Both);
        return;
    };
    let mut channel = None;
    while let Some(waited) = waiting.channels.pop_front() {
        if channels.live(waited).is_some() {
            channel = Some(waited);
            break;
        }
    }
    let Some(channel) = channel else {
        waiting.commands.push_back((command, Instant::now()));
        return;
    };
    start(link, &mut state, channel, command);
    drop(state);
    link.wake();
}

/// Ends the node's connections held past the hold.
fn expire(link: &Shared, key: &Key) {
    let mut state = link.lock();
    let Some(waiting) = state.nodes.get_mut(key) else {
        return;
    };
    let now = Instant::now();
    while let Some((_, connected)) = waiting.commands.front()
        && now.saturating_duration_since(*connected) >= HOLD
    {
        if let Some((command, _)) = waiting.commands.pop_front() {
            let _closed = command.shutdown(Shutdown::Both);
        }
    }
}

/// Binds the node's endpoint for this user alone. A socket file no listener holds is a helper's
/// that ended without closing, and gives way; a live one is another helper's, and is kept.
fn bind(endpoint: &Path) -> io::Result<LocalListener> {
    #[cfg(unix)]
    let listener = match orchbee_machine_hub_client::bind(endpoint) {
        Err(error)
            if error.kind() == io::ErrorKind::AddrInUse
                && !orchbee_machine_hub_client::endpoint_exists(endpoint)? =>
        {
            orchbee_machine_hub_client::bind_locked(endpoint)?
        }
        bound => bound?,
    };
    #[cfg(windows)]
    let listener = orchbee_machine_hub_client::bind(endpoint)?;
    // A Client admits only a socket of this user that no other user may open.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(endpoint, std::fs::Permissions::from_mode(0o600))?;
    }
    listener.set_nonblocking(true)?;
    Ok(listener)
}
