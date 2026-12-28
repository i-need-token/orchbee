//! When the socket of a Keeper just started counts as serving, over real sockets.
use super::Readiness;
use std::{
    fs::{self, Permissions},
    os::unix::{fs::PermissionsExt, net::UnixListener},
    path::Path,
    thread,
    time::Duration,
};

/// Binds `endpoint` as a Keeper does: a socket left there goes first, the final mode comes last.
fn bind(endpoint: &Path) -> UnixListener {
    let _absent = fs::remove_file(endpoint);
    let listener = UnixListener::bind(endpoint).expect("bind the socket");
    fs::set_permissions(endpoint, Permissions::from_mode(0o600)).expect("set the final mode");
    listener
}

/// On ext4, which holds `/tmp` on many Linux computers, the new socket gets the inode the old one
/// just freed, and the Worker took it for the one left behind until the start timed out.
#[test]
fn a_new_keepers_socket_counts_in_place_of_the_one_an_ended_keeper_left() {
    let directory = std::env::temp_dir().join(format!("ob-keeper-{}", std::process::id()));
    fs::create_dir(&directory).expect("create the scratch folder");
    let endpoint = directory.join("keeper.sock");
    for _ in 0..3 {
        drop(bind(&endpoint));
        let readiness = Readiness::before(&endpoint).expect("read the socket left behind");
        assert!(!readiness.listening().expect("read the endpoint"));
        // Status times move on with the clock's tick, which any process start outlasts.
        thread::sleep(Duration::from_millis(20));
        let serving = bind(&endpoint);
        assert!(readiness.listening().expect("read the endpoint"));
        drop(serving);
    }
    fs::remove_dir_all(&directory).expect("remove the scratch folder");
}
