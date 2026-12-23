//! The remote ports a person forwarded to this computer. Each belongs to the Session, not to the
//! Client that asked for it: it stays until somebody ends it, its machine leaves the Session or
//! the Session stops. The binding record keeps which ones there are, so the Server that follows
//! an update forwards them again at the same ports; the one it replaces still holds those until
//! its process ends, so a restored forward waits for its port before it takes another.

use super::RemoteNodes;
use orchbee_machine_hub_client::PortForward as Front;
use orchbee_workbench_protocol::{
    MAXIMUM_PORT_FORWARDS, PortForward, ProcessesFailure, WorkbenchMachineId,
};
use std::{
    collections::BTreeMap,
    io,
    num::NonZeroU16,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
    thread,
    time::{Duration, Instant},
};

/// How long a restored forward waits for the port it had.
const RESTORE: Duration = Duration::from_secs(30);
const RESTORE_PAUSE: Duration = Duration::from_millis(250);

#[derive(Default)]
pub(super) struct PortForwards {
    /// A leaf lock; a front that serves takes none of the Server's.
    held: Mutex<BTreeMap<Remote, Held>>,
}

#[derive(Clone, Debug, Eq, Ord, PartialEq, PartialOrd)]
struct Remote {
    machine: WorkbenchMachineId,
    port: NonZeroU16,
}

struct Held {
    local_port: NonZeroU16,
    /// None while a restored forward still waits for its port.
    front: Option<Front>,
}

impl PortForwards {
    /// The forwards `recorded`, none of which serves before [`Self::restore`].
    pub(super) fn recorded(recorded: &[PortForward]) -> Self {
        let held = recorded
            .iter()
            .take(MAXIMUM_PORT_FORWARDS)
            .map(|forward| {
                let held = Held {
                    local_port: forward.local_port,
                    front: None,
                };
                (Remote::of(forward), held)
            })
            .collect();
        Self {
            held: Mutex::new(held),
        }
    }

    fn lock(&self) -> MutexGuard<'_, BTreeMap<Remote, Held>> {
        self.held.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The forwards by machine and port.
    pub(super) fn current(&self) -> Vec<PortForward> {
        self.lock()
            .iter()
            .map(|(remote, held)| remote.forwarded_to(held.local_port))
            .collect()
    }

    /// Forwards `port` of `machine`, or finds it forwarded already.
    pub(super) fn forward(
        &self,
        nodes: &dyn RemoteNodes,
        machine: &WorkbenchMachineId,
        port: NonZeroU16,
    ) -> Result<PortForward, ProcessesFailure> {
        let remote = Remote {
            machine: machine.clone(),
            port,
        };
        // Held across the start, so two requests for one port never bind two of this computer's.
        let mut held = self.lock();
        if let Some(held) = held.get(&remote) {
            return Ok(remote.forwarded_to(held.local_port));
        }
        if held.len() >= MAXIMUM_PORT_FORWARDS {
            return Err(ProcessesFailure::NoPortFree);
        }
        let front =
            nodes
                .forward(machine, port, port, false)
                .map_err(|error| match error.kind() {
                    io::ErrorKind::NotFound => ProcessesFailure::MachineUnreachable,
                    io::ErrorKind::Unsupported => ProcessesFailure::Unsupported,
                    _ => ProcessesFailure::NoPortFree,
                })?;
        let forward = remote.forwarded_to(front.local_port());
        held.insert(
            remote,
            Held {
                local_port: forward.local_port,
                front: Some(front),
            },
        );
        Ok(forward)
    }

    /// Ends the forward of `port` of `machine`; one that does not exist has ended.
    pub(super) fn unforward(&self, machine: &WorkbenchMachineId, port: NonZeroU16) {
        let ended = self.lock().remove(&Remote {
            machine: machine.clone(),
            port,
        });
        // The front waits for its connections, so it ends without the lock.
        drop(ended);
    }

    /// Ends every forward of `machine`, and says whether there was one.
    pub(super) fn release(&self, machine: &WorkbenchMachineId) -> bool {
        let mut held = self.lock();
        let mut ended = Vec::new();
        held.retain(|remote, held| {
            let stays = remote.machine != *machine;
            if !stays {
                ended.extend(held.front.take());
            }
            stays
        });
        drop(held);
        !ended.is_empty()
    }

    /// Serves the recorded forwards again on a thread of their own, and calls `changed` when one
    /// had to take another port.
    pub(super) fn restore(
        self: &Arc<Self>,
        nodes: Arc<dyn RemoteNodes>,
        changed: impl Fn() + Send + 'static,
    ) {
        if self.lock().is_empty() {
            return;
        }
        let forwards = Arc::downgrade(self);
        let _started = thread::Builder::new()
            .name("orchbee-port-restore".into())
            .spawn(move || {
                let deadline = Instant::now() + RESTORE;
                loop {
                    let exactly = Instant::now() < deadline;
                    let Some(forwards) = forwards.upgrade() else {
                        return;
                    };
                    match forwards.restore_waiting(&*nodes, exactly) {
                        Restored::All { moved } => {
                            if moved {
                                changed();
                            }
                            return;
                        }
                        Restored::Waits => {}
                    }
                    drop(forwards);
                    thread::sleep(RESTORE_PAUSE);
                }
            });
    }

    fn restore_waiting(&self, nodes: &dyn RemoteNodes, exactly: bool) -> Restored {
        let mut moved = false;
        let mut waits = false;
        let mut held = self.lock();
        held.retain(|remote, held| {
            if held.front.is_some() {
                return true;
            }
            match nodes.forward(&remote.machine, remote.port, held.local_port, exactly) {
                Ok(front) => {
                    moved |= held.local_port != front.local_port();
                    held.local_port = front.local_port();
                    held.front = Some(front);
                    true
                }
                Err(_) if exactly => {
                    waits = true;
                    true
                }
                Err(_) => {
                    moved = true;
                    false
                }
            }
        });
        if waits {
            Restored::Waits
        } else {
            Restored::All { moved }
        }
    }
}

enum Restored {
    /// Every forward serves, or was given up; whether one changed its port or went.
    All { moved: bool },
    /// A port is still taken.
    Waits,
}

impl Remote {
    fn of(forward: &PortForward) -> Self {
        Self {
            machine: forward.machine.clone(),
            port: forward.port,
        }
    }

    fn forwarded_to(&self, local_port: NonZeroU16) -> PortForward {
        PortForward {
            machine: self.machine.clone(),
            port: self.port,
            local_port,
        }
    }
}
