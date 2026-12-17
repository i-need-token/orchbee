//! The relay between a TCP connection of this computer and a channel of a Machine: the
//! connection's bytes go into the channel under its credit on a thread of their own, and the
//! channel's into the connection here. Each side's end passes to the other, and both are watched
//! for the owner's stop.

use super::TcpChannel;
use std::{
    io::{self, Read, Write},
    net::{Shutdown, TcpStream},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

/// How often the relay's threads look whether it stops.
pub(crate) const POLL: Duration = Duration::from_millis(100);
/// How long the far end may stay silent once the connection's side ended, before the channel is
/// given up.
const LINGER: Duration = Duration::from_secs(5);
/// The most bytes one read of the connection takes.
const READ_BYTES: usize = 64 * 1024;

/// What the relay's two threads tell each other.
#[derive(Default)]
struct Flags {
    /// The connection's side ended cleanly and `end` was sent.
    near_ended: AtomicBool,
    /// The relay is over: either side failed, or the other thread is done.
    over: AtomicBool,
}

/// Relays both ways until either side is done or `stop` is set, and closes the connection; the
/// channel is cancelled unless it finished.
pub(crate) fn relay(near: &TcpStream, channel: TcpChannel, stop: &AtomicBool) {
    let (Ok(()), Ok(())) = (
        near.set_read_timeout(Some(POLL)),
        near.set_write_timeout(Some(POLL)),
    ) else {
        return;
    };
    let Ok(reader) = near.try_clone() else {
        return;
    };
    let channel = Arc::new(channel);
    let flags = Arc::new(Flags::default());
    let up = {
        let channel = channel.clone();
        let flags = flags.clone();
        thread::Builder::new()
            .name("orchbee-tcp-relay".into())
            .spawn(move || up(&reader, &channel, &flags))
    };
    let Ok(up) = up else {
        return;
    };
    down(near, &channel, &flags, stop);
    flags.over.store(true, Ordering::Release);
    let _closed = near.shutdown(Shutdown::Both);
    let _joined = up.join();
}

/// The channel's bytes to the connection. The far end's end shuts the connection's receiving side;
/// once the connection's side ended too, the channel's close is awaited so its last bytes arrive.
/// After the connection's end, a far end silent for [`LINGER`] is given up.
fn down(mut near: &TcpStream, channel: &TcpChannel, flags: &Flags, stop: &AtomicBool) {
    let over = || stop.load(Ordering::Acquire) || flags.over.load(Ordering::Acquire);
    let mut buffer = vec![0; READ_BYTES];
    // Since the connection's end, or the far end's last bytes after it.
    let mut quiet: Option<Instant> = None;
    loop {
        if over() {
            return;
        }
        if flags.near_ended.load(Ordering::Acquire)
            && quiet.get_or_insert_with(Instant::now).elapsed() >= LINGER
        {
            return;
        }
        match channel.read(&mut buffer, Instant::now() + POLL) {
            Ok(0) => break,
            Ok(read) => {
                if !deliver(&mut near, &buffer[..read], over) {
                    return;
                }
                if quiet.is_some() {
                    quiet = Some(Instant::now());
                }
            }
            Err(error) if error.kind() == io::ErrorKind::TimedOut => {}
            Err(_) => return,
        }
    }
    let _half_closed = near.shutdown(Shutdown::Write);
    // The connection may still send: `up` carries its bytes until the connection's own end.
    while !(over() || flags.near_ended.load(Ordering::Acquire)) {
        thread::sleep(POLL);
    }
    if flags.near_ended.load(Ordering::Acquire) {
        let _finished = channel.finished(Instant::now() + LINGER);
    }
}

/// The connection's bytes into the channel under its credit; the connection's end sends `end`.
fn up(mut near: &TcpStream, channel: &TcpChannel, flags: &Flags) {
    let mut buffer = vec![0; READ_BYTES];
    loop {
        if flags.over.load(Ordering::Acquire) {
            return;
        }
        let read = match near.read(&mut buffer) {
            Ok(0) => {
                // A channel already over tells `down` through its own reads.
                let _ended = channel.end();
                flags.near_ended.store(true, Ordering::Release);
                return;
            }
            Ok(read) => read,
            Err(error) if waiting(&error) => continue,
            Err(_) => {
                flags.over.store(true, Ordering::Release);
                return;
            }
        };
        let mut sent = 0;
        while sent < read {
            if flags.over.load(Ordering::Acquire) {
                return;
            }
            match channel.write(&buffer[sent..read], Instant::now() + POLL) {
                Ok(committed) => sent += committed,
                Err(error) if error.kind() == io::ErrorKind::TimedOut => {}
                Err(_) => {
                    flags.over.store(true, Ordering::Release);
                    return;
                }
            }
        }
    }
}

/// Writes all of `bytes` to the connection; false when it failed or `over` said so.
fn deliver(near: &mut &TcpStream, mut bytes: &[u8], over: impl Fn() -> bool) -> bool {
    while !bytes.is_empty() {
        if over() {
            return false;
        }
        match near.write(bytes) {
            Ok(0) => return false,
            Ok(written) => bytes = &bytes[written..],
            Err(error) if waiting(&error) => {}
            Err(_) => return false,
        }
    }
    true
}

/// A read or write that found nothing to do within its budget.
fn waiting(error: &io::Error) -> bool {
    matches!(
        error.kind(),
        io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock | io::ErrorKind::Interrupted
    )
}
