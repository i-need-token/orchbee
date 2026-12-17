//! Where a dragged Panel lands: the quarter at each edge of another Panel splits it, the rest of it
//! makes a new Tab right after the one this window shows, and a drop onto the Panel itself, or a new
//! Tab among pinned ones, lands nowhere. Another Area's Panels and Tab row take it the same way.

use super::{Strip, StripSlot, area_landing, landing};
use crate::client_view::PanelDirection;
use crate::localization::ContentDropHint;
use crate::tui_hit_map::{
    AreaDrop, AreaRow, AreaRowSlot, AreaShownTab, DrawnPanelTitle, DropDestination, DropZones,
    PanelDrop,
};
use orchbee_workbench_protocol::{
    WorkbenchPanelId, WorkbenchTabId, WorkbenchTabInsertIndex, WorkbenchTerminalContextId,
};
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

#[test]
fn another_areas_panel_splits_at_its_edges_and_opens_a_new_tab_after_its_shown_one() {
    let area = WorkbenchTerminalContextId::parse(&format!("{:032x}", 7)).unwrap();
    let index = |boundary| Some(WorkbenchTabInsertIndex::new(boundary).unwrap());
    // Beside the focused Area, its row holds one pinned Tab and the shown one, ten cells each.
    let other = AreaDrop {
        area: area.clone(),
        frame: Rect::new(80, 0, 40, 24),
        name: String::new(),
        row: Some(AreaRow {
            slots: vec![
                AreaRowSlot {
                    first: 80,
                    last: 89,
                    before: 0,
                    after: 1,
                },
                AreaRowSlot {
                    first: 90,
                    last: 99,
                    before: 1,
                    after: 2,
                },
            ],
            pinned: 1,
            shown_end: Some(2),
        }),
        shown: Some(AreaShownTab {
            tab: tab(),
            panels: vec![PanelDrop {
                panel: panel(3),
                header: Some(Rect::new(81, 1, 38, 1)),
                body: Rect::new(81, 2, 38, 20),
                frame: Rect::new(80, 1, 40, 22),
            }],
            after_shown: index(2),
        }),
    };
    let at = |column, row| area_landing(&other, column, row).destination;
    let new_tab = |index| {
        Some(DropDestination::AreaTab {
            area: area.clone(),
            index,
        })
    };
    assert_eq!(at(100, 12), new_tab(index(2)), "its Panel's middle");
    assert_eq!(at(84, 1), new_tab(index(2)), "its Panel's title line");
    assert_eq!(
        at(82, 12),
        Some(DropDestination::AreaSplit {
            area: area.clone(),
            tab: tab(),
            panel: panel(3),
            direction: PanelDirection::Left,
        }),
        "its Panel's left quarter"
    );
    assert_eq!(at(92, 0), new_tab(index(1)), "before its shown Tab");
    assert_eq!(at(82, 0), new_tab(index(1)), "past its pinned Tab");
    assert_eq!(at(80, 23), None, "below its Panels");
}
