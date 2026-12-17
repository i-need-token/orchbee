//! A `tcp` channel: a connection a remote Machine made to a destination it resolved itself, as one
//! byte stream each way over the owner's attached connection. The remote decides what every name
//! means, `localhost` included, and nothing falls back to this computer. One thread may read while
//! another writes; each direction ends on its own, and dropping the channel cancels it. The
//! `listen` and `inbound` channels of a Machine's port are streams of the same form. Nothing here
//! records the destination or the bytes.

mod relay;

pub(crate) use relay::{POLL, relay};

use crate::{AttachFailure, ChannelDelivery, ChannelFailure, ChannelHandle, HubClient};
use orchbee_machine_protocol::{
    ResetReason,
    hub::{self, Outcome},
};
use std::{
    io,
    sync::{Arc, Mutex, PoisonError},
    time::Instant,
};

/// Why a channel of capability `tcp` brought nothing; in each case it caused nothing.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum TcpRefusal {
    /// The hub reset the channel with this reason. The remote's own are `unresolved`, `refused`,
    /// `unreachable` and `timeout`; `capacity` means the Machine already carries its bound of
    /// `tcp` channels; `not-found`, `not-online` and `link-lost` are the Machine's; `unsupported`
    /// is a hub or a remote helper that carries no `tcp`, such as one of an earlier release.
    Reset(ResetReason),
    /// The owner's connection to the hub was lost first.
    Lost,
    /// No answer, or no room for another channel, came before the deadline; the open is cancelled.
    Timeout,
    /// No connection would send the open.
    Unsendable,
    /// The owner ended.
    Ended(AttachFailure),
}

/// An accepted `tcp`, `listen` or `inbound` channel.
pub(crate) struct TcpChannel {
    hub: Arc<HubClient>,
    handle: ChannelHandle,
    inbound: Mutex<Inbound>,
}

/// What the reading side holds: the rest of the last delivery, and how the channel finished.
#[derive(Default)]
struct Inbound {
    bytes: Vec<u8>,
    read: usize,
    /// The far end sends nothing more: its connection's input ended.
    ended: bool,
    /// The channel's last delivery came: it closed, was reset, or its connection was lost.
    over: bool,
    /// It was over without a clean end: its connection failed, it was reset, or the hub went.
    failed: bool,
}

impl Inbound {
    fn take(&mut self, delivery: ChannelDelivery) {
        match delivery {
            ChannelDelivery::Data(bytes) => {
                self.bytes = bytes;
                self.read = 0;
            }
            ChannelDelivery::Ended => self.ended = true,
            ChannelDelivery::Closed(Outcome::Ended) => {
                self.ended = true;
                self.over = true;
            }
            ChannelDelivery::Closed(_) | ChannelDelivery::Reset(_) | ChannelDelivery::Lost => {
                self.over = true;
                self.failed = true;
            }
            ChannelDelivery::Accepted => {}
        }
    }
}

impl TcpChannel {
    /// Opens `channel`, a `tcp`, a `listen` or an `inbound`, and waits until the remote accepted
    /// it, or until `deadline` or `wanted` turns false, each a [`TcpRefusal::Timeout`]. The remote
    /// gives up connecting a `tcp` after 20 seconds; a deadline some seconds later leaves room for
    /// the hub and the link.
    pub(crate) fn open(
        hub: &Arc<HubClient>,
        channel: &hub::Channel,
        deadline: Instant,
        wanted: impl Fn() -> bool,
    ) -> Result<Self, TcpRefusal> {
        let soon = || deadline.min(Instant::now() + POLL);
        let handle = loop {
            match hub.open_channel(channel, soon()) {
                Ok(handle) => break handle,
                Err(ChannelFailure::Timeout) if Instant::now() < deadline && wanted() => {}
                Err(failure) => {
                    return Err(match failure {
                        ChannelFailure::Unsendable => TcpRefusal::Unsendable,
                        ChannelFailure::Closed => TcpRefusal::Lost,
                        ChannelFailure::Timeout => TcpRefusal::Timeout,
                        ChannelFailure::Ended(failure) => TcpRefusal::Ended(failure),
                    });
                }
            }
        };
        // A responder answers an open with `accept` or `reset` before anything else.
        let refusal = loop {
            match hub.receive(handle, soon()) {
                Some(ChannelDelivery::Accepted) => {
                    return Ok(Self {
                        hub: hub.clone(),
                        handle,
                        inbound: Mutex::default(),
                    });
                }
                Some(ChannelDelivery::Reset(reason)) => return Err(TcpRefusal::Reset(reason)),
                Some(_) => break TcpRefusal::Lost,
                None if Instant::now() < deadline && wanted() => {}
                None => break TcpRefusal::Timeout,
            }
        };
        hub.cancel(handle);
        Err(refusal)
    }

