//! The status line of a person's own: what a command of theirs prints, which agy draws at the
//! screen's foot, under its footer or in the footer's place, in as many rows as the command prints.
//! Nothing marks such a row, so a screen is read with all its rows first, and then without the last
//! one, the last two and so on, as long as agy itself draws none like the one left out.
use super::strays::{char_width, width};

/// The most rows of it a screen is read without.
const ROWS: usize = 8;

/// Where `rows`, whose last one is not blank, may end for agy: with all of them, and before each of
/// the last ones, together with the blank rows over it; and how many of these ends leave out no
/// blank row that stands between two others. `own` tells the rows agy draws itself.
pub(super) fn ends(rows: &[&str], own: impl Fn(&str) -> bool) -> (Vec<usize>, usize) {
    let mut ends = vec![rows.len()];
    let mut close = None;
    let mut end = rows.len();
    while ends.len() <= ROWS && !own(rows[end - 1]) {
        let Some(last) = rows[..end - 1].iter().rposition(|row| !row.is_empty()) else {
            break;
        };
        let above = last + 1;
        ends.push(above);
        // agy may keep rows free over the status line, and none in it but those the command prints.
        if above + 1 < end && close.is_none() {
            close = Some(ends.len());
        }
        end = above;
    }
    let close = close.unwrap_or(ends.len());
    (ends, close)
}

/// Whether `row` reaches the edge of a screen `columns` wide, as the right part of agy's footer
/// does, where agy takes characters such as `·` for one cell or for two.
pub(super) fn at_edge(row: &str, columns: u16) -> bool {
    let narrow = width(row);
    let unsure = |c: &char| !c.is_ascii() && char_width(*c) == 1;
    let wide = narrow + row.chars().filter(unsure).count();
    (narrow..=wide).contains(&usize::from(columns))
}
