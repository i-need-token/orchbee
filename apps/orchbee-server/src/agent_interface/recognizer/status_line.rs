//! The status line of a person's own: what a command of theirs prints, which agy draws at the
//! screen's foot, under its footer or in the footer's place, in as many rows as the command prints,
//! and under a few blank ones where the person wants them. Nothing marks such a row, and it may look
//! like any that agy draws, so a screen is read with all its rows first, and then without the last
//! one, the last two and so on. The rows left out are the person's only where what was read above
//! them leaves nothing of agy's to stand there, which the recognizer decides.
use super::strays::{char_width, width};

/// The most rows of it, blank ones between them counted, that a screen is read without.
pub(super) const ROWS: usize = 24;

/// Where `rows`, whose last one is not blank, may end for agy: with all of them, and before each of
/// the last ones, together with the blank rows over it.
pub(super) fn ends<'a>(rows: &'a [&'a str]) -> impl Iterator<Item = usize> + 'a {
    let mut first = rows.len();
    std::iter::once(rows.len()).chain(std::iter::from_fn(move || {
        first = rows[..first].iter().rposition(|row| !row.is_empty())?;
        let above = rows[..first].iter().rposition(|row| !row.is_empty())?;
        (rows.len() - first <= ROWS).then_some(above + 1)
    }))
}

/// The rows of `rows` from `end` on without the blank ones over them.
pub(super) fn shown(rows: &[&str], end: usize) -> std::ops::Range<usize> {
    let first = (end..rows.len()).find(|&row| !rows[row].is_empty());
    first.unwrap_or(rows.len())..rows.len()
}

/// Whether `row` reaches the edge of a screen `columns` wide, as the right part of agy's footer
/// does, where agy takes characters such as `·` for one cell or for two.
pub(super) fn at_edge(row: &str, columns: u16) -> bool {
    let narrow = width(row);
    let unsure = |c: &char| !c.is_ascii() && char_width(*c) == 1;
    let wide = narrow + row.chars().filter(unsure).count();
    (narrow..=wide).contains(&usize::from(columns))
}