    /// Reads the far end's next bytes into `buffer`, waiting until `deadline`; 0 once the far end
    /// ended. The error is [`io::ErrorKind::TimedOut`] when nothing came in time, and
    /// [`io::ErrorKind::ConnectionReset`] once the channel ended otherwise.
    pub(crate) fn read(&self, buffer: &mut [u8], deadline: Instant) -> io::Result<usize> {
        let mut inbound = self.inbound.lock().unwrap_or_else(PoisonError::into_inner);
        loop {
            if let Some(rest) = inbound
                .bytes
                .get(inbound.read..)
                .filter(|rest| !rest.is_empty())
            {
                let count = rest.len().min(buffer.len());
                buffer[..count].copy_from_slice(&rest[..count]);
                inbound.read += count;
                return Ok(count);
            }
            if inbound.ended {
                return Ok(0);
            }
            if inbound.failed {
                return Err(io::ErrorKind::ConnectionReset.into());
            }
            let Some(delivery) = self.hub.receive(self.handle, deadline) else {
                return Err(io::ErrorKind::TimedOut.into());
            };
            inbound.take(delivery);
        }
    }

    /// Waits until `deadline` for the channel's last delivery once the far end ended, so the bytes
    /// written before this side's `end` reach the remote's connection before anything cancels
    /// it; true once it came.
    pub(crate) fn finished(&self, deadline: Instant) -> bool {
        let mut inbound = self.inbound.lock().unwrap_or_else(PoisonError::into_inner);
        while !inbound.over {
            let Some(delivery) = self.hub.receive(self.handle, deadline) else {
                return false;
            };
            inbound.take(delivery);
        }
        true
    }

    /// Commits as many leading bytes of `bytes` as the channel's credit admits and returns their
    /// count, waiting for credit until `deadline`. The error is [`io::ErrorKind::TimedOut`] when no
    /// credit came in time, and [`io::ErrorKind::BrokenPipe`] once the channel is over.
    pub(crate) fn write(&self, bytes: &[u8], deadline: Instant) -> io::Result<usize> {
        match self.hub.write(self.handle, bytes, deadline) {
            Ok(0) if !bytes.is_empty() => Err(io::ErrorKind::TimedOut.into()),
            Ok(committed) => Ok(committed),
            Err(_) => Err(io::ErrorKind::BrokenPipe.into()),
        }
    }

    /// Sends `end` after the committed bytes: this side sends nothing more, and the remote shuts
    /// its connection's sending side. The far end's bytes still arrive. The error is
    /// [`io::ErrorKind::BrokenPipe`] once the channel is over.
    pub(crate) fn end(&self) -> io::Result<()> {
        self.hub
            .end(self.handle)
            .map_err(|_| io::ErrorKind::BrokenPipe.into())
    }
}

impl Drop for TcpChannel {
    /// Resets the channel `cancelled` unless it is over, which closes the remote's connection.
    fn drop(&mut self) {
        // A reader holding the lock has not seen the last delivery yet.
        if !self.inbound.try_lock().is_ok_and(|inbound| inbound.over) {
            self.hub.cancel(self.handle);
        }
    }
}
