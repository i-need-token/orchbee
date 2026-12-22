//! The end of what an Agent's terminal shows. A command that ends on an Agent prints it, so that
//! what the Agent said or asks needs no second command.
use super::query;
use crate::cli_outcome::WaitedState;
use crate::invocation::{OutputSelection, OutputSource, OutputTarget, Target};
use orchbee_workbench_protocol::PanelAgentState;

/// The most rows an outcome shows of one screen.
const ROWS: usize = 40;
/// The most rows an outcome shows of what an Agent said, which may begin above its screen.
const SAID_ROWS: usize = 60;
/// Enough history for that many rows with blank ones between them.
const SAID_LINES: u16 = 200;

/// The last rows of the screen the terminal `terminal` shows, without the rows that say nothing;
/// empty where the terminal could not be read.
pub(super) fn visible(terminal: &str) -> Vec<String> {
    read(terminal, OutputSource::Visible, None, ROWS)
}

/// What a wait shows of the terminal of an Agent it ended on: the question of one that asks, the
/// last words of one at rest, and nothing of one that works, whose screen tells no result.
pub(super) fn after(state: WaitedState, terminal: &str) -> Vec<String> {
    match state {
        WaitedState::Is(PanelAgentState::Working) | WaitedState::Unseen => Vec::new(),
        WaitedState::Is(PanelAgentState::Blocked) | WaitedState::Ended => visible(terminal),
        WaitedState::Is(_) | WaitedState::Was(_) => read(
            terminal,
            OutputSource::RecentUnwrapped,
            Some(SAID_LINES),
            SAID_ROWS,
        ),
    }
}

fn read(terminal: &str, source: OutputSource, lines: Option<u16>, rows: usize) -> Vec<String> {
    let read = query::read_output(
        &OutputTarget::Terminal(Target::Id(terminal.to_owned())),
        OutputSelection { source, lines },
        false,
    );
    read.ok()
        .and_then(|(_, output)| {
            output.result()["content"]["text"]
                .as_str()
                .map(|text| last(text, rows))
        })
        .unwrap_or_default()
}

/// The last `rows` rows of `text`, not counting blank ones and those that only draw a line, as an
/// Agent draws two around its input box.
fn last(text: &str, rows: usize) -> Vec<String> {
    let mut kept: Vec<String> = text
        .lines()
        .rev()
        .map(str::trim_end)
        .filter(|row| {
            row.chars()
                .any(|cell| !matches!(cell, ' ' | '─' | '━' | '═' | '▔' | '▁'))
        })
        .take(rows)
        .map(str::to_owned)
        .collect();
    kept.reverse();
    kept
}
