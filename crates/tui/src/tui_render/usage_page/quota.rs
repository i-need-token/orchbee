//! What every account may still use, a line for each: how much is used, how much of the time is gone
//! and when it starts again, and what the account used in it. The heads order the lines, and a press
//! on an allowance shows what was used in its time.

use super::canvas::{Canvas, meter, state};
use super::names::clean;
use super::rows::{MARKS, Pressable, fold, heading};
use super::{PROSE, Shows};
use crate::agent_provider::product_name;
use crate::terminal_text::{truncate_display, wrap_text};
use crate::tui_hit_map::UsagePart;
use crate::tui_render::controls::{
    ControlSurface, PointerPresentation, RowContentBand, RowFocusCue, RowTracks,
    paint_row_interaction,
};
use crate::tui_render::machine_marks::Mark;
use crate::tui_render::page_parts::{Cells, Column, GAP, MARGIN, cells, wrapped};
use crate::tui_theme::{Role, Theme};
use crate::usage_page::count::{
    Account, Counted, DAYS_A_WEEK, Length, MINUTES_A_DAY, Pace, Time, Window, minute_on_clock,
};
use crate::usage_page::layout::{Block, Section};
use crate::usage_page::quota::{Column as Head, Order, has_short, shown, unrecorded};
use crate::usage_page::{Page, Stop};
use ratatui::{
    layout::Rect,
    text::{Line, Span, Text},
};

/// Stands where nothing is known.
const NOTHING: &str = "–";
/// The fewest cells of a name with what stands behind it: other columns make room for it. It takes
/// no more than so many before the meters grow.
const NAME: u16 = 20;
const WIDEST_NAME: u16 = 44;
/// Fewer cells of what stands behind a name say nothing.
const LEAST_ABOUT: u16 = 6;
/// The cells of a meter.
const METER: u16 = 10;
const WIDEST_METER: u16 = 24;

/// The blanks between two marks and what they stand for.
const BETWEEN: u16 = 3;

/// One allowance in words.
struct Allowed {
    used: Option<f64>,
    pace: Pace,
    /// How much of its time is gone; nothing where nobody knows when that began.
    gone: Option<f64>,
    share: String,
    reset: String,
}

/// One account in words.
struct Entry<'a> {
    account: &'a Account,
    name: String,
    mark: Option<Mark>,
    /// What else is told of it, what tells it from others first.
    about: Vec<String>,
    short: Option<Allowed>,
    long: Option<Allowed>,
    tokens: String,
    told: String,
}

/// The parts of a row that are there.
#[derive(Clone, Copy)]
struct Has {
    short: bool,
    short_meter: bool,
    short_end: bool,
    long_meter: bool,
    tokens: bool,
    told: bool,
}

/// Leaves one of them out.
type Drops = fn(&mut Has);

/// Where the parts of one allowance stand; a part without cells is left out.
#[derive(Clone, Copy, Default)]
struct Group {
    meter: Column,
    share: Column,
    reset: Column,
}

struct Tracks {
    name: Column,
    /// Nothing where the page has no short allowances, or no room for them.
    short: Option<Group>,
    long: Group,
    tokens: Column,
    told: Column,
}

pub(super) struct Quota<'a> {
    entries: Vec<Entry<'a>>,
    order: Order,
    /// The heads in the order of [`Head`]'s columns.
    short: String,
    long: String,
    tracks: Tracks,
    /// What is said below the accounts.
    notes: Vec<Line<'static>>,
}

