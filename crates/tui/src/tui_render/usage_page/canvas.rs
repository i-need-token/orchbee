//! What a page is painted on: rows that count from its first one and columns from its left edge, of
//! which the Panel shows as many as are scrolled into sight. What is out of sight costs nothing.

use super::Shows;
use crate::terminal_text::truncate_display;
use crate::tui_hit_map::{HitMapBuilder, UsagePart};
use crate::tui_render::controls::{
    Availability, CheckedState, CurrentState, FocusState, InteractionState, NavigationState,
    OperationState, PointerPresentation,
};
use crate::tui_render::page_parts::{cells, choice, pointer, record_press};
use crate::tui_theme::{Role, Theme};
use ratatui::{
    Frame,
    layout::Rect,
    style::Style,
    text::{Line, Span},
};

pub(super) struct Canvas<'a, 'f> {
    pub(super) frame: &'a mut Frame<'f>,
    pub(super) hits: &'a mut HitMapBuilder,
    pub(super) shows: &'a Shows<'a>,
    pub(super) theme: &'a Theme,
    /// Where the rows are seen.
    pub(super) area: Rect,
    /// The first of them that is.
    pub(super) offset: u16,
}

impl<'a, 'f> Canvas<'a, 'f> {
    pub(super) const fn new(
        frame: &'a mut Frame<'f>,
        hits: &'a mut HitMapBuilder,
        shows: &'a Shows<'a>,
        theme: &'a Theme,
        area: Rect,
        offset: u16,
    ) -> Self {
        Self {
            frame,
            hits,
            shows,
            theme,
            area,
            offset,
        }
    }

    /// The cells of the screen that show `size`, columns and rows, from `at` on; none of what is
    /// out of sight.
    pub(super) fn seen(&self, at: (u16, u16), size: (u16, u16)) -> Rect {
        let bottom = self.offset.saturating_add(self.area.height);
        let from = at.1.max(self.offset);
        let to = at.1.saturating_add(size.1).min(bottom);
        let width = size.0.min(self.area.width.saturating_sub(at.0));
        if from >= to || width == 0 {
            return Rect::ZERO;
        }
        Rect::new(
            self.area.x + at.0,
            self.area.y + (from - self.offset),
            width,
            to - from,
        )
    }

    /// Writes `text` from `at` on, cut before the column `end`, and returns the column after it.
    pub(super) fn write(&mut self, at: (u16, u16), end: u16, text: &str, style: Style) -> u16 {
        let room = usize::from(end.saturating_sub(at.0));
        let text = truncate_display(text, room, self.theme.glyphs.ellipsis);
        let width = cells(&text);
        let rect = self.seen(at, (width, 1));
        if !rect.is_empty() {
            self.frame.buffer_mut().set_stringn(
                rect.x,
                rect.y,
                &text,
                usize::from(rect.width),
                style,
            );
        }
        at.0 + width
    }

    /// Writes `text` in the ink of `role`, as [`Self::write`] does.
    pub(super) fn say(&mut self, at: (u16, u16), end: u16, text: &str, role: Role) -> u16 {
        self.write(at, end, text, self.theme.style(role))
    }

    /// Paints `line` from `at` on.
    pub(super) fn line(&mut self, at: (u16, u16), line: &Line<'_>) {
        let width = u16::try_from(line.width()).unwrap_or(u16::MAX);
        let rect = self.seen(at, (width, 1));
        if !rect.is_empty() {
            self.frame
                .buffer_mut()
                .set_line(rect.x, rect.y, line, rect.width);
        }
    }

    /// What the pointer does over `rect`, which takes a press for `part`.
    pub(super) fn pointer(&self, rect: Rect, part: UsagePart) -> PointerPresentation {
        pointer(self.hits, rect, &self.shows.target(part))
    }

    /// Takes presses on `rect` for `part`.
    pub(super) fn press(&mut self, rect: Rect, part: UsagePart) {
        record_press(self.hits, rect, self.shows.target(part));
    }

    /// One of several choices side by side in `rect`, or a control that stands alone like one.
    pub(super) fn choice(&mut self, rect: Rect, name: &str, current: bool, part: UsagePart) {
        if !rect.is_empty() {
            let target = self.shows.target(part);
            choice(
                self.frame,
                rect,
                (name, current),
                target,
                self.theme,
                self.hits,
            );
        }
    }
}

/// How something that takes a press looks: under the cursor of the keys, as what the page is narrowed
/// to, and with a mark that says so.
pub(super) const fn state(
    pointer: PointerPresentation,
    cursor: bool,
    current: bool,
    checked: bool,
) -> InteractionState {
    InteractionState::new(
        FocusState::Unfocused,
        pointer,
        if cursor {
            NavigationState::Provisional
        } else {
            NavigationState::None
        },
        if current {
            CurrentState::Current
        } else {
            CurrentState::NotCurrent
        },
        if checked {
            CheckedState::Checked
        } else {
            CheckedState::Unchecked
        },
        Availability::Enabled,
        OperationState::Idle,
    )
}

/// The cells of the thin bar in a row of `width`: a part of what the name and the numbers leave.
pub(super) fn meter_cells(width: u16) -> u16 {
    (width.saturating_sub(25) / 3).clamp(6, 24)
}

/// A thin bar whose ink fills `share` of `width` cells, and the smallest share at least a bit of
/// one. With `track` the rest of them says how much there is to fill.
pub(super) fn meter(
    theme: &Theme,
    width: u16,
    share: f64,
    ink: Style,
    track: bool,
) -> Line<'static> {
    let glyphs = &theme.glyphs;
    let steps = if glyphs.meter_half.is_some() { 2 } else { 1 };
    let filled = if share > 0.0 {
        let filled = share.min(1.0) * f64::from(width * steps);
        (filled.round() as u16).max(1)
    } else {
        0
    };
    let mut bar = glyphs.meter.repeat(usize::from(filled / steps));
    if filled % steps > 0 {
        bar.push_str(glyphs.meter_half.unwrap_or_default());
    }
    let mut spans = vec![Span::styled(bar, ink)];
    if track {
        let rest = usize::from(width.saturating_sub(filled.div_ceil(steps)));
        spans.push(Span::styled(
            glyphs.meter_track.repeat(rest),
            theme.style(Role::FrameGuide),
        ));
    }
    Line::from(spans)
}
