//! The client half of the popup lane's scenarios: a host's lane tests run it over their own popup
//! origin while their fake Server plays the Server's half.

use super::{DrawnPopupClose, Driver, Input, Phase, PopupOrigin, Reason};
use crate::client_view::{KeyCode, KeyEvent, Modifiers};
use crate::terminal_events::{DecodedItem, DecodedKind};
use orchbee_client_server_protocol::{ControlInput, Geometry, PasteContent};
use orchbee_workbench_protocol::{
    ClientViewCompletionOutcome, PluginPopupSize, PluginPopupSpec, SessionId, WorkbenchRequestId,
};
use ratatui::layout::Rect;
use std::{
    io,
    rc::Rc,
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

pub type TestResult = Result<(), Box<dyn std::error::Error>>;

/// The identity whose 32 hexadecimal digits spell `value`.
pub fn id(value: u64) -> String {
    format!("{value:032x}")
}

/// The plugin popup the scenarios open.
pub fn spec() -> PluginPopupSpec {
    serde_json::from_value(serde_json::json!({"selector":{"pluginId":"tools","entrypointId":"dashboard"},
        "source":{"terminalContextId":id(4),"tabId":id(5),"panelId":id(6),"member":{"presentationId":id(7),"selectionGeneration":"1"}},
        "context":{"tabId":id(5),"focusedPanelId":id(6)},"cwd":null,"environment":[],"width":null,"height":null})).unwrap()
}

fn wait_until(driver: &mut Driver, predicate: impl Fn(&Driver) -> bool) {
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        driver.tick();
        if predicate(driver) {
            return;
        }
        assert!(
            Instant::now() < deadline,
            "popup did not reach the expected state"
        );
        thread::sleep(Duration::from_millis(5));
    }
}

/// Opens popup `id(10)` at `geometry` over `origin`, sends it Esc, Ctrl+B q and a paste around an
/// unpaintable surface, resizes it, and closes it through its drawn close. The Server's half
/// opens it titled "Trusted dashboard", sends one frame per geometry, answers the reads that
/// settle its close, and sends each geometry it resizes to, and the one it holds at the paste, on
/// `resized`.
pub fn popup_lane_projects_inputs_resizes_and_waits_for_known_disposal(
    origin: Rc<dyn PopupOrigin>,
    geometry: Geometry,
    resized: &mpsc::Receiver<Geometry>,
) -> TestResult {
    let mut driver = Driver::default();
    driver.set_origin(origin);
    let area = Rect::new(0, 0, geometry.columns() + 20, geometry.rows() + 10);
    driver.observe_surface(
        area,
        (geometry.cell_pixel_width(), geometry.cell_pixel_height()),
    );
    let mut spec = spec();
    spec.width = Some(PluginPopupSize::Cells(geometry.columns() + 2));
    spec.height = Some(PluginPopupSize::Cells(geometry.rows() + 2));
    let operation = WorkbenchRequestId::parse(&id(10))?;
    driver
        .begin_open(SessionId::parse(&id(2))?, operation.clone(), spec.clone())
        .map_err(|r| io::Error::other(format!("{r:?}")))?;
    assert_eq!(
        driver.begin_open(
            SessionId::parse(&id(2))?,
            WorkbenchRequestId::parse(&id(11))?,
            spec
        ),
        Err(Reason::ModalOpen)
    );
    wait_until(&mut driver, Driver::input_ready);
    assert_eq!(driver.view().unwrap().title, "Trusted dashboard");
    assert!(matches!(
        driver.completion(&operation, true),
        Some(ClientViewCompletionOutcome::PopupOpened { .. })
    ));
    let escape = DecodedItem {
        kind: DecodedKind::Key(KeyEvent::press(KeyCode::Esc, Modifiers::NONE)),
        raw: b"\x1b".to_vec().into_boxed_slice(),
        owned: false,
    };
    let admitted = driver.input_context().expect("active popup context");
    assert_eq!(admitted.id(), &operation);
    assert!(admitted.interactive());
    let close = driver.view().unwrap().close_target();
    let stale_close = DrawnPopupClose(WorkbenchRequestId::parse(&id(11))?);

    // The shell supplies an empty surface while its viewport is TooSmall.
    // That revokes program input without changing the popup incarnation or
    // replacing the lane's last nonzero desired geometry.
    driver.observe_surface(
        Rect::default(),
        (geometry.cell_pixel_width(), geometry.cell_pixel_height()),
    );
    let suspended = driver.input_context().expect("retained popup context");
    assert_eq!(suspended.id(), &operation);
    assert!(!suspended.interactive());
    assert_eq!(driver.identity(), Some(&operation));
    assert_eq!(
        *driver
            .lane
            .as_ref()
            .expect("retained popup lane")
            .resize
            .lock()
            .unwrap(),
        geometry,
        "an unpaintable surface must not request a zero-sized resize"
    );
    driver.input(&operation, &escape);

    driver.observe_surface(
        area,
        (geometry.cell_pixel_width(), geometry.cell_pixel_height()),
    );
    let resumed = driver.input_context().expect("resumed popup context");
    assert_eq!(resumed.id(), &operation);
    assert!(resumed.interactive());
    driver.input(&operation, &escape);
    driver.enqueue(Input::Bytes(ControlInput::new(b"\x02q".to_vec())?));
    driver.enqueue(Input::Paste(PasteContent::new(b"hello\nworld".to_vec())?));
    driver.observe_surface(area, (2, 3));
    assert!(!driver.input_ready());
    assert_eq!(
        resized.recv_timeout(Duration::from_secs(3))?,
        Geometry::new(geometry.columns(), geometry.rows(), 2, 3)?
    );
    wait_until(&mut driver, Driver::input_ready);
    resized.recv_timeout(Duration::from_secs(3))?;
    assert!(!driver.activate_drawn_close(&stale_close));
    assert!(driver.input_ready());
    assert!(driver.activate_drawn_close(&close));
    assert!(!driver.activate_drawn_close(&close));
    assert!(driver.completion(&operation, false).is_none());
    assert!(!driver.input_ready());
    wait_until(&mut driver, |driver| {
        matches!(driver.latest.as_ref().map(|l| l.phase), Some(Phase::Closed))
    });
    assert_eq!(
        driver.completion(&operation, false),
        Some(ClientViewCompletionOutcome::PopupClosed { had_popup: true })
    );
    assert!(!driver.captured());
    driver.shutdown();
    Ok(())
}

