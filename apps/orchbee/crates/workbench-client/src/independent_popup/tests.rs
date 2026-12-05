use super::*;
use crate::local_client::test_support::server::adjustable_operation_clock;

type TestResult = Result<(), Box<dyn std::error::Error>>;
fn id(value: u64) -> String {
    format!("{value:032x}")
}
fn spec() -> PluginPopupSpec {
    serde_json::from_value(serde_json::json!({"selector":{"pluginId":"tools","entrypointId":"dashboard"},
        "source":{"terminalContextId":id(4),"tabId":id(5),"panelId":id(6),"member":{"presentationId":id(7),"selectionGeneration":"1"}},
        "context":{"tabId":id(5),"focusedPanelId":id(6)},"cwd":null,"environment":[],"width":null,"height":null})).unwrap()
}
fn clock() -> LocalOperationClock {
    adjustable_operation_clock(Arc::new(std::sync::atomic::AtomicU64::new(0)))
}
/// An origin that starts no run: these tests end before the Driver asks for one.
struct NoRuns;
impl PopupOrigin for NoRuns {
    fn popup_run(&self, _: PopupLaunch) -> io::Result<Box<dyn PopupRun>> {
        Err(io::ErrorKind::Unsupported.into())
    }
}
impl Driver {
    pub(crate) fn composition_fixture(
        closing: Option<bool>,
        size: Option<PluginPopupSize>,
    ) -> Self {
        let mut driver = Self::new(clock());
        if let Some(closing) = closing {
            let mut spec = spec();
            spec.width = size;
            spec.height = size;
            driver.id = Some(WorkbenchRequestId::parse(&id(10)).unwrap());
            driver.spec = Some(PopupSpec::Plugin(Box::new(spec)));
            driver.latest = Some(Latest {
                serial: 1,
                phase: if closing {
                    Phase::Closing
                } else {
                    Phase::Opening
                },
                title: "Dashboard".into(),
                projection: None,
                geometry: Geometry::new(60, 20, 0, 0).unwrap(),
            });
        }
        driver
    }
}
#[test]
fn popup_geometry_clamps_cells_percent_defaults_and_too_small_without_zero_resize() {
    let area = Rect::new(10, 4, 101, 41);
    assert_eq!(
        resolve_geometry(None, None, area),
        Some((Rect::new(35, 14, 50, 20), Rect::new(36, 15, 48, 18)))
    );
    assert_eq!(
        resolve_geometry(
            Some(PluginPopupSize::Percent(100)),
            Some(PluginPopupSize::Cells(65535)),
            area
        ),
        Some((area, Rect::new(11, 5, 99, 39)))
    );
    assert_eq!(
        resolve_geometry(
            Some(PluginPopupSize::Cells(0)),
            Some(PluginPopupSize::Percent(1)),
            area
        ),
        Some((Rect::new(57, 22, 6, 4), Rect::new(58, 23, 4, 2)))
    );
    assert_eq!(resolve_geometry(None, None, Rect::new(0, 0, 5, 4)), None);
    assert_eq!(resolve_geometry(None, None, Rect::new(0, 0, 6, 3)), None);
}

#[test]
fn popup_open_names_a_surface_that_cannot_fit_the_smallest_frame() -> TestResult {
    let mut driver = Driver::new(clock());
    driver.set_origin(Rc::new(NoRuns));
    let open = |driver: &mut Driver| -> Result<Result<(), Reason>, Box<dyn std::error::Error>> {
        Ok(driver.begin_open(
            SessionId::parse(&id(2))?,
            WorkbenchRequestId::parse(&id(10))?,
            spec(),
        ))
    };
    assert_eq!(open(&mut driver)?, Err(Reason::InsufficientSpace));
    driver.observe_surface(Rect::new(0, 0, 5, 3), (8, 16));
    assert_eq!(open(&mut driver)?, Err(Reason::InsufficientSpace));
    assert!(!driver.busy());
    Ok(())
}
