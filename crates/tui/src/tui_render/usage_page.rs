//! Paints a usage page in its Panel: on top what is looked at, which stays, and under it what
//! scrolls, in the order a person asks for it. First the five numbers and the curve of the chosen
//! one, beside or below it who used it, then what every account may still use, then where it went, and
//! at the end what the numbers are. Its rows and columns are made from the size of the Panel and what
//! there is to show, never from what the pointer or the keys do, so nothing moves under a person's
//! hand.

mod canvas;
mod figure;
mod lists;
mod names;
mod numbers;
mod plot;
mod quota;
mod rows;
mod strip;

use super::page_parts::{
    KEYS_FROM, MARGIN, Painted, Place, key_hints, scrollbar, take, take_last, wrapped,
};
use super::{ClientView, HitLayer, HitMapBuilder, Locale, Role, Theme};
use crate::agent_provider::product_name;
use crate::tui_hit_map::{HitTarget, InteractionTarget, UsagePageTarget, UsagePart};
use crate::usage_page::count::Counted;
use crate::usage_page::layout::{Grid, Shape, What, figure_width};
use crate::usage_page::{Drawn, Page, View};
use canvas::Canvas;
use figure::Figure;
use orchbee_workbench_protocol::WorkbenchContentId;
use quota::Quota;
use ratatui::{Frame, layout::Rect, style::Modifier, text::Line, widgets::Block};

/// The parts of a row keep within one glance of each other: a wider Panel leaves its right side
/// blank.
const WIDEST: u16 = 160;
/// The shortest page with a blank row between what stays and what scrolls.
const APART_FROM: u16 = 16;
/// Prose gets no wider.
const PROSE: u16 = 100;

/// The Agents whose records are counted.
const COUNTED: [&str; 12] = [
    "claude-code",
    "codex",
    "antigravity",
    "opencode",
    "omp",
    "pi",
    "gemini",
    "qwen-code",
    "kimi",
    "github-copilot",
    "grok",
    "cline",
];

/// What a page is painted with.
pub(super) struct Shows<'a> {
    pub(super) content: &'a WorkbenchContentId,
    pub(super) view: View<'a>,
    pub(super) place: Place<'a>,
    pub(super) client: &'a ClientView,
    pub(super) locale: Locale,
}

impl Shows<'_> {
    fn target(&self, part: UsagePart) -> InteractionTarget {
        InteractionTarget::UsagePage(self.part_target(part))
    }

    fn part_target(&self, part: UsagePart) -> UsagePageTarget {
        UsagePageTarget {
            page: self.place.page(self.content),
            area: self.place.area.cloned(),
            part,
        }
    }

    /// Which other machines have not answered yet, once that takes a while. What this computer has
    /// not said the whole page waits for, which says so itself.
    fn waiting(&self) -> Option<String> {
        let unheard = self.view.reports.unheard();
        let others = unheard.filter(|machine| machine.machine().is_some());
        let names: Vec<String> = others.map(|machine| self.machine(machine)).collect();
        (self.view.waited && !names.is_empty()).then(|| self.locale.usage_waiting(&names))
    }
}

/// Paints the page over `area`, whose last column is its scrollbar's.
pub(super) fn render(
    frame: &mut Frame<'_>,
    area: Rect,
    shows: &Shows<'_>,
    theme: &Theme,
    hits: &mut HitMapBuilder,
    painted: &mut Painted,
) {
    if !shows.place.active {
        frame.render_widget(Block::new().style(theme.style(Role::SurfaceInactive)), area);
    }
    let width = area.width.saturating_sub(1).min(WIDEST);
    let mut rest = Rect::new(area.x, area.y, width, area.height);
    let page = shows.view.page;
    let strip = strip::rows(shows.locale, rest);
    let strip = take(&mut rest, strip);
    strip::paint(&mut Canvas::new(frame, hits, shows, theme, strip, 0), page);
    if area.height >= APART_FROM {
        take(&mut rest, 1);
    }
    let keys = if area.height >= KEYS_FROM {
        take_last(&mut rest, 1)
    } else {
        Rect::ZERO
    };
    if area.height >= KEYS_FROM + 4 {
        take_last(&mut rest, 1);
    }
    if let Some(page) = page.filter(|_| shows.place.input) {
        let hints = page
            .hints()
            .into_iter()
            .map(|hint| (hint.binding, shows.locale.usage_hint(hint.label)));
        key_hints(frame, keys, hints, theme);
    }
    notices(frame, &mut rest, shows, theme);

    let counted = page.and_then(|page| Some((page, page.counted()?)));
    let shape = match counted.filter(|(_, counted)| !counted.table.is_empty()) {
        Some(counted) => {
            let body = Body::of(shows, theme, counted, (rest, area.height));
            body.paint(&mut Canvas::new(
                frame,
                hits,
                shows,
                theme,
                rest,
                body.offset,
            ));
            scrollbar(
                frame,
                (area, rest),
                (usize::from(body.rows), usize::from(body.offset)),
                shows.place.focused,
                theme,
            );
            body.shape
        }
        None => {
            statement(frame, rest, shows, theme);
            Shape::default()
        }
    };
    // Recorded last: every part above keeps its cells.
    hits.record(
        HitLayer::Foreground,
        area,
        HitTarget::UsagePage(shows.part_target(UsagePart::Body)),
    );
    let drawn = Drawn {
        content: shows.content.clone(),
        shape,
    };
    painted.usage.push((area, drawn));
}

