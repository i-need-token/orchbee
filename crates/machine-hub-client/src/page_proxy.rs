//! The loopback SOCKS5 front of one remote Machine's pages. The page process points every page of
//! that Machine at it, so the page's whole traffic leaves from the Machine: each CONNECT becomes
//! one `tcp` channel, and a name goes to the Machine unresolved, so `localhost` and the Machine's
//! own network names mean what they mean there. It listens on 127.0.0.1 at a port the system
//! picks and serves CONNECT without authentication and nothing else. On Linux it admits a
//! connection only when a process of this user holds its other end; on Windows and macOS it admits
//! every loopback connection without a peer lookup. Nothing here records a destination or the
//! bytes. It tells its owner when the Machine carries no `tcp`, which no page error can say.
//! `README.md#page-proxy` owns the rules.

use crate::{
    HubClient,
    tcp::{POLL, TcpChannel, TcpRefusal, relay},
};
#[cfg(target_os = "linux")]
use orchbee_local_runtime::{LoopbackPeer, loopback_peer};
use orchbee_machine_protocol::{
    MAXIMUM_TCP_CHANNELS, MachineId, ResetReason, TcpDestination, TcpHost, hub,
};
use std::{
    io::{self, Read, Write},
    net::{Ipv4Addr, Ipv6Addr, SocketAddr, TcpListener, TcpStream},
    num::NonZeroU16,
    sync::{
        Arc, Condvar, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

/// How long a page has for its greeting and its request.
const HANDSHAKE: Duration = Duration::from_secs(10);
/// How long a CONNECT waits for the Machine's answer: the remote's 20-second connect window and a
/// margin for the hub and the link, within the 30 seconds Chromium gives a SOCKS handshake.
const OPEN_WINDOW: Duration = Duration::from_secs(25);
/// How long [`PageProxy::stop`] waits for the connections it ends.
const STOP_WAIT: Duration = Duration::from_secs(2);
/// How long the wake of the acceptor may take.
const WAKE: Duration = Duration::from_secs(1);

const VERSION: u8 = 5;
const NO_AUTHENTICATION: u8 = 0;
const NO_ACCEPTABLE_METHOD: u8 = 0xff;
const CONNECT: u8 = 1;
const IPV4: u8 = 1;
const DOMAIN: u8 = 3;
const IPV6: u8 = 4;
const SUCCEEDED: u8 = 0;
const GENERAL_FAILURE: u8 = 1;
const NETWORK_UNREACHABLE: u8 = 3;
const HOST_UNREACHABLE: u8 = 4;
const CONNECTION_REFUSED: u8 = 5;
const COMMAND_NOT_SUPPORTED: u8 = 7;
const ADDRESS_TYPE_NOT_SUPPORTED: u8 = 8;

/// One remote Machine's front, serving until [`PageProxy::stop`] or its drop.
pub struct PageProxy {
    address: SocketAddr,
    front: Arc<Front>,
    acceptor: Option<JoinHandle<()>>,
}

struct Front {
    hub: Arc<HubClient>,
    machine: MachineId,
    stop: AtomicBool,
    /// Whether the last CONNECT that reached the Machine's side was reset `unsupported`.
    unsupported: AtomicBool,
    /// Connections served now, counting those still in their handshake.
    served: Mutex<usize>,
    /// Signals each connection's end to a stop that waits.
    left: Condvar,
}

impl PageProxy {
    /// Starts the front of `machine`'s pages over `hub`.
    ///
    /// # Errors
    ///
    /// The I/O error when no loopback port could be bound or no thread started.
    pub fn start(hub: Arc<HubClient>, machine: MachineId) -> io::Result<Self> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))?;
        let address = listener.local_addr()?;
        let front = Arc::new(Front {
            hub,
            machine,
            stop: AtomicBool::new(false),
            unsupported: AtomicBool::new(false),
            served: Mutex::new(0),
            left: Condvar::new(),
        });
        let acceptor = {
            let front = front.clone();
            thread::Builder::new()
                .name("orchbee-page-proxy".into())
                .spawn(move || front.accept(&listener))?
        };
        Ok(Self {
            address,
            front,
            acceptor: Some(acceptor),
        })
    }

    /// The loopback address the pages' proxy names, as `socks5://<address>`.
    pub const fn address(&self) -> SocketAddr {
        self.address
    }

    /// Whether the Machine carries no `tcp`, as one on an earlier release: the hub reset the last
    /// CONNECT that reached the Machine's side `unsupported`. A CONNECT the Machine accepts, or one
    /// its own end refuses, clears it; one that never reached it changes nothing.
    pub fn unsupported(&self) -> bool {
        self.front.unsupported.load(Ordering::Acquire)
    }

    /// Stops accepting, ends every connection with its channel, and returns once they are gone, or
    /// after two seconds.
    pub fn stop(mut self) {
        self.shut();
    }

    fn shut(&mut self) {
        if self.front.stop.swap(true, Ordering::AcqRel) {
            return;
        }
        // A connection of its own wakes the acceptor's wait, which then finds the front stopping.
        if TcpStream::connect_timeout(&self.address, WAKE).is_ok()
            && let Some(acceptor) = self.acceptor.take()
        {
            let _joined = acceptor.join();
        }
        let deadline = Instant::now() + STOP_WAIT;
        let mut served = self.front.lock();
        while *served > 0 {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                break;
            }
            served = self
                .front
                .left
                .wait_timeout(served, left)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }
}

