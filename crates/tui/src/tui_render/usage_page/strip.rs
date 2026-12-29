//! What a person looks at, in rows that stay while the page scrolls: the usual times, the days that
//! are shown with the way to those before, and what the page is narrowed to, each of which a press
//! takes back.

use super::canvas::{Canvas, state};
use super::names::clean;
use crate::localization::{Locale, UsageNaming};
use crate::terminal_text::truncate_display;
use crate::tui_hit_map::UsagePart;
use crate::tui_render::controls::{
    ControlSurface, RowContentBand, RowFocusCue, RowTracks, paint_row_interaction,
};
use crate::tui_render::page_parts::cells;
use crate::tui_theme::Role;
use crate::usage_page::Page;
use crate::usage_page::count::{Counted, Dimension, Preset, Time};
use ratatui::layout::Rect;

/// The shortest page whose strip has more rows than one.
const ROWS_FROM: u16 = 12;
/// A page with fewer columns has no room for the days beside the times.
const APART_BELOW: u16 = 60;
/// From so many columns on the times have their whole names.
const NAMED_FROM: u16 = 110;
/// The most cells of what the page is narrowed to, and the fewest that still name it.
const NAME: (u16, u16) = (24, 8);
/// Takes something back, as it closes a Tab.
const CLOSE: &str = "[x]";

const GROUPS: [[Preset; 6]; 2] = [Preset::LAST, Preset::CALENDAR];

/// One of several choices side by side: its name, whether it is current, and what a press does.
type Choice = (&'static str, bool, UsagePart);

const fn naming(area: Rect) -> UsageNaming {
    if area.width >= NAMED_FROM {
        UsageNaming::Full
    } else {
        UsageNaming::Short
    }
}

fn choices(locale: Locale, area: Rect, group: [Preset; 6], shown: Option<Preset>) -> [Choice; 6] {
    group.map(|preset| {
        let name = locale.usage_preset(preset, naming(area));
        (name, shown == Some(preset), UsagePart::Preset(preset))
    })
}

/// The groups of times that have a row of their own where the days stand apart from them. One that
/// has no room for all of its times has none.
fn groups_apart(locale: Locale, area: Rect) -> impl Iterator<Item = [Preset; 6]> {
    let groups = GROUPS.into_iter();
    groups.filter(move |group| breadth(&choices(locale, area, *group, None)) <= area.width)
}

/// The rows it takes of `area`.
pub(super) fn rows(locale: Locale, area: Rect) -> u16 {
    if area.height < ROWS_FROM {
        1
    } else if area.width < APART_BELOW {
        groups_apart(locale, area).map(|_| 1).sum::<u16>() + 1
    } else {
        2
    }
}

pub(super) fn paint(canvas: &mut Canvas<'_, '_>, page: Option<&Page>) {
    let time = page.map_or_else(Time::default, |page| page.choice().place.time.clone());
    let shown = match time {
        Time::Preset { preset, .. } => Some(preset),
        Time::Cycle { .. } | Time::Picked { .. } => None,
    };
    let locale = canvas.shows.locale;
    let area = canvas.area;
    let counted = page.and_then(Page::counted);
    let mut strip = Strip {
        canvas,
        x: 0,
        row: 0,
    };
    let current = shown.map(|preset| choices(locale, area, [preset; 6], shown)[0].clone());
    if area.width < APART_BELOW {
        let mut current = current;
        for group in groups_apart(locale, area).take(usize::from(area.height.saturating_sub(1))) {
            strip.switch(&choices(locale, area, group, shown));
            strip.next_row();
            // Its own group says it already.
            current = current.filter(|_| !group.iter().any(|preset| shown == Some(*preset)));
        }
        strip.switch(current.as_slice());
        strip.days(counted, &time);
    } else {
        if naming(area) == UsageNaming::Full {
            strip.label(locale.usage_last());
        }
        strip.switch(&choices(locale, area, Preset::LAST, shown));
        strip.days(counted, &time);
        strip.next_row();
        strip.switch(&choices(locale, area, Preset::CALENDAR, shown));
    }
    if let Some((page, counted)) = page.zip(counted) {
        strip.narrowed(page, counted);
    }
}

/// The controls of the strip, one after the other.
struct Strip<'a, 'b, 'f> {
    canvas: &'a mut Canvas<'b, 'f>,
    /// Where the last one ended.
    x: u16,
    row: u16,
}

