//! How much of a text a prompt box or an answer field holds. agy wraps and indents what it shows,
//! folds a long paste into a mark, and scrolls a text taller than its box.
use super::super::{Answer, Composer, Draft, Main, PASTED, PICTURE, shell_command};

/// Text without its spacing: agy wraps and indents what it shows.
pub(super) fn compact(text: &str) -> String {
    text.chars().filter(|c| !c.is_whitespace()).collect()
}

/// How much of a text the prompt box holds.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Held {
    Nothing,
    Whole,
    /// As much of it as agy has drawn so far.
    Part,
    Other,
}

/// `text` as it goes in to be sent: with a blank after a backslash at its end, behind which Enter
/// begins another line. agy keeps no blank at a message's end.
pub(super) fn closed(text: &str) -> String {
    let line = text.trim_end_matches('\n');
    if line.ends_with('\\') {
        format!("{line} ")
    } else {
        text.to_owned()
    }
}

/// Whether a row of the prompt box stands for the pasted `text`. agy folds a paste of many lines, or
/// with a long one, into a mark that gives its size, counted without the line breaks at its end.
fn folds(row: &str, text: &str) -> bool {
    let text = text.trim_end_matches('\n');
    row.strip_prefix(PASTED)
        .and_then(|mark| mark.strip_suffix(']'))
        .and_then(|mark| mark.split_once(' '))
        .is_some_and(|(_, size)| {
            size == format!("+{} lines", text.split('\n').count())
                || size == format!("{} chars", text.chars().count())
                || size == format!("{} chars", closed(text).chars().count())
        })
}

/// What `draft` reads, whose rows are `rows`, with the one of the texts `known` in the place of each
/// mark that gives its size: none where a mark stands for another paste, or for a picture.
pub(super) fn unfolded(draft: &Draft, rows: &[String], known: &[String]) -> Option<String> {
    let typed = draft.typed(rows);
    if typed.contains(PICTURE) {
        return None;
    }
    // The sign of a command for the shell stands in front once, and in no paste.
    let pasted = |text: &'_ String| {
        let command = shell_command(text).filter(|_| draft.shell);
        command.unwrap_or(text).to_owned()
    };
    let known: Vec<String> = known.iter().map(pasted).collect();
    let (mut out, mut rest) = (String::new(), typed.as_str());
    while let Some((before, marked)) = rest.find(PASTED).map(|at| rest.split_at(at)) {
        let (mark, after) = marked.split_at(marked.find(']')? + 1);
        let mut fitting = known.iter().filter(|text| folds(mark, text));
        let text = fitting.next()?;
        if fitting.any(|other| other != text) {
            return None;
        }
        out.push_str(before);
        out.push_str(text);
        rest = after;
    }
    out.push_str(rest);
    Some(out)
}

/// How much of `text` the prompt box of `main` holds. A box that scrolled shows only the text's
/// last rows, and holds all of it once there are as many rows as the text takes.
pub(super) fn held(main: &Main, text: &str) -> Held {
    let Composer::Draft(draft) = &main.composer else {
        return Held::Nothing;
    };
    let command = shell_command(text);
    if command.is_some() && draft.bare() {
        return Held::Nothing;
    }
    if command.is_some() != draft.shell {
        return Held::Other;
    }
    let text = command.unwrap_or(text);
    if matches!(draft.rows.as_slice(), [row] if folds(row, text)) {
        return Held::Whole;
    }
    let (whole, shown) = (compact(text), compact(&draft.rows.join("\n")));
    let (all, part) = if draft.above == 0 {
        (whole == shown, whole.starts_with(&shown))
    } else {
        let rows = draft.above + draft.rows.len();
        (
            whole.ends_with(&shown) && rows >= least_rows(text, draft.width),
            whole.contains(&shown),
        )
    };
    if all {
        Held::Whole
    } else if part {
        Held::Part
    } else {
        Held::Other
    }
}

/// Whether `draft` may still begin with `text`, whatever follows its first characters.
pub(super) fn begins(draft: &Draft, text: &str) -> bool {
    let command = shell_command(text);
    let start: String = (compact(command.unwrap_or(text)).chars().take(8)).collect();
    command.is_some() == draft.shell
        && (draft.above > 0 || compact(&draft.rows.join("\n")).starts_with(&start))
}

/// How much of `text` a question's answer field holds. A field with every row taken may have
/// scrolled, and then shows the end of what it holds.
pub(super) fn answered(answer: &Answer, text: &str) -> Held {
    let (whole, shown) = (compact(text), compact(&answer.text));
    if shown.is_empty() {
        Held::Nothing
    } else if whole == shown || (answer.full && whole.ends_with(&shown)) {
        Held::Whole
    } else if whole.starts_with(&shown) || (answer.full && whole.contains(&shown)) {
        Held::Part
    } else {
        Held::Other
    }
}

/// The fewest rows `text` can take where a row holds `width` cells, from the characters sure to
/// take a cell each: a line break can take the place of a space, and others may join into one.
fn least_rows(text: &str, width: usize) -> usize {
    let sure = |c: &char| {
        c.is_ascii_graphic() || matches!(c, '\u{3041}'..='\u{9fff}' | '\u{ac00}'..='\u{d7a3}')
    };
    text.trim()
        .split('\n')
        .map(|line| line.chars().filter(sure).count())
        .map(|cells| cells.div_ceil(width.max(1)).max(1))
        .sum()
}
