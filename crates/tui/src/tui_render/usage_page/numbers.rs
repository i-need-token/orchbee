//! The five numbers that people look for. The chosen one is what the curve and the lists below show;
//! a thick line under it says which.

use super::Shows;
use super::canvas::{Canvas, state};
use crate::localization::UsageChange;
use crate::tui_hit_map::UsagePart;
use crate::tui_render::controls::{
    ControlSurface, PointerPresentation, RowContentBand, RowFocusCue, RowTracks,
    paint_row_interaction,
};
use crate::tui_render::page_parts::{MARGIN, cells};
use crate::tui_theme::{Role, Theme};
use crate::usage_page::count::{Metric, Span, Sums};
use ratatui::{layout::Rect, style::Modifier};

/// From so many columns on each has room for its change beside the amount.
const ROOMY: u16 = 74;
/// The blanks between two of them: so many at least, and at most where they are not as wide as each
/// other.
const APART: (u16, u16) = (2, 4);
/// One in a line of its own takes so many columns at least, and at most: further from its name an
/// amount is hard to find.
const LINE: (u16, u16) = (25, 48);
/// The cells of a change in such a line, and the fewest columns of one that has it.
const CHANGE: u16 = 10;
const CHANGE_FROM: u16 = 40;
/// Stands for the rate of nothing.
const NO_AMOUNT: &str = "–";

/// How the five stand.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Form {
    /// Side by side in so many rows, each with its change beside the amount, where that is not
    /// `below` it.
    Beside { rows: u16, below: Option<Below> },
    /// Each in a line, two of which have room beside each other or not.
    Lines { two: bool },
}

/// What stands below the amount.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Below {
    Change,
    /// What helps to judge it.
    About,
}

/// What the numbers are of.
#[derive(Clone, Copy)]
pub(super) struct Of<'a> {
    pub(super) sums: &'a Sums,
    /// What the time before came to, where there is one to compare with.
    pub(super) before: Option<&'a Sums>,
    /// The time they are of, where something helps to judge them: a few points of the curve say
    /// enough with their numbers, and before all records are read an average says nothing.
    pub(super) judged: Option<Span>,
}

/// One of them in words.
struct Said {
    metric: Metric,
    name: &'static str,
    amount: String,
    change: Option<UsageChange>,
    about: Option<String>,
}

fn said(shows: &Shows<'_>, metric: Metric, of: Of<'_>) -> Said {
    let locale = shows.locale;
    let amount = of.sums.of(metric);
    let judged = of.judged.filter(|_| of.sums.requests > 0.0);
    Said {
        metric,
        name: locale.usage_metric(metric),
        amount: amount.map_or_else(
            || NO_AMOUNT.to_owned(),
            |amount| {
                let mut said = locale.usage_amount(metric, amount, amount);
                if of.sums.at_least(metric) {
                    said.push('+');
                }
                said
            },
        ),
        change: of.before.and_then(|before| {
            let before = before.of(metric)?;
            locale.usage_change(metric, amount?, before)
        }),
        about: judged.map(|span| match metric {
            Metric::CacheRate => locale.usage_cached(&locale.usage_tokens(of.sums.cached)),
            Metric::Conversations => {
                let each = of.sums.tokens / f64::from(of.sums.conversations);
                locale.usage_each(&locale.usage_tokens(each))
            }
            Metric::Tokens | Metric::Requests | Metric::Cost => {
                locale.usage_average(metric, amount.unwrap_or_default(), span)
            }
        }),
    }
}

impl Said {
    fn change(&self, theme: &Theme) -> Option<String> {
        let UsageChange { rises, by } = self.change.as_ref()?;
        let arrow = if *rises {
            theme.glyphs.ascending
        } else {
            theme.glyphs.descending
        };
        Some(format!("{arrow} {by}"))
    }

    /// The columns it takes with `below` under its amount.
    fn width(&self, theme: &Theme, below: Option<Below>) -> u16 {
        let change = self.change(theme).map_or(0, |change| cells(&change));
        let amount = cells(&self.amount);
        let wider = match below {
            Some(Below::Change) => amount.max(change),
            _ if change > 0 => amount + 1 + change,
            _ => amount,
        };
        let about = self
            .about
            .as_deref()
            .filter(|_| below == Some(Below::About));
        cells(self.name).max(wider).max(about.map_or(0, cells))
    }
}

pub(super) struct Numbers {
    form: Form,
    /// The first column of each and the one after its last.
    columns: [(u16, u16); 5],
    /// The column after the last of all.
    end: u16,
}