/// Says at the end of `area` what the amounts still miss, and which machines they leave out or show
/// as they were before. `area` is left with the rows above.
fn notices(frame: &mut Frame<'_>, area: &mut Rect, shows: &Shows<'_>, theme: &Theme) {
    let locale = shows.locale;
    let width = area.width.saturating_sub(2 * MARGIN);
    let reports = shows.view.reports;
    let blank = shows.view.page.is_none_or(Page::is_blank);
    // A page without an amount says itself what it waits for.
    let missing = [
        reports.progress().map(|share| locale.usage_reading(share)),
        shows.waiting(),
    ];
    let missing = missing.into_iter().flatten().filter(|_| !blank);
    let machines = reports.readings().iter().flat_map(|reading| {
        let machine = reading.machine.machine();
        let machine = machine.map(|_| shows.machine(&reading.machine));
        let failure = reading.failure;
        let unread = reading.report.as_ref().map_or(0, |report| report.unread);
        [
            failure.map(|failure| locale.usage_unread(failure, machine.as_deref())),
            (unread > 0).then(|| locale.usage_records_unread(unread, machine.as_deref())),
        ]
    });
    let lines: Vec<Line<'_>> = missing
        .chain(machines.flatten())
        .flat_map(|says| wrapped(says, Role::TextSecondary, width, theme))
        .collect();
    // They never take more than half of what the page has.
    let height = u16::try_from(lines.len())
        .unwrap_or(u16::MAX)
        .min(area.height / 2);
    prose(frame, take_last(area, height), &lines);
    if height > 0 && area.height > 2 {
        take_last(area, 1);
    }
}

/// What a page without an amount says.
fn statement(frame: &mut Frame<'_>, area: Rect, shows: &Shows<'_>, theme: &Theme) {
    let locale = shows.locale;
    let width = area.width.saturating_sub(2 * MARGIN);
    let lines = if shows.view.page.is_none_or(|page| page.counted().is_none())
        || shows.view.reports.looks_for_records()
    {
        if !shows.view.waited {
            return;
        }
        std::iter::once(locale.usage_looking().to_owned())
            .chain(shows.waiting())
            .flat_map(|says| wrapped(says, Role::TextSecondary, width, theme))
            .collect()
    } else {
        let (says, more) = locale.usage_empty();
        let mut lines = wrapped(says.to_owned(), Role::TextPrimary, width, theme);
        lines.extend(wrapped(more.to_owned(), Role::TextSecondary, width, theme));
        lines
    };
    prose(frame, area, &lines);
}

/// Writes `lines` into the rows of `area`.
fn prose(frame: &mut Frame<'_>, area: Rect, lines: &[Line<'_>]) {
    for (row, line) in area.rows().zip(lines) {
        let width = row.width.saturating_sub(MARGIN);
        frame
            .buffer_mut()
            .set_line(row.x + MARGIN, row.y, line, width);
    }
}

/// What scrolls, laid out for the rows and columns of one frame.
struct Body<'a> {
    page: &'a Page,
    counted: &'a Counted,
    shape: Shape,
    figure: Figure<'a>,
    quota: Quota<'a>,
    grid: Grid,
    about: Vec<Line<'static>>,
    rows: u16,
    offset: u16,
}

impl<'a> Body<'a> {
    /// Lays it out for `area` of a page `height` rows high.
    fn of(
        shows: &Shows<'_>,
        theme: &Theme,
        (page, counted): (&'a Page, &'a Counted),
        (area, height): (Rect, u16),
    ) -> Self {
        let width = area.width;
        let beside = figure_width(width);
        let figure = Figure::of(shows, theme, (page, counted), (beside, height));
        let quota = Quota::of(shows, theme, (page, counted), width);
        let about = about(shows, theme, counted, width);
        let shape = Shape {
            width,
            height: area.height,
            points: usize::from(plot::columns(beside)),
            figure: figure.rows(),
            quota: quota.notes(),
            short: quota.shows_short(),
            // A blank row parts it from the lists.
            below: u16::try_from(about.len() + 1).unwrap_or(u16::MAX),
        };
        let grid = page.grid(shape);
        let rows = grid.bottom.saturating_add(shape.below);
        Self {
            page,
            counted,
            shape,
            figure,
            quota,
            grid,
            about,
            rows,
            // The offset is the last frame's: a page that got shorter, or a Panel that got taller,
            // shows its end instead of blank rows.
            offset: page.offset().min(rows.saturating_sub(area.height)),
        }
    }

    fn paint(&self, canvas: &mut Canvas<'_, '_>) {
        self.figure.paint(canvas);
        for block in &self.grid.blocks {
            let shown = (self.page, self.counted);
            match block.what {
                What::List(list) => {
                    lists::paint(canvas, shown, &self.counted.lists[list], block);
                }
                What::Quota => self.quota.paint(canvas, shown, block),
            }
        }
        for (line, row) in self.about.iter().zip(self.grid.bottom + 1..) {
            canvas.line((MARGIN, row), line);
        }
    }
}

/// What the numbers are, under their own heading.
fn about(shows: &Shows<'_>, theme: &Theme, counted: &Counted, width: u16) -> Vec<Line<'static>> {
    let locale = shows.locale;
    let priced = counted
        .question
        .sources
        .first()
        .map_or("", |source| source.report.priced.as_str());
    let agents = COUNTED.map(|agent| product_name(agent).to_owned());
    let heading = theme.style(Role::TextPrimary).add_modifier(Modifier::BOLD);
    let width = width.saturating_sub(2 * MARGIN).min(PROSE);
    std::iter::once(Line::styled(locale.usage_about(), heading))
        .chain(
            locale
                .usage_about_lines(priced, &agents)
                .into_iter()
                .flat_map(|says| wrapped(says, Role::TextSecondary, width, theme)),
        )
        .collect()
}