impl Strip<'_, '_, '_> {
    /// Goes on in the next row, where there is one.
    fn next_row(&mut self) {
        if self.row + 1 < self.canvas.area.height {
            (self.x, self.row) = (0, self.row + 1);
        }
    }

    /// The cells of a control of `width`, `gap` blanks after the last one; nothing where the row has
    /// no room for it with `kept` cells for others.
    fn place(&mut self, gap: u16, width: u16, kept: u16) -> Option<Rect> {
        let x = if self.x == 0 { 0 } else { self.x + gap };
        if x + width + kept > self.canvas.area.width {
            return None;
        }
        self.x = x + width;
        Some(self.canvas.seen((x, self.row), (width, 1)))
    }

    /// Choices side by side, one of which may be current. A row without room for all has none, but
    /// for the first row of the shortest pages, where the current one stands alone.
    fn switch(&mut self, choices: &[Choice]) {
        let all = self.place(0, breadth(choices), 0);
        let mut x = all.map_or(0, |rect| rect.x);
        for (name, current, part) in choices {
            let width = cells(name) + 2;
            let one = match all {
                Some(rect) => Some(Rect::new(x, rect.y, width, 1)),
                None if *current => self.place(0, width, 0),
                None => None,
            };
            if let Some(rect) = one {
                self.canvas.choice(rect, name, *current, part.clone());
            }
            x += width;
        }
    }

    /// Says what the choices after it are.
    fn label(&mut self, text: &str) {
        if let Some(rect) = self
            .place(0, cells(text) + 2, 0)
            .filter(|rect| !rect.is_empty())
        {
            let style = self.canvas.theme.style(Role::TextMuted);
            let buffer = self.canvas.frame.buffer_mut();
            buffer.set_string(rect.x + 1, rect.y, text, style);
        }
    }

    fn control(&mut self, gap: u16, label: &str, part: UsagePart) {
        if let Some(rect) = self.place(gap, cells(label) + 2, 0) {
            self.canvas.choice(rect, label, false, part);
        }
    }

    /// From when to when the time shown goes, between the ways to the one before and after it, and
    /// the way back from days that a person picked.
    fn days(&mut self, counted: Option<&Counted>, time: &Time) {
        let Some(counted) = counted else {
            return;
        };
        let theme = self.canvas.theme;
        let locale = self.canvas.shows.locale;
        let now = counted.question.minute;
        let days = match counted.time {
            Time::Cycle { .. } => locale.usage_cycle(counted.span, now),
            Time::Preset { .. } | Time::Picked { .. } => locale.usage_span(counted.span, now),
        };
        let (earlier, later) = (counted.goes_on(false), counted.goes_on(true));
        let steps = earlier || later;
        let picked = matches!(time, Time::Picked { .. });
        let width = cells(&days) + if steps { 6 } else { 2 } + if picked { 5 } else { 0 };
        let Some(rect) = self.place(2, width, 0).filter(|rect| !rect.is_empty()) else {
            return;
        };
        let mut x = rect.x;
        let glyphs = [(theme.glyphs.previous, earlier), (theme.glyphs.next, later)];
        let step = |canvas: &mut Canvas<'_, '_>, x: u16, later: bool| {
            let (glyph, goes_on) = glyphs[usize::from(later)];
            let cell = Rect::new(x, rect.y, 3, 1);
            if goes_on {
                canvas.choice(cell, glyph, false, UsagePart::Step { later });
            } else {
                let style = theme.style(Role::TextDisabled);
                let buffer = canvas.frame.buffer_mut();
                buffer.set_string(cell.x + 1, cell.y, glyph, style);
            }
            x + 3
        };
        x = if steps {
            step(self.canvas, x, false)
        } else {
            x + 1
        };
        let style = theme.style(Role::TextPrimary);
        let buffer = self.canvas.frame.buffer_mut();
        buffer.set_string(x, rect.y, &days, style);
        x += cells(&days);
        if steps {
            x = step(self.canvas, x, true);
        }
        if picked {
            let cell = Rect::new(x, rect.y, cells(CLOSE) + 2, 1);
            self.canvas.choice(cell, CLOSE, false, UsagePart::Leave);
        }
    }

    /// The account that is shown alone and what the page is narrowed to, in the order it was, so that
    /// `Esc` takes back the last of the row. The way back from all of it always has its place beside
    /// more than one, and stands for them where none has room.
    fn narrowed(&mut self, page: &Page, counted: &Counted) {
        let locale = self.canvas.shows.locale;
        let mut gap = 2;
        if let Some(account) = counted.account {
            let account = &counted.accounts[account];
            let name = self.canvas.shows.account(counted, account);
            self.chip(gap, 0, &name, UsagePart::Leave);
            gap = 1;
        }
        let chosen = page.choice().place.filters.chosen();
        let clear = locale.usage_clear();
        let kept = match chosen.len() {
            0 | 1 => 0,
            2 => cells(clear) + 3,
            _ => cells(clear) + cells(&locale.usage_more(1)) + 6,
        };
        let mut shown = 0;
        for (dimension, key) in chosen {
            let name = self.name(counted, *dimension, key);
            let part = UsagePart::Chip(*dimension, key.clone());
            if !self.chip(gap, kept, &name, part) {
                break;
            }
            shown += 1;
            gap = 1;
        }
        if shown == 0 && !chosen.is_empty() {
            self.chip(
                gap,
                0,
                &locale.usage_filters(chosen.len()),
                UsagePart::ShowAll,
            );
        } else if chosen.len() > 1 {
            if shown < chosen.len() {
                self.label_after(&locale.usage_more(chosen.len() - shown));
            }
            self.control(1, clear, UsagePart::ShowAll);
        }
    }

    /// Says how many more there are.
    fn label_after(&mut self, text: &str) {
        if let Some(rect) = self
            .place(1, cells(text) + 2, 0)
            .filter(|rect| !rect.is_empty())
        {
            let style = self.canvas.theme.style(Role::TextSecondary);
            let buffer = self.canvas.frame.buffer_mut();
            buffer.set_string(rect.x + 1, rect.y, text, style);
        }
    }

    fn name(&self, counted: &Counted, dimension: Dimension, key: &str) -> String {
        let place = counted.table.place(dimension, key);
        place.map_or_else(
            || clean(key),
            |place| {
                let member = &counted.table.members[dimension][place];
                self.canvas.shows.member(dimension, member)
            },
        )
    }

    /// One thing the page is narrowed to; a press anywhere on it takes it back. Whether it has room
    /// beside `kept` cells for others.
    fn chip(&mut self, gap: u16, kept: u16, name: &str, part: UsagePart) -> bool {
        let theme = self.canvas.theme;
        let around = cells(CLOSE) + 3;
        let left = self
            .canvas
            .area
            .width
            .saturating_sub(self.x + gap + around + kept);
        if left < cells(name).min(NAME.1) {
            return false;
        }
        let name = truncate_display(name, usize::from(left.min(NAME.0)), theme.glyphs.ellipsis);
        let Some(rect) = self.place(gap, cells(&name) + around, kept) else {
            return false;
        };
        if rect.is_empty() {
            return true;
        }
        let pointer = self.canvas.pointer(rect, part.clone());
        let label = Rect::new(rect.x + 1, rect.y, cells(&name), 1);
        let close = Rect::new(label.right() + 1, rect.y, cells(CLOSE), 1);
        let buffer = self.canvas.frame.buffer_mut();
        buffer.set_string(label.x, label.y, &name, theme.style(Role::TextPrimary));
        buffer.set_string(close.x, close.y, CLOSE, theme.style(Role::TextSecondary));
        paint_row_interaction(
            self.canvas.frame,
            rect,
            RowTracks::new(RowFocusCue::EnclosingFrame, label).with_plain_current(),
            &[RowContentBand::semantic(close, Role::TextSecondary)],
            ControlSurface::Canvas,
            state(pointer, false, true, false),
            theme,
        );
        self.canvas.press(rect, part);
        true
    }
}

/// The cells of `choices` side by side.
fn breadth(choices: &[Choice]) -> u16 {
    choices.iter().map(|(name, ..)| cells(name) + 2).sum()
}
