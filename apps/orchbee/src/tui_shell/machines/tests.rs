mod direct_navigation;
mod retirement;
mod startup;

use super::*;
use crate::{
    machines::{Draft, ProfileId},
    terminal_input::UnavailableTerminalInputPort,
};
use orchbee_workbench_client::test_support::machine_picker::PickerTestAccess;
use std::thread;

pub(super) fn profile() -> Profile {
    Profile::new(
        ProfileId::parse("11111111111111111111111111111111").unwrap(),
        Draft::parse("remote", "example.invalid", "default").unwrap(),
    )
}
pub(super) fn dimensions() -> WindowDimensions {
    WindowDimensions {
        columns: 100,
        rows: 30,
        pixel_height: 0,
        pixel_width: 0,
    }
}
pub(super) fn setup() -> (Manager, ClientView, SurfaceSlot<'static>) {
    let mut view = ClientView::new(100);
    let mut manager = Manager::new(&mut view, crate::workbench_client::UiWakeup::current());
    // A unit test never holds the machine hub of a real data root.
    manager.discovery = Discovery::default();
    manager.refresh = Instant::now() + Duration::from_secs(60);
    manager.profiles = vec![profile()];
    view.machines.replace(&manager.profiles);
    (
        manager,
        view,
        SurfaceSlot::Owned(Box::new(UnavailableTerminalInputPort)),
    )
}

#[test]
fn machine_cancel_and_failed_attempt_preserve_active_surface_and_ignore_stale_completion() {
    let (mut manager, mut view, mut surface) = setup();
    let cancelled = Arc::new(OwnedCancellation::new().unwrap());
    let worker = cancelled.clone();
    let (task, result) = spawn_attempt(crate::workbench_client::UiWakeup::current(), move || {
        while !worker.is_cancelled() {
            thread::sleep(Duration::from_millis(1));
        }
        Err(io::Error::other("cancelled"))
    })
    .unwrap();
    manager.attempt = Some(Attempt {
        context: None,
        member: None,
        cancel: cancelled.clone(),
        task,
        result,
    });
    view.machines.open = false;
    let deadline = Instant::now() + Duration::from_secs(3);
    while manager.attempt.is_some() {
        let change = manager.tick(
            &mut surface,
            &mut view,
            dimensions(),
            Instant::now(),
            &mut |_| {},
        );
        assert!(!change.switched);
        assert!(Instant::now() < deadline);
        thread::sleep(Duration::from_millis(1));
    }
    assert!(cancelled.is_cancelled());
    assert_eq!(view.machines.current, Choice::Local);
    assert!(view.machines.error.is_none());
    view.machines.show();
    manager.selection_scope = view.machines.selection_scope();
    let (task, result) = spawn_attempt(crate::workbench_client::UiWakeup::current(), || {
        Err(io::Error::other("unavailable"))
    })
    .unwrap();
    manager.attempt = Some(Attempt {
        context: None,
        member: None,
        cancel: Arc::new(OwnedCancellation::new().unwrap()),
        task,
        result,
    });
    while manager.attempt.is_some() {
        assert!(
            !manager
                .tick(
                    &mut surface,
                    &mut view,
                    dimensions(),
                    Instant::now(),
                    &mut |_| {},
                )
                .switched
        );
        assert!(Instant::now() < deadline);
        thread::sleep(Duration::from_millis(1));
    }
    assert_eq!(view.machines.error, Some("failed"));
    assert_eq!(view.machines.current, Choice::Local);
}
#[test]
fn machine_wait_expiry_and_escape_preserve_current_surface() {
    let (mut manager, mut view, mut surface) = setup();
    let now = Instant::now();
    view.machines.show();
    view.machines.show();
    manager.selection_scope = view.machines.selection_scope();
    manager.queued = Some(Queued {
        destination: Destination::Startup(None),
        deadline: now,
    });
    assert!(
        !manager
            .tick(&mut surface, &mut view, dimensions(), now, &mut |_| {})
            .switched
    );
    assert_eq!(view.machines.error, Some("failed"));
    assert!(manager.queued.is_none());
    view.machines.show();
    manager.selection_scope = view.machines.selection_scope();
    manager.queued = Some(Queued {
        destination: Destination::Startup(None),
        deadline: now + Duration::from_secs(60),
    });
    view.machines.open = false;
    assert!(
        !manager
            .tick(&mut surface, &mut view, dimensions(), now, &mut |_| {})
            .switched
    );
    assert!(manager.queued.is_none());
    assert!(manager.attempt.is_none());
    assert_eq!(view.machines.current, Choice::Local);
}
