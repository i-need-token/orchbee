//! Codex renders a timed usage error as a red history entry and puts the cursor
//! back in the composer, empty or holding a draft. Only the latest visible entry can arm a resume;
//! an unmarked cell after it cannot start a turn and does not replace it.
//!
//! The composer and its footer are known by how Codex draws them, not by their words: the catalog
//! names models and efforts, a person orders the status items and remaps the keys, and Codex
//! rewords its hints.
use std::{borrow::Cow, ops::Range};

use orchbee_local_runtime::{LocalClock, LocalTime};
use orchbee_terminal_protocol::{
    COLOR_DEFAULT, TerminalTextCell, TerminalTextFrame, TerminalTextRow, terminal_palette_index,
};

const BOLD: u16 = 1;
const FAINT: u16 = 1 << 2;
/// The hints of a side conversation's composer and of a sub-agent's, which takes no input. Nothing
/// else about an empty one tells it from the main conversation's.
const OTHER_CONVERSATIONS: [&str; 2] = [
    "Ask a follow-up question",
    "Viewing sub-agent — direct input is disabled",
];
const MAX_NOTICE_ROWS: usize = 12;
/// The most rows of status and hints Codex draws under its composer.
const MAX_FOOTER_ROWS: usize = 4;
/// Over a scrolled transcript Codex leaves the label of its Vim keys out where the hint row has no
/// room for it and the label of the conversation's mode beside it. This many blank cells in a row
/// are room for the longest pair, `INSERT | Goal hit usage limits (/goal resume)`.
const VIM_LABEL_ROOM: usize = 48;
const MINUTE_MS: u64 = 60_000;
const MAX_WAIT_MS: u64 = 8 * 24 * 60 * MINUTE_MS;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct RetryTime {
    date: Option<(u16, u16, u16)>,
    hour: u16,
    minute: u16,
}

/// When a notice whose origin was not seen says its time is over.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Reset {
    At(u64),
    Passed,
    /// Later than a resume waits for.
    TooFar,
    /// The clock of its machine skips that minute, or shows it twice.
    ClockChange,
}

/// Rows of a frame, down to the one before `end`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct Rows {
    first: usize,
    end: usize,
}

/// What the composer held when the reset came due.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Input {
    /// Only a hint, so the prompt is typed into the composer.
    Empty,
    /// Text a person typed and has not sent. It is submitted as it stands.
    Draft,
}

/// Why the usage-limit notice that ends the transcript cannot be used.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Unread {
    /// The cursor is in no composer that would send the conversation's next message.
    Composer,
    /// Something other than Codex's status and hints is under the composer.
    Footer,
    /// The notice names no time that can be read.
    Time,
}

pub(super) enum Composer {
    Clear,
    Quota {
        retry: RetryTime,
        input: Input,
        /// The rows from the notice down to the cursor's.
        rows: Rows,
    },
    /// The transcript is scrolled away from its end, over a live composer. Esc takes it back while
    /// these rows stand, from Codex's offer of that down to the cursor's; none where Esc would do
    /// more than that, or may.
    Away(Option<Rows>),
    Unread(Unread),
}

/// What ends the visible transcript.
enum Latest {
    /// A usage-limit notice from this row, its rows joined into one line, and whether a list opened
    /// over the composer takes Enter for its marked row.
    Limit {
        first: usize,
        message: String,
        listed: bool,
    },
    /// Codex's offer, in this row, to go back to the end of the transcript with Esc.
    Away(usize),
    /// A message, or the welcome card.
    Other,
}

impl From<Rows> for Range<usize> {
    fn from(rows: Rows) -> Self {
        rows.first..rows.end
    }
}

impl RetryTime {
    /// The deadline of a notice that came up after `observed_before`. A time without a date means
    /// today on the clock `there`, so that evidence has to come from the same day there.
    pub(super) fn deadline(self, there: LocalTime, now: u64, observed_before: u64) -> Option<u64> {
        if self.date.is_none() {
            let elapsed = now.saturating_sub(observed_before);
            if date(there, there.now.checked_sub(elapsed)?)? != date(there, there.now)? {
                return None;
            }
        }
        match self.reset(there, now) {
            Reset::At(deadline) => Some(deadline),
            Reset::Passed | Reset::TooFar | Reset::ClockChange => None,
        }
    }

