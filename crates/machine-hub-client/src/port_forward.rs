//! A port of this computer's loopback whose connections reach a port of a remote Machine's own, so
//! the system browser and any other program here use what the Machine serves. Each connection
//! becomes one `tcp` channel to `localhost` there. The listener lives apart from the Machine's
//! link: while the Machine is away a connection is closed at once, and the next one after its
//! return is carried again. Nothing here records a port or the bytes. `README.md#port-forward`
//! owns the rules.

use crate::{
    HubClient,
    front::Front,
    tcp::{TcpChannel, TcpRefusal, relay},
};
use orchbee_machine_protocol::{MachineId, TcpDestination, TcpHost, hub};
use std::{
    io,
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpListener, TcpStream},
    num::NonZeroU16,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

/// How long a connection waits for the Machine's answer: the remote's 20-second connect window and
/// a margin for the hub and the link.
const OPEN_WINDOW: Duration = Duration::from_secs(25);
/// How long a program that listens on this computer's loopback may take to accept.
const PROBE: Duration = Duration::from_millis(100);
/// How many ports after the wanted one are tried before the system picks.
const ALTERNATIVES: u16 = 64;
/// Ports below this one need a privilege on Unix; their alternatives start this far above
/// [`ABOVE_PRIVILEGED`], as 80 becomes 8080.
const PRIVILEGED: u16 = 1024;
const ABOVE_PRIVILEGED: u16 = 8000;

/// One forwarded port, serving until [`PortForward::stop`] or its drop.
pub struct PortForward {
    port: NonZeroU16,
    front: Front,
}

impl PortForward {
    /// Carries connections to `wanted` of this computer's loopback to `port` of `machine`'s own.
    /// When a program here has `wanted`, the forward takes the next free port instead, unless
    /// `exactly` keeps it to that one. `hub` gives the attached hub for each connection, and with
    /// `true` one attached anew, because the last one's owner ended.
    ///
    /// # Errors
    ///
    /// The I/O error when no port could be bound or no thread started.
    pub fn start(
        hub: impl Fn(bool) -> Option<Arc<HubClient>> + Send + Sync + 'static,
        machine: MachineId,
        port: NonZeroU16,
        wanted: NonZeroU16,
        exactly: bool,
    ) -> io::Result<Self> {
        let host = TcpHost::new("localhost".to_owned()).map_err(io::Error::other)?;
        let channel = hub::Channel::Tcp {
            machine,
            destination: TcpDestination { host, port },
        };
        let (port, listeners) = listen(wanted.get(), exactly)?;
        let front = Front::start(listeners, "orchbee-port-forward", move |near, stop| {
            if let Some(channel) = open(&hub, &channel, stop) {
                relay(near, channel, stop);
            }
        })?;
        Ok(Self { port, front })
    }

    /// The port of this computer's loopback the forward listens on.
    pub const fn local_port(&self) -> NonZeroU16 {
        self.port
    }

    /// Frees the port, ends every connection with its channel, and returns once they are gone, or
    /// after two seconds.
    pub fn stop(mut self) {
        self.front.stop();
    }
}

fn open(
    hub: &impl Fn(bool) -> Option<Arc<HubClient>>,
    channel: &hub::Channel,
    stop: &AtomicBool,
) -> Option<TcpChannel> {
    let deadline = Instant::now() + OPEN_WINDOW;
    let wanted = || !stop.load(Ordering::Acquire);
    match TcpChannel::open(&hub(false)?, channel, deadline, wanted) {
        Err(TcpRefusal::Ended(_)) if wanted() => {
            TcpChannel::open(&hub(true)?, channel, deadline, wanted).ok()
        }
        opened => opened.ok(),
    }
}

/// Binds `wanted`, or unless `exactly` the first port after it nothing here has.
fn listen(wanted: u16, exactly: bool) -> io::Result<(NonZeroU16, Vec<TcpListener>)> {
    let failure = match listen_at(wanted) {
        Err(failure) if !exactly => failure,
        bound => return bound,
    };
    let next = if wanted < PRIVILEGED {
        wanted + ABOVE_PRIVILEGED
    } else {
        wanted.saturating_add(1)
    };
    (next..=next.saturating_add(ALTERNATIVES))
        .chain([0])
        .find_map(|port| listen_at(port).ok())
        .ok_or(failure)
}

/// Binds `port` of both loopback addresses, so `localhost` names the forward whichever a program
/// tries first; port 0 is one the system picks. It fails when any program here serves the port:
/// one listening on every address does not keep Windows and macOS from binding it on loopback,
/// which would take its connections.
fn listen_at(port: u16) -> io::Result<(NonZeroU16, Vec<TcpListener>)> {
    if port != 0
        && (answers(Ipv4Addr::LOCALHOST.into(), port) || answers(Ipv6Addr::LOCALHOST.into(), port))
    {
        return Err(io::ErrorKind::AddrInUse.into());
    }
    let near = TcpListener::bind((Ipv4Addr::LOCALHOST, port))?;
    let port = near.local_addr()?.port();
    let mut listeners = vec![near];
    match TcpListener::bind((Ipv6Addr::LOCALHOST, port)) {
        Ok(near) => listeners.push(near),
        Err(error)
            if matches!(
                error.kind(),
                io::ErrorKind::AddrInUse | io::ErrorKind::PermissionDenied
            ) =>
        {
            return Err(error);
        }
        // This computer has no IPv6.
        Err(_) => {}
    }
    let port = NonZeroU16::new(port).ok_or(io::ErrorKind::AddrNotAvailable)?;
    Ok((port, listeners))
}

/// Whether a program accepts connections to `port` of the loopback `address`.
fn answers(address: IpAddr, port: u16) -> bool {
    TcpStream::connect_timeout(&SocketAddr::new(address, port), PROBE).is_ok()
}
