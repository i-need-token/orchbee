//! The commands a remote node's terminals run, which reach this Session as its local Clients do.
//! While a node's channel serves, the Server keeps [`STANDBY`] `relay` channels waiting at the
//! node; the helper accepts one when a terminal's `orchbee` connects to the node's Client
//! endpoint, and the Server then connects that channel to its own Client endpoint, whose admission
//! treats the command as any other Client. A channel that ends unaccepted opens again until the
//! node's channel ends or the Session stops; a command already relayed runs to its own end.
//! `schemas/machine` owns the channel.

use orchbee_machine_hub_client::{ChannelDelivery, ChannelHandle, HubClient, LocalStream, carry};
use orchbee_machine_protocol::{MachineId, Relay, hub::Channel};
use std::{
    path::PathBuf,
    sync::{Arc, atomic::AtomicBool},
    thread,
    time::{Duration, Instant},
};

/// The `relay` channels kept waiting at each serving node, so commands that start together need
/// not wait for one another's channel to be replaced.
pub(super) const STANDBY: usize = 2;
/// How long opening a channel, and connecting it to the Client endpoint, may take.
const OPEN: Duration = Duration::from_secs(10);
/// How often a waiting channel looks whether its node's channel ended.
const POLL: Duration = Duration::from_secs(1);
/// The pause after a channel that failed before a command took it, so a node that refuses them
/// is not asked again at once.
const PAUSE: Duration = Duration::from_secs(2);

/// What one node's waiting channels need.
pub(super) struct Standby {
    /// The hub owner the node's channel came through, or a later one after a reattachment.
    pub(super) hub: Box<dyn Fn() -> Option<Arc<HubClient>> + Send + Sync>,
    pub(super) machine: MachineId,
    pub(super) relay: Relay,
    /// The Session's own Client endpoint.
    pub(super) endpoint: PathBuf,
    /// Set once the node's channel ended or the Session stops.
    pub(super) ended: Box<dyn Fn() -> bool + Send + Sync>,
}

/// Starts [`STANDBY`] threads that each keep one `relay` channel waiting at the node; a thread
/// that cannot start leaves fewer.
pub(super) fn keep(standby: Standby) {
    let standby = Arc::new(standby);
    for _ in 0..STANDBY {
        let standby = Arc::clone(&standby);
        let _started = thread::Builder::new()
            .name("orchbee-node-commands".to_owned())
            .spawn(move || wait_for_commands(&standby));
    }
}

/// Keeps one channel waiting until the node's channel ends, relaying each command that takes it.
fn wait_for_commands(standby: &Standby) {
    while !(standby.ended)() {
        let taken = (standby.hub)().and_then(|hub| {
            let handle = hub
                .open_channel(
                    &Channel::Relay {
                        machine: standby.machine.clone(),
                        relay: standby.relay.clone(),
                    },
                    Instant::now() + OPEN,
                )
                .ok()?;
            accepted(&hub, handle, standby).then_some((hub, handle))
        });
        let Some((hub, handle)) = taken else {
            if !(standby.ended)() {
                thread::sleep(PAUSE);
            }
            continue;
        };
        relay(hub, handle, standby);
    }
}

/// Waits until a command takes `handle`; false when the channel ended first, or the node's
/// channel did, which cancels it.
fn accepted(hub: &HubClient, handle: ChannelHandle, standby: &Standby) -> bool {
    loop {
        match hub.receive(handle, Instant::now() + POLL) {
            Some(ChannelDelivery::Accepted) => return true,
            None if !(standby.ended)() => {}
            None => {
                hub.cancel(handle);
                return false;
            }
            Some(_) => {
                hub.cancel(handle);
                return false;
            }
        }
    }
}

/// Connects the accepted `handle` to the Session's Client endpoint and carries it there on a
/// thread of its own, so the next channel can wait meanwhile; a command that cannot be connected
/// is cancelled, which ends it unread.
fn relay(hub: Arc<HubClient>, handle: ChannelHandle, standby: &Standby) {
    let Ok(stream) = LocalStream::connect_before(&standby.endpoint, Instant::now() + OPEN) else {
        hub.cancel(handle);
        return;
    };
    let owner = Arc::clone(&hub);
    let carried = thread::Builder::new()
        .name("orchbee-node-command".to_owned())
        .spawn(move || carry(&hub, handle, &stream, &Arc::new(AtomicBool::new(false))));
    if carried.is_err() {
        owner.cancel(handle);
    }
}
