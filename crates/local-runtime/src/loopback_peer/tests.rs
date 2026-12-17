use super::{LoopbackPeer, connection_table};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

const USER: u32 = 1000;
const HEADER: &str = "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode";

/// An address as the kernel prints it: each 32-bit word in the host's byte order.
fn field(address: SocketAddr) -> String {
    let words: Vec<String> = match address.ip() {
        IpAddr::V4(v4) => vec![format!("{:08X}", u32::from_ne_bytes(v4.octets()))],
        IpAddr::V6(v6) => v6
            .octets()
            .chunks_exact(4)
            .map(|chunk| format!("{:08X}", u32::from_ne_bytes(chunk.try_into().unwrap())))
            .collect(),
    };
    format!("{}:{:04X}", words.concat(), address.port())
}

fn row(local: SocketAddr, remote: SocketAddr, user: u32, inode: u64) -> String {
    format!(
        "   0: {} {} 01 00000000:00000000 00:00000000 00000000 {user:>5}        0 {inode} 1 0000000000000000 20 4 30 10 -1",
        field(local),
        field(remote),
    )
}

fn judged(table: &[String], server: SocketAddr, client: SocketAddr) -> LoopbackPeer {
    connection_table::client_row(table.iter(), server, client)
        .map_or(LoopbackPeer::Unknown, |found| {
            connection_table::judge(found, USER)
        })
}

#[test]
fn a_client_socket_is_this_users_only_while_this_user_holds_it() {
    let server = SocketAddr::new(Ipv4Addr::LOCALHOST.into(), 40_001);
    let client = SocketAddr::new(Ipv4Addr::LOCALHOST.into(), 51_234);
    // The accepted socket is always this user's, so it must never answer for the client.
    let accepted = row(server, client, USER, 70);
    let table = |client_row: Option<String>| {
        let mut table = vec![HEADER.to_owned(), accepted.clone()];
        table.extend(client_row);
        table
    };

    let other = table(Some(row(client, server, USER + 1, 71)));
    assert_eq!(judged(&other, server, client), LoopbackPeer::OtherUser);
    let root = table(Some(row(client, server, 0, 72)));
    assert_eq!(judged(&root, server, client), LoopbackPeer::OtherUser);
    // A socket no process holds any more names nobody.
    let orphaned = table(Some(row(client, server, USER, 0)));
    assert_eq!(judged(&orphaned, server, client), LoopbackPeer::Unknown);
    let missing = table(None);
    assert_eq!(judged(&missing, server, client), LoopbackPeer::Unknown);
    // Another client of the same server is not this one.
    let neighbour = SocketAddr::new(Ipv4Addr::LOCALHOST.into(), 51_235);
    let elsewhere = table(Some(row(neighbour, server, USER, 73)));
    assert_eq!(judged(&elsewhere, server, client), LoopbackPeer::Unknown);

    let own = table(Some(row(client, server, USER, 74)));
    assert_eq!(judged(&own, server, client), LoopbackPeer::ThisUser);
    // A dual-stack client socket lists its IPv4 address mapped into IPv6.
    let mapped = |address: SocketAddr| match address.ip() {
        IpAddr::V4(v4) => SocketAddr::new(IpAddr::V6(v4.to_ipv6_mapped()), address.port()),
        IpAddr::V6(_) => address,
    };
    let dual = vec![
        HEADER.to_owned(),
        row(mapped(client), mapped(server), USER + 1, 75),
    ];
    assert_eq!(judged(&dual, server, client), LoopbackPeer::OtherUser);
    let v6_server = SocketAddr::new(Ipv6Addr::LOCALHOST.into(), 40_001);
    let v6_client = SocketAddr::new(Ipv6Addr::LOCALHOST.into(), 51_234);
    let v6 = vec![HEADER.to_owned(), row(v6_client, v6_server, USER, 76)];
    assert_eq!(judged(&v6, v6_server, v6_client), LoopbackPeer::ThisUser);
}
