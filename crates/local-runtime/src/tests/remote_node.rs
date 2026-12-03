use super::*;
use crate::{Borrower, NodeGeneration, NodeName};

/// A Host that a reclaim or a crash ended leaves its socket file, and a node has no Server to
/// remove it: the next generation does before its Worker starts, so the next Host start in that
/// slot does not meet it.
#[test]
fn a_node_generation_removes_the_socket_an_ended_host_left() {
    let local = Fixture::new();
    let root = local.root();
    let name = NodeName::parse(&"a".repeat(32), &"b".repeat(32)).unwrap();
    let begin = |activation| {
        let deadline = Instant::now() + Duration::from_secs(10);
        NodeGeneration::begin(
            &root,
            &name,
            &Borrower::default(),
            false,
            activation,
            deadline,
        )
        .unwrap()
        .unwrap()
    };
    let first = begin([1; 16]);
    let host = Rendezvous::host_endpoint_path(first.rendezvous().runtime_directory());
    drop(std::os::unix::net::UnixListener::bind(&host).unwrap());
    assert!(host.exists());
    drop(first);
    drop(begin([2; 16]));
    assert!(!host.exists());
}
