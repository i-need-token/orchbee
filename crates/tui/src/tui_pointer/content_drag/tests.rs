//! Where a dragged Panel lands: the quarter at each edge of another Panel splits it, the rest of it
//! makes a new Tab right after the one this window shows, and a drop onto the Panel itself, or a new
//! Tab among pinned ones, lands nowhere.

use super::{Strip, StripSlot, landing};
use crate::client_view::PanelDirection;
use crate::localization::ContentDropHint;
use crate::tui_hit_map::{DrawnPanelTitle, DropDestination, DropZones, PanelDrop};
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTabId, WorkbenchTabInsertIndex};
use ratatui::layout::Rect;

fn panel(value: u128) -> WorkbenchPanelId {
    WorkbenchPanelId::parse(&format!("{value:032x}")).unwrap()
}

fn tab() -> WorkbenchTabId {
    WorkbenchTabId::parse(&format!("{:032x}", 9)).unwrap()
}

fn after_shown() -> Option<WorkbenchTabInsertIndex> {
    Some(WorkbenchTabInsertIndex::new(3).unwrap())
}

/// Two Panels side by side, each with its title line above it, in a window that shows the third
/// Tab of its Area.
fn zones() -> DropZones {
    DropZones {
        panels: vec![
            PanelDrop {
                panel: panel(1),
                header: Some(Rect::new(1, 1, 38, 1)),
                body: Rect::new(1, 2, 38, 20),
                frame: Rect::new(0, 1, 40, 22),
            },
            PanelDrop {
                panel: panel(2),
                header: Some(Rect::new(41, 1, 38, 1)),
                body: Rect::new(41, 2, 38, 20),
                frame: Rect::new(40, 1, 40, 22),
            },
        ],
        panel_count: 2,
        strip: Some(Rect::new(0, 0, 80, 1)),
        after_shown: after_shown(),
        ..DropZones::default()
    }
}

fn whole(of: u128) -> DrawnPanelTitle {
    DrawnPanelTitle {
        tab: tab(),
        panel: panel(of),
    }
}

fn lands(subject: &DrawnPanelTitle, column: u16, row: u16) -> Option<DropDestination> {
    landing(subject, &zones(), None, column, row).destination
}

#[test]
fn a_panels_edge_quarters_split_it_and_its_middle_makes_a_new_tab_after_the_shown_one() {
    let first = whole(1);
    let split = |direction| {
        Some(DropDestination::Split {
            panel: panel(2),
            direction,
        })
    };
    assert_eq!(lands(&first, 42, 12), split(PanelDirection::Left));
    assert_eq!(lands(&first, 77, 12), split(PanelDirection::Right));
    assert_eq!(lands(&first, 60, 3), split(PanelDirection::Up));
    assert_eq!(lands(&first, 60, 20), split(PanelDirection::Down));
    let new_tab = Some(DropDestination::NewTab {
        index: after_shown(),
    });
    assert_eq!(lands(&first, 60, 12), new_tab, "its middle");
    assert_eq!(lands(&first, 50, 1), new_tab, "its title line");
}

#[test]
fn a_panel_lands_nowhere_on_itself() {
    let second = whole(2);
    assert_eq!(lands(&second, 60, 12), None, "its own middle");
    assert_eq!(lands(&second, 42, 12), None, "its own edge");
    assert_eq!(lands(&second, 50, 1), None, "its own title");
    let zoomed = DropZones {
        zoomed: true,
        ..zones()
    };
    assert_eq!(
        landing(&whole(1), &zoomed, None, 60, 12).destination,
        None,
        "no Panel takes a drop while one is maximized"
    );
}

#[test]
fn a_new_tab_lands_outside_the_pinned_tabs_and_away_from_the_tab_that_closes() {
    // Three Tabs, the first two pinned, each painted ten cells wide.
    let strip = |closing| Strip {
        slots: (0..3)
            .map(|index| StripSlot {
                rect: Rect::new(index * 10, 0, 10, 1),
                start: usize::from(index),
                end: usize::from(index) + 1,
                after: index * 10 + 9,
            })
            .collect(),
        pinned: vec![true, true, false],
        closing,
    };
    let at = |closing, column| landing(&whole(2), &zones(), Some(&strip(closing)), column, 0);
    assert_eq!(
        at(None, 12).hint,
        ContentDropHint::Pinned,
        "between the pinned Tabs"
    );
    assert_eq!(
        at(None, 18).destination,
        Some(DropDestination::NewTab {
            index: Some(WorkbenchTabInsertIndex::new(2).unwrap()),
        }),
        "after the pinned Tabs"
    );
    assert_eq!(
        at(None, 60).destination,
        Some(DropDestination::NewTab { index: None }),
        "past the last Tab"
    );
    assert_eq!(
        at(Some(2), 22).destination,
        None,
        "beside the Tab the drag empties"
    );
}
