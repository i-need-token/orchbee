//! Copy that tells apart the Areas of a layout that one menu or list would name alike: where each
//! sits, which a merge row says in its own words and a Move to… row after the Area's name. The
//! words follow the GUI's.

use super::Locale;
use crate::terminal_text::sanitize_terminal_text;
use std::borrow::Cow;
use std::num::NonZeroUsize;

/// The third of a layout, across and down, that an Area of Tabs' center falls in.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum AreaCell {
    TopLeft,
    Top,
    TopRight,
    Left,
    Middle,
    Right,
    BottomLeft,
    Bottom,
    BottomRight,
}

/// Where a menu or list says an Area of the layout sits, to tell it from the others it names alike.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct AreaPlace {
    pub(crate) cell: AreaCell,
    /// Its place among those still alike in its cell, in reading order: top to bottom, then left
    /// to right. `None` where the cell alone tells it apart.
    pub(crate) order: Option<NonZeroUsize>,
}

impl Locale {
    /// The merge row into the Area of the layout that shows a Tab named `name` and sits at `place`,
    /// for a menu where another row names an Area alike.
    pub(crate) fn merge_row_placed(
        self,
        name: &str,
        AreaPlace { cell, order }: AreaPlace,
    ) -> String {
        let name = sanitize_terminal_text(name);
        let cell = self.area_cell(cell);
        match (self, order) {
            (Self::EnUs, None) => format!("Merge into Area “{name}” {cell}"),
            (Self::EnUs, Some(order)) => {
                format!("Merge into the {} Area “{name}” {cell}", ordinal(order))
            }
            (Self::ZhCn, None) => format!("并入{cell}的“{name}”区域"),
            (Self::ZhCn, Some(order)) => format!("并入{cell}第 {order} 个“{name}”区域"),
        }
    }

    /// What ends a Move to… row of the Area of the layout at `place`, after the Area's name, for a
    /// list where another row names an Area alike.
    pub(crate) fn area_place_note(self, AreaPlace { cell, order }: AreaPlace) -> Cow<'static, str> {
        match (self, order) {
            (Self::EnUs, None) => match cell {
                AreaCell::TopLeft => "At the top left",
                AreaCell::Top => "At the top",
                AreaCell::TopRight => "At the top right",
                AreaCell::Left => "On the left",
                AreaCell::Middle => "In the middle",
                AreaCell::Right => "On the right",
                AreaCell::BottomLeft => "At the bottom left",
                AreaCell::Bottom => "At the bottom",
                AreaCell::BottomRight => "At the bottom right",
            }
            .into(),
            (Self::EnUs, Some(order)) => {
                format!("{} {}", ordinal(order), self.area_cell(cell)).into()
            }
            (Self::ZhCn, None) => self.area_cell(cell).into(),
            (Self::ZhCn, Some(order)) => format!("{}第 {order} 个", self.area_cell(cell)).into(),
        }
    }

    /// Where `cell` lies, as the words that follow what sits there.
    const fn area_cell(self, cell: AreaCell) -> &'static str {
        match (self, cell) {
            (Self::EnUs, AreaCell::TopLeft) => "at the top left",
            (Self::EnUs, AreaCell::Top) => "at the top",
            (Self::EnUs, AreaCell::TopRight) => "at the top right",
            (Self::EnUs, AreaCell::Left) => "on the left",
            (Self::EnUs, AreaCell::Middle) => "in the middle",
            (Self::EnUs, AreaCell::Right) => "on the right",
            (Self::EnUs, AreaCell::BottomLeft) => "at the bottom left",
            (Self::EnUs, AreaCell::Bottom) => "at the bottom",
            (Self::EnUs, AreaCell::BottomRight) => "at the bottom right",
            (Self::ZhCn, AreaCell::TopLeft) => "左上角",
            (Self::ZhCn, AreaCell::Top) => "上边",
            (Self::ZhCn, AreaCell::TopRight) => "右上角",
            (Self::ZhCn, AreaCell::Left) => "左边",
            (Self::ZhCn, AreaCell::Middle) => "中间",
            (Self::ZhCn, AreaCell::Right) => "右边",
            (Self::ZhCn, AreaCell::BottomLeft) => "左下角",
            (Self::ZhCn, AreaCell::Bottom) => "下边",
            (Self::ZhCn, AreaCell::BottomRight) => "右下角",
        }
    }
}

/// `order` as an English ordinal: 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st.
fn ordinal(order: NonZeroUsize) -> String {
    let order = order.get();
    let suffix = match (order % 10, order % 100) {
        (1, tens) if tens != 11 => "st",
        (2, tens) if tens != 12 => "nd",
        (3, tens) if tens != 13 => "rd",
        _ => "th",
    };
    format!("{order}{suffix}")
}
