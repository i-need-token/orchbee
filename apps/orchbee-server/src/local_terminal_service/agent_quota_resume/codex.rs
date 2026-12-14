//! Codex renders a timed usage error as a red history entry and puts the cursor
//! back in the composer, empty or holding a draft. Only the latest visible entry can arm a resume;
//! an unmarked cell after it cannot start a turn and does not replace it.
use orchbee_local_runtime::{LocalClock, local_clock, unix_milliseconds_at_local};
use orchbee_terminal_protocol::{
    TerminalTextCell, TerminalTextFrame, TerminalTextRow, terminal_palette_index,
};

const FAINT: u16 = 1 << 2;
const EMPTY_COMPOSER: &str = "Ask Codex to do anything";
const MAX_NOTICE_ROWS: usize = 12;
const MAX_FOOTER_ROWS: usize = 6;
const MINUTE_MS: u64 = 60_000;
const MAX_WAIT_MS: u64 = 8 * 24 * 60 * MINUTE_MS;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) struct RetryTime {
    date: Option<(u16, u16, u16)>,
    hour: u16,
    minute: u16,
}

/// What the composer held when the reset came due.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Input {
    /// Only the placeholder, so the prompt is typed into the composer.
    Empty,
    /// Text a person typed and has not sent. It is submitted as it stands.
    Draft,
}

pub(super) enum Composer {
    Clear,
    Quota { retry: RetryTime, input: Input },
}

impl RetryTime {
    /// Codex prints the host-local time to the minute. Wait through that minute so
    /// the time it rounded down has passed. A time without a date means today.
    pub(super) fn deadline(self, now: u64, observed_before: u64) -> Option<u64> {
        let (year, month, day) = match self.date {
            Some(date) => date,
            None => {
                let today = local_clock(now)?;
                let since = local_clock(observed_before)?;
                if (since.year, since.month, since.day) != (today.year, today.month, today.day) {
                    return None;
                }
                (today.year, today.month, today.day)
            }
        };
        let minute = unix_milliseconds_at_local(LocalClock {
            year,
            month,
            day,
            hour: self.hour,
            minute: self.minute,
        })?;
        let deadline = minute.checked_add(MINUTE_MS)?;
        (deadline > now && deadline - now <= MAX_WAIT_MS).then_some(deadline)
    }
}

pub(super) fn composer(frame: &TerminalTextFrame) -> Option<Composer> {
    // Codex renders its conversation in either terminal buffer.
    if frame.route.base_revision.is_some()
        || !frame.cursor.visible
        || !frame.interaction.bracketed_paste()
    {
        return None;
    }
    let cursor = usize::from(frame.cursor.row);
    let (above, rest) = frame.rows.split_at_checked(cursor)?;
    let (cursor_row, below) = rest.split_first()?;
    composer_rows(above, cursor_row, below)
}

