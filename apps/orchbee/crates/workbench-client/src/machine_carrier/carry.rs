//! Carrier endpoints: a private same-user endpoint, a pipe on Windows and a socket elsewhere, whose
//! every accepted connection is one hub `session` channel, which the hub client's `carry` copies
//! up and down on two threads of its own.
use super::{Gate, StartedCarrier};
use crate::machines::ProfileId;
use orchbee_machine_hub_client::{
    HubClient, LocalStream, bind, carry, hold_folder, private_endpoint,
};
use orchbee_machine_protocol::{MachineId, hub::Channel};
use std::{
    io,
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

/// The hub owner the carrier opens its channels on.
pub(crate) type Hub = Arc<HubClient>;

/// How often the accept loop looks for a connection and for its stop flag.
const ACCEPT_PAUSE: Duration = Duration::from_millis(10);
/// How long opening a channel may wait for the owner to re-attach.
const OPEN: Duration = Duration::from_secs(10);

pub(super) fn start(hub: &Hub, machine: &ProfileId, online: Gate) -> io::Result<StartedCarrier> {
    let machine = MachineId::new(machine.as_str())
        .map_err(|_| io::Error::from(io::ErrorKind::InvalidInput))?;
    let id = ProfileId::generate()
        .map_err(|_| io::Error::other("machine endpoint identity unavailable"))?;
    let folder = hold_folder()?;
    let endpoint: PathBuf = private_endpoint("machine", id.as_str());
    let listener = bind(&endpoint)?;
    listener.set_nonblocking(true)?;
    let stop = Arc::new(AtomicBool::new(false));
    let task = {
        let hub = hub.clone();
        let stop = stop.clone();
        thread::Builder::new()
            .name("orchbee-machine-carrier".into())
            .spawn(move || {
                // The folder stays held while the endpoint is served.
                let _folder = folder;
                while !stop.load(Ordering::Acquire) {
                    match listener.accept() {
                        Ok((stream, ())) => {
                            // A Machine that is not online closes only this candidate; a Client
                            // that keeps reconnecting costs no hub request. Any number of
                            // connections are carried at once (owner, 2026-11-23).
                            if online() {
                                let lane = Lane {
                                    hub: hub.clone(),
                                    channel: Channel::Session {
                                        machine: machine.clone(),
                                    },
                                    stop: stop.clone(),
                                };
                                // A thread that cannot start drops the lane, closing the stream.
                                let _started = thread::Builder::new()
                                    .name("orchbee-machine-lane".into())
                                    .spawn(move || lane.carry(stream));
                            }
                        }
                        // No candidate, or one whose admission failed: it closed by itself.
                        Err(_) => thread::sleep(ACCEPT_PAUSE),
                    }
                }
                Ok(())
            })?
    };
    Ok(StartedCarrier {
        endpoint,
        stop,
        task,
    })
}

struct Lane {
    hub: Hub,
    channel: Channel,
    stop: Arc<AtomicBool>,
}

impl Lane {
    /// Opens the channel and copies both ways until either side ends or the endpoint stops.
    fn carry(self, stream: LocalStream) {
        // An unopened channel closes the pipe, which the Client reads as a lost connection.
        let Ok(handle) = self.hub.open_channel(&self.channel, Instant::now() + OPEN) else {
            return;
        };
        carry(&self.hub, handle, &stream, &self.stop);
    }
}
