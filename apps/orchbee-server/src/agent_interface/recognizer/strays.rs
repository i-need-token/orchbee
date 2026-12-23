//! Lines an Agent's runtime prints where the cursor stands, over the Agent's own screen, and the
//! Agent never erases: it draws a row again only as far as its own text reached. Such a line
//! stands in the prompt box when the cursor was there: whole after the box's text, or in the
//! columns it was printed in with the box's text drawn again over its start and the cells that
//! text left cleared; a line longer than the row goes on over the start of the rule below the
//! box. The rows read as the Agent drew them once the line is taken out, so the box reads its
//! own text.
//!
//! The Agent keeps the cursor within its own text, so a cursor on the row refutes a reading that
//! puts it inside the line. A box whose only text is such a line reads empty only while the cursor
//! stands where the box's text would start, as the Agent leaves it in an empty box.

use serde::Deserialize;

use super::bare;

/// One line the runtime may print over the screen, as the recognizer file declares it.
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Stray {
    /// The line, with `#` standing for any digit.
    line: String,
    /// How the row above the prompt box may start while the line can stand in the box.
    above: Vec<String>,
}

impl Stray {
    /// Why the declared line cannot be read, if it cannot: it is ASCII, so each character is one
    /// column, and neither it nor a start in `above` is empty.
    pub(super) fn invalid(&self) -> Option<&'static str> {
        if self.line.is_empty() || !self.line.is_ascii() || self.line.contains('─') {
            return Some("a stray line must be ASCII text");
        }
        (self.above.is_empty() || self.above.iter().any(String::is_empty))
            .then_some("a stray line needs the row above the box")
    }

    /// Whether the line can stand in a prompt box under `row`.
    fn allowed_under(&self, row: &str) -> bool {
        self.above.iter().any(|start| row.starts_with(start))
    }

    fn len(&self) -> usize {
        self.line.len()
    }

    /// Whether `text` is the line from its character `from` to its end.
    fn rest_is(&self, from: usize, text: &str) -> bool {
        self.line
            .get(from..)
            .is_some_and(|rest| rest.len() == text.len() && same(rest, text))
    }

    /// Whether `text` is the line's first `text.len()` characters.
    fn start_is(&self, text: &str) -> bool {
        self.line
            .get(..text.len())
            .is_some_and(|start| same(start, text))
    }
}

/// Whether `text` spells `pattern`, `#` in the pattern standing for any ASCII digit.
fn same(pattern: &str, text: &str) -> bool {
    pattern.len() == text.len()
        && pattern
            .bytes()
            .zip(text.bytes())
            .all(|(expected, found)| match expected {
                b'#' => found.is_ascii_digit(),
                other => other == found,
            })
}

/// `rows`, trimmed of trailing spaces, without the stray lines a prompt box holds; `None` when no
/// box holds one.
pub(super) fn without(
    strays: &[Stray],
    rows: &[&str],
    columns: u16,
    cursor: Option<(u16, u16)>,
) -> Option<Vec<String>> {
    let rule = "─".repeat(usize::from(columns));
    strays
        .iter()
        .find_map(|stray| without_one(stray, rows, &rule, usize::from(columns), cursor))
}

