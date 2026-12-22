//! The end of what an Agent's terminal shows. A command that ends on an Agent prints it, so that
//! what the Agent said or asks needs no second command.
use super::query;
use crate::invocation::{OutputSelection, OutputSource, OutputTarget, Target};

/// The most rows an outcome shows of one screen.
const ROWS: usize = 40;

/// The last rows of the screen the terminal `terminal` shows, without the blank rows around and
/// between them; empty where the terminal could not be read.
pub(super) fn visible(terminal: &str) -> Vec<String> {
    let read = query::read_output(
        &OutputTarget::Terminal(Target::Id(terminal.to_owned())),
        OutputSelection {
            source: OutputSource::Visible,
            lines: None,
        },
        false,
    );
    read.ok()
        .and_then(|(_, output)| {
            output.result()["content"]["text"]
                .as_str()
                .map(|text| last(text, ROWS))
        })
        .unwrap_or_default()
}

/// The last `rows` rows of `text` that are not blank.
fn last(text: &str, rows: usize) -> Vec<String> {
    let mut kept: Vec<String> = text
        .lines()
        .rev()
        .map(str::trim_end)
        .filter(|row| !row.is_empty())
        .take(rows)
        .map(str::to_owned)
        .collect();
    kept.reverse();
    kept
}
