//! The five numbers, the curve of the chosen one with what it is made of, and what the numbers are
//! compared with and leave out. While a person points at a part of the curve, all of it tells of
//! that part, in the same rows.

use super::canvas::{Canvas, state};
use super::names::clean;
use super::numbers::{Numbers, Of};
use super::plot::Plot;
use super::{PROSE, Shows};
use crate::terminal_text::{truncate_display, truncate_display_middle};
use crate::tui_hit_map::UsagePart;
use crate::tui_render::controls::{
    ControlSurface, PointerPresentation, RowContentBand, RowFocusCue, RowTracks,
    paint_row_interaction,
};
use crate::tui_render::page_parts::{MARGIN, cells, wrapped};
use crate::tui_theme::{Role, Theme};
use crate::usage_page::count::{
    Counted, Dimension, Metric, Note, Part, Span, Split, Stretch, Sums, day_start,
};
use crate::usage_page::{Page, Stop};
use ratatui::{layout::Rect, style::Style, text::Line};

/// The shortest page with a line about every number.
const TALL: u16 = 24;
/// The rows of the curve on the shortest and on the tallest page.
const ROWS: (u16, u16) = (4, 16);
/// So many rows of the legend are worth shorter names.
const LEGEND: u16 = 3;
/// The blanks between two parts of the legend.
const BETWEEN: u16 = 3;
/// The most cells of a name in the legend, and of one that makes room for others.
const NAMES: [u16; 2] = [24, 18];
/// The fewest cells of an amount.
const AMOUNT: u16 = 5;

/// A part of the curve with its name and its amount.
struct Entry {
    part: usize,
    whole: f64,
    name: String,
    /// The cells of its amount.
    amount: u16,
    /// Its first cell, and its row of the legend.
    x: u16,
    row: u16,
}

pub(super) struct Figure<'a> {
    page: &'a Page,
    counted: &'a Counted,
    /// The time that is shown as far as there is anything in it.
    span: Span,
    /// The column after its last cell.
    end: u16,
    numbers: Numbers,
    plot: Plot<'a>,
    legend: Vec<Entry>,
    /// The rows of the legend.
    lines: u16,
    notes: Vec<Line<'static>>,
}

impl<'a> Figure<'a> {
    /// Lays it out on `width` columns of a page with `height` rows.
    pub(super) fn of(
        shows: &Shows<'_>,
        theme: &Theme,
        (page, counted): (&'a Page, &'a Counted),
        (width, height): (u16, u16),
    ) -> Self {
        let finest = counted.curve(usize::MAX);
        let points = finest.buckets.len();
        let span = if points == 0 {
            counted.span
        } else {
            finest.span(Stretch::between(0, points - 1))
        };
        let numbers = Numbers::of(shows, theme, whole(counted, span), width, height >= TALL);
        let rows = (height * 2 / 5).clamp(ROWS.0, ROWS.1);
        let plot = Plot::of(counted, width, numbers.rows(), rows);
        let end = width.saturating_sub(MARGIN);
        let legend = entries(shows, theme, counted, end);
        let says = notes(shows, counted, numbers.shows_changes());
        let across = width.saturating_sub(2 * MARGIN).min(PROSE);
        let wrapped = |says| wrapped(says, Role::TextSecondary, across, theme);
        Self {
            page,
            counted,
            span,
            end,
            numbers,
            plot,
            lines: legend.iter().map(|entry| entry.row + 1).max().unwrap_or(0),
            legend,
            notes: says.into_iter().flat_map(wrapped).collect(),
        }
    }

    /// The rows it takes.
    pub(super) fn rows(&self) -> u16 {
        let notes = u16::try_from(self.notes.len()).unwrap_or(u16::MAX);
        // A blank row parts them from the legend.
        let notes = if notes > 0 { notes + 1 } else { 0 };
        self.plot.axis() + 1 + self.lines + notes
    }

