//! The client half of the title stream's scenarios: a host's Workbench port tests run it over
//! their own port while their fake Server plays the Server's half.

use super::Subscription;
use crate::workbench_port::WorkbenchPort;
use orchbee_workbench_protocol::SessionId;
use std::{
    rc::Rc,
    sync::mpsc::Receiver,
    time::{Duration, Instant},
};

/// Spawns a title listener for Session 2 over `origin`, waits on `opened` until the Server's half
/// holds its stream, and closes it.
pub fn title_listener_opens_one_stream_and_closes_it(
    origin: Rc<dyn WorkbenchPort>,
    opened: &Receiver<()>,
) {
    let mut listener =
        Subscription::spawn(origin, SessionId::parse(&format!("{:032x}", 2)).unwrap()).unwrap();
    opened.recv_timeout(Duration::from_secs(2)).unwrap();
    listener.close();
}

/// Spawns a title listener for Session 2 over `origin` and waits on `sent` until the Server's half
/// sent its three titles: polling yields the third once, and then nothing.
pub fn title_listener_yields_the_latest_title_once(
    origin: Rc<dyn WorkbenchPort>,
    sent: &Receiver<()>,
) {
    let mut listener =
        Subscription::spawn(origin, SessionId::parse(&format!("{:032x}", 2)).unwrap()).unwrap();
    sent.recv_timeout(Duration::from_secs(2)).unwrap();
    let deadline = Instant::now() + Duration::from_secs(2);
    loop {
        if listener
            .poll(false, Default::default())
            .is_some_and(|snapshot| snapshot.revision.value() == 3)
        {
            break;
        }
        assert!(Instant::now() < deadline);
        std::thread::yield_now();
    }
    assert_eq!(listener.poll(false, Default::default()), None);
    listener.close();
}
