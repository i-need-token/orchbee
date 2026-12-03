//! The two workers that relay one local endpoint's bytes over a channel: one reads the endpoint
//! and commits link data below a per-channel mark, the other writes the hub's bytes to the endpoint
//! and returns their credit. `session`, `node` and `relay` channels share them.

use super::state::{Shared, State, Step, next};
use orchbee_machine_hub_client::LocalStream;
use orchbee_machine_protocol::{MAXIMUM_DATA_PAYLOAD_BYTES, ResetReason, link};
use std::{
    io::{self, Read, Write},
    net::Shutdown,
    sync::{Arc, Condvar, MutexGuard, PoisonError},
    thread,
};

/// A channel's workers commit link data only while fewer of its bytes wait to be written.
const UNWRITTEN_MARK: usize = 64 * 1024;
/// One read of a Session endpoint, and the most one commit adds.
const CHUNK_BYTES: usize = MAXIMUM_DATA_PAYLOAD_BYTES;

fn wait<'a>(signal: &Condvar, state: MutexGuard<'a, State>) -> MutexGuard<'a, State> {
    signal.wait(state).unwrap_or_else(PoisonError::into_inner)
}

/// Commits `bytes` as `channel`'s data in pieces of at most one chunk, each only while fewer than
/// the mark's bytes of the channel wait to be written and within the hub's credit. False when the
/// channel ended first.
pub(super) fn commit(link: &Shared, channel: u32, bytes: &[u8]) -> bool {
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

/// Relays `stream`'s bytes to the link once the channel adopted it, or resets the channel with the
/// reason no stream came.
pub(super) fn relay(link: &Arc<Shared>, channel: u32, stream: Result<LocalStream, ResetReason>) {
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
    if !accept(link, channel) {
        let _closed = stream.shutdown(Shutdown::Both);
        link.lock().channels.release(channel);
        link.wake();
        return;
    }
    carry(link, channel, &stream);
}

/// Accepts `channel`; false when it ended first.
pub(super) fn accept(link: &Shared, channel: u32) -> bool {
    let mut state = link.lock();
    let accepted =
        state.channels.live(channel).is_some() && state.connection.accept(channel).is_ok();
    drop(state);
    link.wake();
    accepted
}

/// Relays `stream`'s bytes over the accepted `channel` in both directions until either ends, and
/// settles the channel.
pub(super) fn carry(link: &Arc<Shared>, channel: u32, mut stream: &LocalStream) {
    if !attach(link, channel, stream) {
        let _closed = stream.shutdown(Shutdown::Both);
        link.lock().channels.release(channel);
        link.wake();
        return;
    }
    let mut buffer = vec![0; CHUNK_BYTES];
    let outcome = loop {
        match stream.read(&mut buffer) {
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

/// Starts the accepted channel's second worker, which writes the hub's bytes to the endpoint.
/// False when the channel ended first or no worker starts, which resets it.
fn attach(link: &Arc<Shared>, channel: u32, stream: &LocalStream) -> bool {
    let mut state = link.lock();
    if state.channels.live(channel).is_none() {
        return false;
    }
    let (Ok(writer), Ok(closer)) = (stream.try_clone(), stream.try_clone()) else {
        // No byte reached the endpoint, so the reset still claims no effect truthfully.
        let _reset = state.connection.reset(channel, ResetReason::Unavailable);
        state.channels.finish(channel);
        return false;
    };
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