impl<'a> Quota<'a> {
    pub(super) fn of(
        shows: &Shows<'_>,
        theme: &Theme,
        (page, counted): (&Page, &'a Counted),
        width: u16,
    ) -> Self {
        let locale = shows.locale;
        let order = page.order();
        let places = shown(counted, order, page.opened(Section::Quota));
        let accounts = &counted.accounts;
        let lengths = |length: Length| {
            let windows = accounts
                .iter()
                .filter_map(move |account| account.window(length));
            windows.map(|window| window.minutes)
        };
        let weekly = lengths(Length::Long).all(|minutes| minutes == Some(WEEK));
        let entries: Vec<Entry<'_>> = places
            .into_iter()
            .map(|place| entry(shows, counted, &accounts[place], weekly))
            .collect();
        let shortest = lengths(Length::Short).next().flatten();
        let short =
            shortest.filter(|minutes| lengths(Length::Short).all(|one| one == Some(*minutes)));
        let short = short.map_or_else(
            || locale.usage_quota_head(Head::Short).to_owned(),
            |minutes| locale.usage_length(minutes),
        );
        let long = if weekly {
            locale.usage_quota_week()
        } else {
            locale.usage_quota_head(Head::Long)
        };
        let mut quota = Self {
            entries,
            order,
            short,
            long: long.to_owned(),
            tracks: Tracks {
                name: Column::default(),
                short: None,
                long: Group::default(),
                tokens: Column::default(),
                told: Column::default(),
            },
            notes: Vec::new(),
        };
        quota.tracks = quota.fitting(shows, has_short(counted), width);
        quota.notes = notes(shows, theme, counted, &quota.barred(), width);
        quota
    }

    /// The rows of what is said below the accounts.
    pub(super) fn notes(&self) -> u16 {
        u16::try_from(self.notes.len()).unwrap_or(u16::MAX)
    }

    /// The allowances that have a bar.
    fn barred(&self) -> Vec<&Allowed> {
        let has_bar = |group: &Group| group.meter.width > 0;
        let long_bars = has_bar(&self.tracks.long);
        let short_bars = self.tracks.short.as_ref().is_some_and(has_bar);
        let windows = self.entries.iter().flat_map(|entry| {
            let long = entry.long.as_ref().filter(|_| long_bars);
            [entry.short.as_ref().filter(|_| short_bars), long]
        });
        windows.flatten().collect()
    }

    /// Whether the allowances of a day at most have a place of their own.
    pub(super) const fn shows_short(&self) -> bool {
        self.tracks.short.is_some()
    }

    /// The columns on a page of `width`: what helps the least goes first where there is no room for
    /// all, but never the one the accounts are ordered by.
    fn fitting(&self, shows: &Shows<'_>, short: bool, width: u16) -> Tracks {
        let mut has = Has {
            short,
            short_meter: short,
            short_end: short,
            long_meter: true,
            tokens: true,
            told: true,
        };
        let by = self.order.by;
        let drops: [(&[Head], Drops); 6] = [
            (&[Head::Told], |has| has.told = false),
            (&[Head::Tokens], |has| has.tokens = false),
            (&[], |has| has.short_meter = false),
            (&[], |has| has.long_meter = false),
            (&[Head::ShortEnd], |has| has.short_end = false),
            (&[Head::Short, Head::ShortEnd], |has| has.short = false),
        ];
        for (heads, drop) in drops {
            if self.tracks(shows, has, METER, width).name.width >= NAME {
                break;
            }
            if !heads.contains(&by) {
                drop(&mut has);
            }
        }
        let tracks = self.tracks(shows, has, METER, width);
        let meters = u16::from(has.short_meter) + u16::from(has.long_meter);
        let spare = tracks.name.width.saturating_sub(WIDEST_NAME);
        if meters == 0 || spare == 0 {
            return tracks;
        }
        let longer = (METER + spare / meters).min(WIDEST_METER);
        self.tracks(shows, has, longer, width)
    }

    /// The columns of what a row `has`, with meters of `meter` cells, from its end to its beginning.
    fn tracks(&self, shows: &Shows<'_>, has: Has, meter: u16, width: u16) -> Tracks {
        let widest = |head: Head, value: for<'e> fn(&'e Entry<'_>) -> Option<&'e str>| {
            let values = self.entries.iter().filter_map(value).map(cells);
            // The way it is ordered has its place in every head, so that nothing moves with it.
            values
                .max()
                .unwrap_or_default()
                .max(cells(self.head(shows, head)) + 2)
        };
        let mut end = width.saturating_sub(MARGIN);
        let mut take = |there: bool, width: u16| {
            if !there {
                return Column::default();
            }
            let column = Column {
                x: end.saturating_sub(width),
                width,
            };
            end = column.x.saturating_sub(GAP);
            column
        };
        let told = take(has.told, widest(Head::Told, |entry| Some(&entry.told)));
        let tokens = take(
            has.tokens,
            widest(Head::Tokens, |entry| Some(&entry.tokens)),
        );
        let reset = take(
            true,
            widest(Head::LongEnd, |entry| Some(&entry.long.as_ref()?.reset)),
        );
        let share = widest(Head::Long, |entry| Some(&entry.long.as_ref()?.share));
        let long = level(&mut take, has.long_meter.then_some(meter), share, reset);
        let short = has.short.then(|| {
            let reset = widest(Head::ShortEnd, |entry| Some(&entry.short.as_ref()?.reset));
            let reset = take(has.short_end, reset);
            let share = widest(Head::Short, |entry| Some(&entry.short.as_ref()?.share));
            let group = level(&mut take, has.short_meter.then_some(meter), share, reset);
            take(true, MARKS.saturating_sub(GAP));
            group
        });
        Tracks {
            name: Column::between(MARGIN + MARKS, end),
            short,
            long,
            tokens,
            told,
        }
    }

    fn head(&self, shows: &Shows<'_>, head: Head) -> &str {
        match head {
            Head::Short => &self.short,
            Head::Long => &self.long,
            other => shows.locale.usage_quota_head(other),
        }
    }

    /// Paints the accounts of `counted` where `block` says.
    pub(super) fn paint(
        &self,
        canvas: &mut Canvas<'_, '_>,
        (page, counted): (&Page, &Counted),
        block: &Block,
    ) {
        heading(canvas, block, canvas.shows.locale.usage_quota());
        let mut row = block.top + 1;
        if !self.entries.is_empty() {
            self.heads(canvas, row);
            row += 1;
        }
        for entry in &self.entries {
            self.account(canvas, (page, counted), row, entry);
            row += 1;
        }
        if crate::usage_page::quota::folds(counted) {
            let open = page.opened(Section::Quota);
            let count = counted.accounts.len();
            fold(
                canvas,
                block,
                row,
                Section::Quota,
                (count, open, page.cursor()),
            );
            row += 1;
        }
        for note in &self.notes {
            canvas.line((MARGIN, row), note);
            row += 1;
        }
    }

    fn heads(&self, canvas: &mut Canvas<'_, '_>, row: u16) {
        let Tracks {
            name,
            short,
            long,
            tokens,
            told,
        } = &self.tracks;
        let group = |group: &Group, share: Head, reset: Head| {
            // Over a meter its name begins where that does, and over a number alone it ends there.
            let over = Column::between(
                if group.meter.width > 0 {
                    group.meter.x
                } else {
                    group.share.x
                },
                group.share.right(),
            );
            [
                (share, over, group.meter.width == 0),
                (reset, group.reset, false),
            ]
        };
        let mut heads = vec![(Head::Account, *name, false)];
        if let Some(short) = short {
            heads.extend(group(short, Head::Short, Head::ShortEnd));
        }
        heads.extend(group(long, Head::Long, Head::LongEnd));
        heads.extend([(Head::Tokens, *tokens, true), (Head::Told, *told, false)]);
        for (head, column, right) in heads {
            if column.width > 0 {
                self.column_head(canvas, row, (head, column, right));
            }
        }
    }

    /// The head of a column, which orders the accounts by it; the one that does says which way.
    fn column_head(
        &self,
        canvas: &mut Canvas<'_, '_>,
        row: u16,
        (head, column, right): (Head, Column, bool),
    ) {
        let theme = canvas.theme;
        let mut text = self.head(canvas.shows, head).to_owned();
        let sorts = self.order.by == head;
        if sorts {
            let glyphs = &theme.glyphs;
            text.push(' ');
            text.push_str(if self.order.rises() {
                glyphs.ascending
            } else {
                glyphs.descending
            });
        }
        let text = truncate_display(&text, usize::from(column.width), theme.glyphs.ellipsis);
        let width = cells(&text);
        let x = if right {
            column.right() - width
        } else {
            column.x
        };
        let rect = canvas.seen((x, row), (width, 1));
        if rect.is_empty() {
            return;
        }
        let part = UsagePart::Order(head);
        let pointer = canvas.pointer(rect, part.clone());
        let role = if sorts || pointer != PointerPresentation::Rest {
            Role::TextPrimary
        } else {
            Role::TextSecondary
        };
        canvas.say((x, row), x + width, &text, role);
        if pointer != PointerPresentation::Rest {
            paint_row_interaction(
                canvas.frame,
                rect,
                RowTracks::new(RowFocusCue::EnclosingFrame, rect).with_primary_role(role),
                &[],
                ControlSurface::Canvas,
                state(pointer, false, false, false),
                theme,
            );
        }
        canvas.press(rect, part);
    }

    fn account(
        &self,
        canvas: &mut Canvas<'_, '_>,
        (page, counted): (&Page, &Counted),
        row: u16,
        entry: &Entry<'_>,
    ) {
        let width = canvas.area.width;
        let rect = canvas.seen((0, row), (width, 1));
        if rect.is_empty() {
            return;
        }
        let theme = canvas.theme;
        let tracks = &self.tracks;
        // The short allowance answers for itself, and the rest of the row for the other one.
        let short = tracks.short.as_ref().map(|group| {
            let mut written = Cells::new(canvas.frame, rect, width, None, theme);
            allowed(&mut written, group, entry.short.as_ref());
            (group, written.primary, written.bands)
        });
        let mut written = Cells::new(canvas.frame, rect, width, None, theme);
        write_account(&mut written, tracks.name, entry);
        if let Some((_, share, bands)) = &short {
            let share = share.map(|(rect, role)| RowContentBand::semantic(rect, role));
            written.bands.extend(bands.iter().copied().chain(share));
        }
        allowed(&mut written, &tracks.long, entry.long.as_ref());
        written.write_right(tracks.tokens, &entry.tokens, Role::TextPrimary);
        written.write(tracks.told, &entry.told, Role::TextSecondary);
        let Cells { bands, primary, .. } = written;
        let Some(primary) = primary else {
            return;
        };

        let account = entry.account;
        let opens = |length: Length| {
            let window = account.window(length);
            window.is_some_and(|window| window.span.is_some())
        };
        let focused = canvas.shows.place.focused;
        let at = |length: Length| {
            focused
                && matches!(page.cursor(), Some(Stop::Allowance(key, of))
                    if *key == account.key && *of == length)
        };
        let shown = |length: Length| {
            matches!(&counted.time, Time::Cycle { account: key, length: of, .. }
                if *key == account.key && *of == length)
        };
        let part = |length: Length| UsagePart::Allowance(account.key.clone(), length);
        if let Some((group, Some(share), bands)) = short
            && opens(Length::Short)
            && opens(Length::Long)
        {
            // Recorded first, it keeps its cells.
            let from = rect.x + group.start() - MARKS;
            let own = Pressable {
                rect: Rect::new(from, rect.y, rect.x + group.end() - from, 1),
                marks: from,
                primary: share,
                bands: &bands,
                cursor: at(Length::Short),
                chosen: shown(Length::Short),
            };
            own.answer(canvas, part(Length::Short));
        }
        let own = if opens(Length::Long) {
            Length::Long
        } else {
            Length::Short
        };
        if opens(own) {
            let whole = Pressable {
                rect,
                marks: rect.x + MARGIN,
                primary,
                bands: &bands,
                cursor: at(own),
                chosen: shown(own),
            };
            whole.answer(canvas, part(own));
        }
    }
}

/// A week in minutes.
const WEEK: i64 = DAYS_A_WEEK * MINUTES_A_DAY;

impl Group {
    const fn start(&self) -> u16 {
        if self.meter.width > 0 {
            self.meter.x
        } else {
            self.share.x
        }
    }

