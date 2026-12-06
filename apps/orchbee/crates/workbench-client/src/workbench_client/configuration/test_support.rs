//! The client half of the watcher's scenarios: a host's Workbench port tests run it over their own
//! port while their fake Server plays the Server's half.

use super::Watcher;
use crate::{time::Clock, workbench_port::WorkbenchPort};
use orchbee_workbench_protocol::SessionId;
use std::{rc::Rc, sync::mpsc::Receiver, time::Duration};

/// Spawns a watcher for Session 2 over `origin` and waits on `opened` until the Server's half holds
/// its publication stream. Closing the watcher releases that stream, and closing it again finds
/// nothing more to release.
pub(in crate::workbench_client) fn closing_watcher_cancels_only_its_pending_stream(
    origin: Rc<dyn WorkbenchPort>,
    clock: Clock,
    opened: &Receiver<()>,
) {
    let mut watcher = Watcher::spawn(
        origin,
        clock,
        SessionId::parse(&format!("{:032x}", 2)).unwrap(),
    )
    .unwrap();
    opened.recv_timeout(Duration::from_secs(3)).unwrap();
    watcher.close();
    assert!(watcher.connection.lock().unwrap().is_none());
    watcher.close();
}
