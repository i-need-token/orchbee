//! What agy shows of going back to one of the person's messages, whichever way leads there: its lists
//! of the messages, and whether it went.
use orchbee_workbench_protocol::AgentInterfaceRowKind;

use super::super::{AgentPage, Composer, Main};
use super::{LOST, Move, Stop};

/// How agy titles its list of the person's messages, in both of its kinds, and how it ends the title
/// of the one that leaves files as they are.
const MESSAGES: &str = "Rewind Conversation";
const CHAT_ONLY: &str = "(chat only)";
/// What a message ends in that the list cuts.
const CUT: &str = "...";
/// How agy says that it did not go back.
const FAILED: &str = "Failed to rewind";
/// How many reads must show that agy failed: what it says may still be of the time before.
const SURE: usize = 12;

/// A message on the way, as agy marks it.
pub(super) struct Marked<'a> {
    pub(super) text: &'a str,
    /// agy shows only its beginning.
    pub(super) cut: bool,
}

/// Whether `title` is that of a list of the person's messages that goes back to them.
pub(super) fn lists_messages(title: &str) -> bool {
    title.starts_with(MESSAGES)
}

/// Whether the list titled `title` leaves files as they are.
pub(super) fn leaves_files(title: &str) -> bool {
    title.ends_with(CHAT_ONLY)
}

/// The message the open list marks; none where it marks where the conversation is now.
pub(super) fn listed(page: &AgentPage) -> Option<Marked<'_>> {
    let row = &page.view.rows[page.marked()?];
    let last =
        (page.view.rows.iter()).rposition(|row| row.kind == AgentInterfaceRowKind::Choice)?;
    let ends = page
        .view
        .window
        .is_none_or(|window| window.last == window.total);
    if ends && page.marked() == Some(last) {
        return None;
    }
    let cut = row.text.strip_suffix(CUT);
    Some(Marked {
        text: cut.unwrap_or(&row.text),
        cut: cut.is_some(),
    })
}

/// What became of the key that goes back, `reads` reads after it went in on such a list or in the
/// transcript mode, with the prompt box showing as `main`: agy puts the message there, or says why it
/// did not go back.
pub(super) fn went_back(main: &Main, reads: usize) -> Move {
    let failed = (main.said.as_ref()).is_some_and(|said| said.text.starts_with(FAILED));
    match main.composer {
        Composer::Draft(_) => Move::Done,
        _ if failed && reads >= SURE => Move::Refuse(Stop::NoEffect),
        _ if reads < LOST => Move::Wait,
        _ => Move::Lose(Stop::NoEffect),
    }
}
