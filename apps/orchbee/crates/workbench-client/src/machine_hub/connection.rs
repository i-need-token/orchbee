//! One connection to the hub's endpoint and one `OBHS` exchange on it, which attaching and the
//! control requests share, with the pause and the `capacity` retry every call keeps.

use crate::machine_endpoint::{LocalStream, refused_from_above};
use orchbee_connection_handshake::{
    AcceptorMessage, InitiatorMessage, encode_initiator_frame, read_acceptor_message,
};
use std::{
    io::{self, Write},
    path::Path,
    time::{Duration, Instant},
};

/// The pause before connecting again.
pub(super) const PAUSE: Duration = Duration::from_millis(20);
/// One connection attempt's bound, within the call's deadline.
const CONNECT: Duration = Duration::from_secs(2);
/// How long a call tries again, every [`PAUSE`], after its first `capacity` answer.
const CAPACITY_RETRY: Duration = Duration::from_secs(1);

/// What connecting to the endpoint reached, short of a connection.
pub(super) enum Reached {
    /// No endpoint: no hub runs, or one has taken the lock and not yet bound.
    Nothing,
    /// The connection failed; another attempt may succeed.
    Lost,
    /// The endpoint refused this process: no attempt can succeed.
    Denied,
    /// A hub started as administrator refused this standard process: no attempt can succeed
    /// while it runs.
    Elevated,
}

/// Connects to `endpoint` within one attempt's bound and the call's `deadline`.
pub(super) fn connect(endpoint: &Path, deadline: Instant) -> Result<LocalStream, Reached> {
    let bound = deadline.min(Instant::now() + CONNECT);
    LocalStream::connect_before(endpoint, bound).map_err(|error| match error.kind() {
        io::ErrorKind::NotFound => Reached::Nothing,
        // An elevated creator's integrity label refused this standard process at the open.
        io::ErrorKind::PermissionDenied if refused_from_above(&error) => Reached::Elevated,
        // The pipe's DACL refused this process, or the same-user proof found another user's
        // server.
        io::ErrorKind::PermissionDenied => Reached::Denied,
        _ => Reached::Lost,
    })
}

/// Writes one `OBHS` frame and reads the reply within `deadline`.
pub(super) fn exchange(
    stream: &LocalStream,
    message: &InitiatorMessage,
    deadline: Instant,
) -> io::Result<AcceptorMessage> {
    let frame = encode_initiator_frame(message).map_err(io::Error::other)?;
    let remaining = deadline.saturating_duration_since(Instant::now());
    if remaining.is_zero() {
        return Err(io::ErrorKind::TimedOut.into());
    }
    stream.set_write_timeout(Some(remaining))?;
    stream.set_read_timeout(Some(remaining))?;
    let mut output = stream;
    output.write_all(&frame)?;
    let mut input = stream;
    read_acceptor_message(&mut input).map_err(io::Error::other)
}

/// Whether a call that has just been answered `capacity` may try again: every client retries
/// within [`CAPACITY_RETRY`] of its first such answer, since a slot frees when a request ends.
pub(super) fn capacity_retry_left(first: &mut Option<Instant>) -> bool {
    first.get_or_insert_with(Instant::now).elapsed() < CAPACITY_RETRY
}