    const fn end(&self) -> u16 {
        if self.reset.width > 0 {
            self.reset.right()
        } else {
            self.share.right()
        }
    }
}

/// The number of one allowance before its `reset`, and the meter before that; a name over both may
/// need more cells than they do.
fn level(
    take: &mut impl FnMut(bool, u16) -> Column,
    meter: Option<u16>,
    share: u16,
    reset: Column,
) -> Group {
    /// The cells of `~100%`.
    const LEAST: u16 = 5;
    let Some(meter) = meter else {
        return Group {
            meter: Column::default(),
            share: take(true, share.max(LEAST)),
            reset,
        };
    };
    let both = take(true, (meter + 1 + LEAST).max(share));
    Group {
        meter: Column {
            x: both.x,
            width: both.width - 1 - LEAST,
        },
        share: Column {
            x: both.right() - LEAST,
            width: LEAST,
        },
        reset,
    }
}

/// Writes the name of an account, the mark of another machine, and what tells more of it.
fn write_account(line: &mut Cells<'_, '_>, place: Column, entry: &Entry<'_>) {
    let after = if let Some(mark) = &entry.mark {
        // A long name leaves the machine half of the room, with the blank and the sign before it.
        let marked = (cells(mark.name()) + 2).min(place.width / 2);
        let named = Column {
            width: place.width - marked,
            ..place
        };
        let after = line.write(named, &entry.name, Role::TextPrimary);
        let base = line.theme.style(Role::TextSecondary);
        let mark = Line::from(mark.spans(usize::from(marked), base, None, line.theme));
        line.write_colored(after, &mark)
    } else {
        let about = entry.about.first().map_or(0, |about| cells(about) + GAP);
        let named = Column {
            width: place.width - about.min(place.width / 3),
            ..place
        };
        line.write(named, &entry.name, Role::TextPrimary)
    };
    let rest = Column::between(after + GAP, place.right());
    let between = format!(" {} ", line.theme.glyphs.middle_dot);
    let said = |parts: usize| entry.about[..parts].join(&between);
    // What tells the least is left out first.
    let every = (1..=entry.about.len()).rev();
    let about = every.map(said).find(|about| cells(about) <= rest.width);
    let about = about.unwrap_or_else(|| said(1));
    if rest.width >= LEAST_ABOUT.min(cells(&about)) {
        line.write(rest, &about, Role::TextSecondary);
    }
}

/// Writes one allowance: how much of it is used, as a bar and as a number, with a mark where its
/// time stands, and when it starts again.
fn allowed(line: &mut Cells<'_, '_>, group: &Group, allowed: Option<&Allowed>) {
    let Some(allowed) = allowed else {
        line.write_right(group.share, NOTHING, Role::TextMuted);
        return;
    };
    let theme = line.theme;
    let used = allowed.used.unwrap_or_default();
    let (ink, said) = match allowed.pace {
        Pace::Even => (Role::TextSecondary, Role::TextPrimary),
        Pace::Ahead => (Role::StatusWarning, Role::TextPrimary),
        Pace::Scarce => (Role::StatusError, Role::StatusError),
    };
    if group.meter.width > 0 {
        let bar = meter(theme, group.meter.width, used, theme.style(ink), true);
        line.write_colored(group.meter.x, &bar);
        if let Some(gone) = allowed.gone {
            let at = (gone * f64::from(group.meter.width - 1)).round() as u16;
            let x = line.row.x + group.meter.x + at;
            let style = theme.style(Role::TextPrimary);
            let buffer = line.frame.buffer_mut();
            buffer.set_string(x, line.row.y, theme.glyphs.vertical_rule, style);
        }
    }
    line.write_right(group.share, &allowed.share, said);
    line.write(group.reset, &allowed.reset, Role::TextSecondary);
}

fn entry<'a>(
    shows: &Shows<'_>,
    counted: &Counted,
    account: &'a Account,
    weekly: bool,
) -> Entry<'a> {
    let locale = shows.locale;
    let now = counted.question.minute;
    let minute = |at: u64| minute_on_clock(&counted.question.local, at);
    let name = shows.account(counted, account);
    let folder = clean(&account.name);
    let agent = clean(product_name(&account.agent));
    let plan = account.plan.as_deref().map(|plan| {
        let mut letters = clean(plan).chars().collect::<Vec<char>>();
        if let Some(first) = letters.first_mut() {
            first.make_ascii_uppercase();
        }
        letters.into_iter().collect::<String>()
    });
    let length = account.long.as_ref().and_then(|window| window.minutes);
    let about = [
        Some(if name == folder { agent } else { folder }),
        plan,
        account.models.as_deref().map(clean),
        length
            .filter(|_| !weekly)
            .map(|minutes| locale.usage_length(minutes)),
    ]
    .into_iter()
    .flatten()
    .collect();
    let words = |window: &Window| {
        let share = window.used.map_or_else(
            || NOTHING.to_owned(),
            |used| {
                let about = if window.estimated { "~" } else { "" };
                format!("{about}{}", locale.usage_share(used))
            },
        );
        Allowed {
            used: window.used,
            pace: window.pace(account.told.map(minute), now),
            gone: window.span.map(|span| {
                let gone = (now - span.from) as f64 / span.minutes().max(1) as f64;
                gone.clamp(0.0, 1.0)
            }),
            share,
            reset: window
                .span
                .map_or_else(String::new, |span| locale.usage_reset(span.to, now)),
        }
    };
    let windows = [&account.short, &account.long];
    Entry {
        account,
        name,
        mark: account
            .machine
            .machine()
            .map(|_| Mark::of(shows.client, &account.machine)),
        about,
        short: account.short.as_ref().map(words),
        long: account.long.as_ref().map(words),
        tokens: account
            .tokens
            .map_or_else(String::new, |tokens| locale.usage_tokens(tokens)),
        told: match account.told {
            Some(told) => locale.usage_told(minute(told), now),
            None if windows
                .into_iter()
                .flatten()
                .any(|window| window.estimated && window.used.is_some()) =>
            {
                locale.usage_quota_estimated().to_owned()
            }
            None => NOTHING.to_owned(),
        },
    }
}