    /// When the time this notice names is over, whenever it came up.
    pub(super) fn reset(self, there: LocalTime, now: u64) -> Reset {
        if let Some(at) = self.over(there) {
            return if at <= now {
                Reset::Passed
            } else if at - now <= MAX_WAIT_MS {
                Reset::At(at)
            } else {
                Reset::TooFar
            };
        }
        // The zone is known for some days around the present alone.
        let day = |unix_milliseconds| self.date.zip(date(there, unix_milliseconds));
        if day(there.now).is_some_and(|(at, today)| at < today) {
            Reset::Passed
        } else if day(there.now.saturating_add(MAX_WAIT_MS)).is_some_and(|(at, last)| at > last) {
            Reset::TooFar
        } else {
            Reset::ClockChange
        }
    }

    /// Codex prints the time to the minute as the clock `there`, on its own machine, will show it.
    /// Wait through that minute so the time it rounded down has passed.
    fn over(self, there: LocalTime) -> Option<u64> {
        let (year, month, day) = match self.date {
            Some(date) => date,
            None => date(there, there.now)?,
        };
        let minute = there.unix_milliseconds_at(LocalClock {
            year,
            month,
            day,
            hour: self.hour,
            minute: self.minute,
        })?;
        minute.checked_add(MINUTE_MS)
    }
}

/// The day the clock `there` shows at `unix_milliseconds`.
fn date(there: LocalTime, unix_milliseconds: u64) -> Option<(u16, u16, u16)> {
    let clock = there.clock_at(unix_milliseconds)?;
    Some((clock.year, clock.month, clock.day))
}

pub(super) fn composer(frame: &TerminalTextFrame) -> Option<Composer> {
    // Codex renders its conversation in either terminal buffer.
    if frame.route.base_revision.is_some() {
        return None;
    }
    if takes_text(frame) {
        let rows = conversation(&frame.rows, usize::from(frame.cursor.column));
        return composer_at(&rows, usize::from(frame.cursor.row));
    }
    // A picker or another view took the composer's place.
    let rows = conversation(&frame.rows, 0);
    matches!(latest(&rows)?, Latest::Limit { .. }).then_some(Composer::Unread(Unread::Composer))
}

fn takes_text(frame: &TerminalTextFrame) -> bool {
    frame.cursor.visible && frame.interaction.bracketed_paste()
}

/// The rows of the conversation at a column. Codex can show a document, another conversation or
/// its list of Agents beside it, behind a line down the whole screen.
fn conversation(rows: &[TerminalTextRow], column: usize) -> Cow<'_, [TerminalTextRow]> {
    let line = |column: &usize| {
        rows.iter().all(|row| {
            row.cells
                .get(*column)
                .is_some_and(|cell| cell.text.as_ref() == "│")
        })
    };
    let width = rows.first().map_or(0, |row| row.cells.len());
    let column = column.min(width);
    let left = (0..column).rev().find(line).map_or(0, |line| line + 1);
    let right = (column..width).find(line).unwrap_or(width);
    if left == 0 && right == width {
        return Cow::Borrowed(rows);
    }
    rows.iter()
        .map(|row| TerminalTextRow {
            index: row.index,
            flags: row.flags,
            prompt_class: row.prompt_class,
            cells: row.cells.get(left..right).unwrap_or_default().to_vec(),
        })
        .collect()
}

/// The current turn's visible interrupt hint. A working title can lag behind the
/// transcript, so it does not by itself prove that a new turn replaced a notice.
pub(super) fn active_turn(frame: &TerminalTextFrame) -> bool {
    if frame.route.base_revision.is_some() || !takes_text(frame) {
        return false;
    }
    let rows = conversation(&frame.rows, usize::from(frame.cursor.column));
    let Some(above) = rows.get(..usize::from(frame.cursor.row)) else {
        return false;
    };
    latest_entry(above).is_some_and(|(_, entry)| {
        let Some(first) = entry.first() else {
            return false;
        };
        let line = row_text(first);
        let Some((label, duration)) = line
            .trim_end()
            .split_once("s • esc to interrupt)")
            .and_then(|(prefix, _)| prefix.rsplit_once(" ("))
        else {
            return false;
        };
        !label.trim().is_empty()
            && duration
                .split_ascii_whitespace()
                .last()
                .is_some_and(|seconds| digits(seconds).is_some())
    })
}

