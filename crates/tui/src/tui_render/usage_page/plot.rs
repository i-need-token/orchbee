//! How the chosen number went: one curve over the whole width. The parts it is made of lie on each
//! other below it in their colors, round amounts stand beside it, and days or hours under it.

use super::canvas::Canvas;
use crate::localization::Locale;
use crate::tui_hit_map::UsagePart;
use crate::tui_render::controls::PointerPresentation;
use crate::tui_render::page_parts::{MARGIN, cells};
use crate::tui_theme::{Role, Theme};
use crate::usage_page::count::{Counted, Curve, Stretch, Unit, minute_of};
use crate::usage_page::marks::{Mark, Says, marks};
use crate::usage_page::trend::Trend;
use ratatui::style::Style;

/// The round amounts beside the curve and the blank before them.
const SCALE: u16 = 8;
/// The columns that stand for the only point of a curve.
const ALONE: u16 = 5;
/// The blanks between two marks.
const APART: u16 = 2;
/// A day whose date is as long as any.
const LONGEST: i64 = minute_of(2026, 12, 22);

/// How a column looks.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Look {
    AtRest,
    Pointed,
    /// Behind the pointed ones, or leading to a time that is not over.
    Aside,
}

pub(super) struct Plot<'a> {
    counted: &'a Counted,
    curve: &'a Curve,
    trend: Trend,
    /// The row above it, and how many rows it takes.
    top: u16,
    rows: u16,
    /// Its columns.
    width: u16,
}

/// The columns of a curve on `width` columns, which are as many points as it can have.
pub(super) const fn columns(width: u16) -> u16 {
    width.saturating_sub(2 * MARGIN + SCALE)
}

impl<'a> Plot<'a> {
    pub(super) fn of(counted: &'a Counted, width: u16, top: u16, rows: u16) -> Self {
        let width = columns(width);
        let curve = counted.curve(usize::from(width));
        let metric = counted.question.choice.metric;
        let total = &counted.summary.total.sums;
        Self {
            counted,
            curve,
            trend: Trend::of(curve, metric, total, counted.question.complete),
            top,
            rows,
            width,
        }
    }

