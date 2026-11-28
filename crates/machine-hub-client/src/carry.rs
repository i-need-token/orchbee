//! One open hub channel carried over a local stream, copied up and down on two threads: the
//! stream's bytes go into the channel under its credit, and the channel's deliveries into the
//! stream. No thread holds the owner's lock while it reads or writes the stream, and the channel's
//! credit returns only as the stream takes the bytes.
use crate::{ChannelDelivery, ChannelHandle, HubClient, LocalStream};
use std::{
    io::{self, Read, Write},
    net::Shutdown,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

/// How often the threads look for the stop flag while they wait.
const POLL: Duration = Duration::from_millis(100);
/// How long the channel may still deliver after the stream's own side ended.
const LINGER: Duration = Duration::from_secs(5);
/// The most bytes one read of the stream takes.
const READ_BYTES: usize = 64 * 1024;

/// Copies both ways between the open channel `handle` of `hub` and `stream` until either side
/// ends or `stop` is set, and returns then. The stream's end sends `end` on the channel; the
/// channel's close, reset or loss, and `stop`, close the stream. A channel still open when the
/// copy stops, or that the stream's side ended and the far end has not closed within five seconds,
/// is reset `cancelled`.
pub fn carry(
    hub: &Arc<HubClient>,
    handle: ChannelHandle,
    stream: &LocalStream,
    stop: &Arc<AtomicBool>,
) {
    if stream.set_read_timeout(Some(POLL)).is_err() || stream.set_write_timeout(Some(POLL)).is_err()
    {
        hub.cancel(handle);
        return;
    }
    let local_ended = Arc::new(AtomicBool::new(false));
    let up = {
        let hub = hub.clone();
        let stream = stream.clone();
        let stop = stop.clone();
        let local_ended = local_ended.clone();
        thread::Builder::new()
            .name("orchbee-hub-channel-up".into())
            .spawn(move || up(&hub, handle, &stream, &stop, &local_ended))
    };
    let Ok(up) = up else {
        hub.cancel(handle);
        let _closed = stream.shutdown(Shutdown::Both);
        return;
    };
    down(hub, handle, stream, stop, &local_ended);
    // Ends the up thread's read too.
    let _closed = stream.shutdown(Shutdown::Both);
    let _joined = up.join();
}

/// The stream's bytes into the channel under its credit; the stream's end sends `end`.
fn up(
    hub: &HubClient,
    handle: ChannelHandle,
    mut stream: &LocalStream,
    stop: &AtomicBool,
    local_ended: &AtomicBool,
) {
    let mut buffer = vec![0; READ_BYTES];
    loop {
        if stop.load(Ordering::Acquire) {
            hub.cancel(handle);
            return;
        }
        let read = match stream.read(&mut buffer) {
            Ok(0) => {
                // The channel may already be over; its deliveries tell the down thread how.
                let _ended = hub.end(handle);
                local_ended.store(true, Ordering::Release);
                return;
            }
            Ok(read) => read,
            Err(error) if waiting(&error) => continue,
            Err(_) => {
                hub.cancel(handle);
                let _closed = stream.shutdown(Shutdown::Both);
                return;
            }
        };
        let mut sent = 0;
        while sent < read {
            if stop.load(Ordering::Acquire) {
                hub.cancel(handle);
                return;
            }
            match hub.write(handle, &buffer[sent..read], Instant::now() + POLL) {
                Ok(committed) => sent += committed,
                // The channel is over: the down thread reads its last delivery.
                Err(_) => return,
            }
        }
    }
}

/// The channel's deliveries into the stream; taking data returns its credit. Returns when the
/// channel is over, the stream fails, `stop` is set, or the stream's side ended and the far end
/// did not close the channel within [`LINGER`].
fn down(
    hub: &HubClient,
    handle: ChannelHandle,
    mut stream: &LocalStream,
    stop: &AtomicBool,
    local_ended: &AtomicBool,
) {
    let mut ended_at = None;
    loop {
        if stop.load(Ordering::Acquire) {
            hub.cancel(handle);
            return;
        }
        if local_ended.load(Ordering::Acquire)
            && ended_at.get_or_insert_with(Instant::now).elapsed() >= LINGER
        {
            hub.cancel(handle);
            return;
        }
        match hub.receive(handle, Instant::now() + POLL) {
            None | Some(ChannelDelivery::Accepted | ChannelDelivery::Ended) => {}
            Some(ChannelDelivery::Data(bytes)) => {
                if !deliver(&mut stream, &bytes, stop) {
                    hub.cancel(handle);
                    return;
                }
            }
            Some(
                ChannelDelivery::Closed(_) | ChannelDelivery::Reset(_) | ChannelDelivery::Lost,
            ) => {
                return;
            }
        }
    }
}

/// Writes all of `bytes` to the stream; false when the stream failed or `stop` was set.
fn deliver(stream: &mut &LocalStream, mut bytes: &[u8], stop: &AtomicBool) -> bool {
    while !bytes.is_empty() {
        if stop.load(Ordering::Acquire) {
            return false;
        }
        match stream.write(bytes) {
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