impl Numbers {
    /// Those `of` everything shown, on `width` columns; `tall` where there is room for one more line.
    /// Their rows depend on the size alone, so that the curve stays where it is in every time.
    pub(super) fn of(shows: &Shows<'_>, theme: &Theme, of: Of<'_>, width: u16, tall: bool) -> Self {
        let end = width.saturating_sub(MARGIN);
        let room = end.saturating_sub(MARGIN);
        let said = Metric::ALL.map(|metric| said(shows, metric, of));
        let fits = |widths: &[u16; 5]| widths.iter().sum::<u16>() + 4 * APART.0 <= room;
        let names = said.each_ref().map(|said| cells(said.name));
        if !fits(&names) {
            let two = room >= 2 * LINE.0 + APART.1;
            return Self::lines(room, two);
        }
        let widths = |below| said.each_ref().map(|said| said.width(theme, below));
        let rows = if room >= ROOMY && !tall { 3 } else { 4 };
        let below = if room < ROOMY && said.iter().any(|said| said.change.is_some()) {
            Some(Below::Change)
        } else {
            // It helps to judge all of them or stands under none.
            let about = (rows == 4).then_some(Below::About);
            about.filter(|about| fits(&widths(Some(*about))))
        };
        // What has no room is left out where it is written.
        let widths = Some(widths(below)).filter(fits).unwrap_or(names);
        let widest = widths.iter().max().copied().unwrap_or_default();
        let mut from = MARGIN;
        let columns = if widest + APART.0 <= room / 5 {
            widths.map(|_| {
                let start = from;
                from += room / 5;
                (start, from)
            })
        } else {
            let left = room.saturating_sub(widths.iter().sum());
            let apart = (left / 4).clamp(APART.0, APART.1);
            widths.map(|width| {
                let start = from;
                from = start + width + apart;
                (start, from.min(end + 1))
            })
        };
        Self {
            form: Form::Beside { rows, below },
            columns,
            end,
        }
    }

    /// Each in a line within `room` columns, or `two` of them.
    fn lines(room: u16, two: bool) -> Self {
        let across = if two { 2 } else { 1 };
        let each = ((room + APART.1) / across - APART.1).min(LINE.1);
        let columns = [0, 1, 2, 3, 4].map(|place| {
            let start = MARGIN + place % across * (each + APART.1);
            (start, start + each)
        });
        Self {
            form: Form::Lines { two },
            columns,
            end: MARGIN + room,
        }
    }

    pub(super) const fn rows(&self) -> u16 {
        match self.form {
            Form::Beside { rows, .. } => rows,
            Form::Lines { two: true } => 3,
            Form::Lines { two: false } => 5,
        }
    }

    /// Whether there is room for how they changed.
    pub(super) fn shows_changes(&self) -> bool {
        let (from, to) = self.columns[0];
        matches!(self.form, Form::Beside { .. }) || to - from >= CHANGE_FROM
    }

    /// Writes the numbers `of` what a person looks at, with the `chosen` one marked.
    pub(super) fn paint(&self, canvas: &mut Canvas<'_, '_>, of: Of<'_>, chosen: Metric) {
        for (metric, column) in Metric::ALL.into_iter().zip(self.columns) {
            let said = said(canvas.shows, metric, of);
            match self.form {
                Form::Lines { two } => {
                    let row = metric as u16 / if two { 2 } else { 1 };
                    line(canvas, &said, (column, row), metric == chosen);
                }
                Form::Beside { below, .. } => {
                    self.tile(canvas, (&said, below), column, metric == chosen);
                }
            }
        }
        if matches!(self.form, Form::Beside { .. }) {
            self.rule(canvas, chosen);
        }
    }

    /// One across all of them, thick under the `chosen` one.
    fn rule(&self, canvas: &mut Canvas<'_, '_>, chosen: Metric) {
        let glyphs = canvas.theme.glyphs;
        let row = self.rows() - 1;
        let across = usize::from(self.end.saturating_sub(MARGIN));
        let track = glyphs.meter_track.repeat(across);
        canvas.say((MARGIN, row), self.end, &track, Role::FrameGuide);
        let (from, to) = self.columns[chosen as usize];
        // It ends with what stands above it, short of the next one.
        let to = (to - 1).max(from + 1);
        let mark = glyphs.meter.repeat(usize::from(to - from));
        canvas.say((from, row), self.end, &mark, Role::TextPrimary);
    }

