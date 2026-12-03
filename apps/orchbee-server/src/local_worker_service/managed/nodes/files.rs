//! The File Bar process of a remote node, which dials an endpoint the helper binds on the machine
//! for it: a `files` channel names the node, the helper answers that endpoint's address as the
//! channel's first bytes, and the Server connects the channel to the endpoint its own start bound
//! and carries the process's link there unread, where the start admits it as it admits a local
//! one. `schemas/machine` owns the channel.

use orchbee_machine_hub_client::{ChannelDelivery, ChannelHandle, HubClient, LocalStream, carry};
use orchbee_machine_protocol::{MachineId, Relay, hub::Channel};
use std::{
    io::Write as _,
    path::Path,
    sync::{Arc, atomic::AtomicBool},
    thread,
    time::Instant,
};

/// The most bytes an endpoint's address takes with its closing NUL byte.
const MAXIMUM_ANSWER_BYTES: usize = 513;

/// Opens a `files` channel to the node `relay` names on `machine`, connects it to `endpoint`, and
/// carries it there on a thread of its own; the address where a process on the machine dials it,
/// or `None` once anything failed before `deadline`, which ends the channel.
pub(super) fn tunnel(
    hub: Arc<HubClient>,
    machine: MachineId,
    relay: Relay,
    endpoint: &Path,
    deadline: Instant,
) -> Option<String> {
    let handle = hub
        .open_channel(&Channel::Files { machine, relay }, deadline)
        .ok()?;
    let connected = answer(&hub, handle, deadline).and_then(|(address, rest)| {
        let mut stream = LocalStream::connect_before(endpoint, deadline).ok()?;
        // Bytes past the address are the process's own, which reach the endpoint first.
        stream.write_all(&rest).ok()?;
        Some((address, stream))
    });
    let Some((address, stream)) = connected else {
        hub.cancel(handle);
        return None;
    };
    let owner = Arc::clone(&hub);
    let carried = thread::Builder::new()
        .name("orchbee-node-files".to_owned())
        .spawn(move || carry(&hub, handle, &stream, &Arc::new(AtomicBool::new(false))));
    if carried.is_err() {
        owner.cancel(handle);
        return None;
    }
    Some(address)
}

/// The address the helper answered once it accepted `handle`, and the bytes that followed it.
fn answer(hub: &HubClient, handle: ChannelHandle, deadline: Instant) -> Option<(String, Vec<u8>)> {
    let mut accepted = false;
    let mut bytes = Vec::new();
    loop {
        match hub.receive(handle, deadline)? {
            ChannelDelivery::Accepted => accepted = true,
            ChannelDelivery::Data(data) if accepted => {
                bytes.extend_from_slice(&data);
                if let Some(end) = bytes.iter().position(|byte| *byte == 0) {
                    let rest = bytes.split_off(end + 1);
                    bytes.truncate(end);
                    return Some((String::from_utf8(bytes).ok()?, rest));
                }
                if bytes.len() >= MAXIMUM_ANSWER_BYTES {
                    return None;
                }
            }
            _ => return None,
        }
    }
}