    pub(super) const fn curve(&self) -> &'a Curve {
        self.curve
    }

    /// The row of what is written below it.
    pub(super) const fn axis(&self) -> u16 {
        self.top + 1 + self.rows
    }

    /// How many columns lie between two points.
    fn slot(&self) -> f64 {
        let steps = self.curve.buckets.len().saturating_sub(1).max(1);
        f64::from(self.width.saturating_sub(1)) / steps as f64
    }

    /// The column of the point `point`, from the page's first.
    fn column(&self, point: usize) -> u16 {
        if self.curve.buckets.len() < 2 {
            return MARGIN + self.width / 2;
        }
        MARGIN + (point as f64 * self.slot()).round() as u16
    }

    /// The columns that are nearer to the points of `stretch` than to any other, from the plot's
    /// first.
    fn reach(&self, stretch: Stretch) -> (u16, u16) {
        if self.curve.buckets.len() < 2 {
            return (0, self.width);
        }
        let edge = |points: f64| {
            let column = (points * self.slot()).ceil().max(0.0);
            (column as u16).min(self.width)
        };
        (
            edge(stretch.from as f64 - 0.5),
            edge(stretch.to as f64 + 0.5),
        )
    }

    /// The place of the plot's `column`, counted in points; nothing where nothing stands beside the
    /// only one.
    fn place(&self, column: u16) -> Option<f64> {
        if self.curve.buckets.len() < 2 {
            let near = column.abs_diff(self.width / 2) <= ALONE / 2;
            return near.then_some(0.0);
        }
        Some(f64::from(column) / self.slot())
    }

    fn is_blank(&self) -> bool {
        self.counted.summary.total.sums.requests == 0.0 || self.curve.buckets.is_empty()
    }

    /// The point that the pointer is over, which takes a press there.
    pub(super) fn hovered(&self, canvas: &mut Canvas<'_, '_>) -> Option<Stretch> {
        if self.is_blank() {
            return None;
        }
        let mut hovered = None;
        for (point, bucket) in self.curve.buckets.iter().enumerate() {
            let stretch = Stretch::between(point, point);
            let (from, to) = self.reach(stretch);
            let rect = canvas.seen((MARGIN + from, self.top + 1), (to - from, self.rows + 1));
            if rect.is_empty() {
                continue;
            }
            let part = UsagePart::Point(bucket.span);
            if canvas.pointer(rect, part.clone()) != PointerPresentation::Rest {
                hovered = Some(stretch);
            }
            canvas.press(rect, part);
        }
        hovered
    }

    /// Paints it with the points of `pointed` standing out, and with the cursor at it as a whole
    /// where it `is_at`.
    pub(super) fn paint(&self, canvas: &mut Canvas<'_, '_>, pointed: Option<Stretch>, is_at: bool) {
        if self.is_blank() {
            let says = canvas.shows.locale.usage_nothing();
            let x = MARGIN + self.width.saturating_sub(cells(says)) / 2;
            let end = MARGIN + self.width;
            canvas.say(
                (x, self.top + 1 + self.rows / 2),
                end,
                says,
                Role::TextSecondary,
            );
        } else {
            self.scale(canvas);
            self.area(canvas, pointed);
            let taken = self.reached(canvas);
            self.peak(canvas, &taken);
        }
        self.marks(canvas, pointed);
        if is_at {
            let mark = canvas.theme.glyphs.navigation_marker;
            canvas.say((0, self.axis()), MARGIN, mark, Role::AccentFocus);
        }
    }

    /// Round amounts beside the rows that the curve reaches them in, each with a faint line.
    fn scale(&self, canvas: &mut Canvas<'_, '_>) {
        let theme = canvas.theme;
        let metric = self.counted.question.choice.metric;
        let end = MARGIN + self.width;
        let mut before = None;
        for amount in self.trend.ticks(usize::from(self.rows / 4).clamp(2, 4)) {
            let above = (self.trend.height(amount) * f64::from(self.rows) - 0.5).round();
            let row = self.axis() - 1 - (above.max(0.0) as u16).min(self.rows - 1);
            if before == Some(row) {
                continue;
            }
            before = Some(row);
            if theme.data.colored() {
                let line = theme.glyphs.meter_track.repeat(usize::from(self.width));
                canvas.say((MARGIN, row), end, &line, Role::FrameGuide);
            }
            let amount = canvas.shows.locale.usage_tick(metric, amount);
            if cells(&amount) < SCALE {
                canvas.say((end + 1, row), end + SCALE, &amount, Role::TextMuted);
            }
        }
    }

    /// The layers below the curve, column by column.
    fn area(&self, canvas: &mut Canvas<'_, '_>, pointed: Option<Stretch>) {
        let theme = canvas.theme;
        let steps = steps_of_a_cell(theme);
        let height = usize::from(self.rows) * steps;
        let one = 0.5 / self.slot();
        let pointed = pointed.map(|stretch| self.reach(stretch));
        let steps_back = !theme.data.rests();
        for column in 0..self.width {
            let Some(place) = self.place(column) else {
                continue;
            };
            let Some(layers) = self.trend.layers(place, one) else {
                continue;
            };
            let look = match pointed {
                Some((from, to)) if from <= column && column < to => Look::Pointed,
                Some(_) if steps_back => Look::Aside,
                _ if self.trend.leads_out(place) => Look::Aside,
                _ => Look::AtRest,
            };
            // The color of each step of the column, from the lowest up.
            let mut colors: Vec<usize> = Vec::with_capacity(height);
            for (part, reaches) in layers.iter().enumerate() {
                let to = (reaches * height as f64).round() as usize;
                // Whatever was used is seen.
                let to = if part + 1 == layers.len() && *reaches > 0.0 {
                    to.max(1)
                } else {
                    to
                };
                let color = self.color(part);
                colors.resize(to.max(colors.len()), color);
            }
            for (cell, within) in (0..).zip(colors.chunks(steps)) {
                let (glyph, style) = painted(theme, within, look);
                let at = (MARGIN + column, self.axis() - 1 - cell);
                canvas.write(at, at.0 + 1, glyph, style);
            }
        }
    }

    /// The color of the layer `part`: the first where the number has no parts.
    fn color(&self, part: usize) -> usize {
        let series = &self.counted.series;
        if series.parts.is_empty() {
            0
        } else {
            series.color(part)
        }
    }

    /// Where the account that is shown alone used up its allowance: a line down to the curve, and
    /// what it means beside the first that has room. It returns the columns that are taken above the
    /// plot.
    fn reached(&self, canvas: &mut Canvas<'_, '_>) -> Vec<(u16, u16)> {
        let mut taken: Vec<(u16, u16)> = Vec::new();
        let Some(account) = self.counted.account else {
            return taken;
        };
        let end = MARGIN + self.width;
        let says = canvas.shows.locale.usage_limit_reached();
        let rule = canvas.theme.glyphs.vertical_rule;
        let points = self.counted.accounts[account].reached();
        for point in points.filter_map(|minute| self.curve.point_at(minute)) {
            let x = self.column(point);
            let column = x - MARGIN;
            let reaches = self
                .place(column)
                .and_then(|place| self.trend.layers(place, 0.5 / self.slot()))
                .and_then(|layers| layers.last().copied())
                .unwrap_or_default();
            let covered = (reaches * f64::from(self.rows)).ceil() as u16;
            for row in self.top..self.axis().saturating_sub(covered) {
                canvas.say((x, row), end, rule, Role::StatusWarning);
            }
            let free = |from: u16, to: u16| {
                to <= end
                    && taken
                        .iter()
                        .all(|(start, stop)| to <= *start || *stop <= from)
            };
            let width = cells(says);
            let after = (x + 2, x + 2 + width);
            let before = (x.saturating_sub(width + 1), x.saturating_sub(1));
            let place = [after, before]
                .into_iter()
                .find(|(from, to)| to - from == width && free(*from, *to));
            if let Some((from, to)) = place.filter(|_| taken.is_empty()) {
                canvas.say((from, self.top), to, says, Role::StatusWarning);
                taken.push((from, to));
            }
            taken.push((x, x + 1));
        }
        taken
    }

    /// How much the highest point comes to, above it.
    fn peak(&self, canvas: &mut Canvas<'_, '_>, taken: &[(u16, u16)]) {
        let Some(peak) = self.trend.peak else {
            return;
        };
        let metric = self.counted.question.choice.metric;
        let Some(amount) = self.curve.buckets[peak].sums.of(metric) else {
            return;
        };
        let amount = canvas.shows.locale.usage_amount(metric, amount, amount);
        let end = MARGIN + self.width;
        let from = around(self.column(peak), cells(&amount), end);
        let to = from + cells(&amount);
        if taken
            .iter()
            .all(|(start, stop)| to < *start || *stop < from)
        {
            canvas.say((from, self.top), end, &amount, Role::TextSecondary);
        }
    }

    /// The time below the curve, or only that of the `pointed` points and what leaves it room.
    fn marks(&self, canvas: &mut Canvas<'_, '_>, pointed: Option<Stretch>) {
        let locale = canvas.shows.locale;
        let row = self.axis();
        let end = MARGIN + self.width + SCALE;
        let now = self.counted.question.minute;
        let mut taken = None;
        if let Some(stretch) = pointed {
            let first = &self.curve.buckets[stretch.from];
            let name = if stretch.from == stretch.to {
                locale.usage_bucket(self.curve.unit, first, now)
            } else {
                locale.usage_span(self.curve.span(stretch), now)
            };
            let middle = u16::midpoint(self.column(stretch.from), self.column(stretch.to));
            let from = around(middle, cells(&name), end);
            canvas.say((from, row), end, &name, Role::TextPrimary);
            taken = Some((from, from + cells(&name)));
        }
        for (from, label) in self.times(locale, end) {
            let to = from + cells(&label);
            let hidden =
                taken.is_some_and(|(start, stop)| from < stop + APART && start < to + APART);
            if !hidden {
                canvas.say((from, row), end, &label, Role::TextMuted);
            }
        }
    }

    /// The times below the curve, each with its first column.
    fn times(&self, locale: Locale, end: u16) -> Vec<(u16, String)> {
        let longest = longest(locale, self.curve.unit);
        // Those with room beside each other, and whether all have it.
        let laid = |least: u16| {
            let (mut times, mut free, mut all) = (Vec::new(), 0, true);
            for mark in marks(self.curve, self.slot(), f64::from(least)) {
                let label = locale.usage_mark(mark);
                let from = around(self.column(mark.point), cells(&label), end);
                if from < free {
                    all = false;
                    continue;
                }
                free = from + cells(&label) + APART;
                times.push((from, label));
            }
            (times, all)
        };
        let (times, all) = laid(longest + APART);
        if all {
            return times;
        }
        // The first and the last are moved in from the edge, and need so much more.
        laid(longest + longest / 2 + APART).0
    }
}