    fn tile(
        &self,
        canvas: &mut Canvas<'_, '_>,
        (said, below): (&Said, Option<Below>),
        (from, to): (u16, u16),
        chosen: bool,
    ) {
        let theme = canvas.theme;
        let part = UsagePart::Metric(said.metric);
        let height = self.rows() - 1;
        let start = from - MARGIN;
        let area = canvas.seen((start, 0), (to - start, height));
        let pointer = if chosen || area.is_empty() {
            PointerPresentation::Rest
        } else {
            canvas.pointer(area, part.clone())
        };
        let named = if chosen || pointer != PointerPresentation::Rest {
            Role::TextPrimary
        } else {
            Role::TextSecondary
        };
        let end = to - 1;
        let fits = |x: u16, text: &String| x + cells(text) <= end;
        let mut amount = vec![(from, said.amount.clone(), Role::TextPrimary, true)];
        let mut under = Vec::new();
        if let Some(change) = said.change(theme) {
            let beside = from + cells(&said.amount) + 1;
            if below == Some(Below::Change) {
                under.push((from, change, Role::TextSecondary, false));
            } else if fits(beside, &change) {
                amount.push((beside, change, Role::TextSecondary, false));
            }
        }
        let about = said.about.as_ref().filter(|about| fits(from, about));
        if let Some(about) = about.filter(|_| below == Some(Below::About)) {
            under.push((from, about.clone(), Role::TextSecondary, false));
        }
        let rows = [
            vec![(from, said.name.to_owned(), named, false)],
            amount,
            under,
        ];
        for (row, parts) in (0..height).zip(rows) {
            let rect = canvas.seen((start, row), (to - start, 1));
            if rect.is_empty() {
                continue;
            }
            let mut written = Vec::new();
            for (x, text, role, bold) in parts {
                let style = theme.style(role);
                let style = if bold {
                    style.add_modifier(Modifier::BOLD)
                } else {
                    style
                };
                let after = canvas.write((x, row), end.max(x + 1), &text, style);
                written.push((
                    Rect::new(rect.x + (x - start), rect.y, after - x, 1),
                    role,
                    bold,
                ));
            }
            if pointer != PointerPresentation::Rest {
                let nothing = (
                    Rect::new(rect.x + MARGIN, rect.y, 1, 1),
                    Role::TextPrimary,
                    false,
                );
                let (primary, role, bold) = *written.first().unwrap_or(&nothing);
                let bands: Vec<RowContentBand> = written
                    .iter()
                    .skip(1)
                    .map(|(rect, role, _)| RowContentBand::semantic(*rect, *role))
                    .collect();
                paint_row_interaction(
                    canvas.frame,
                    rect,
                    RowTracks::new(RowFocusCue::EnclosingFrame, primary).with_primary_role(role),
                    &bands,
                    ControlSurface::Canvas,
                    state(pointer, false, false, false),
                    theme,
                );
                if bold {
                    let bold = ratatui::style::Style::new().add_modifier(Modifier::BOLD);
                    canvas.frame.buffer_mut().set_style(primary, bold);
                }
            }
        }
        if !area.is_empty() && !chosen {
            canvas.press(area, part);
        }
    }
}

/// A number in a line of its own, in the columns and the row it is `at`: whether it is chosen, its
/// name, and at the end what it comes to, with the change behind it.
fn line(
    canvas: &mut Canvas<'_, '_>,
    said: &Said,
    ((from, to), row): ((u16, u16), u16),
    chosen: bool,
) {
    let theme = canvas.theme;
    let start = from - MARGIN;
    let rect = canvas.seen((start, row), (to + MARGIN - start, 1));
    if rect.is_empty() {
        return;
    }
    let part = UsagePart::Metric(said.metric);
    let mark = if chosen {
        theme.glyphs.choice_on
    } else {
        theme.glyphs.choice_off
    };
    let role = if chosen {
        Role::TextPrimary
    } else {
        Role::TextSecondary
    };
    // The changes of all five begin in one column, so that the amounts end in one.
    let change = said.change(theme).unwrap_or_default();
    let shows_change = to - from >= CHANGE_FROM && cells(&change) <= CHANGE;
    let ends = if shows_change { to - CHANGE - 1 } else { to };
    let named = from + cells(mark) + 1;
    canvas.say((from, row), ends, mark, role);
    canvas.say((named, row), ends, said.name, role);
    let bold = theme.style(Role::TextPrimary).add_modifier(Modifier::BOLD);
    let amount = ends.saturating_sub(cells(&said.amount));
    canvas.write((amount, row), ends, &said.amount, bold);
    if shows_change {
        canvas.say((ends + 1, row), to, &change, Role::TextSecondary);
    }
    if chosen {
        return;
    }
    let pointer = canvas.pointer(rect, part.clone());
    if pointer != PointerPresentation::Rest {
        let at = |x: u16, width: u16| Rect::new(rect.x + x - start, rect.y, width, 1);
        let mut bands = vec![
            RowContentBand::semantic(at(from, cells(mark)), Role::TextPrimary),
            RowContentBand::semantic(at(amount, cells(&said.amount)), Role::TextPrimary),
        ];
        if shows_change && !change.is_empty() {
            let change = at(ends + 1, cells(&change));
            bands.push(RowContentBand::semantic(change, Role::TextSecondary));
        }
        paint_row_interaction(
            canvas.frame,
            rect,
            RowTracks::new(RowFocusCue::EnclosingFrame, at(named, cells(said.name))),
            &bands,
            ControlSurface::Canvas,
            state(pointer, false, false, false),
            theme,
        );
    }
    canvas.press(rect, part);
}