fn composer_at(rows: &[TerminalTextRow], cursor: usize) -> Option<Composer> {
    let below = rows.get(cursor + 1..)?;
    let through = &rows[..=cursor];
    let start = prompt_start(through);
    let latest = latest(&rows[..start.unwrap_or(cursor)])?;
    let from = |first| Rows {
        first,
        end: cursor + 1,
    };
    let input = start.and_then(|start| input_state(&through[start..]));
    let footer = footer(below);
    match latest {
        Latest::Limit {
            first,
            message,
            listed,
        } => {
            let input = input
                .filter(|input| !listed && (*input == Input::Draft || !vim_normal_mode(below)));
            Some(match (input, footer, retry_time(&message)) {
                (None, _, _) => Composer::Unread(Unread::Composer),
                (_, false, _) => Composer::Unread(Unread::Footer),
                (_, _, None) => Composer::Unread(Unread::Time),
                (Some(input), true, Some(retry)) => Composer::Quota {
                    retry,
                    input,
                    rows: from(first),
                },
            })
        }
        Latest::Away(first) => input
            .filter(|_| footer)
            .map(|input| Composer::Away(esc_only_goes_back(below, input).then(|| from(first)))),
        // Only an empty composer ends an observed turn. A draft at a later entry is not recognized.
        Latest::Other => (footer && input == Some(Input::Empty)).then_some(Composer::Clear),
    }
}

fn latest(mut above: &[TerminalTextRow]) -> Option<Latest> {
    let (earlier, entry) = latest_entry(above)?;
    // The row above the offer is whatever the transcript was scrolled to, a blank one or not.
    if let Some((row, scrolled)) = entry.split_last()
        && way_back(row)
    {
        return row_text(row)
            .split_ascii_whitespace()
            .any(|word| word == "esc")
            .then_some(Latest::Away(earlier.len() + scrolled.len()));
    }
    let mut unmarked_rows = 0;
    let mut over_hint = false;
    let mut listed = false;
    loop {
        let (earlier, entry) = latest_entry(above)?;
        let lead = first_text_cell(entry.first()?)?;
        let red = matches!(terminal_palette_index(lead.style.foreground), Some(1 | 9));
        let error = lead.text.as_ref() == "■";
        if red || error {
            if !red || !error || entry.len() > MAX_NOTICE_ROWS {
                return None;
            }
            let message = entry
                .iter()
                .map(row_text)
                .map(|row| row.trim().to_owned())
                .collect::<Vec<_>>()
                .join(" ");
            return message
                .to_ascii_lowercase()
                .contains("usage limit")
                .then_some(Latest::Limit {
                    first: earlier.len(),
                    message,
                    listed,
                });
        }
        if let Some(option) = entry.iter().find_map(marked_option) {
            // Codex lists what a person can do about a limit by number, over a faint line of keys,
            // and leaves Enter to a composer with text. Suggestions for a draft take it.
            listed |= !(over_hint && numbered(&option));
        } else if matches!(lead.text.as_ref(), "›" | "»" | "•" | "◦")
            || entry
                .iter()
                .take(MAX_NOTICE_ROWS)
                .any(|row| row_text(row).contains(">_ OpenAI Codex (v"))
        {
            // A new baseline needs a visible Codex message marker or welcome card.
            return (!listed).then_some(Latest::Other);
        } else {
            // Every turn starts with a marked entry, so an unmarked one, such as a
            // generated image that Codex flushes after the turn's error, leaves the
            // entry above it as the latest. An empty spacer or the tail of a clipped
            // entry has none above it.
            unmarked_rows += entry.len();
            if unmarked_rows > MAX_NOTICE_ROWS {
                return None;
            }
        }
        over_hint = entry.iter().flat_map(|row| &row.cells).all(blank_or_faint);
        above = earlier;
    }
}

/// Codex's centered offer to go back to the end of a transcript that is scrolled away from it. It
/// names the key for that, which a person can remap.
fn way_back(row: &TerminalTextRow) -> bool {
    let left = row.cells.iter().take_while(|cell| blank_cell(cell)).count();
    let right = row.cells.iter().rev().take_while(|cell| blank_cell(cell));
    left > 2
        && left.abs_diff(right.count()) <= 1
        && row.cells.iter().any(|cell| cell.text.as_ref() == "↓")
}