/// Where a text of `width` begins that stands around `column`, or beside it at an end of the plot.
fn around(column: u16, width: u16, end: u16) -> u16 {
    let from = column.saturating_sub(width / 2).max(MARGIN);
    from.min(end.saturating_sub(width).max(MARGIN))
}

/// The cells of the longest mark below a curve with points of `unit`.
fn longest(locale: Locale, unit: Unit) -> u16 {
    let says: &[Says] = match unit {
        Unit::Step => &[Says::Time],
        Unit::Hour => &[Says::Time, Says::Day],
        Unit::Day => &[Says::Day],
        Unit::Week | Unit::Month => &[Says::Month, Says::Year],
    };
    let written = says.iter().map(|says| {
        cells(&locale.usage_mark(Mark {
            point: 0,
            minute: LONGEST,
            says: *says,
        }))
    });
    written.max().unwrap_or(0)
}

/// How finely a column grows within a cell.
fn steps_of_a_cell(theme: &Theme) -> usize {
    if theme.data.colored() {
        theme.glyphs.bar_ends.len() + 1
    } else {
        1
    }
}

/// One cell of a column by the colors of the steps `within` it, from the lowest up; with fewer steps
/// than a whole one it is the column's top. A cell holds two colors at most.
fn painted(theme: &Theme, within: &[usize], look: Look) -> (&'static str, Style) {
    let glyphs = &theme.glyphs;
    let color = |part: usize| match look {
        Look::AtRest => theme.data.at_rest(part),
        Look::Pointed | Look::Aside => theme.data.part(part),
    };
    let lowest = within[0];
    let of = |part: usize| within.iter().filter(|step| **step == part).count();
    let leading = within
        .iter()
        .copied()
        .rev()
        .max_by_key(|part| of(*part))
        .unwrap_or(lowest);
    let lower = of(lowest);
    let whole = steps_of_a_cell(theme);
    // Only a mixed color can step back as the one behind another.
    let plain = look == Look::Aside && !theme.data.rests();
    let (glyph, style) = if !theme.data.colored() {
        (glyphs.data_marks[leading], Style::new().fg(color(leading)))
    } else if within.len() < whole {
        let end = glyphs.bar_ends[within.len() - 1];
        (end, Style::new().fg(color(leading)))
    } else if lower == whole || plain {
        (glyphs.data_marks[0], Style::new().fg(color(leading)))
    } else {
        let upper = within[whole - 1];
        (
            glyphs.bar_ends[lower - 1],
            Style::new().fg(color(lowest)).bg(color(upper)),
        )
    };
    let style = if look == Look::Aside {
        theme.data_aside(style)
    } else {
        style
    };
    (glyph, style)
}
