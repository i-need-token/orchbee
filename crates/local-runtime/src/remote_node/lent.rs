//! The Lent list: the remote nodes of other computers' Sessions whose Terminal Hosts hold terminals
//! on this machine, each with the names its borrower gave, how many terminals its Hosts hold and
//! what they use. It is read on this machine alone, from the nodes' records and one `query` to each
//! running Host, so it holds while the borrower is offline.

use super::{Borrower, NodeName};
use crate::{
    DataRoot, ModeCheckedLocalSessionRendezvous as Rendezvous,
    durable_sessions::{CatalogRecord, Directory, Lifecycle, node_installations},
    process_observation::running_hosts,
};
use orchbee_connection_handshake::{
    CapabilityName, ControlRequest, Extensions, InitiatorMessage, ProcessRole as AnsweringRole,
    ReadError, RequestKind, RequestReply, conclude_request, encode_initiator_frame,
    read_acceptor_message,
};
use orchbee_local_ipc::LocalStream;
use std::{
    io::{self, Write},
    path::Path,
    time::{Duration, Instant},
};

/// How long one Host may take to answer: its dispatch thread samples the usage within half a
/// second, or the Host answers without it.
const HOST_ANSWER: Duration = Duration::from_secs(1);
/// The `query` extension that asks a Host for its usage, and the `query-result` extension that
/// reports it, as `schemas/connection` states.
const USAGE: &str = "usage";

/// What a node's Terminal Hosts and the processes their terminals contain use.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct HostUsage {
    /// Microseconds of processor time, a count that only grows while the Hosts run.
    pub processor_us: u64,
    /// Bytes of memory those processes hold for themselves now.
    pub memory_bytes: u64,
}

impl HostUsage {
    /// The share of this machine's processor time used from `earlier` to `self`, read `elapsed`
    /// apart on `processors` logical processors, in whole percent from 0 to 100; `None` when no
    /// time passed or the count went back, as it does when a Host ends.
    #[must_use]
    pub fn processor_percent_since(
        self,
        earlier: Self,
        elapsed: Duration,
        processors: u32,
    ) -> Option<u8> {
        let used = u128::from(self.processor_us.checked_sub(earlier.processor_us)?);
        let available = elapsed.as_micros().checked_mul(u128::from(processors))?;
        if available == 0 {
            return None;
        }
        u8::try_from(((used * 100 + available / 2) / available).min(100)).ok()
    }

    fn add(self, other: Self) -> Self {
        Self {
            processor_us: self.processor_us.saturating_add(other.processor_us),
            memory_bytes: self.memory_bytes.saturating_add(other.memory_bytes),
        }
    }
}

/// One remote node whose Terminal Hosts hold terminals on this machine.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct LentNode {
    pub name: NodeName,
    /// What the Session's computer calls itself and the Session.
    pub borrower: Borrower,
    /// How many terminals the node's Hosts hold, at least 1.
    pub terminals: u32,
    /// What the node's Hosts that hold terminals use, when each of them reported it.
    pub usage: Option<HostUsage>,
}

/// Every remote node in `root` whose running Hosts hold terminals, asking each Host before
/// `deadline`, in the order the folders list them. A record that cannot be read or names no
/// running Host, and a Host that does not answer, adds nothing.
///
/// # Errors
///
/// Returns an error when the folder of the nodes cannot be listed.
pub fn lent_nodes(root: &DataRoot, deadline: Instant) -> io::Result<Vec<LentNode>> {
    let mut lent = Vec::new();
    for installation in node_installations(root)? {
        let Ok(Some(directory)) = Directory::open_nodes(root, &installation) else {
            continue;
        };
        let Ok(records) = directory.list(deadline) else {
            continue;
        };
        for (session, record) in records {
            let CatalogRecord::Readable(record) = record else {
                continue;
            };
            let Some(name) = NodeName::parse(&installation, &session) else {
                continue;
            };
            if record.lifecycle != Lifecycle::Active {
                continue;
            }
            let Ok(hosts) = running_hosts(&record.processes) else {
                continue;
            };
            let mut terminals = 0_u32;
            let mut usage = Some(HostUsage::default());
            for host in hosts {
                let endpoint = Rendezvous::slot_endpoint_path(record.runtime(), host.slot);
                let answer = deadline.min(Instant::now() + HOST_ANSWER);
                let Ok((held, reported)) = query(&endpoint, answer) else {
                    continue;
                };
                if held > 0 {
                    terminals = terminals.saturating_add(held);
                    usage = usage.zip(reported).map(|(total, host)| total.add(host));
                }
            }
            if terminals > 0 {
                lent.push(LentNode {
                    name,
                    borrower: Borrower::read(&record),
                    terminals,
                    usage,
                });
            }
        }
    }
    Ok(lent)
}

/// Asks the Host at `endpoint` how many terminals it holds and what it uses, before `deadline`.
fn query(endpoint: &Path, deadline: Instant) -> io::Result<(u32, Option<HostUsage>)> {
    #[cfg(windows)]
    let mut stream = LocalStream::connect_before(endpoint, deadline)?;
    // A Unix socket's connect completes or fails at once.
    #[cfg(unix)]
    let mut stream = LocalStream::connect(endpoint)?;
    let remaining = deadline
        .checked_duration_since(Instant::now())
        .filter(|remaining| !remaining.is_zero())
        .ok_or(io::ErrorKind::TimedOut)?;
    stream.set_read_timeout(Some(remaining))?;
    stream.set_write_timeout(Some(remaining))?;
    let mut extensions = Extensions::new();
    let usage = CapabilityName::new(USAGE).map_err(|_| io::ErrorKind::InvalidInput)?;
    extensions
        .insert(usage, true.into())
        .map_err(|_| io::ErrorKind::InvalidInput)?;
    let request = InitiatorMessage::Request(ControlRequest {
        kind: RequestKind::Query,
        environment: crate::environment_name(),
        extensions,
    });
    let frame = encode_initiator_frame(&request).map_err(io::Error::other)?;
    stream.write_all(&frame)?;
    let reply = read_acceptor_message(&mut stream).map_err(|error| match error {
        ReadError::Io(error) => error,
        ReadError::Closed => io::ErrorKind::UnexpectedEof.into(),
        _ => io::Error::from(io::ErrorKind::InvalidData),
    })?;
    let Ok(RequestReply::Query(result)) = conclude_request(RequestKind::Query, reply) else {
        return Err(io::ErrorKind::InvalidData.into());
    };
    let host = result
        .processes()
        .first()
        .filter(|entry| entry.role == AnsweringRole::TerminalHost)
        .ok_or(io::ErrorKind::InvalidData)?;
    let reported = result.extensions().get(USAGE).and_then(|usage| {
        let usage = usage.as_object()?;
        Some(HostUsage {
            processor_us: usage.get("processor")?.as_u64()?,
            memory_bytes: usage.get("memory")?.as_u64()?,
        })
    });
    Ok((host.terminals, reported))
}