/// The current turn's visible interrupt hint. A working title can lag behind the
/// transcript, so it does not by itself prove that a new turn replaced a notice.
pub(super) fn active_turn(frame: &TerminalTextFrame) -> bool {
    if frame.route.base_revision.is_some()
        || !frame.cursor.visible
        || !frame.interaction.bracketed_paste()
    {
        return false;
    }
    let Some(above) = frame.rows.get(..usize::from(frame.cursor.row)) else {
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

fn composer_rows(
    above: &[TerminalTextRow],
    cursor_row: &TerminalTextRow,
    below: &[TerminalTextRow],
) -> Option<Composer> {
    let start = prompt_start(above, cursor_row)?;
    let (history, draft) = above.split_at(start);
    let lines: Vec<&TerminalTextRow> = draft.iter().chain([cursor_row]).collect();
    let input = input_state(&lines)?;
    let footer = footer_start(below)?;
    if !normal_footer(&below[footer..]) {
        return None;
    }
    let mut above = history;
    let mut unmarked_rows = 0;
    loop {
        let (earlier, entry) = latest_entry(above)?;
        let [first, ..] = entry else {
            return None;
        };
        let lead = first_text_cell(first)?;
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
            return retry_time(&message).map(|retry| Composer::Quota { retry, input });
        }
        // A new baseline needs a visible Codex message marker or welcome card.
        if matches!(lead.text.as_ref(), "›" | "»" | "•" | "◦")
            || entry
                .iter()
                .take(MAX_NOTICE_ROWS)
                .any(|row| row_text(row).contains(">_ OpenAI Codex (v"))
        {
            // Only an empty composer ends an observed turn. A draft at a later entry is not recognized.
            return (input == Input::Empty).then_some(Composer::Clear);
        }
        // Every turn starts with a marked entry, so an unmarked one, such as a
        // generated image that Codex flushes after the turn's error, leaves the
        // entry above it as the latest. An empty spacer or the tail of a clipped
        // entry has none above it.
        unmarked_rows += entry.len();
        if unmarked_rows > MAX_NOTICE_ROWS {
            return None;
        }
        above = earlier;
    }
}

/// The rows before the latest entry, and the entry.
fn latest_entry(above: &[TerminalTextRow]) -> Option<(&[TerminalTextRow], &[TerminalTextRow])> {
    let last = above.iter().rposition(|row| !blank_row(row))?;
    let first = above[..last]
        .iter()
        .rposition(blank_row)
        .map_or(0, |blank| blank + 1);
    Some((&above[..first], &above[first..=last]))
}

fn blank_cell(cell: &TerminalTextCell) -> bool {
    cell.text.trim().is_empty()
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

/// Where the composer's prompt row begins among the rows above the cursor's row. The draft
/// lines after the prompt are indented under it, and blank lines may sit between them.
fn prompt_start(above: &[TerminalTextRow], cursor_row: &TerminalTextRow) -> Option<usize> {
    if prompt_marker(cursor_row).is_some() {
        return Some(above.len());
    }
    for (index, row) in above.iter().enumerate().rev() {
        if prompt_marker(row).is_some() {
            return Some(index);
        }
        if !blank_row(row) && !indented(row) {
            return None;
        }
    }
    None
}

/// The composer's input from its prompt line and the draft lines after it: the placeholder
/// alone, or text a person typed.
fn input_state(lines: &[&TerminalTextRow]) -> Option<Input> {
    let (first, rest) = lines.split_first()?;
    let marker = prompt_marker(first)?;
    let first_body = &first.cells[marker + 2..];
    if rest.is_empty()
        && cells_text(first_body).trim_end() == EMPTY_COMPOSER
        && first_body
            .iter()
            .all(|cell| blank_cell(cell) || cell.style.flags & FAINT != 0)
    {
        return Some(Input::Empty);
    }
    std::iter::once(first_body)
        .chain(rest.iter().map(|row| row.cells.as_slice()))
        .flatten()
        .any(|cell| !blank_cell(cell) && cell.style.flags & FAINT == 0)
        .then_some(Input::Draft)
}

/// Where the footer starts below the composer. Only blank and draft lines may come before it.
fn footer_start(below: &[TerminalTextRow]) -> Option<usize> {
    for (index, row) in below.iter().enumerate() {
        let line = row_text(row);
        if shortcut_row(&line) || model_status(&line) {
            return Some(index);
        }
        if !blank_row(row) && !indented(row) {
            return None;
        }
    }
    below.iter().all(blank_row).then_some(below.len())
}

fn normal_footer(rows: &[TerminalTextRow]) -> bool {
    let mut rows = rows.iter().enumerate().filter(|(_, row)| !blank_row(row));
    let Some((mut previous_index, mut previous)) = rows.next() else {
        return true;
    };
    let status = row_text(previous);
    if shortcut_row(&status) {
        return rows.next().is_none();
    }
    if !model_status(&status) {
        return false;
    }
    for (offset, (index, row)) in (&mut rows).enumerate() {
        let line = row_text(row);
        if shortcut_row(&line) {
            return rows.next().is_none();
        }
        if offset >= MAX_FOOTER_ROWS - 1
            || index != previous_index + 1
            || !line.starts_with("  ")
            || !continues_wrapped_row(previous, row)
        {
            return false;
        }
        (previous_index, previous) = (index, row);
    }
    true
}

fn shortcut_row(line: &str) -> bool {
    let Some(line) = line.strip_prefix("  ") else {
        return false;
    };
    let line = line.trim_end();
    let (hints, warnings) = match line.split_once("  ") {
        Some((hints, rest)) => (hints, Some(rest.trim_start())),
        None => (line, None),
    };
    matches!(
        hints,
        "? for shortcuts" | "← for agents · ? for shortcuts" | "← for agents"
    ) && warnings.is_none_or(warnings_hint)
}

/// Codex right-aligns its retained warnings on the shortcut row, for example
/// `⚠ 7 warnings · f2 to view`.
fn warnings_hint(text: &str) -> bool {
    let Some(text) = text.strip_prefix('⚠') else {
        return false;
    };
    let text = text.strip_prefix('\u{fe0f}').unwrap_or(text);
    let fields: Vec<_> = text.split_ascii_whitespace().collect();
    matches!(
        fields.as_slice(),
        [count, "warning" | "warnings", "·", _key, "to", "view"] if digits(count).is_some()
    )
}

fn model_status(line: &str) -> bool {
    let Some(line) = line.strip_prefix("  ") else {
        return false;
    };
    let model = line.split_once(" · ").map_or(line, |(model, _)| model);
    let mut fields = model.split_ascii_whitespace();
    let Some(name) = fields.next() else {
        return false;
    };
    let Some(version) = name
        .strip_prefix("GPT-")
        .or_else(|| name.strip_prefix("gpt-"))
    else {
        return false;
    };
    // Codex takes the model's display name from its catalog, where a name can hold
    // several words. It prints the effort and service tier as lowercase words, and
    // the catalog decides which words those are, so they are not listed here.
    version.starts_with(|ch: char| ch.is_ascii_digit())
        && version
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-'))
        && fields
            .skip_while(|field| field.starts_with(|ch: char| ch.is_ascii_uppercase()))
            .all(|field| {
                field
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte == b'-')
            })
}

/// A wrapped status uses the continuation only if its first word could not fit
/// in the space that remained on the preceding row.
fn continues_wrapped_row(previous: &TerminalTextRow, next: &TerminalTextRow) -> bool {
    let Some(last) = previous.cells.iter().rposition(|cell| !blank_cell(cell)) else {
        return false;
    };
    let word_width = next
        .cells
        .iter()
        .skip_while(|cell| blank_cell(cell))
        .take_while(|cell| !blank_cell(cell) || cell.width == 2)
        .count();
    word_width != 0 && previous.cells.len() - last - 1 <= word_width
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
