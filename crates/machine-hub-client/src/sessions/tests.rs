//! The holding read over a real Session folder. The test answers for the Server, so the read's own
//! decision is judged without starting one.

use super::{Holding, holding};
use orchbee_local_runtime::{LockAttempt, ModeCheckedLocalSessionRendezvous, SessionScope};
use std::{
    fs,
    path::PathBuf,
    time::{Duration, Instant},
};

/// A runtime base the test owns, removed when it ends. macOS reaches its per-user temporary folder
/// through a symlinked path, so the base lives in the canonical `/private/tmp`, as the local
/// runtime's own tests do.
struct Base(PathBuf);

impl Base {
    fn new() -> Self {
        let parent = if cfg!(target_os = "macos") {
            PathBuf::from("/private/tmp")
        } else {
            std::env::temp_dir()
        };
        let path = parent.join(format!("hub-holding-{}", std::process::id()));
        #[cfg(not(windows))]
        {
            use std::os::unix::fs::DirBuilderExt;
            fs::DirBuilder::new().mode(0o700).create(&path).unwrap();
        }
        #[cfg(windows)]
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}

impl Drop for Base {
    fn drop(&mut self) {
        fs::remove_dir_all(&self.0).ok();
    }
}

#[test]
fn a_hub_whose_every_live_session_runs_a_newer_server_reads_moved_past() {
    let base = Base::new();
    let session = ModeCheckedLocalSessionRendezvous::prepare_mode_checked(
        &base.0,
        SessionScope::parse("moved").unwrap(),
    )
    .unwrap();
    // A running Server holds the lifetime lock, which its activation took under the activation lock.
    let LockAttempt::Acquired(activation) = session.try_acquire_activation_lock().unwrap() else {
        panic!("a fresh activation lock is contended");
    };
    let LockAttempt::Acquired(lifetime) = session.try_acquire_session_lifetime_lock().unwrap()
    else {
        panic!("a fresh lifetime lock is contended");
    };
    drop(activation);
    let deadline = || Instant::now() + Duration::from_secs(5);

    assert_eq!(holding(&base.0, deadline(), |_| false), Holding::MovedPast);
    assert_eq!(holding(&base.0, deadline(), |_| true), Holding::Held);
    drop(lifetime);
    // Once no Session lives, nothing moved past the hub, and it keeps its expiry.
    assert_eq!(holding(&base.0, deadline(), |_| false), Holding::Unheld);
}
