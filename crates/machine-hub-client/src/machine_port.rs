//! A port of a remote Machine's 127.0.0.1 whose connections reach a port of this computer's, so a
//! program there uses a page's debug connection here. One `listen` channel holds the port while
//! the value lives, and each connection comes through an `inbound` channel of its own. The port
//! ends with the Machine's link. Nothing here records a port or the bytes.
//! `README.md#machine-port` owns the rules.

use crate::{
    HubClient,
    tcp::{POLL, TcpChannel, relay},
};
use orchbee_machine_protocol::{
    CONNECTION_ID_BYTES, ConnectionId, LISTEN_PORT_BYTES, MachineId, hub,
};
use std::{
    io,
    net::{Ipv4Addr, SocketAddr, TcpStream},
    num::NonZeroU16,
    sync::{
        Arc, Mutex, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

/// How long the Machine may take to open the port, and to hand over a connection to it.
const OPEN_WINDOW: Duration = Duration::from_secs(10);
/// How long connecting to the port here may take.
const CONNECT: Duration = Duration::from_secs(5);

/// What became of a [`MachinePort`].
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MachinePortState {
    /// The Machine has not answered yet.
    Opening,
    /// Programs on the Machine reach this port of its 127.0.0.1.
    Open(NonZeroU16),
    /// The Machine opened none, or the port went with its link.
    Ended,
}

/// One port of a Machine, held until [`MachinePort::stop`] or its drop.
pub struct MachinePort {
    port: Arc<Port>,
    worker: Option<JoinHandle<()>>,
}

struct Port {
    hub: Arc<HubClient>,
    machine: MachineId,
    /// The address here that the connections reach.
    near: SocketAddr,
    state: Mutex<MachinePortState>,
    stop: AtomicBool,
}

impl MachinePort {
    /// Asks `machine` over `hub` for a free port whose connections reach the port `near` of this
    /// computer's 127.0.0.1, without waiting for it; `changed` is called after each change of
    /// [`MachinePort::state`].
    ///
    /// # Errors
    ///
    /// The I/O error when no thread started.
    pub fn open(
        hub: Arc<HubClient>,
        machine: MachineId,
        near: NonZeroU16,
        changed: impl Fn() + Send + 'static,
    ) -> io::Result<Self> {
        let port = Arc::new(Port {
            hub,
            machine,
            near: SocketAddr::from((Ipv4Addr::LOCALHOST, near.get())),
            state: Mutex::new(MachinePortState::Opening),
            stop: AtomicBool::new(false),
        });
        let worker = {
            let port = port.clone();
            thread::Builder::new()
                .name("orchbee-machine-port".into())
                .spawn(move || port.serve(&changed))?
        };
        Ok(Self {
            port,
            worker: Some(worker),
        })
    }

    /// What became of the port.
    pub fn state(&self) -> MachinePortState {
        *self
            .port
            .state
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    /// Closes the port on the Machine and the connections it carries, and returns once they are
    /// gone here.
    pub fn stop(mut self) {
        self.port.stop.store(true, Ordering::Release);
        if let Some(worker) = self.worker.take() {
            let _joined = worker.join();
        }
    }
}

impl Drop for MachinePort {
    fn drop(&mut self) {
        self.port.stop.store(true, Ordering::Release);
    }
}

impl Port {
    fn stopping(&self) -> bool {
        self.stop.load(Ordering::Acquire)
    }

    fn turn(&self, state: MachinePortState, changed: &impl Fn()) {
        *self.state.lock().unwrap_or_else(PoisonError::into_inner) = state;
        changed();
    }

    /// Holds the port and carries its connections until it ends, then waits for the connections.
    fn serve(self: &Arc<Self>, changed: &impl Fn()) {
        let mut carried: Vec<JoinHandle<()>> = Vec::new();
        if let Some((channel, port)) = self.listen() {
            self.turn(MachinePortState::Open(port), changed);
            while let Some(id) = self.read::<CONNECTION_ID_BYTES>(&channel) {
                carried.retain(|worker| !worker.is_finished());
                let port = self.clone();
                // The Machine closes a connection nobody takes.
                let worker = thread::Builder::new()
                    .name("orchbee-machine-port".into())
                    .spawn(move || port.carry(ConnectionId::from_bytes(id)));
                carried.extend(worker);
            }
        }
        self.turn(MachinePortState::Ended, changed);
        for worker in carried {
            let _joined = worker.join();
        }
    }

    /// The Machine's channel that holds the port, and the port.
    fn listen(&self) -> Option<(TcpChannel, NonZeroU16)> {
        let listen = hub::Channel::Listen {
            machine: self.machine.clone(),
        };
        let channel = self.open(&listen)?;
        let port = u16::from_be_bytes(self.read::<LISTEN_PORT_BYTES>(&channel)?);
        Some((channel, NonZeroU16::new(port)?))
    }

    /// Carries the connection `id` a program on the Machine made to the port. Without a
    /// connection here the channel is cancelled, which closes the program's.
    fn carry(&self, id: ConnectionId) {
        let inbound = hub::Channel::Inbound {
            machine: self.machine.clone(),
            connection: id,
        };
        let Some(channel) = self.open(&inbound) else {
            return;
        };
        let Ok(near) = TcpStream::connect_timeout(&self.near, CONNECT) else {
            return;
        };
        // Debuggers exchange small messages; nothing gains from holding them back.
        let _immediate = near.set_nodelay(true);
        relay(&near, channel, &self.stop);
    }

    fn open(&self, channel: &hub::Channel) -> Option<TcpChannel> {
        let deadline = Instant::now() + OPEN_WINDOW;
        TcpChannel::open(&self.hub, channel, deadline, || !self.stopping()).ok()
    }

    /// The channel's next `N` bytes; none once it ended or the port stops.
    fn read<const N: usize>(&self, channel: &TcpChannel) -> Option<[u8; N]> {
        let mut bytes = [0; N];
        let mut filled = 0;
        while filled < N {
            if self.stopping() {
                return None;
            }
            match channel.read(&mut bytes[filled..], Instant::now() + POLL) {
                Ok(0) => return None,
                Ok(read) => filled += read,
                Err(error) if error.kind() == io::ErrorKind::TimedOut => {}
                Err(_) => return None,
            }
        }
        Some(bytes)
    }
}
