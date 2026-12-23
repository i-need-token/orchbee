//! Carries one startup deadline through Host dialing and nonblocking handshake I/O. Unix
//! connections require matching effective users; Windows connections delegate the peer user SID
//! check to the local transport. The caller owns wire handshake validation and protocol
//! negotiation.

use orchbee_local_ipc::{
    AsLocalIo, LocalStream as UnixStream, PollFd, PollFlags, PollTimeout, poll,
};
use std::{
    io::{self, Read, Write},
    path::Path,
    time::Instant,
};

/// One Host dial and handshake share the caller's startup deadline.
pub(super) struct Admission {
    pub(super) stream: UnixStream,
    deadline: Instant,
}
impl Admission {
    pub(super) fn connect(endpoint: &Path, deadline: Instant) -> io::Result<Self> {
        let stream = orchbee_local_ipc::connect_before(endpoint, deadline)?;
        #[cfg(unix)]
        orchbee_local_peer_credentials::require_same_effective_user(&stream)?;
        stream.set_nonblocking(true)?;
        Ok(Self { stream, deadline })
    }
    /// Moves the deadline that bounds the following reads and writes.
    pub(super) fn set_deadline(&mut self, deadline: Instant) {
        self.deadline = deadline;
    }
    pub(super) fn remaining(&self) -> io::Result<std::time::Duration> {
        let remaining = self.deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Err(io::ErrorKind::TimedOut.into());
        }
        Ok(remaining)
    }
    fn wait(&self, interest: PollFlags) -> io::Result<()> {
        loop {
            let timeout = PollTimeout::try_from(self.remaining()?.as_millis().saturating_add(1))
                .unwrap_or(PollTimeout::MAX);
            let mut descriptors = [PollFd::new(self.stream.as_local_io(), interest)];
            match poll(&mut descriptors, timeout) {
                Ok(0) => {}
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                Ok(_) => {
                    self.remaining()?;
                    return Ok(());
                }
                Err(error) => return Err(error),
            }
        }
    }
}
impl Read for Admission {
    fn read(&mut self, bytes: &mut [u8]) -> io::Result<usize> {
        if bytes.is_empty() {
            return Ok(0);
        }
        loop {
            self.wait(PollFlags::POLLIN)?;
            match self.stream.read(bytes) {
                Err(error)
                    if matches!(
                        error.kind(),
                        io::ErrorKind::WouldBlock | io::ErrorKind::Interrupted
                    ) => {}
                result => return result,
            }
        }
    }
}
impl Write for Admission {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        if bytes.is_empty() {
            return Ok(0);
        }
        loop {
            self.wait(PollFlags::POLLOUT)?;
            match self.stream.write(bytes) {
                Err(error)
                    if matches!(
                        error.kind(),
                        io::ErrorKind::WouldBlock | io::ErrorKind::Interrupted
                    ) => {}
                result => return result,
            }
        }
    }
    fn flush(&mut self) -> io::Result<()> {
        self.remaining().map(|_| ())
    }
}

#[cfg(test)]
mod tests;