/// The text of a list's marked row. The same mark is faint at a message Codex has sent.
fn marked_option(row: &TerminalTextRow) -> Option<String> {
    let marker = prompt_marker(row)?;
    (row.cells[marker].style.flags & FAINT == 0).then(|| cells_text(&row.cells[marker + 2..]))
}

fn numbered(option: &str) -> bool {
    option
        .split_once(". ")
        .is_some_and(|(number, _)| digits(number).is_some())
}

/// The rows before the latest entry, and the entry.
fn latest_entry(above: &[TerminalTextRow]) -> Option<(&[TerminalTextRow], &[TerminalTextRow])> {
    let last = above.iter().rposition(|row| !separates(row))?;
    let first = above[..last]
        .iter()
        .rposition(separates)
        .map_or(0, |row| row + 1);
    Some((&above[..first], &above[first..=last]))
}

/// A blank row, or the rule Codex draws around its composer where it does not know the terminal's
/// background.
fn separates(row: &TerminalTextRow) -> bool {
    row.cells
        .iter()
        .all(|cell| blank_cell(cell) || cell.text.as_ref() == "─")
}

fn blank_cell(cell: &TerminalTextCell) -> bool {
    cell.text.trim().is_empty()
}

fn blank_or_faint(cell: &TerminalTextCell) -> bool {
    blank_cell(cell) || cell.style.flags & FAINT != 0
}

fn blank_row(row: &TerminalTextRow) -> bool {
    row.cells.iter().all(blank_cell)
}

fn first_text_cell(row: &TerminalTextRow) -> Option<&TerminalTextCell> {
    row.cells.iter().find(|cell| !blank_cell(cell))
}

fn row_text(row: &TerminalTextRow) -> String {
    cells_text(&row.cells)
}

fn cells_text(cells: &[TerminalTextCell]) -> String {
    let mut text = String::new();
    for cell in cells.iter().filter(|cell| cell.width != 2) {
        text.push_str(if cell.text.is_empty() {
            " "
        } else {
            &cell.text
        });
    }
    text
}

/// The column of a composer prompt: its glyph at the left edge, then a blank cell.
fn prompt_marker(row: &TerminalTextRow) -> Option<usize> {
    let marker = row.cells.iter().position(|cell| !blank_cell(cell))?;
    (marker <= 1
        && matches!(row.cells[marker].text.as_ref(), "›" | "»")
        && row.cells.get(marker + 1).is_some_and(blank_cell))
    .then_some(marker)
}

/// A line that continues a draft: its text starts under the prompt's text.
fn indented(row: &TerminalTextRow) -> bool {
    row.cells
        .iter()
        .position(|cell| !blank_cell(cell))
        .is_some_and(|column| column >= 2)
}

/// Where the composer's prompt row is among the rows down to the cursor's. The draft lines after
/// the prompt are indented under it, and blank lines may sit between them.
fn prompt_start(rows: &[TerminalTextRow]) -> Option<usize> {
    for (index, row) in rows.iter().enumerate().rev() {
        if prompt_marker(row).is_some() {
            return Some(index);
        }
        if !blank_row(row) && !indented(row) {
            return None;
        }
    }
    None
}

/// The composer's input from its prompt row down to the cursor's: a faint hint alone, or text a
/// person typed.
fn input_state(lines: &[TerminalTextRow]) -> Option<Input> {
    let (first, rest) = lines.split_first()?;
    let marker = prompt_marker(first)?;
    // Codex dims the prompt while it takes no input, and its other inputs have no bold one. A
    // search from the hint row holds the cursor outside the composer's fill.
    if first.cells[marker].style.flags & (BOLD | FAINT) != BOLD
        || rest.iter().any(|row| background(row) != background(first))
    {
        return None;
    }
    let body = &first.cells[marker + 2..];
    if std::iter::once(body)
        .chain(rest.iter().map(|row| row.cells.as_slice()))
        .flatten()
        .any(|cell| !blank_or_faint(cell))
    {
        return Some(Input::Draft);
    }
    let hint = cells_text(body);
    let hint = hint.trim_end();
    // A narrow screen cuts the hint.
    let other = OTHER_CONVERSATIONS
        .iter()
        .any(|other| other.starts_with(hint));
    (rest.is_empty() && !hint.is_empty() && !other).then_some(Input::Empty)
}

