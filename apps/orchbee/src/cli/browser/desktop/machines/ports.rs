//! The ports Main asked for on remote Machines, at which a program in a Machine's terminal reaches
//! a page's debug connection here. Main names each by its request: the process tells Main the port
//! once the Machine opened it, and that it ended once it is gone, after which Main asks again if it
//! still wants one.

use crate::workbench_client::UiWakeup;
use orchbee_machine_hub_client::{HubClient, MachinePort, MachinePortState};
use orchbee_machine_protocol::MachineId;
use serde_json::{Value, json};
use std::{
    collections::BTreeMap,
    mem,
    num::NonZeroU16,
    sync::Arc,
    time::{Duration, Instant},
};

/// How long a port waits for the process to reach the hub.
const HUB_WAIT: Duration = Duration::from_secs(10);

/// One port Main asked for.
enum Asked {
    /// The hub is not reached yet.
    Waiting {
        machine: MachineId,
        near: NonZeroU16,
        until: Instant,
    },
    /// Asked of the Machine; `told` once Main knows its number.
    Held { port: MachinePort, told: bool },
}

pub(super) struct Ports {
    asked: BTreeMap<u64, Asked>,
    wakeup: UiWakeup,
}

impl Ports {
    pub(super) const fn new(wakeup: UiWakeup) -> Self {
        Self {
            asked: BTreeMap::new(),
            wakeup,
        }
    }

    pub(super) fn is_empty(&self) -> bool {
        self.asked.is_empty()
    }

    /// Main's request for a port of `machine` whose connections reach `near` here.
    pub(super) fn ask(&mut self, request: u64, machine: MachineId, near: NonZeroU16, now: Instant) {
        self.asked.insert(
            request,
            Asked::Waiting {
                machine,
                near,
                until: now + HUB_WAIT,
            },
        );
    }

    /// Forgets the port of `request`, and returns it for its caller to stop.
    pub(super) fn release(&mut self, request: u64) -> Option<MachinePort> {
        match self.asked.remove(&request)? {
            Asked::Held { port, .. } => Some(port),
            Asked::Waiting { .. } => None,
        }
    }

    /// Forgets every port, and returns them for their caller to stop.
    pub(super) fn take(&mut self) -> Vec<MachinePort> {
        mem::take(&mut self.asked)
            .into_values()
            .filter_map(|asked| match asked {
                Asked::Held { port, .. } => Some(port),
                Asked::Waiting { .. } => None,
            })
            .collect()
    }

    /// Asks the Machines for the ports that waited for the hub, `client` once it is reached, and
    /// returns Main's line for each that came or ended, with the ended ones for their caller to
    /// stop.
    pub(super) fn poll(
        &mut self,
        client: Option<&Arc<HubClient>>,
        now: Instant,
    ) -> (Vec<Value>, Vec<MachinePort>) {
        let mut lines = Vec::new();
        let mut gone = Vec::new();
        for (request, asked) in &mut self.asked {
            let ended = match asked {
                Asked::Waiting {
                    machine,
                    near,
                    until,
                } => match client {
                    Some(client) => {
                        let wakeup = self.wakeup.clone();
                        let opened =
                            MachinePort::open(client.clone(), machine.clone(), *near, move || {
                                wakeup.signal();
                            });
                        match opened {
                            Ok(port) => {
                                *asked = Asked::Held { port, told: false };
                                false
                            }
                            Err(_) => true,
                        }
                    }
                    None => now >= *until,
                },
                Asked::Held { port, told } => match port.state() {
                    MachinePortState::Open(number) => {
                        if !mem::replace(told, true) {
                            lines.push(json!({
                                "version": 1,
                                "kind": "listening",
                                "request": request,
                                "port": number,
                            }));
                        }
                        false
                    }
                    MachinePortState::Opening => false,
                    MachinePortState::Ended => true,
                },
            };
            if ended {
                lines.push(json!({ "version": 1, "kind": "listen-ended", "request": request }));
                gone.push(*request);
            }
        }
        let ended = gone
            .into_iter()
            .filter_map(|request| self.release(request))
            .collect();
        (lines, ended)
    }

    /// When the first port that waits for the hub is given up.
    pub(super) fn due(&self) -> Option<Instant> {
        self.asked
            .values()
            .filter_map(|asked| match asked {
                Asked::Waiting { until, .. } => Some(*until),
                Asked::Held { .. } => None,
            })
            .min()
    }
}
