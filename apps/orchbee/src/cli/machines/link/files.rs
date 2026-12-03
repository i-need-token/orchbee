//! The File Bar process of a remote node, which a `files` channel reaches: the helper binds a
//! one-shot endpoint for the node, answers its address as the channel's first bytes, and relays
//! the one connection made there before the window ends, which the node's `orchbee-files` makes
//! once the node's Worker started it. `docs/machines.md#link-helper` owns how the helper meets the
//! contract; `schemas/machine` owns the channel.

use super::{
    commands, endpoint,
    state::{Entry, Shared, State, Work},
};
use orchbee_local_runtime::ModeCheckedLocalSessionRendezvous;
use orchbee_machine_hub_client::{LocalListener, LocalStream};
use orchbee_machine_protocol::{Relay, ResetReason, link};
use std::{
    io,
    path::{Path, PathBuf},
    sync::Arc,
    thread,
    time::{Duration, Instant},
};

/// How long the endpoint waits for the process's connection.
const WINDOW: Duration = Duration::from_secs(30);
/// How often the endpoint looks again for the connection or the channel's end.
const POLL: Duration = Duration::from_millis(10);
/// The most bytes an endpoint's address takes, as the Worker's start takes it.
const MAXIMUM_ADDRESS_BYTES: usize = 512;

/// A `files` channel the hub opened, served on a thread of its own; a node this link does not serve
/// resets it `unavailable`.
pub(super) fn open(link: &Arc<Shared>, state: &mut State, channel: u32, relay: &Relay) {
    let Some(runtime) = state
        .nodes
        .get(&commands::key(relay))
        .map(|node| node.runtime.clone())
    else {
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        return;
    };
    let mut entry = Entry::new(Work::Files);
    entry.workers = 1;
    state.channels.insert(channel, entry);
    let worker = link.clone();
    let started = thread::Builder::new()
        .name("orchbee-link-files".into())
        .spawn(move || serve(&worker, channel, &runtime));
    if started.is_err() {
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        state.channels.release(channel);
    }
}

/// Binds the endpoint, accepts the channel with the endpoint's address, and relays the one
/// connection made there; a channel whose window passes without one closes `failed`.
fn serve(link: &Arc<Shared>, channel: u32, runtime: &Path) {
    let Ok((listener, address)) = bind(runtime) else {
        endpoint::relay(link, channel, Err(ResetReason::Unavailable));
        return;
    };
    if !(endpoint::accept(link, channel) && endpoint::commit(link, channel, &address)) {
        link.lock().channels.release(channel);
        link.wake();
        return;
    }
    let connection = connection(link, channel, &listener);
    // The endpoint takes one connection.
    drop(listener);
    match connection {
        Some(stream) => endpoint::carry(link, channel, &stream),
        None => {
            let mut state = link.lock();
            state.settle(channel, link::Outcome::Failed);
            state.channels.release(channel);
            link.wake();
        }
    }
}

/// Binds a fresh endpoint for this user alone and names its address, closed by one NUL byte.
fn bind(runtime: &Path) -> io::Result<(LocalListener, Vec<u8>)> {
    let mut nonce = [0; 4];
    getrandom::fill(&mut nonce).map_err(|_| io::Error::from(io::ErrorKind::Other))?;
    let path: PathBuf = ModeCheckedLocalSessionRendezvous::files_endpoint_path(runtime, nonce);
    let mut address = path
        .to_str()
        .filter(|address| address.len() <= MAXIMUM_ADDRESS_BYTES && !address.contains('\0'))
        .ok_or_else(|| io::Error::from(io::ErrorKind::InvalidInput))?
        .as_bytes()
        .to_vec();
    address.push(0);
    // The Unix listener removes its socket file once it closes.
    let listener = LocalListener::bind(&path)?;
    listener.set_nonblocking(true)?;
    // The process admits only a socket of this user that no other user may open.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;
    }
    Ok((listener, address))
}

/// The first same-user connection made before the window ends while the channel lasts.
fn connection(link: &Shared, channel: u32, listener: &LocalListener) -> Option<LocalStream> {
    let deadline = Instant::now() + WINDOW;
    loop {
        match listener.accept() {
            Ok((stream, ())) => return Some(stream),
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            // Nothing waits, or a connection failed its peer proof and was dropped unread.
            Err(_) => {}
        }
        if Instant::now() >= deadline || link.lock().channels.live(channel).is_none() {
            return None;
        }
        thread::sleep(POLL);
    }
}
