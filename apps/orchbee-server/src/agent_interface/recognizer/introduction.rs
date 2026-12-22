//! What agy says of its model apart from the footer: in the lines it opens a conversation with,
//! which follow every change as long as they show, and in its answer to the command that changes
//! it. The footer may have no room for the model, or a status line of the person's in its place.
use super::super::Said;
use super::page::{BLOCK, stretches};
use super::strays::width;

/// How the first of the lines starts that open a conversation, before the release. The account, the
/// model and the folder follow it, each in a row of its own that starts in the same column, beside
/// agy's logo or under it.
const TITLE: &str = "Antigravity CLI ";
/// How agy answers that the model changed, and what it adds for one whose window it tells.
const CHANGED: &str = "Model set to ";
const WINDOW: [&str; 2] = [" with a ", " context window"];

/// The model `rows`, those above agy's prompt box on a screen `columns` wide, name in the lines that
/// open the conversation, or else `said`, what agy printed last for a command, as its footer writes
/// it: an effort, one of `efforts`, after the name.
pub(super) fn model(
    rows: &[&str],
    said: Option<&Said>,
    columns: u16,
    efforts: &[String],
) -> Option<String> {
    let named = opening(rows, columns).or_else(|| changed(said?))?;
    let level = |named: &str| {
        let (model, level) = named.strip_suffix(')')?.rsplit_once(" (")?;
        let effort = (efforts.iter()).find(|effort| effort.eq_ignore_ascii_case(level))?;
        Some(format!("{model} · {effort}"))
    };
    Some(level(named).unwrap_or_else(|| named.to_owned()))
}

/// The model in the last of the lines that open a conversation, none where the screen cuts it.
fn opening<'a>(rows: &[&'a str], columns: u16) -> Option<&'a str> {
    let (at, column) = rows.iter().enumerate().rev().find_map(|(at, row)| {
        let mut drawn = stretches(row);
        let (column, title) = drawn.pop()?;
        let release = title.strip_prefix(TITLE)?;
        let logo = |text: &str| text.chars().all(|c| c == ' ' || BLOCK(c));
        (release.starts_with(|c: char| c.is_ascii_digit())
            && !release.contains(' ')
            && drawn.iter().all(|(_, text)| logo(text)))
        .then_some((at, column))
    })?;
    let line = |row: usize| {
        let drawn = stretches(rows.get(row).copied()?);
        (drawn.into_iter()).find_map(|(start, text)| (start == column).then_some(text))
    };
    let (model, folder) = (line(at + 2)?, line(at + 3)?);
    let path = folder.starts_with(['~', '/']) || folder.get(1..2) == Some(":");
    (path && width(rows[at + 2]) < usize::from(columns)).then_some(model)
}

/// The model `said` tells a change to.
fn changed(said: &Said) -> Option<&str> {
    let named = said.text.strip_prefix(CHANGED)?;
    let model = (named.strip_suffix(WINDOW[1]))
        .and_then(|named| named.rsplit_once(WINDOW[0]))
        .map_or(named, |(model, _)| model);
    (said.command.starts_with("/model") && !model.contains(": ")).then_some(model)
}
