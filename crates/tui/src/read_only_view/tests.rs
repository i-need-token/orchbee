use super::*;
use orchbee_terminal_protocol::{TerminalTextCell, TerminalTextRow, TerminalTextStyle};
use orchbee_workbench_protocol::{SessionId, TerminalId, WorkerId};
use std::cell::RefCell;

/// Counts the runs it starts and the runs asked to stop, by target.
#[derive(Default)]
struct Runs {
    started: RefCell<Vec<ReadOnlyTarget>>,
    stopped: Rc<RefCell<Vec<ReadOnlyTarget>>>,
}

struct Run {
    target: ReadOnlyTarget,
    stopped: Rc<RefCell<Vec<ReadOnlyTarget>>>,
}

impl ReadOnlyViewOrigin for Runs {
    fn read_only_run(&self, launch: ReadOnlyLaunch) -> io::Result<Box<dyn ReadOnlyRun>> {
        self.started.borrow_mut().push(launch.target.clone());
        Ok(Box::new(Run {
            target: launch.target,
            stopped: Rc::clone(&self.stopped),
        }))
    }
}

impl ReadOnlyRun for Run {
    fn interrupt(&mut self) {
        if !self.stopped.borrow().contains(&self.target) {
            self.stopped.borrow_mut().push(self.target.clone());
        }
    }
    fn join_before(&mut self, _deadline: Instant) -> io::Result<()> {
        Ok(())
    }
}

fn target(terminal: u8) -> ReadOnlyTarget {
    ReadOnlyTarget {
        session: SessionId::parse(&format!("{:032x}", 1)).unwrap(),
        worker: WorkerId::parse(&format!("{:032x}", 2)).unwrap(),
        terminal: TerminalId::parse(&format!("{terminal:032x}")).unwrap(),
    }
}

#[test]
fn a_set_holds_views_of_what_is_drawn_within_its_bound() {
    let runs = Rc::new(Runs::default());
    let mut views = ReadOnlyViews::new(MAXIMUM_PICTURE_VIEWS);
    views.set_origin(runs.clone(), Arc::new(|| {}));
    let drawn: Vec<_> = (1..=6).map(target).collect();
    views.want(&drawn);
    assert_eq!(
        *runs.started.borrow(),
        drawn[..MAXIMUM_PICTURE_VIEWS],
        "the earliest boxes hold the views the bound allows"
    );
    views.want(&[target(1), target(5)]);
    assert_eq!(
        *runs.stopped.borrow(),
        [target(2), target(3), target(4)],
        "a terminal no longer drawn loses its view"
    );
    views.want(&[target(1), target(5)]);
    assert_eq!(
        runs.started.borrow().len(),
        MAXIMUM_PICTURE_VIEWS + 1,
        "a view still drawn is kept, never attached again"
    );
    views.want(&[]);
    assert_eq!(runs.stopped.borrow().len(), 5);
}

fn row(index: u16, cells: &[(&str, u8)]) -> TerminalTextRow {
    let style = TerminalTextStyle {
        foreground: 0,
        background: 0,
        underline_color: 0,
        flags: 0,
        underline: 0,
    };
    TerminalTextRow {
        index,
        flags: 0,
        prompt_class: 0,
        cells: cells
            .iter()
            .map(|(text, width)| TerminalTextCell {
                text: (*text).into(),
                style,
                width: *width,
            })
            .collect(),
    }
}

fn text(index: u16, text: &str) -> TerminalTextRow {
    let cells: Vec<String> = text.chars().map(String::from).collect();
    row(
        index,
        &cells
            .iter()
            .map(|cell| (cell.as_str(), 0))
            .collect::<Vec<_>>(),
    )
}

#[test]
fn a_last_line_is_the_lowest_row_with_text_without_its_blanks() {
    let mut frame = orchbee_terminal_protocol::decode_terminal_text_frame(include_bytes!(
        "../../../../schemas/terminal/v1/fixtures/terminal-frame.bin"
    ))
    .unwrap();
    frame.rows = vec![
        text(0, "  top"),
        row(2, &[(" ", 0), ("a", 0), ("中", 1), ("", 2), ("", 0)]),
        text(1, "middle"),
        text(3, "      "),
    ];
    assert_eq!(last_line(&frame).as_deref(), Some("a中"));
    frame.rows.retain(|row| row.index == 3);
    assert_eq!(last_line(&frame), None, "a blank screen has no last line");
}
