//! Where a dragged content or whole Panel lands: the quarter at each edge of a Panel splits it, the
//! rest joins it, and a drop that would leave everything as it is, or a new Tab among pinned ones,
//! lands nowhere.

use super::{Strip, StripSlot, landing};
use crate::client_view::PanelDirection;
use crate::localization::ContentDropHint;
use crate::tui_hit_map::{
    DragSubject, DrawnContentTarget, DrawnPanelTitle, DropDestination, DropZones, PanelDrop,
};
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTabId};
use ratatui::layout::Rect;

fn panel(value: u128) -> WorkbenchPanelId {
    WorkbenchPanelId::parse(&format!("{value:032x}")).unwrap()
}

fn tab() -> WorkbenchTabId {
    WorkbenchTabId::parse(&format!("{:032x}", 9)).unwrap()
}

/// Two Panels side by side: the first holds the contents `a` and `b` with their tabs painted on
/// its title line, the second holds `c` alone.
fn zones() -> DropZones {
    DropZones {
        panels: vec![
            PanelDrop {
                panel: panel(1),
                header: Some(Rect::new(1, 1, 38, 1)),
                body: Rect::new(1, 2, 38, 20),
                frame: Rect::new(0, 1, 40, 22),
                contents: vec!["a".to_owned(), "b".to_owned()],
                name: "a".to_owned(),
                tabs: vec![(0, Rect::new(1, 1, 6, 1)), (1, Rect::new(8, 1, 6, 1))],
            },
            PanelDrop {
                panel: panel(2),
                header: Some(Rect::new(41, 1, 38, 1)),
                body: Rect::new(41, 2, 38, 20),
                frame: Rect::new(40, 1, 40, 22),
                contents: vec!["c".to_owned()],
                name: "c".to_owned(),
                tabs: Vec::new(),
            },
        ],
        panel_count: 2,
        strip: Some(Rect::new(0, 0, 80, 1)),
        ..DropZones::default()
    }
}

fn content(of: u128, content: &str) -> DragSubject {
    DragSubject::Content(DrawnContentTarget {
        tab: tab(),
        panel: panel(of),
        content: content.to_owned(),
        shown: content.to_owned(),
    })
}

fn whole(of: u128) -> DragSubject {
    DragSubject::Panel(DrawnPanelTitle {
        tab: tab(),
        panel: panel(of),
    })
}

fn lands(subject: &DragSubject, column: u16, row: u16) -> Option<DropDestination> {
    landing(subject, &zones(), None, column, row).destination
}

#[test]
fn a_panels_edge_quarters_split_it_and_its_middle_joins_it() {
    let b = content(1, "b");
    let split = |direction| {
        Some(DropDestination::Split {
            panel: panel(2),
            direction,
        })
    };
    assert_eq!(lands(&b, 42, 12), split(PanelDirection::Left));
    assert_eq!(lands(&b, 77, 12), split(PanelDirection::Right));
    assert_eq!(lands(&b, 60, 3), split(PanelDirection::Up));
    assert_eq!(lands(&b, 60, 20), split(PanelDirection::Down));
    let join = Some(DropDestination::Join {
        panel: panel(2),
        index: None,
    });
    assert_eq!(lands(&b, 60, 12), join);
    assert_eq!(
        lands(&whole(1), 60, 12),
        join,
        "a whole Panel joins as a content does"
    );
}

#[test]
fn a_drop_that_changes_nothing_lands_nowhere() {
    let b = content(1, "b");
    assert_eq!(lands(&b, 20, 12), None, "the middle of its own Panel");
    assert_eq!(
        lands(&b, 9, 1),
        None,
        "its own tab, which a drop before or after leaves in place"
    );
    assert_eq!(
        lands(&b, 2, 1),
        Some(DropDestination::Join {
            panel: panel(1),
            index: Some(0),
        }),
        "before the first tab of its own Panel"
    );
    assert_eq!(
        lands(&b, 3, 12),
        Some(DropDestination::Split {
            panel: panel(1),
            direction: PanelDirection::Left,
        }),
        "its own Panel splits while that keeps another content"
    );
    let c = content(2, "c");
    assert_eq!(
        lands(&c, 42, 12),
        None,
        "a split of a Panel holding only it"
    );
    assert_eq!(lands(&whole(2), 42, 12), None, "a whole Panel onto itself");
    assert_eq!(
        lands(&whole(2), 50, 1),
        None,
        "a whole Panel onto its own title"
    );
    let zoomed = DropZones {
        zoomed: true,
        ..zones()
    };
    assert_eq!(
        landing(&b, &zoomed, None, 60, 12).destination,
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
            index: Some(orchbee_workbench_protocol::WorkbenchTabInsertIndex::new(2).unwrap()),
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