fn background(row: &TerminalTextRow) -> u32 {
    row.cells
        .first()
        .map_or(COLOR_DEFAULT, |cell| cell.style.background)
}

/// Whether only the rest of a draft and Codex's status and hints are under the cursor's row. All of
/// them are inset, and the status and hints are the last few rows.
fn footer(below: &[TerminalTextRow]) -> bool {
    below.iter().all(|row| separates(row) || indented(row))
        && latest_entry(below).is_none_or(|(_, footer)| {
            footer.len() <= MAX_FOOTER_ROWS && !footer.iter().any(side_conversation)
        })
}

/// The bold label that starts the hint row of a side conversation.
fn side_conversation(row: &TerminalTextRow) -> bool {
    first_text_cell(row).is_some_and(|cell| cell.style.flags & BOLD != 0)
        && row_text(row).trim_start().starts_with("Side ")
}

/// In the normal mode of Codex's Vim keys the characters of the prompt can run as commands.
fn vim_normal_mode(below: &[TerminalTextRow]) -> bool {
    vim_label(below, "NORMAL")
}

/// Whether Codex labels its hint row with this mode of its Vim keys.
fn vim_label(below: &[TerminalTextRow], mode: &str) -> bool {
    below.iter().any(|row| {
        row_text(row)
            .split_ascii_whitespace()
            .any(|word| word == mode)
    })
}

/// Whether Esc does nothing here but take a scrolled transcript back to its end. The first Esc in
/// the insert or replace mode of Codex's Vim keys goes to normal mode instead and leaves the
/// transcript where it is. In normal mode it also puts a hint in the label's place, which is what
/// keeps the prompt out of an empty composer. Without a label the keys are off only where the
/// label had room.
fn esc_only_goes_back(below: &[TerminalTextRow], input: Input) -> bool {
    if vim_label(below, "INSERT") || vim_label(below, "REPLACE") {
        return false;
    }
    if vim_normal_mode(below) {
        return input == Input::Draft;
    }
    below
        .iter()
        .rfind(|row| !separates(row))
        .is_some_and(|row| {
            row.cells
                .split(|cell| !blank_cell(cell))
                .any(|blank| blank.len() >= VIM_LABEL_ROOM)
        })
}

fn retry_time(message: &str) -> Option<RetryTime> {
    let body = message
        .strip_prefix("■ You’ve hit your usage limit")
        .or_else(|| message.strip_prefix("■ You've hit your usage limit"))?;
    if !body.starts_with('.') && !body.starts_with(" for ") {
        return None;
    }
    let (_, retry) = body
        .rsplit_once(" try again at ")
        .or_else(|| body.rsplit_once(" Try again at "))?;
    let fields: Vec<_> = retry.strip_suffix('.')?.split_ascii_whitespace().collect();
    let (date, clock, period) = match fields.as_slice() {
        [clock, period] => (None, *clock, *period),
        [month, day, year, clock, period] => {
            let month = [
                "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
            ]
            .iter()
            .position(|name| name == month)?;
            let day = day.strip_suffix(',')?;
            let (day, suffix) = day.split_at_checked(day.len().checked_sub(2)?)?;
            let day = digits(day)?;
            let ordinal = match (day % 100, day % 10) {
                (11..=13, _) => "th",
                (_, 1) => "st",
                (_, 2) => "nd",
                (_, 3) => "rd",
                _ => "th",
            };
            if !(1..=31).contains(&day) || suffix != ordinal || year.len() != 4 {
                return None;
            }
            let date = (digits(year)?, u16::try_from(month + 1).ok()?, day);
            (Some(date), *clock, *period)
        }
        _ => return None,
    };
    let (hour, minute) = clock.split_once(':')?;
    if hour.len() > 2 || minute.len() != 2 {
        return None;
    }
    let (hour, minute) = (digits(hour)?, digits(minute)?);
    if !(1..=12).contains(&hour) || minute >= 60 {
        return None;
    }
    let half_day = match period {
        "AM" => 0,
        "PM" => 12,
        _ => return None,
    };
    Some(RetryTime {
        date,
        hour: hour % 12 + half_day,
        minute,
    })
}

fn digits(value: &str) -> Option<u16> {
    value
        .bytes()
        .all(|byte| byte.is_ascii_digit())
        .then(|| value.parse().ok())
        .flatten()
}

#[cfg(test)]
mod tests;
