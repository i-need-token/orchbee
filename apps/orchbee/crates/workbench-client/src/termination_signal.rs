//! Owns host termination observation through scoped Unix signal registrations or the Windows
//! control-interrupt adapter. It signals the application's shutdown path without restoring
//! terminal modes or terminating owned resources itself.

// module-layer: workflow

use std::io;

#[cfg(unix)]
use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
};

#[cfg(unix)]
use signal_hook::{
    SigId,
    consts::{SIGHUP, SIGINT, SIGQUIT, SIGTERM},
    flag,
    low_level::unregister,
};

pub trait TerminationSource {
    fn requested(&self) -> bool;
}

pub struct TerminationSignal {
    #[cfg(windows)]
    interrupt: crate::windows_signal::ControlInterrupt,
    #[cfg(unix)]
    registrations: Vec<SigId>,
    #[cfg(unix)]
    signal: Arc<AtomicUsize>,
}

impl TerminationSignal {
    pub fn install() -> io::Result<Self> {
        #[cfg(unix)]
        {
            let mut monitor = Self {
                registrations: Vec::with_capacity(4),
                signal: Arc::new(AtomicUsize::new(0)),
            };
            for signal in [SIGHUP, SIGINT, SIGQUIT, SIGTERM] {
                let registration =
                    flag::register_usize(signal, Arc::clone(&monitor.signal), signal as usize)?;
                monitor.registrations.push(registration);
            }
            Ok(monitor)
        }

        #[cfg(windows)]
        {
            Ok(Self {
                interrupt: crate::windows_signal::ControlInterrupt::arm()?,
            })
        }
        #[cfg(not(any(unix, windows)))]
        {
            Ok(Self {})
        }
    }
}

impl TerminationSource for TerminationSignal {
    fn requested(&self) -> bool {
        #[cfg(unix)]
        {
            self.signal.load(Ordering::Relaxed) != 0
        }

        #[cfg(windows)]
        {
            self.interrupt.requested()
        }
        #[cfg(not(any(unix, windows)))]
        {
            false
        }
    }
}

#[cfg(unix)]
impl Drop for TerminationSignal {
    fn drop(&mut self) {
        for registration in self.registrations.drain(..) {
            unregister(registration);
        }
    }
}

#[cfg(all(test, unix))]
mod tests;
