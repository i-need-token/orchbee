//! Where a menu says the Areas of a layout sit whose rows it would name alike. The expected places
//! come from the split shares worked out by hand.

use super::*;
use crate::localization::{AreaCell, AreaPlace};
use orchbee_workbench_protocol::{WorkbenchAreaSplitId, WorkbenchSplitRatio};
use std::num::NonZeroUsize;

fn area(value: u128) -> DockedNode {
    DockedNode::Area(context_id(value))
}

/// A split giving `first` the share `ratio`: side by side while `across`, else one above the other.
fn split(across: bool, ratio: f64, first: DockedNode, second: DockedNode) -> DockedNode {
    DockedNode::Split {
        split_id: WorkbenchAreaSplitId::parse(&id(900)).unwrap(),
        orientation: if across {
            PanelOrientation::Horizontal
        } else {
            PanelOrientation::Vertical
        },
        ratio: WorkbenchSplitRatio::new(ratio).unwrap(),
        children: Box::new([first, second]),
    }
}

fn place(cell: AreaCell, order: Option<usize>) -> Option<AreaPlace> {
    Some(AreaPlace {
        cell,
        order: order.map(|order| NonZeroUsize::new(order).unwrap()),
    })
}

/// An Area whose center lies on a line between two thirds sits in the middle, on either line.
#[test]
fn a_center_on_a_line_between_thirds_is_in_the_middle() {
    let (one, two) = (context_id(1), context_id(2));
    for (tree, expected) in [
        // Two thirds wide, centered on the first line across.
        (
            split(true, 2.0 / 3.0, area(1), area(2)),
            [place(AreaCell::Middle, None), place(AreaCell::Right, None)],
        ),
        // Two thirds wide, centered on the second line across.
        (
            split(true, 1.0 / 3.0, area(1), area(2)),
            [place(AreaCell::Left, None), place(AreaCell::Middle, None)],
        ),
        // Two thirds high, centered on the first line down.
        (
            split(false, 2.0 / 3.0, area(1), area(2)),
            [place(AreaCell::Middle, None), place(AreaCell::Bottom, None)],
        ),
    ] {
        assert_eq!(tree.places_alike(&[(&one, "cmd"), (&two, "cmd")]), expected);
    }
}

/// Only rows that read alike say where their Areas sit; those alike in one third add their reading
/// order, top to bottom before left to right, whatever order the rows come in. An Area outside the
/// layout, as a floating window is, takes no place and makes no other alike.
#[test]
fn rows_alike_say_their_third_and_those_alike_there_their_reading_order() {
    // Four rows a quarter high: a top row (1); a row of a fifth (2) and four fifths (3); a row of
    // four fifths (4) and a fifth (5); and a bottom row (6). 3 and 4 both center in the middle
    // third, 3 higher up but further right.
    let tree = split(
        false,
        0.25,
        area(1),
        split(
            false,
            1.0 / 3.0,
            split(true, 0.2, area(2), area(3)),
            split(false, 0.5, split(true, 0.8, area(4), area(5)), area(6)),
        ),
    );
    let ids: Vec<_> = (1..=7).map(context_id).collect();
    let names = ["cmd", "vim", "cmd", "cmd", "vim", "log", "log"];
    let named: Vec<_> = ids.iter().zip(names).rev().collect();
    let mut places = tree.places_alike(&named);
    places.reverse();
    assert_eq!(
        places,
        [
            place(AreaCell::Top, None),
            place(AreaCell::Left, None),
            place(AreaCell::Middle, Some(1)),
            place(AreaCell::Middle, Some(2)),
            place(AreaCell::Right, None),
            None,
            None,
        ]
    );
}