impl Drop for PageProxy {
    fn drop(&mut self) {
        self.shut();
    }
}

impl Front {
    fn lock(&self) -> std::sync::MutexGuard<'_, usize> {
        self.served.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn stopping(&self) -> bool {
        self.stop.load(Ordering::Acquire)
    }

    /// Accepts connections until the front stops; one beyond the Machine's bound of `tcp`
    /// channels is closed at once.
    fn accept(self: &Arc<Self>, listener: &TcpListener) {
        loop {
            let accepted = listener.accept();
            if self.stopping() {
                return;
            }
            let Ok((page, _)) = accepted else {
                // A connection reset before its accept, or a passing lack of descriptors.
                thread::sleep(POLL);
                continue;
            };
            {
                let mut served = self.lock();
                if *served >= MAXIMUM_TCP_CHANNELS {
                    continue;
                }
                *served += 1;
            }
            let front = self.clone();
            let started = thread::Builder::new()
                .name("orchbee-page-proxy".into())
                .spawn(move || {
                    front.serve(&page);
                    front.leave();
                });
            if started.is_err() {
                self.leave();
            }
        }
    }

    fn leave(&self) {
        let mut served = self.lock();
        *served = served.saturating_sub(1);
        drop(served);
        self.left.notify_all();
    }

    /// Serves one page connection: admission, the SOCKS5 handshake, the channel, the relay. A
    /// connection the front does not admit is closed before any byte.
    fn serve(&self, page: &TcpStream) {
        if !admitted(page) {
            return;
        }
        let _immediate = page.set_nodelay(true);
        let Some(destination) = handshake(page, Instant::now() + HANDSHAKE) else {
            return;
        };
        if self.stopping() {
            return;
        }
        let channel = TcpChannel::open(
            &self.hub,
            &hub::Channel::Tcp {
                machine: self.machine.clone(),
                destination,
            },
            Instant::now() + OPEN_WINDOW,
            || !self.stopping(),
        );
        let channel = match channel {
            Ok(channel) if !self.stopping() => channel,
            Ok(_) => return,
            Err(refusal) => {
                self.learn(&refusal);
                let _replied = reply(page, refused(&refusal));
                return;
            }
        };
        self.unsupported.store(false, Ordering::Release);
        if reply(page, SUCCEEDED).is_err() {
            return;
        }
        relay(page, channel, &self.stop);
    }

    /// Keeps what a refusal tells of the Machine: `unsupported` that it carries no `tcp`, and a
    /// refusal of the remote's own that it does.
    fn learn(&self, refusal: &TcpRefusal) {
        match refusal {
            TcpRefusal::Reset(ResetReason::Unsupported) => {
                self.unsupported.store(true, Ordering::Release);
            }
            TcpRefusal::Reset(
                ResetReason::Unresolved
                | ResetReason::Refused
                | ResetReason::Unreachable
                | ResetReason::Timeout,
            ) => self.unsupported.store(false, Ordering::Release),
            _ => {}
        }
    }
}

/// Whether the front serves `page`, a connection its loopback listener accepted: on Linux only one
/// whose other end a process of this user holds, as the connection table shows.
#[cfg(target_os = "linux")]
fn admitted(page: &TcpStream) -> bool {
    loopback_peer(page) == LoopbackPeer::ThisUser
}

