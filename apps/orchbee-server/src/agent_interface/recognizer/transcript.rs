//! agy's transcript mode: the whole conversation above the prompt box, which Esc pressed twice on
//! the empty box opens in full mode. Its keys go from one of the person's messages to the next, and
//! back to before the marked one. Only the background of its rows tells which one is marked.
use orchbee_terminal_protocol::TerminalTextStyle;

use super::super::{MarkedMessage, Runs};

/// How the row under the prompt box starts that names the mode and its keys.
const NAMED: &str = "  transcript";
/// How a message of the person's starts.
const MESSAGE: &str = "> ";
/// The codes of a background that is none of its own.
const PLAIN: [u32; 2] = [0x0100_0000, 0x0200_0000];

/// Whether `row`, one of those under the prompt box, names the mode.
pub(super) fn named(row: &str) -> bool {
    row.strip_prefix(NAMED)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with(' '))
}

/// Whether `row` counts the lines below those that show.
fn counts(row: &str) -> bool {
    let row = row.trim_start();
    row.starts_with('↓') && (row.ends_with(" lines") || row.ends_with(" line"))
}

/// The message marked in `rows`, those above the prompt box, drawn as `looks` tell; none where none
/// is, or where nothing tells which.
pub(super) fn marked(rows: &[&str], looks: &[Runs]) -> Option<MarkedMessage> {
    let ground = |row: usize| -> Option<u32> {
        let (_, TerminalTextStyle { background, .. }) =
            looks.get(row)?.iter().find(|(run, _)| run.start == 0)?;
        (!PLAIN.contains(background)).then_some(*background)
    };
    let mut starts =
        (0..rows.len()).filter(|&row| rows[row].starts_with(MESSAGE) && ground(row).is_some());
    let first = starts.next()?;
    if starts.next().is_some() {
        return None;
    }
    // Between its rows blank ones may stand, which show no background.
    let last = (first..rows.len())
        .take_while(|&row| row == first || rows[row].is_empty() || ground(row) == ground(first))
        .filter(|&row| !rows[row].is_empty())
        .last()?;
    let shown = rows
        .iter()
        .rposition(|row| !row.is_empty() && !counts(row))?;
    let mut text = vec![rows[first][MESSAGE.len()..].to_owned()];
    text.extend(rows[first + 1..=last].iter().map(|row| (*row).to_owned()));
    Some(MarkedMessage {
        row: first,
        text: text.join("\n"),
        cut: last == shown,
    })
}
