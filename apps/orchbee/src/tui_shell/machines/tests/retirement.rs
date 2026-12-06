//! Clients the manager stops presenting stay owned until process exit observes their threads.
use super::super::*;
use super::{dimensions, setup};
use std::{
    sync::atomic::{AtomicBool, Ordering},
    thread,
};

/// A surface whose background thread works until asked to stop, then needs `linger` to end.
/// Dropping it, like dropping a Client, only requests stop.
struct Busy {
    stop: Arc<AtomicBool>,
    task: BackgroundThread,
}

impl Busy {
    /// The surface, and whether its thread has ended.
    fn start(linger: Duration) -> (Box<dyn TerminalSurface>, Arc<AtomicBool>) {
        let stop = Arc::new(AtomicBool::new(false));
        let ended = Arc::new(AtomicBool::new(false));
        let (worker_stop, worker_ended) = (stop.clone(), ended.clone());
        let task = BackgroundThread::spawn("orchbee-test-busy-surface", move || {
            while !worker_stop.load(Ordering::SeqCst) {
                thread::sleep(Duration::from_millis(1));
            }
            thread::sleep(linger);
            worker_ended.store(true, Ordering::SeqCst);
        })
        .unwrap();
        (Box::new(Self { stop, task }), ended)
    }
}

impl Drop for Busy {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

impl crate::terminal_input::TerminalInputPort for Busy {
    fn forward(
        &mut self,
        _bytes: &[u8],
    ) -> Result<(), orchbee_workbench_client::test_support::terminal_input::TerminalInputUnavailable>
    {
        Ok(())
    }
}

impl crate::workbench_client::ShellSurface for Busy {}
impl TerminalSurface for Busy {
    fn request_stop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
    }
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.request_stop();
        self.task.join_before(deadline)
    }
}

/// Puts `busy` in a Manager while it works, then stops presenting it.
fn retired(busy: Box<dyn TerminalSurface>) -> (Manager, ClientView, SurfaceSlot<'static>) {
    let (mut manager, view, surface) = setup();
    manager.retire(busy);
    (manager, view, surface)
}

#[test]
fn a_client_retired_while_working_finishes_inside_exit_cleanup() {
    let (busy, ended) = Busy::start(Duration::from_millis(300));
    let (mut manager, _view, _surface) = retired(busy);
    assert!(!ended.load(Ordering::SeqCst));
    // The program exits right away; cleanup observes the retired Client's thread to its end.
    manager
        .stop_before(Instant::now() + Duration::from_secs(5))
        .unwrap();
    assert!(ended.load(Ordering::SeqCst));
}

#[test]
fn a_retired_client_still_running_at_the_exit_deadline_is_reported_and_stays_owned() {
    let (busy, ended) = Busy::start(Duration::from_millis(500));
    let (mut manager, mut view, mut surface) = retired(busy);
    let error = manager
        .stop_before(Instant::now() + Duration::from_millis(20))
        .unwrap_err();
    assert_eq!(error.kind(), io::ErrorKind::TimedOut);
    assert!(!ended.load(Ordering::SeqCst));
    // Not detached: a later observation still sees the same thread end, and the next tick
    // releases the Client.
    manager
        .stop_before(Instant::now() + Duration::from_secs(5))
        .unwrap();
    assert!(ended.load(Ordering::SeqCst));
    manager.tick(
        &mut surface,
        &mut view,
        dimensions(),
        Instant::now(),
        &mut |_| {},
    );
    assert!(manager.retired.is_empty());
}
