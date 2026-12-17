//! The destination a `tcp` channel reaches, the `open` members both connections give that channel
//! kind of capability `tcp`: a host the remote machine resolves, never the opener's computer, and a
//! port.

use std::num::NonZeroU16;

use serde::{Deserialize, Serialize};

use crate::TcpHost;

/// The most `tcp` channels one Machine keeps open at once. The hub resets an `open` beyond it with
/// `capacity`, and so does the helper on its link. It holds one page partition's requests through a
/// SOCKS proxy at Chromium's own bound of 128 sockets, with 64 more for WebSockets and other
/// partitions, and leaves 64 of the link's 256 opener channels to the Session, node, relay, files,
/// route and install channels.
pub const MAXIMUM_TCP_CHANNELS: usize = 192;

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
