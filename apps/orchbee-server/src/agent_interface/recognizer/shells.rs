//! The commands a person ran in their shell through agy's prompt box, as the conversation above that
//! box shows them: the command behind a mark and the box's sign `!`, and under it what it printed,
//! once it has ended. While a command runs its mark blinks, in the yellow of agy's color scheme.
use orchbee_terminal_protocol::{TerminalTextStyle, terminal_palette_index};

use super::super::{Runs, Shell, ShellState};
use super::strays::width;
use super::{SAID, SAID_ON, rejoined};

/// The mark of a command, and the one it shows instead for each other moment while the command runs.
const MARK: char = '●';
const BLINK: char = '○';
/// What stands between the mark and the command.
const SIGN: &str = " ! ";
/// The flag of bold text, as agy draws a command.
const BOLD: u16 = 1;
/// How agy counts the lines it leaves out, before those it shows.
const HIDDEN: [&str; 2] = ["<output +", " lines>"];
/// How the last row ends of what names the key that shows all of it, or less of it again.
const FOLDS: [&str; 2] = [" to expand)", " to collapse)"];
/// The palette's yellow, and its bright one.
const YELLOW: [u8; 2] = [3, 11];

/// How `row` is drawn at `column`.
fn drawn(looks: Option<&Runs>, column: usize) -> Option<TerminalTextStyle> {
    (looks?.iter()).find_map(|(run, style)| run.contains(&column).then_some(*style))
}

/// Whether `color` is a yellow or an orange, as each of agy's color schemes has for a command that
/// runs; one that ended shows a green, a blue or a red.
fn yellow(color: u32) -> bool {
    if let Some(index) = terminal_palette_index(color) {
        return YELLOW.contains(&index);
    }
    let [over, red, green, blue] = color.to_be_bytes().map(u32::from);
    over == 0 && red >= green && green > blue && 3 * (green - blue) > red - blue
}

/// Whether a command starts in `row`, drawn as `looks` tell, and if so, whether it still runs.
fn started(row: &str, looks: Option<&Runs>) -> Option<bool> {
    let mark = row.chars().next()?;
    let command = row.strip_prefix([MARK, BLINK])?;
    let bold = drawn(looks, 2).is_some_and(|style| style.flags & BOLD != 0);
    (command.starts_with(SIGN) && bold)
        .then(|| mark == BLINK || drawn(looks, 0).is_some_and(|style| yellow(style.foreground)))
}

/// The first line of what a command printed, where `row` shows that.
fn printed(row: &str) -> Option<&str> {
    row.strip_prefix(SAID)
        .or_else(|| (row == SAID.trim_end()).then_some(""))
}

/// What a command printed, from its `rows`, and how many lines agy leaves out before them.
fn output(rows: &[&str], columns: u16) -> (String, u32) {
    let mut lines: Vec<String> = (rows.iter())
        .map(|row| printed(row).or_else(|| row.strip_prefix(SAID_ON)))
        .map(|row| row.unwrap_or_default().to_owned())
        .collect();
    let hidden = lines.first().and_then(|first| {
        let count = first.strip_prefix(HIDDEN[0])?.strip_suffix(HIDDEN[1])?;
        count.parse().ok()
    });
    lines.drain(..usize::from(hidden.is_some()));
    if let Some(last) = lines.last_mut()
        && FOLDS.iter().any(|fold| last.ends_with(fold))
        && let Some(at) = last.rfind(" (")
    {
        last.truncate(at);
    }
    let room = usize::from(columns).saturating_sub(width(SAID));
    (rejoined(&lines, room), hidden.unwrap_or(0))
}

/// The commands in `rows`, those above agy's prompt box on a screen `columns` wide, drawn as `looks`
/// tell, and whether the last of them is the last thing there. agy may be `busy`: with that one,
/// where it runs.
pub(super) fn shells(
    rows: &[&str],
    looks: &[Runs],
    columns: u16,
    busy: bool,
) -> (Vec<Shell>, bool) {
    let end = (rows.iter().rposition(|row| !row.is_empty())).map_or(0, |last| last + 1);
    let mut shells = Vec::new();
    let mut last = false;
    let mut row = 0;
    while row < end {
        let first = row;
        row += 1;
        let Some(runs) = started(rows[first], looks.get(first)) else {
            continue;
        };
        while row < end && !rows[row].is_empty() && printed(rows[row]).is_none() {
            row += 1;
        }
        let command: Vec<String> = rows[first..row]
            .iter()
            .map(|row| (*row).to_owned())
            .collect();
        let command = rejoined(&command, columns.into());
        let from = row;
        if !runs && row < end && printed(rows[row]).is_some() {
            row += 1;
            while row < end && (rows[row].is_empty() || rows[row].starts_with(SAID_ON)) {
                row += 1;
            }
        }
        last = row == end;
        // Blank rows stand between it and what follows.
        let shown = (from..row).rfind(|&row| !rows[row].is_empty());
        let (output, hidden) = output(&rows[from..shown.map_or(from, |shown| shown + 1)], columns);
        let command = command.strip_prefix([MARK, BLINK]).unwrap_or(&command);
        shells.push(Shell {
            command: command.strip_prefix(SIGN).unwrap_or(command).to_owned(),
            state: match runs {
                true if busy && last => ShellState::Awaited,
                true => ShellState::Running,
                false => ShellState::Ended,
            },
            output,
            hidden,
        });
    }
    (shells, last)
}
