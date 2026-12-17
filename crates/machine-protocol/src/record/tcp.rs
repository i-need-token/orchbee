//! The `open` members both connections give the channel kinds of capability `tcp`, and their
//! bounds: the destination a `tcp` channel reaches, a host the remote machine resolves, never the
//! opener's computer, and a port; and the connection an `inbound` channel takes from a port of the
//! remote machine that a `listen` channel holds.

use std::num::NonZeroU16;

use serde::{Deserialize, Serialize};

use crate::{ConnectionId, TcpHost};

/// The most `tcp` and `inbound` channels one Machine keeps open at once, together. The hub resets
/// an `open` beyond it with `capacity`, and so does the helper on its link. It holds one page
/// partition's requests through a SOCKS proxy at Chromium's own bound of 128 sockets, with 64 more
/// for WebSockets, other partitions and `inbound` channels, and leaves 64 of the link's 256 opener
/// channels to the Session, node, relay, files, route, install and listen channels.
pub const MAXIMUM_TCP_CHANNELS: usize = 192;
/// The most `listen` channels one Machine keeps open at once, each a port of its loopback; the hub
/// and the helper reset one beyond with `capacity`.
pub const MAXIMUM_LISTEN_CHANNELS: usize = 16;
/// The bytes of the port, big-endian, that a `listen` channel's data begins with; the id of each
/// connection follows.
pub const LISTEN_PORT_BYTES: usize = 2;

/// A TCP destination as the remote machine reads it: its `host` means there what a program of the
/// helper's user would connect to, `localhost` and the machine's own network names included.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct TcpDestination {
    /// A name the remote machine resolves, or an IP address literal.
    pub host: TcpHost,
    /// The port, 1–65,535.
    pub port: NonZeroU16,
}

/// The destination members of an `open`, without any other.
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct WireTcpDestination {
    host: TcpHost,
    port: NonZeroU16,
}

/// The member of an `inbound` open, without any other.
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct WireInbound {
    pub(crate) connection: ConnectionId,
}

impl From<WireTcpDestination> for TcpDestination {
    fn from(wire: WireTcpDestination) -> Self {
        Self {
            host: wire.host,
            port: wire.port,
        }
    }
}

impl From<&TcpDestination> for WireTcpDestination {
    fn from(destination: &TcpDestination) -> Self {
        Self {
            host: destination.host.clone(),
            port: destination.port,
        }
    }
}
