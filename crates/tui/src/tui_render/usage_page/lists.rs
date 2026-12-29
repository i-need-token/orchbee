//! Who used it and where it went: one list for each way to look at it, the most first. A press on a
//! row narrows the page to it, together with others that were chosen. A row's bar has the color of
//! its part of the curve, which the control in the heading gives the colors of another list.

use super::canvas::{Canvas, meter, meter_cells};
use super::rows::{Cut, MARKS, Pressable, fold, heading, write_name};
use crate::terminal_text::{truncate_display, truncate_display_middle};
use crate::tui_hit_map::UsagePart;
use crate::tui_render::page_parts::{Cells, Column, GAP, MARGIN, cells};
use crate::tui_theme::Role;
use crate::usage_page::count::{Counted, Detail, Dimension, List, ListKey, Metric, Row, Subject};
use crate::usage_page::layout::{Block, Section};
use crate::usage_page::{Page, Stop};
use ratatui::{layout::Rect, style::Style};

/// The fewest cells of an amount with the sign behind it, and those of a share.
const AMOUNT: u16 = 8;
const SHARE: u16 = 4;
/// The fewest cells a name keeps: the bar and then the share make room for it.
const NAME: u16 = 14;
/// How far a part of the row above stands in.
const INNER: u16 = 2;
/// Stands where no model has a known price, and for the rate of nothing.
const NO_AMOUNT: &str = "–";

/// Where the parts of every row stand, from the list's left edge. Amounts and shares end in one
/// column each.
struct Tracks {
    name: Column,
    bar: Column,
    amount: Column,
    share: Column,
}

impl Tracks {
    /// Those of a list `width` cells wide whose longest amount takes `amount`, with a share where
    /// the rows have one.
    fn of(width: u16, amount: u16, shares: bool) -> Self {
        let share = if shares { SHARE } else { 0 };
        [(meter_cells(width), share), (0, share)]
            .into_iter()
            .map(|(bar, share)| Self::with(width, amount, bar, share))
            .find(|tracks| tracks.name.width >= NAME)
            .unwrap_or_else(|| Self::with(width, amount, 0, 0))
    }

    fn with(width: u16, amount: u16, bar: u16, share: u16) -> Self {
        // Each ends one blank before the next one; one without cells takes no blank either.
        let before = |next: u16, width: u16| Column {
            x: next.saturating_sub(width + u16::from(width > 0)),
            width,
        };
        let share = before((width + 1).saturating_sub(MARGIN), share);
        let amount = before(share.x, amount);
        let bar = before(amount.x, bar);
        Self {
            name: Column::between(MARGIN + MARKS, bar.x.saturating_sub(GAP)),
            bar,
            amount,
            share,
        }
    }
}

/// One list of the page in its place.
struct Placed<'a> {
    page: &'a Page,
    counted: &'a Counted,
    list: &'a List,
    block: &'a Block,
    tracks: Tracks,
}

/// Paints `list` where `block` says.
pub(super) fn paint(
    canvas: &mut Canvas<'_, '_>,
    (page, counted): (&Page, &Counted),
    list: &List,
    block: &Block,
) {
    let locale = canvas.shows.locale;
    let metric = counted.question.choice.metric;
    let longest = cells(&locale.usage_amount(metric, list.most, list.most)) + 1;
    let placed = Placed {
        page,
        counted,
        list,
        block,
        tracks: Tracks::of(block.width, longest.max(AMOUNT), list.all.is_some()),
    };
    let name = if list.key == ListKey::Kinds && metric == Metric::Cost {
        locale.usage_cost_kinds()
    } else {
        locale.usage_list(list.key)
    };
    heading(canvas, block, name);
    placed.colors(canvas, cells(name));
    let section = Section::List(list.key);
    let open = page.opened(section);
    let mut line = block.top + 1;
    for row in list.shown(open) {
        placed.row(canvas, line, row);
        line += 1;
    }
    if open && list.more > 0 {
        let more = locale.usage_more(list.more);
        let at = (block.x + MARGIN + MARKS, line);
        canvas.say(at, block.x + block.width, &more, Role::TextSecondary);
        line += 1;
    }
    if list.folds() {
        let count = list.rows.len() + list.more;
        fold(canvas, block, line, section, (count, open, page.cursor()));
    }
}

