//! Tells the session of a run by the title of its terminal. OpenCode and the Agents that stem from it
//! show the title of the session on their screen there, `<Agent> | <title>`, one of more than 40
//! characters cut short. So a session that was only opened again is known before any message in it.

use super::sole;
use crate::files::same_directory;

/// A session a person holds, as the store of its Agent names it.
pub(super) struct Titled {
    pub(super) session: String,
    pub(super) directory: String,
    pub(super) title: String,
}

/// The title of a session in `terminal`, the title of a terminal. An Agent that shows none there, or
/// one that has no title yet, puts its own name alone.
pub(super) fn shown(terminal: &str) -> Option<&str> {
    let (_, title) = terminal.split_once(" | ")?;
    Some(title.trim())
}

/// The one of `sessions` whose title is `shown` in the terminal of a run in `directory`: one of that
/// directory, or where none there has the title, one of another.
pub(super) fn named(shown: &str, directory: Option<&str>, sessions: &[Titled]) -> Option<String> {
    let cut = (shown
        .strip_suffix("...")
        .or_else(|| shown.strip_suffix('…')))
    .filter(|start| !start.is_empty());
    let has = |session: &&Titled| {
        // What a title may not hold in a terminal is left out there.
        let title: String = (session.title.chars())
            .filter(|character| !character.is_control())
            .collect();
        title.trim() == shown || cut.is_some_and(|start| title.trim_start().starts_with(start))
    };
    let (own, others): (Vec<&Titled>, Vec<&Titled>) =
        (sessions.iter().filter(has)).partition(|session| {
            directory.is_some_and(|directory| same_directory(directory, &session.directory))
        });
    let found = if own.is_empty() { others } else { own };
    sole(found.into_iter().map(|session| session.session.clone()))
}
