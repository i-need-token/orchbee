//! The accepting side of a loopback front: the listeners, a thread for each connection they admit,
//! at most as many as a Machine carries `tcp` channels, and an end that waits for them. On Linux it
//! admits a connection only when a process of this user holds its other end; on Windows and macOS it
//! admits every loopback connection without a peer lookup. What a connection is served with belongs
//! to the front that owns it.

use crate::tcp::POLL;
#[cfg(target_os = "linux")]
use orchbee_local_runtime::{LoopbackPeer, loopback_peer};
use orchbee_machine_protocol::MAXIMUM_TCP_CHANNELS;
use std::{
    io,
    net::{SocketAddr, TcpListener, TcpStream},
    sync::{
        Arc, Condvar, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

/// How long [`Front::stop`] waits for the connections it ends.
const STOP_WAIT: Duration = Duration::from_secs(2);
/// How long the wake of an acceptor may take.
const WAKE: Duration = Duration::from_secs(1);

/// Listeners that serve until [`Front::stop`] or the drop.
pub(crate) struct Front {
    served: Arc<Served>,
    acceptors: Vec<(SocketAddr, JoinHandle<()>)>,
}

#[derive(Default)]
struct Served {
    stop: AtomicBool,
    /// Connections served now.
    count: Mutex<usize>,
    /// Signals each connection's end to a stop that waits.
    left: Condvar,
}

impl Front {
    /// Serves every connection `listeners` admit with `serve`, each on a thread `name` names. The
    /// flag `serve` gets is set once the front stops, which it must notice soon.
    pub(crate) fn start(
        listeners: Vec<TcpListener>,
        name: &'static str,
        serve: impl Fn(&TcpStream, &AtomicBool) + Send + Sync + 'static,
    ) -> io::Result<Self> {
        let serve = Arc::new(serve);
        let mut front = Self {
            served: Arc::default(),
            acceptors: Vec::with_capacity(listeners.len()),
        };
        for listener in listeners {
            let address = listener.local_addr()?;
            let served = Arc::clone(&front.served);
            let serve = Arc::clone(&serve);
            // A failure drops the front, which ends the acceptors before this one.
            let acceptor = thread::Builder::new()
                .name(name.into())
                .spawn(move || served.accept(&listener, name, &serve))?;
            front.acceptors.push((address, acceptor));
        }
        Ok(front)
    }

    /// Stops accepting, ends every connection, and returns once they are gone, or after two
    /// seconds.
    pub(crate) fn stop(&mut self) {
        if self.served.stop.swap(true, Ordering::AcqRel) {
            return;
        }
        for (address, acceptor) in self.acceptors.drain(..) {
            // A connection of its own wakes the acceptor's wait, which then finds the front
            // stopping.
            if TcpStream::connect_timeout(&address, WAKE).is_ok() {
                let _joined = acceptor.join();
            }
        }
        let deadline = Instant::now() + STOP_WAIT;
        let mut count = self.served.lock();
        while *count > 0 {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                break;
            }
            count = self
                .served
                .left
                .wait_timeout(count, left)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }
}

impl Drop for Front {
    fn drop(&mut self) {
        self.stop();
    }
}

impl Served {
    fn lock(&self) -> MutexGuard<'_, usize> {
        self.count.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Accepts connections until the front stops; one beyond the bound of a Machine's `tcp`
    /// channels is closed at once.
    fn accept<Serve>(self: &Arc<Self>, listener: &TcpListener, name: &str, serve: &Arc<Serve>)
    where
        Serve: Fn(&TcpStream, &AtomicBool) + Send + Sync + 'static,
    {
        loop {
            let accepted = listener.accept();
            if self.stop.load(Ordering::Acquire) {
                return;
            }
            let Ok((near, _)) = accepted else {
                // A connection reset before its accept, or a passing lack of descriptors.
                thread::sleep(POLL);
                continue;
            };
            {
                let mut count = self.lock();
                if *count >= MAXIMUM_TCP_CHANNELS {
                    continue;
                }
                *count += 1;
            }
            let served = Arc::clone(self);
            let serve = Arc::clone(serve);
            let started = thread::Builder::new().name(name.into()).spawn(move || {
                // One the front does not admit is closed before any byte.
                if admitted(&near) {
                    let _immediate = near.set_nodelay(true);
                    serve(&near, &served.stop);
                }
                drop(near);
                served.leave();
            });
            if started.is_err() {
                self.leave();
            }
        }
    }

    fn leave(&self) {
        let mut count = self.lock();
        *count = count.saturating_sub(1);
        drop(count);
        self.left.notify_all();
    }
}

/// Whether a front serves `near`, a connection its loopback listener accepted: on Linux only one
/// whose other end a process of this user holds, as the connection table shows.
#[cfg(target_os = "linux")]
fn admitted(near: &TcpStream) -> bool {
    loopback_peer(near) == LoopbackPeer::ThisUser
}

/// Whether a front serves `near`, a connection its loopback listener accepted: on Windows and
/// macOS every one, without a peer lookup, as a forwarded port of VS Code's.
#[cfg(not(target_os = "linux"))]
const fn admitted(_near: &TcpStream) -> bool {
    true
}
