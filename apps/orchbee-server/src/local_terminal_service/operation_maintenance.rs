//! Owned retained-operation wakeup, cancellation and explicit thread joining.
use super::LocalTerminalService;
use std::time::{Duration, Instant};
use std::{
    io,
    sync::{
        Arc, Condvar, Mutex, Weak,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
};
#[derive(Default)]
struct Wake {
    /// How often work was announced; a lane that saw fewer looks for some.
    announced: Mutex<u64>,
    changed: Condvar,
    stop: AtomicBool,
    available: AtomicBool,
}
pub(super) struct OperationMaintenance {
    name: &'static str,
    /// How many turns run at once, each on its own thread.
    lanes: usize,
    turn: fn(&LocalTerminalService, &AtomicBool),
    wake: Arc<Wake>,
    handles: Mutex<Vec<JoinHandle<()>>>,
}
impl OperationMaintenance {
    pub(super) fn new(
        name: &'static str,
        lanes: usize,
        turn: fn(&LocalTerminalService, &AtomicBool),
    ) -> Self {
        Self {
            name,
            lanes,
            turn,
            wake: Arc::default(),
            handles: Mutex::new(Vec::new()),
        }
    }
    pub(super) fn available(&self) -> bool {
        self.wake.available.load(Ordering::Acquire) && !self.wake.stop.load(Ordering::Acquire)
    }
    pub(super) fn notify(&self) {
        if let Ok(mut announced) = self.wake.announced.lock() {
            *announced = announced.wrapping_add(1);
            self.wake.changed.notify_all();
        }
    }
    pub(super) fn ensure(&self, service: &Arc<LocalTerminalService>) -> io::Result<()> {
        let mut handles = self
            .handles
            .lock()
            .map_err(|_| io::Error::other("Retained operation owner poisoned"))?;
        if self.wake.stop.load(Ordering::Acquire) {
            return Err(io::ErrorKind::NotConnected.into());
        }
        if !handles.is_empty() {
            return if self.available() {
                Ok(())
            } else {
                Err(io::ErrorKind::NotConnected.into())
            };
        }
        self.wake.available.store(true, Ordering::Release);
        for _ in 0..self.lanes {
            let service = Arc::downgrade(service);
            let wake = Arc::clone(&self.wake);
            let turn = self.turn;
            match thread::Builder::new()
                .name(self.name.into())
                .spawn(move || run(service, wake, turn))
            {
                Ok(thread) => handles.push(thread),
                // The lanes that did start take every turn.
                Err(_) if !handles.is_empty() => break,
                Err(error) => {
                    self.wake.available.store(false, Ordering::Release);
                    return Err(error);
                }
            }
        }
        Ok(())
    }
    pub(super) fn stop_before(&self, deadline: Instant) -> io::Result<()> {
        self.wake.available.store(false, Ordering::Release);
        self.wake.stop.store(true, Ordering::Release);
        self.notify();
        loop {
            {
                let mut handles = self
                    .handles
                    .lock()
                    .map_err(|_| io::Error::other("Retained operation handle poisoned"))?;
                if handles.iter().all(JoinHandle::is_finished) {
                    for thread in handles.drain(..) {
                        thread
                            .join()
                            .map_err(|_| io::Error::other("Retained operation owner panicked"))?;
                    }
                    return Ok(());
                }
            }
            if Instant::now() >= deadline {
                return Err(io::ErrorKind::TimedOut.into());
            }
            thread::sleep(Duration::from_millis(10));
        }
    }
}
impl Drop for OperationMaintenance {
    fn drop(&mut self) {
        self.wake.available.store(false, Ordering::Release);
        self.wake.stop.store(true, Ordering::Release);
        self.notify();
        // Explicit Session shutdown owns joining; Drop only signals cancellation.
    }
}
struct Running(Arc<Wake>);
impl Drop for Running {
    fn drop(&mut self) {
        self.0.available.store(false, Ordering::Release);
    }
}
fn run(
    service: Weak<LocalTerminalService>,
    wake: Arc<Wake>,
    turn: fn(&LocalTerminalService, &AtomicBool),
) {
    let _running = Running(Arc::clone(&wake));
    let mut seen = 0;
    loop {
        let Ok(mut announced) = wake.announced.lock() else {
            return;
        };
        while *announced == seen && !wake.stop.load(Ordering::Acquire) {
            let Ok(next) = wake.changed.wait(announced) else {
                return;
            };
            announced = next;
        }
        seen = *announced;
        drop(announced);
        let Some(service) = service.upgrade() else {
            return;
        };
        // Claim and publish a queued request even if stop won before its first turn.
        turn(&service, &wake.stop);
        if wake.stop.load(Ordering::Acquire) {
            return;
        }
    }
}