/// What the marks on the bars of the allowances in `barred` say, and what no record tells.
fn notes(
    shows: &Shows<'_>,
    theme: &Theme,
    counted: &Counted,
    barred: &[&Allowed],
    width: u16,
) -> Vec<Line<'static>> {
    let locale = shows.locale;
    let windows = || {
        let accounts = counted.accounts.iter();
        accounts.flat_map(|account| [(account, &account.short), (account, &account.long)])
    };
    let mut estimated: Vec<String> = Vec::new();
    for (account, _) in
        windows().filter(|(_, window)| window.as_ref().is_some_and(|it| it.estimated))
    {
        let name = clean(product_name(&account.agent));
        if !estimated.contains(&name) {
            estimated.push(name);
        }
    }
    let unknown: Vec<String> = unrecorded(counted)
        .map(|agent| product_name(agent).to_owned())
        .collect();
    let says = [
        (!estimated.is_empty()).then(|| locale.usage_quota_estimates(&estimated)),
        (!unknown.is_empty()).then(|| locale.usage_quota_unknown(&unknown)),
    ];
    let width = width.saturating_sub(2 * MARGIN).min(PROSE);
    let says = says.into_iter().flatten();
    legend(shows, theme, barred, width)
        .into_iter()
        .chain(says.flat_map(|says| wrapped(says, Role::TextSecondary, width, theme)))
        .collect()
}