    pub(super) fn paint(&self, canvas: &mut Canvas<'_, '_>) {
        let curve = self.plot.curve();
        let at_curve = self.page.cursor() == Some(&Stop::Curve) && canvas.shows.place.focused;
        let held = self.page.pointed(curve).filter(|_| at_curve);
        let pointed = self.plot.hovered(canvas).or(held);
        let metric = self.counted.question.choice.metric;
        match pointed {
            Some(stretch) => {
                let sums: Sums = self.counted.sums(curve, stretch);
                let of = Of {
                    sums: &sums,
                    before: None,
                    judged: None,
                };
                self.numbers.paint(canvas, of, metric);
            }
            None => self
                .numbers
                .paint(canvas, whole(self.counted, self.span), metric),
        }
        self.plot.paint(canvas, pointed, at_curve && held.is_none());
        for entry in &self.legend {
            self.entry(canvas, entry, pointed);
        }
        let first = self.plot.axis() + 1 + self.lines + 1;
        for (note, row) in self.notes.iter().zip(first..) {
            canvas.line((MARGIN, row), note);
        }
    }

    /// A part of the curve with what the `pointed` points have of it; a press narrows the page to
    /// its member.
    fn entry(&self, canvas: &mut Canvas<'_, '_>, entry: &Entry, pointed: Option<Stretch>) {
        let theme = canvas.theme;
        let glyphs = theme.glyphs;
        let series = &self.counted.series;
        let color = series.color(entry.part);
        let sign = if theme.data.colored() {
            glyphs.data_sign
        } else {
            glyphs.data_marks[color]
        };
        let row = self.plot.axis() + 1 + entry.row;
        let named = entry.x + cells(sign) + 1;
        let counts = named + cells(&entry.name) + 1;
        let rect = canvas.seen((entry.x, row), (counts + entry.amount - entry.x, 1));
        if rect.is_empty() {
            return;
        }
        let pressed = match (series.parts[entry.part], series.split) {
            (Part::Member(place), Split::Members(dimension)) => {
                let member = &self.counted.table.members[dimension][place];
                Some(UsagePart::Series(dimension, member.key.clone()))
            }
            _ => None,
        };
        let pointer = pressed.as_ref().map_or(PointerPresentation::Rest, |part| {
            canvas.pointer(rect, part.clone())
        });
        let role = if pointer == PointerPresentation::Rest {
            Role::TextSecondary
        } else {
            Role::TextPrimary
        };
        let ink = Style::new().fg(theme.data.part(color));
        let metric = self.counted.question.choice.metric;
        let all: f64 = series.amounts.iter().sum();
        let amount = pointed.map_or(entry.whole, |stretch| {
            self.plot.curve().part(entry.part, stretch)
        });
        let amount = canvas.shows.locale.usage_amount(metric, amount, all);
        canvas.write((entry.x, row), self.end, sign, ink);
        canvas.say((named, row), self.end, &entry.name, role);
        canvas.say((counts, row), self.end, &amount, Role::TextPrimary);
        let Some(part) = pressed else {
            return;
        };
        if pointer != PointerPresentation::Rest {
            let at = |x: u16, width: u16| Rect::new(rect.x + x - entry.x, rect.y, width, 1);
            paint_row_interaction(
                canvas.frame,
                rect,
                RowTracks::new(RowFocusCue::EnclosingFrame, at(named, cells(&entry.name))),
                &[
                    RowContentBand::explicit(at(entry.x, cells(sign))),
                    RowContentBand::semantic(at(counts, cells(&amount)), Role::TextPrimary),
                ],
                ControlSurface::Canvas,
                state(pointer, false, false, false),
                theme,
            );
        }
        canvas.press(rect, part);
    }
}

/// Everything that is shown, beside the time before.
fn whole(counted: &Counted, span: Span) -> Of<'_> {
    Of {
        sums: &counted.summary.total.sums,
        before: counted.before.as_ref().map(|(_, sums)| sums),
        judged: counted.question.complete.then_some(span),
    }
}

