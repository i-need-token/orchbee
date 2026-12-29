//! What the rows of the accounts and of the lists have in common: the marks before a name, what
//! tells it from others behind it, and the line that shows all of them.

use super::canvas::{Canvas, state};
use super::names::clean;
use crate::tui_hit_map::UsagePart;
use crate::tui_render::controls::{
    ControlSurface, PointerPresentation, RowContentBand, RowFocusCue, RowTracks,
    paint_row_interaction,
};
use crate::tui_render::page_parts::{Cells, Column, GAP, MARGIN, cells};
use crate::tui_theme::Role;
use crate::usage_page::Stop;
use crate::usage_page::layout::{Block, Section};
use ratatui::{layout::Rect, style::Modifier};

/// The cursor's marker, that of what the page is narrowed to, and a blank.
pub(super) const MARKS: u16 = 3;
/// What stands after a name is left out where it has less room than this.
const DETAIL: u16 = 6;

/// Shortens a text to so many cells, and marks where it was cut.
pub(super) type Cut = fn(&str, usize, &str) -> String;

/// Something that takes a press and stands in one row.
pub(super) struct Pressable<'a> {
    pub(super) rect: Rect,
    /// The first cell of its two marks.
    pub(super) marks: u16,
    /// What it is found by.
    pub(super) primary: (Rect, Role),
    pub(super) bands: &'a [RowContentBand],
    pub(super) cursor: bool,
    /// Whether the page is narrowed to it.
    pub(super) chosen: bool,
}

impl Pressable<'_> {
    /// Shows what the pointer and the keys do over it, and takes its presses for `part`.
    pub(super) fn answer(&self, canvas: &mut Canvas<'_, '_>, part: UsagePart) {
        let theme = canvas.theme;
        let pointer = canvas.pointer(self.rect, part.clone());
        if self.cursor || self.chosen || pointer != PointerPresentation::Rest {
            let (primary, role) = self.primary;
            let mark = |at: u16| Rect::new(self.marks + at, self.rect.y, 1, 1);
            paint_row_interaction(
                canvas.frame,
                self.rect,
                RowTracks::new(RowFocusCue::EnclosingFrame, primary)
                    .with_primary_role(role)
                    .with_provisional(mark(0))
                    .with_checked(mark(1), theme.glyphs.checked_marker)
                    .with_plain_current(),
                self.bands,
                ControlSurface::Canvas,
                state(pointer, self.cursor, self.chosen, self.chosen),
                theme,
            );
        }
        canvas.press(self.rect, part);
    }
}

/// Writes the heading of a part of the page.
pub(super) fn heading(canvas: &mut Canvas<'_, '_>, block: &Block, text: &str) {
    let bold = canvas.theme.style(Role::TextPrimary);
    canvas.write(
        (block.x + MARGIN, block.top),
        block.x + block.width,
        text,
        bold.add_modifier(Modifier::BOLD),
    );
}

/// The line `row` after the rows of `section`, which shows all `count` of them, or the first ones
/// again where it is `open`.
pub(super) fn fold(
    canvas: &mut Canvas<'_, '_>,
    block: &Block,
    row: u16,
    section: Section,
    (count, open, cursor): (usize, bool, Option<&Stop>),
) {
    let rect = canvas.seen((block.x, row), (block.width, 1));
    if rect.is_empty() {
        return;
    }
    let locale = canvas.shows.locale;
    let label = if open {
        locale.usage_show_fewer().to_owned()
    } else {
        locale.usage_show_all(count)
    };
    let mut written = Cells::new(canvas.frame, rect, block.width, None, canvas.theme);
    let place = Column::between(MARGIN + MARKS, block.width);
    written.write(place, &label, Role::TextSecondary);
    let Some(primary) = written.primary else {
        return;
    };
    let row = Pressable {
        rect,
        marks: rect.x + MARGIN,
        primary,
        bands: &[],
        cursor: canvas.shows.place.focused && cursor == Some(&Stop::Fold(section)),
        chosen: false,
    };
    row.answer(canvas, UsagePart::Fold(section));
}

/// Writes `name` into `place` and after it `detail`, where it belongs or what tells it from another
/// of its name, as far as the name leaves room for it.
pub(super) fn write_name(
    line: &mut Cells<'_, '_>,
    place: Column,
    name: &str,
    (detail, cut): (Option<&str>, Cut),
    role: Role,
) {
    let detail = detail.map(clean).unwrap_or_default();
    let after = line.write(place, name, role) + GAP;
    let rest = Column::between(after, place.right());
    if rest.width >= DETAIL.min(cells(&detail)) {
        let ellipsis = line.theme.glyphs.ellipsis;
        let detail = cut(&detail, usize::from(rest.width), ellipsis);
        line.write(rest, &detail, Role::TextSecondary);
    }
}