fn without_one(
    stray: &Stray,
    rows: &[&str],
    rule: &str,
    columns: usize,
    cursor: Option<(u16, u16)>,
) -> Option<Vec<String>> {
    // The box's top rule, under the row that allows the line.
    let top = (1..rows.len())
        .rev()
        .find(|&top| rows[top] == rule && stray.allowed_under(rows[top - 1]))?;
    let first = top + 1;
    let sign = (rows.get(first)?.chars().next()).filter(|sign| matches!(sign, '>' | '!'))?;
    // The box's rows run to its bottom rule, which the line may have reached.
    let mut bottom = first + 1;
    let tail = loop {
        let row = bare(rows.get(bottom)?);
        if row == rule {
            break None;
        }
        if let Some(tail) = rule_tail(&row, columns) {
            break Some(tail.to_owned());
        }
        if !(row.is_empty() || row.starts_with("  ")) {
            return None;
        }
        bottom += 1;
    };
    let last = bottom - 1;
    let content = if last == first {
        let rest = rows[last].strip_prefix(sign)?;
        rest.strip_prefix(' ').unwrap_or(rest)
    } else {
        rows[last].strip_prefix("  ")?
    };
    let row = u16::try_from(last).ok()?;
    let column = cursor
        .filter(|(_, y)| *y == row)
        .map(|(x, _)| usize::from(x));
    let allows = |head: &str| column.is_none_or(|x| x <= 2 + width(head));
    let kept = match &tail {
        Some(tail) => {
            // The line went on over the rule from a full row, which its start ends.
            let blank = columns.checked_sub(2 + width(content))?;
            let full = format!("{content}{}", " ".repeat(blank));
            let start = stray.len().checked_sub(tail.len())?;
            let (head, cut) = full.split_at_checked(full.len().checked_sub(start)?)?;
            let whole = stray.start_is(cut) && stray.rest_is(start, tail) && allows(head);
            whole.then(|| head.trim_end().to_owned())?
        }
        None => own_text(stray, content, last == first, allows)?.to_owned(),
    };
    if kept.is_empty() && cursor != Some((2, row)) {
        return None;
    }
    let mut cleaned: Vec<String> = rows.iter().map(|row| (*row).to_owned()).collect();
    let marker = if last == first { sign } else { ' ' };
    cleaned[last] = format!("{marker} {kept}").trim_end().to_owned();
    if tail.is_some() {
        cleaned[bottom] = rule.to_owned();
    }
    Some(cleaned)
}

/// The text a row ending in the line holds before it: the line whole after the text, or, on the
/// box's first row, the rest of the line in the columns it was printed in, after text the Agent
/// drew over its start and cells it cleared there. Of the readings `allows`, the one that leaves
/// the Agent the least text.
fn own_text<'a>(
    stray: &Stray,
    content: &'a str,
    first: bool,
    allows: impl Fn(&str) -> bool,
) -> Option<&'a str> {
    let whole = content
        .len()
        .checked_sub(stray.len())
        .and_then(|split| content.split_at_checked(split))
        .filter(|(head, line)| stray.rest_is(0, line) && allows(head))
        .map(|(head, _)| head.trim_end());
    if whole.is_some() || !first {
        return whole;
    }
    content.char_indices().skip(1).find_map(|(split, _)| {
        let (head, rest) = content.split_at(split);
        (stray.rest_is(width(head), rest) && allows(head)).then(|| head.trim_end())
    })
}

/// The columns `text` covers on a terminal.
pub(super) fn width(text: &str) -> usize {
    text.chars().map(char_width).sum()
}

/// One character's columns: two for East Asian wide and full-width characters and wide emoji,
/// else one. A character counted wrongly only keeps a line from being taken out, or puts a space
/// into a word agy broke over two rows.
pub(super) fn char_width(character: char) -> usize {
    match u32::from(character) {
        0x1100..=0x115F
        | 0x2E80..=0x303E
        | 0x3041..=0x33FF
        | 0x3400..=0x4DBF
        | 0x4E00..=0x9FFF
        | 0xA000..=0xA4CF
        | 0xAC00..=0xD7A3
        | 0xF900..=0xFAFF
        | 0xFE30..=0xFE4F
        | 0xFF00..=0xFF60
        | 0xFFE0..=0xFFE6
        | 0x1F300..=0x1F64F
        | 0x1F900..=0x1F9FF
        | 0x20000..=0x3FFFD => 2,
        _ => 1,
    }
}

/// The start of the line where it went on over the box's bottom rule: `row` is text other than
/// the rule's own character, then the rule to the screen's width.
fn rule_tail(row: &str, columns: usize) -> Option<&str> {
    let tail = row.trim_end_matches('─');
    let rule = row[tail.len()..].chars().count();
    (!tail.is_empty() && !tail.contains('─') && tail.is_ascii() && tail.len() + rule == columns)
        .then_some(tail)
}