impl Placed<'_> {
    /// The control at the end of the heading, `named` cells long, that gives the curve the colors of
    /// this list, where that can have them.
    fn colors(&self, canvas: &mut Canvas<'_, '_>, named: u16) {
        let split = self.list.key.split();
        if !split.adds_up(self.counted.question.choice.metric) {
            return;
        }
        let current = self.counted.series.split == split;
        let glyphs = canvas.theme.glyphs;
        let mark = if current {
            glyphs.choice_on
        } else {
            glyphs.choice_off
        };
        let label = format!("{mark} {}", canvas.shows.locale.usage_colors());
        let width = cells(&label) + 2;
        // It ends where the numbers do.
        let end = (self.block.width + 1).saturating_sub(MARGIN);
        if MARGIN + named + GAP + width > end {
            return;
        }
        let at = (self.block.x + end - width, self.block.top);
        let rect = canvas.seen(at, (width, 1));
        canvas.choice(rect, &label, current, UsagePart::Split(split));
    }

    fn row(&self, canvas: &mut Canvas<'_, '_>, line: u16, row: &Row) {
        let rect = canvas.seen((self.block.x, line), (self.block.width, 1));
        if rect.is_empty() {
            return;
        }
        let shows = canvas.shows;
        let locale = shows.locale;
        let theme = canvas.theme;
        let metric = self.counted.question.choice.metric;
        let list = self.list;
        let (name, key) = match (row.subject, list.key) {
            (Subject::Member(place), ListKey::Members(dimension)) => {
                let member = &self.counted.table.members[dimension][place];
                (shows.member(dimension, member), Some(&member.key))
            }
            (Subject::Kind(kind), _) => (locale.usage_kind(kind).to_owned(), None),
            (Subject::Speed, _) => (locale.usage_speed_extra().to_owned(), None),
            (Subject::Thinking | Subject::Member(_), _) => {
                (locale.usage_thinking().to_owned(), None)
            }
        };
        // Beside those that the page is narrowed to, the others only say what else a person can add.
        let aside = list.narrowed() && !row.chosen;
        let role = if aside {
            Role::TextSecondary
        } else {
            Role::TextPrimary
        };
        let ink = row.color.map_or_else(
            || theme.style(Role::TextSecondary),
            |color| Style::new().fg(theme.data.part(color)),
        );
        let ink = if aside { theme.data_aside(ink) } else { ink };
        let share = |of: f64| row.amount.filter(|_| of > 0.0).map(|amount| amount / of);
        let amount = row.amount.map_or_else(
            || NO_AMOUNT.to_owned(),
            |amount| locale.usage_amount(metric, amount, list.most),
        );

        let tracks = &self.tracks;
        let mut written = Cells::new(canvas.frame, rect, self.block.width, None, theme);
        let names = if matches!(row.subject, Subject::Thinking | Subject::Speed) {
            Column::between(tracks.name.x + INNER, tracks.name.right())
        } else {
            tracks.name
        };
        // Folders of one name are told apart by a path, whose two ends say the most.
        let cut: Cut = match list.key {
            ListKey::Members(Dimension::Project) => truncate_display_middle,
            _ => truncate_display,
        };
        let detail = row.detail.as_ref().map(|detail| match detail {
            Detail::Folder(folder) => folder.clone(),
            Detail::Machines(machines) => {
                let names: Vec<String> = machines.iter().map(|on| shows.machine(on)).collect();
                locale.usage_names(&names)
            }
        });
        write_name(&mut written, names, &name, (detail.as_deref(), cut), role);
        if tracks.bar.width > 0 {
            let share = share(list.most).unwrap_or_default();
            let bar = meter(theme, tracks.bar.width, share, ink, false);
            written.write_colored(tracks.bar.x, &bar);
        }
        // The digits of all rows stand in one column: what one of them misses is said behind it.
        let digits = tracks.amount.right().saturating_sub(1);
        written.write_right(Column::between(tracks.amount.x, digits), &amount, role);
        if row.at_least && row.amount.is_some() {
            written.write(Column::between(digits, tracks.amount.right()), "+", role);
        }
        if let Some(share) = list.all.and_then(share) {
            let share = locale.usage_share(share);
            written.write_right(tracks.share, &share, Role::TextSecondary);
        }
        let Cells { bands, primary, .. } = written;
        if let (Some(key), Some(primary)) = (key, primary) {
            self.answer(canvas, rect, (primary, &bands), key, row.chosen);
        }
    }

    fn answer(
        &self,
        canvas: &mut Canvas<'_, '_>,
        rect: Rect,
        (primary, bands): ((Rect, Role), &[crate::tui_render::controls::RowContentBand]),
        key: &str,
        chosen: bool,
    ) {
        let list = self.list.key;
        let at_it =
            matches!(self.page.cursor(), Some(Stop::Row(of, at)) if *of == list && at == key);
        let row = Pressable {
            rect,
            marks: rect.x + MARGIN,
            primary,
            bands,
            cursor: canvas.shows.place.focused && at_it,
            chosen,
        };
        row.answer(canvas, UsagePart::Row(list, key.to_owned()));
    }
}
