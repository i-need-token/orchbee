//! Who holds the other end of a loopback TCP connection this process accepted: this user, another
//! user, or nobody this host can name. A loopback listener that serves only its own user admits
//! [`LoopbackPeer::ThisUser`] alone, so every doubt refuses. Linux reads the owner from the
//! connection table under `/proc`, a file read that needs no unsafe code; on Windows and macOS the
//! owner is not read yet, so every peer there is [`LoopbackPeer::Unknown`].

use std::net::{SocketAddr, TcpStream};

/// The owner of a loopback connection's other end.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum LoopbackPeer {
    /// A process of the user this process runs as.
    ThisUser,
    /// A process of another user.
    OtherUser,
    /// No owner was found: the connection is not on loopback, its other end is already gone, the
    /// table could not be read, or this platform cannot tell.
    Unknown,
}

/// The owner of `stream`'s other end, which this process accepted on a loopback listener.
pub fn loopback_peer(stream: &TcpStream) -> LoopbackPeer {
    let (Ok(server), Ok(client)) = (stream.local_addr(), stream.peer_addr()) else {
        return LoopbackPeer::Unknown;
    };
    if !server.ip().is_loopback() || !client.ip().is_loopback() {
        return LoopbackPeer::Unknown;
    }
    owner(server, client)
}

/// Reads the client's socket from the IPv4 table, then the IPv6 one, which lists an IPv4 client of
/// a dual-stack socket under its mapped address.
#[cfg(target_os = "linux")]
fn owner(server: SocketAddr, client: SocketAddr) -> LoopbackPeer {
    use std::{
        fs::File,
        io::{BufRead, BufReader},
    };

    let user = nix::unistd::geteuid().as_raw();
    for table in ["/proc/self/net/tcp", "/proc/self/net/tcp6"] {
        let Ok(file) = File::open(table) else {
            continue;
        };
        let lines = BufReader::new(file).lines().map_while(Result::ok);
        if let Some(row) = connection_table::client_row(lines, server, client) {
            return connection_table::judge(row, user);
        }
    }
    LoopbackPeer::Unknown
}

#[cfg(not(target_os = "linux"))]
const fn owner(_server: SocketAddr, _client: SocketAddr) -> LoopbackPeer {
    LoopbackPeer::Unknown
}

/// The rows of Linux's `/proc/net/tcp` and `/proc/net/tcp6`. Each row names a socket by its local
/// and remote address, as the kernel prints them: an address is its 32-bit words in hexadecimal in
/// the host's byte order, and a port is hexadecimal; the eighth field is the socket's owner and
/// the tenth its inode, 0 for a socket no process holds any more.
#[cfg(any(target_os = "linux", test))]
mod connection_table {
    use super::LoopbackPeer;
    use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

    /// The owner and inode of one socket.
    #[derive(Clone, Copy, Debug, Eq, PartialEq)]
    pub(super) struct Row {
        pub(super) user: u32,
        pub(super) inode: u64,
    }

    /// The row of the client's own socket: the one whose local address is `client` and whose
    /// remote address is `server`. The accepted socket's row, which this process owns, has the two
    /// the other way round and never answers.
    pub(super) fn client_row(
        lines: impl Iterator<Item = impl AsRef<str>>,
        server: SocketAddr,
        client: SocketAddr,
    ) -> Option<Row> {
        lines.skip(1).find_map(|line| {
            let mut fields = line.as_ref().split_ascii_whitespace();
            let local = address(fields.nth(1)?)?;
            let remote = address(fields.next()?)?;
            if !same(local, client) || !same(remote, server) {
                return None;
            }
            let mut owner = fields.skip(4);
            let user = owner.next()?.parse().ok()?;
            let inode = owner.nth(1)?.parse().ok()?;
            Some(Row { user, inode })
        })
    }

    /// Only a socket a process of this user still holds is this user's.
    pub(super) const fn judge(row: Row, user: u32) -> LoopbackPeer {
        if row.inode == 0 {
            LoopbackPeer::Unknown
        } else if row.user == user {
            LoopbackPeer::ThisUser
        } else {
            LoopbackPeer::OtherUser
        }
    }

    /// Whether two addresses are one, an IPv4-mapped IPv6 address being its IPv4 address.
    fn same(left: SocketAddr, right: SocketAddr) -> bool {
        fn plain(ip: IpAddr) -> IpAddr {
            match ip {
                IpAddr::V6(v6) => v6.to_ipv4_mapped().map_or(ip, IpAddr::V4),
                IpAddr::V4(_) => ip,
            }
        }
        left.port() == right.port() && plain(left.ip()) == plain(right.ip())
    }

    /// One `ADDRESS:PORT` field.
    fn address(field: &str) -> Option<SocketAddr> {
        let (ip, port) = field.split_once(':')?;
        let port = u16::from_str_radix(port, 16).ok()?;
        let ip = match ip.len() {
            8 => IpAddr::V4(Ipv4Addr::from(word(ip)?)),
            32 => {
                let mut octets = [0; 16];
                for (index, chunk) in octets.chunks_exact_mut(4).enumerate() {
                    chunk.copy_from_slice(&word(ip.get(index * 8..index * 8 + 8)?)?);
                }
                IpAddr::V6(Ipv6Addr::from(octets))
            }
            _ => return None,
        };
        Some(SocketAddr::new(ip, port))
    }

    /// One word in the host's byte order, as its bytes in memory.
    fn word(hex: &str) -> Option<[u8; 4]> {
        u32::from_str_radix(hex, 16).ok().map(u32::to_ne_bytes)
    }
}

#[cfg(test)]
mod tests;
