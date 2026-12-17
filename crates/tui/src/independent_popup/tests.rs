use super::test_support::{TestResult, id, spec};
use super::*;
use std::cell::RefCell;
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
        let mut driver = Self::default();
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
fn popup_centers_on_the_panel_it_opens_over_within_the_cells_it_may_cover() {
    let area = Rect::new(10, 4, 101, 41);
    let over = |over| PopupSurface { area, over };
    assert_eq!(
        resolve_geometry(None, None, over(Rect::new(60, 25, 50, 20))),
        Some((Rect::new(60, 25, 50, 20), Rect::new(61, 26, 48, 18))),
        "a Panel at the bottom right keeps the size and takes the middle"
    );
    assert_eq!(
        resolve_geometry(None, None, over(Rect::new(10, 4, 20, 8))),
        Some((Rect::new(10, 4, 50, 20), Rect::new(11, 5, 48, 18))),
        "a popup larger than its Panel stays within the cells it may cover"
    );
}

#[test]
fn popup_open_names_a_surface_that_cannot_fit_the_smallest_frame() -> TestResult {
    let mut driver = Driver::default();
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
    assert!(!driver.captured());
    Ok(())
}

/// A run whose connection fails ends its popup for good. Nothing of it stands in the way of the
/// next one, and a close finds no popup.
#[test]
fn a_popup_whose_run_failed_leaves_room_for_the_next_one() -> TestResult {
    struct Ends;
    impl PopupRun for Ends {
        fn interrupt(&mut self) {}
        fn join(&mut self) {}
        fn join_before(&mut self, _: Instant) -> io::Result<()> {
            Ok(())
        }
    }
    #[derive(Default)]
    struct Runs(RefCell<Vec<Arc<Mutex<Latest>>>>);
    impl PopupOrigin for Runs {
        fn popup_run(&self, launch: PopupLaunch) -> io::Result<Box<dyn PopupRun>> {
            self.0.borrow_mut().push(launch.output);
            Ok(Box::new(Ends))
        }
    }
    let runs = Rc::new(Runs::default());
    let mut driver = Driver::default();
    driver.set_origin(Rc::clone(&runs) as Rc<dyn PopupOrigin>);
    driver.observe_surface(Rect::new(0, 0, 80, 24), (8, 16));
    let (first, second) = (
        WorkbenchRequestId::parse(&id(10))?,
        WorkbenchRequestId::parse(&id(11))?,
    );
    assert_eq!(
        driver.begin_open(SessionId::parse(&id(2))?, first.clone(), spec()),
        Ok(())
    );
    {
        let runs = runs.0.borrow();
        let mut latest = runs[0].lock().unwrap();
        latest.serial += 1;
        latest.phase = Phase::Failed(Reason::ProjectionUnavailable);
    }
    assert!(driver.tick());
    assert!(!driver.captured());
    assert!(!driver.begin_close());
    assert_eq!(
        driver.completion(&first, false),
        Some(ClientViewCompletionOutcome::PopupClosed { had_popup: false })
    );
    assert_eq!(
        driver.begin_open(SessionId::parse(&id(2))?, second.clone(), spec()),
        Ok(())
    );
    assert_eq!(driver.identity(), Some(&second));
    Ok(())
}

/// Keys that come faster than the run sends them wait as one input, however many they are: a full
/// queue would close the popup. A lone Esc ends its input, because a program reads Esc with a key
/// behind it as Alt and that key.
#[test]
fn a_burst_of_keys_waits_as_one_input() -> TestResult {
    let queue = InputQueue::default();
    let key = |key: u8| ControlInput::new(vec![key]).map(Input::Bytes);
    for _ in 0..60 {
        assert!(queue.add(key(b'a')?));
    }
    assert!(queue.add(key(0x1b)?));
    assert!(queue.add(key(b'j')?));
    assert!(queue.add(Input::Paste(PasteContent::new(b"paste".to_vec())?)));
    assert!(queue.add(key(b'k')?));
    let waiting: Vec<_> = std::iter::from_fn(|| queue.take())
        .map(|input| match input {
            Input::Bytes(bytes) => bytes.as_bytes().to_vec(),
            Input::Paste(text) => text.as_bytes().to_vec(),
        })
        .collect();
    let burst = [[b'a'; 60].as_slice(), b"\x1b"].concat();
    assert_eq!(
        waiting,
        [burst, b"j".to_vec(), b"paste".to_vec(), b"k".to_vec()]
    );
    Ok(())
}
