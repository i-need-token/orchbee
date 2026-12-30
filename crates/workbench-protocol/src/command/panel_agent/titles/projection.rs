//! The one rule that turns an untrusted raw terminal title into the text Tab names use: strip an
//! elevation prefix and an activity mark, then, for publication, drop control characters and
//! bound the length. It neither names console programs nor localizes; Clients do that. What one
//! Agent alone writes around its session's name is a second step, for a Client that knows which
//! Agent the terminal runs.

use super::MAXIMUM_PRESENTATION_TITLE_BYTES;
use orchbee_agent_observation_protocol::AgentReportProvider;

/// The prefix Windows programs such as cmd and Windows PowerShell put on an elevated console's
/// title, in the display language's own wording. Only the `en-US` and `zh-CN` forms are
/// recognized; `zh-CN` is accepted with either an ASCII or a full-width colon.
const ELEVATION_PREFIXES: [&str; 3] = ["Administrator: ", "管理员: ", "管理员："];

/// Marks a truncated published title.
const ELLIPSIS: char = '…';

/// The title without one elevation prefix and one activity mark, trimmed. An activity mark is one
/// braille cell or one of `·✢✳✶✻✽◐◓◑◒`, alone or followed by whitespace, which programs animate in
/// front of a steady title. `None` when nothing is left.
#[must_use]
pub fn strip_terminal_title(title: &str) -> Option<&str> {
    let title = ELEVATION_PREFIXES
        .iter()
        .find_map(|prefix| title.strip_prefix(prefix))
        .unwrap_or(title)
        .trim();
    let first = title.chars().next()?;
    let rest = &title[first.len_utf8()..];
    let activity = matches!(first, '\u{2800}'..='\u{28ff}') || "·✢✳✶✻✽◐◓◑◒".contains(first);
    let title = if activity && rest.chars().next().is_none_or(char::is_whitespace) {
        rest.trim()
    } else {
        title
    };
    (!title.is_empty()).then_some(title)
}

/// What a title that [`strip_terminal_title`] or [`project_terminal_title`] returned names in a
/// terminal whose Agent reports as `agent`. omp titles its terminal `π <mark> <name>`, where the
/// mark shows its run state and turns while it works, or `π: <name>` with that animation off, and
/// the name may begin with one ornament that few fonts draw. For omp the session's name alone is
/// left, the same in every state. Every other title is returned as it is: `π` may be a real title
/// there. `None` when nothing is left.
///
/// A name may itself begin like a mark or an ornament, so apply this once to a title.
#[must_use]
pub fn strip_agent_title<'a>(title: &'a str, agent: Option<&str>) -> Option<&'a str> {
    if agent.and_then(AgentReportProvider::lookup) != Some(AgentReportProvider::Omp) {
        return Some(title);
    }
    let name = strip_ornament(strip_omp_mark(title));
    (!name.is_empty()).then_some(name)
}

/// The title without omp's brand and the mark of its run state. The marks are those the Server's
/// `omp.toml` screen manifest reads: `>` idle, `!` waiting, and `:` or a spinner frame working.
fn strip_omp_mark(title: &str) -> &str {
    let Some(rest) = title.strip_prefix('π') else {
        return title;
    };
    if rest.is_empty() {
        return rest;
    }
    rest.trim_start()
        .strip_prefix(|mark| {
            matches!(mark, '\u{2800}'..='\u{28ff}') || "○◔◑◕●|/\\-:>!".contains(mark)
        })
        .filter(|rest| rest.chars().next().is_none_or(char::is_whitespace))
        .map_or(title, str::trim_start)
}

/// The text without one leading character of private use, box drawing, block elements, geometric
/// shapes or symbols for legacy computing. A shape that shows as an emoji stays.
fn strip_ornament(text: &str) -> &str {
    let ornament = |character| {
        matches!(
            character,
            '\u{2500}'..='\u{25fc}'
                | '\u{25ff}'
                | '\u{e000}'..='\u{f8ff}'
                | '\u{1fb00}'..='\u{1fbff}'
                | '\u{f0000}'..='\u{ffffd}'
                | '\u{100000}'..='\u{10fffd}'
        )
    };
    text.strip_prefix(ornament)
        .filter(|rest| !rest.starts_with('\u{fe0f}'))
        .map_or(text, |rest| {
            rest.strip_prefix('\u{fe0e}').unwrap_or(rest).trim_start()
        })
}

/// The title the Server publishes for a raw terminal title: [`strip_terminal_title`], without
/// control characters and trimmed again, then cut at a character boundary and ended with `…` when
/// it exceeds [`MAXIMUM_PRESENTATION_TITLE_BYTES`]. `None` when nothing is left.
#[must_use]
pub fn project_terminal_title(title: &str) -> Option<String> {
    let visible: String = strip_terminal_title(title)?
        .chars()
        .filter(|character| !character.is_control())
        .collect();
    let visible = visible.trim();
    if visible.is_empty() {
        return None;
    }
    if visible.len() <= MAXIMUM_PRESENTATION_TITLE_BYTES {
        return Some(visible.to_owned());
    }
    let mut end = MAXIMUM_PRESENTATION_TITLE_BYTES - ELLIPSIS.len_utf8();
    while !visible.is_char_boundary(end) {
        end -= 1;
    }
    let mut projected = visible[..end].to_owned();
    projected.push(ELLIPSIS);
    Some(projected)
}

/// Whether a published title keeps the guarantees [`project_terminal_title`] gives every result.
pub(super) fn publishable(title: &str) -> bool {
    !title.is_empty()
        && title.len() <= MAXIMUM_PRESENTATION_TITLE_BYTES
        && !title.chars().any(char::is_control)
}

#[cfg(test)]
mod tests;
