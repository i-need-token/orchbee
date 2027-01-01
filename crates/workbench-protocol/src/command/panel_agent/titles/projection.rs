//! The one rule that turns an untrusted raw terminal title into the text Tab names use: strip an
//! elevation prefix and the marks a program puts in front, then, for publication, drop control
//! characters and bound the length. It neither names console programs nor localizes; Clients do
//! that.

use super::MAXIMUM_PRESENTATION_TITLE_BYTES;

/// The prefix Windows programs such as cmd and Windows PowerShell put on an elevated console's
/// title, in the display language's own wording. Only the `en-US` and `zh-CN` forms are
/// recognized; `zh-CN` is accepted with either an ASCII or a full-width colon.
const ELEVATION_PREFIXES: [&str; 3] = ["Administrator: ", "管理员: ", "管理员："];

/// Marks a truncated published title.
const ELLIPSIS: char = '…';

/// The title without one elevation prefix and, in this order, one of each mark that programs put in
/// front of a steady title, trimmed. A mark stands alone or before whitespace:
///
/// - a braille cell or one of `·✢✳✶✻✽◐◓◑◒`, which programs animate while they work;
/// - omp's `π` with its run state, which is `>`, `!`, `:` or a frame of one of its spinners, as in
///   `π > task`, `π ⠙ task` and `π: task`, and the same `π` in Pi's `π - task`;
/// - a private-use character, an icon that only the terminal's own font can draw.
///
/// `None` when nothing is left.
#[must_use]
pub fn strip_terminal_title(title: &str) -> Option<&str> {
    let braille = |mark| matches!(mark, '\u{2800}'..='\u{28ff}');
    let mut title = ELEVATION_PREFIXES
        .iter()
        .find_map(|prefix| title.strip_prefix(prefix))
        .unwrap_or(title)
        .trim();
    title = strip_mark(title, |mark| braille(mark) || "·✢✳✶✻✽◐◓◑◒".contains(mark)).unwrap_or(title);
    title = title
        .strip_prefix('π')
        .and_then(|state| {
            strip_mark(state.trim_start(), |mark| {
                braille(mark) || ">!:-\\|/○◔◑◕●".contains(mark)
            })
        })
        .unwrap_or(title);
    title = strip_mark(
        title,
        |mark| matches!(mark, '\u{e000}'..='\u{f8ff}' | '\u{f0000}'..='\u{10ffff}'),
    )
    .unwrap_or(title);
    (!title.is_empty()).then_some(title)
}

/// The text after a first character that is a `mark`, alone or before whitespace.
fn strip_mark(title: &str, mark: impl Fn(char) -> bool) -> Option<&str> {
    title
        .strip_prefix(mark)
        .filter(|rest| rest.chars().next().is_none_or(char::is_whitespace))
        .map(str::trim_start)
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