/// What the line across a bar and the colors of one stand for, as far as any allowance in `barred`
/// has them, beside each other where that fits.
fn legend(shows: &Shows<'_>, theme: &Theme, barred: &[&Allowed], width: u16) -> Vec<Line<'static>> {
    let (glyphs, locale) = (&theme.glyphs, shows.locale);
    let colored = theme.data.colored();
    let mark = |sign: &'static str, role: Role, says: &'static str| {
        let says = Span::styled(says, theme.style(Role::TextSecondary));
        if sign.is_empty() {
            return Line::from(says);
        }
        Line::from(vec![
            Span::styled(sign, theme.style(role)),
            " ".into(),
            says,
        ])
    };
    // Without colors a bar says by its line alone that it runs ahead.
    let sign = if colored { glyphs.data_sign } else { "" };
    let has = |pace: Pace| barred.iter().any(|it| it.pace == pace);
    let line = barred.iter().any(|it| it.gone.is_some()).then(|| {
        let says = locale.usage_quota_gone();
        mark(glyphs.vertical_rule, Role::TextPrimary, says)
    });
    let ahead =
        has(Pace::Ahead).then(|| mark(sign, Role::StatusWarning, locale.usage_quota_ahead()));
    let scarce = (colored && has(Pace::Scarce))
        .then(|| mark(sign, Role::StatusError, locale.usage_quota_scarce()));
    let marks: Vec<Line<'static>> = [line, ahead, scarce].into_iter().flatten().collect();
    if marks.is_empty() {
        return marks;
    }
    let blanks = " ".repeat(usize::from(BETWEEN));
    let mut beside = Line::default();
    for (at, mark) in marks.iter().enumerate() {
        if at > 0 {
            beside.push_span(blanks.clone());
        }
        beside.extend(mark.iter().cloned());
    }
    if beside.width() <= usize::from(width) {
        vec![beside]
    } else {
        wrap_text(&Text::from(marks), width).lines
    }
}