/// The parts of the curve beside each other before the column `end`, in as many rows as that takes.
fn entries(shows: &Shows<'_>, theme: &Theme, counted: &Counted, end: u16) -> Vec<Entry> {
    let metric = counted.question.choice.metric;
    let series = &counted.series;
    let all: f64 = series.amounts.iter().sum();
    let sign = cells(theme.glyphs.data_sign);
    let laid = |most: u16| {
        let (mut x, mut row) = (MARGIN, 0);
        let parts = series.parts.iter().zip(&series.amounts).enumerate();
        let entries = parts.map(|(part, (member, whole))| {
            let amount = cells(&shows.locale.usage_amount(metric, *whole, all)).max(AMOUNT);
            let around = sign + 1 + 1 + amount;
            let most = most.min(end.saturating_sub(MARGIN + around));
            let name = shows.part(counted, *member);
            let name = legend_name(&name, series.place(part), most, theme.glyphs.ellipsis);
            let width = around + cells(&name);
            if x > MARGIN && x + width > end {
                (x, row) = (MARGIN, row + 1);
            }
            let from = x;
            x += width + BETWEEN;
            Entry {
                part,
                whole: *whole,
                name,
                amount,
                x: from,
                row,
            }
        });
        entries.collect::<Vec<_>>()
    };
    let is_low = |entries: &Vec<Entry>| entries.last().is_none_or(|entry| entry.row < LEGEND);
    let [long, short] = NAMES.map(laid);
    if is_low(&short) && !is_low(&long) {
        short
    } else {
        long
    }
}

/// The name of a part in `most` cells, and behind it where it lies, if that tells it from another. A
/// long name leaves that a third of the room.
fn legend_name(name: &str, place: Option<&str>, most: u16, ellipsis: &str) -> String {
    let Some(place) = place.map(clean) else {
        return truncate_display(name, usize::from(most), ellipsis);
    };
    let kept = cells(&place).min(most / 3);
    let name = truncate_display(name, usize::from(most.saturating_sub(1 + kept)), ellipsis);
    let rest = most.saturating_sub(1 + cells(&name));
    let place = truncate_display_middle(&place, usize::from(rest), ellipsis);
    format!("{name} {place}")
}

/// What the numbers are compared with, where they `change`, what they leave out, and what the cache
/// made of them.
fn notes(shows: &Shows<'_>, counted: &Counted, change: bool) -> Vec<String> {
    let locale = shows.locale;
    let now = counted.question.minute;
    let total = &counted.summary.total;
    let member = |dimension: Dimension, place: usize| {
        shows.member(dimension, &counted.table.members[dimension][place])
    };
    let metric = counted.question.choice.metric;
    let saved = matches!(metric, Metric::Cost | Metric::CacheRate) && total.saved > 0.0;
    let saved = saved.then(|| {
        let without = total.sums.cost + total.saved;
        locale.usage_saved(
            &locale.usage_cost(without, without),
            &locale.usage_cost(total.sums.cost, total.sums.cost),
        )
    });
    let notes = counted.notes.iter();
    let notes = notes.filter(|note| change || !matches!(note, Note::Compared { .. }));
    let notes = notes.map(|note| match note {
        Note::Compared { span, running } => {
            let time = if *running {
                locale.usage_days(*span, now)
            } else {
                locale.usage_span(*span, now)
            };
            locale.usage_note_compared(&time, *running)
        }
        Note::First(minute) => locale.usage_note_first(&locale.usage_day(*minute, now)),
        Note::Unpriced { models, tokens } => {
            let models: Vec<String> = models
                .iter()
                .map(|place| member(Dimension::Model, *place))
                .collect();
            locale.usage_note_unpriced(&models, &locale.usage_tokens(*tokens))
        }
        Note::Missing { agent, before } => {
            let day = locale.usage_day(day_start(*before), now);
            locale.usage_note_missing(&member(Dimension::Agent, *agent), &day)
        }
    });
    saved.into_iter().chain(notes).collect()
}
