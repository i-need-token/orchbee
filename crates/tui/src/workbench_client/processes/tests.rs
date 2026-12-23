//! A stream left open keeps every machine of the Session reading for nobody, and no screen shows
//! it.

use super::*;
use crate::time::TestClock;
use crate::workbench_port::{ChangeWatch, PendingReply};
use orchbee_connection_handshake::{CapabilityName, CapabilitySet};
use orchbee_workbench_protocol::WorkbenchRequestId;
use std::cell::{Cell, RefCell};
use std::io;
use std::sync::Arc;
use std::sync::atomic::AtomicU64;

/// A Server whose streams stay silent, and what each open one was asked.
#[derive(Default)]
struct Silent {
    requests: Cell<u128>,
    open: Rc<RefCell<Vec<ProcessesAction>>>,
}

struct Stream {
    action: ProcessesAction,
    open: Rc<RefCell<Vec<ProcessesAction>>>,
}

impl RecordStream for Stream {
    fn poll(&self) -> io::Result<Option<StreamEvent>> {
        Ok(None)
    }
}

impl Drop for Stream {
    fn drop(&mut self) {
        self.open
            .borrow_mut()
            .retain(|action| *action != self.action);
    }
}

impl WorkbenchPort for Silent {
    fn is_local(&self) -> bool {
        true
    }
    fn session_capabilities(&self) -> Option<CapabilitySet> {
        CapabilitySet::new([CapabilityName::new(WORKBENCH_PROCESSES).unwrap()]).ok()
    }
    fn request_id(&self) -> Result<WorkbenchRequestId, ()> {
        self.requests.set(self.requests.get() + 1);
        WorkbenchRequestId::parse(&format!("{:032x}", self.requests.get())).map_err(|_| ())
    }
    fn request(&self, _: &WorkbenchRequest, _: Instant) -> io::Result<Box<dyn PendingReply>> {
        Err(io::ErrorKind::Unsupported.into())
    }
    fn subscribe(
        &self,
        request: &WorkbenchRequest,
        _: StreamMode,
    ) -> io::Result<Box<dyn RecordStream>> {
        let WorkbenchRequest::Processes(request) = request else {
            return Err(io::ErrorKind::Unsupported.into());
        };
        let action = request.action.clone();
        self.open.borrow_mut().push(action.clone());
        Ok(Box::new(Stream {
            action,
            open: self.open.clone(),
        }))
    }
    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Err(io::ErrorKind::Unsupported.into())
    }
    fn watch_publications(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Err(io::ErrorKind::Unsupported.into())
    }
}

#[test]
fn the_server_reads_only_what_a_shown_page_wants() {
    let server = Rc::new(Silent::default());
    let session = SessionId::parse(&format!("{:032x}", 7)).unwrap();
    let clock = TestClock::new(Arc::new(AtomicU64::new(0)));
    let mut lane = Lane::new(ProcessesView::Ports);
    lane.set_origin(server.clone());
    let mut shown = |wanted| {
        lane.poll(Some(&session), wanted, &clock.clock());
        server.open.borrow().clone()
    };
    let watch = |others| ProcessesAction::Watch {
        view: ProcessesView::Ports,
        others,
    };
    assert_eq!(shown(None), []);
    let closed = Some(Wanted { others: false });
    assert_eq!(shown(closed), [watch(false)]);
    assert_eq!(
        shown(closed),
        [watch(false)],
        "one stream, however often drawn"
    );
    assert_eq!(shown(Some(Wanted { others: true })), [watch(true)]);
    assert_eq!(shown(closed), [watch(false)]);
    assert_eq!(shown(None), []);
}