/// Whether the front serves `page`, a connection its loopback listener accepted: on Windows and
/// macOS every one, without a peer lookup, as a forwarded port of VS Code's.
#[cfg(not(target_os = "linux"))]
const fn admitted(_page: &TcpStream) -> bool {
    true
}

/// Reads the greeting and the request before `deadline` and answers the greeting; the destination
/// of a CONNECT, or `None` once the connection was refused or answered with a failure.
fn handshake(mut page: &TcpStream, deadline: Instant) -> Option<TcpDestination> {
    let [version, methods] = read_before::<2>(page, deadline)?;
    if version != VERSION {
        return None;
    }
    let mut offered = vec![0; usize::from(methods)];
    read_exact_before(page, &mut offered, deadline)?;
    if !offered.contains(&NO_AUTHENTICATION) {
        let _refused = page.write_all(&[VERSION, NO_ACCEPTABLE_METHOD]);
        return None;
    }
    page.write_all(&[VERSION, NO_AUTHENTICATION]).ok()?;
    let [version, command, _reserved, kind] = read_before::<4>(page, deadline)?;
    if version != VERSION {
        return None;
    }
    let host = match kind {
        IPV4 => Some(Ipv4Addr::from(read_before::<4>(page, deadline)?).to_string()),
        IPV6 => Some(Ipv6Addr::from(read_before::<16>(page, deadline)?).to_string()),
        DOMAIN => {
            let [length] = read_before::<1>(page, deadline)?;
            let mut name = vec![0; usize::from(length)];
            read_exact_before(page, &mut name, deadline)?;
            // A bracketed IPv6 literal names the address within.
            String::from_utf8(name).ok().map(|name| {
                let within = name
                    .strip_prefix('[')
                    .and_then(|name| name.strip_suffix(']'))
                    .map(str::to_owned);
                within.unwrap_or(name)
            })
        }
        _ => {
            let _replied = reply(page, ADDRESS_TYPE_NOT_SUPPORTED);
            return None;
        }
    };
    let port = u16::from_be_bytes(read_before::<2>(page, deadline)?);
    if command != CONNECT {
        let _replied = reply(page, COMMAND_NOT_SUPPORTED);
        return None;
    }
    let destination = host
        .and_then(|host| TcpHost::new(host).ok())
        .zip(NonZeroU16::new(port))
        .map(|(host, port)| TcpDestination { host, port });
    if destination.is_none() {
        let _replied = reply(page, HOST_UNREACHABLE);
    }
    destination
}

/// The reply to a CONNECT, with an unspecified bound address, which Chromium does not read.
fn reply(mut page: &TcpStream, code: u8) -> io::Result<()> {
    page.write_all(&[VERSION, code, 0, IPV4, 0, 0, 0, 0, 0, 0])
}

/// The reply code of a refused CONNECT; Chromium reads every one as a failed proxy connection.
const fn refused(refusal: &TcpRefusal) -> u8 {
    match refusal {
        TcpRefusal::Reset(ResetReason::Refused) => CONNECTION_REFUSED,
        TcpRefusal::Reset(
            ResetReason::Unresolved | ResetReason::Unreachable | ResetReason::Timeout,
        ) => HOST_UNREACHABLE,
        TcpRefusal::Reset(ResetReason::NotOnline | ResetReason::LinkLost) | TcpRefusal::Lost => {
            NETWORK_UNREACHABLE
        }
        _ => GENERAL_FAILURE,
    }
}

fn read_before<const N: usize>(page: &TcpStream, deadline: Instant) -> Option<[u8; N]> {
    let mut bytes = [0; N];
    read_exact_before(page, &mut bytes, deadline)?;
    Some(bytes)
}

/// Fills `buffer` before `deadline`, however slowly the page sends.
fn read_exact_before(mut page: &TcpStream, mut buffer: &mut [u8], deadline: Instant) -> Option<()> {
    while !buffer.is_empty() {
        let left = deadline.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return None;
        }
        page.set_read_timeout(Some(left)).ok()?;
        match page.read(buffer) {
            Ok(0) => return None,
            Ok(read) => buffer = &mut buffer[read..],
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(_) => return None,
        }
    }
    Some(())
}