/// Opens popup `id(10)` over `origin`, waits on `unread` until the Server's half has answered reads
/// of its state that say nothing, and closes it: the popup stays open until then, and its close
/// waits for the read that finds it gone.
pub fn popup_outlasts_state_reads_the_server_cannot_make(
    origin: Rc<dyn PopupOrigin>,
    unread: &mpsc::Receiver<()>,
) -> TestResult {
    let mut driver = Driver::default();
    driver.set_origin(origin);
    driver.observe_surface(Rect::new(0, 0, 80, 24), (8, 16));
    let operation = WorkbenchRequestId::parse(&id(10))?;
    driver
        .begin_open(SessionId::parse(&id(2))?, operation.clone(), spec())
        .map_err(|r| io::Error::other(format!("{r:?}")))?;
    unread.recv_timeout(Duration::from_secs(3))?;
    driver.tick();
    assert!(driver.captured());
    assert!(driver.begin_close());
    wait_until(&mut driver, |driver| !driver.captured());
    assert_eq!(
        driver.completion(&operation, false),
        Some(ClientViewCompletionOutcome::PopupClosed { had_popup: true })
    );
    driver.shutdown();
    Ok(())
}

/// Opens popup `id(10)` over `origin`, waits on `opened` until the Server's half has the open, and
/// shuts the Driver down within two seconds. When `refuse`, the Server's half refuses the open
/// first, which leaves the Driver idle and not failed.
pub fn popup_shutdown_interrupts_open_without_replay_and_known_refusal_allows_retry(
    origin: Rc<dyn PopupOrigin>,
    opened: &mpsc::Receiver<()>,
    refuse: bool,
) -> TestResult {
    let mut driver = Driver::default();
    driver.set_origin(origin);
    driver.observe_surface(Rect::new(0, 0, 80, 24), (0, 0));
    driver
        .begin_open(
            SessionId::parse(&id(2))?,
            WorkbenchRequestId::parse(&id(10))?,
            spec(),
        )
        .map_err(|r| io::Error::other(format!("{r:?}")))?;
    opened.recv_timeout(Duration::from_secs(3))?;
    if refuse {
        wait_until(&mut driver, |driver| {
            matches!(
                driver.latest.as_ref().map(|l| l.phase),
                Some(Phase::Refused(_))
            )
        });
        assert!(!driver.captured());
        assert!(!driver.failed());
    }
    let before = Instant::now();
    driver.shutdown();
    assert!(before.elapsed() < Duration::from_secs(2));
    Ok(())
}
