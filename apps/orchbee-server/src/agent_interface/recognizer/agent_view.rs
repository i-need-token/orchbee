//! agy's Agent View: the list of the person's conversations, with the open one beside it, or under
//! it in a narrow window. agy draws the open one there as it does alone, only smaller, so its part
//! of the screen reads as a screen of its own.
use super::super::{Foot, Runs, Screen, StatusLine};
use super::strays::char_width;

/// How the first row of the list starts, and the one over the open conversation, which names it.
const LIST: &str = " ◆ Agent View";
const OPEN: &str = " ◆";
/// What stands between the two where they stand side by side.
const BORDER: char = '│';
/// How many cells from its place the border may be found in a row, whose characters may take other
/// cells than they are counted here.
const OFF: usize = 4;

/// What a screen shows of the view.
pub(super) struct Shown {
    /// What the list says of its keys.
    pub(super) keys: String,
    /// The part of the screen that shows the open conversation; none where the list stands alone.
    pub(super) open: Option<Part>,
}

/// A part of a screen, as a screen of its own.
pub(super) struct Part {
    rows: Vec<String>,
    looks: Vec<Runs>,
    columns: u16,
    cursor: Option<(u16, u16)>,
    /// The row and the column of the whole screen that it starts in.
    top: usize,
    left: usize,
}

impl Part {
    /// What `screen` shows from the row `top` and the column `left` on: `rows`.
    fn new(screen: &Screen<'_>, top: usize, left: usize, rows: Vec<String>) -> Option<Self> {
        let moved = |(run, style): &(std::ops::Range<usize>, _)| {
            let run = run.start.saturating_sub(left)..run.end.saturating_sub(left);
            (!run.is_empty()).then_some((run, *style))
        };
        Some(Self {
            rows,
            looks: (screen.looks.iter().skip(top))
                .map(|runs| runs.iter().filter_map(moved).collect())
                .collect(),
            columns: screen.columns.checked_sub(u16::try_from(left).ok()?)?,
            cursor: screen.cursor.and_then(|(x, y)| {
                let x = x.checked_sub(u16::try_from(left).ok()?)?;
                Some((x, y.checked_sub(u16::try_from(top).ok()?)?))
            }),
            top,
            left,
        })
    }

    /// Where `line` of this part stands on the whole screen.
    pub(super) fn on_screen(&self, line: &StatusLine) -> StatusLine {
        StatusLine {
            rows: line.rows.start + self.top..line.rows.end + self.top,
            left: line.left + self.left,
        }
    }

    pub(super) const fn foot_on_screen(&self, foot: &Foot) -> Foot {
        Foot {
            rows: foot.rows.start + self.top..foot.rows.end + self.top,
            ..*foot
        }
    }

    pub(super) fn screen(&self) -> Screen<'_> {
        Screen {
            rows: &self.rows,
            looks: &self.looks,
            columns: self.columns,
            cursor: self.cursor,
        }
    }
}

/// The view, where `screen` shows it.
pub(super) fn shown(screen: &Screen<'_>) -> Option<Shown> {
    let first = screen.rows.first()?.strip_prefix(LIST)?;
    if !(first.is_empty() || first.starts_with(' ')) {
        return None;
    }
    Some(beside(screen).or_else(|| under(screen)).unwrap_or_else(|| {
        let last = screen.rows.iter().rfind(|row| !row.trim().is_empty());
        Shown {
            keys: last.map_or_else(String::new, |row| row.trim().to_owned()),
            open: None,
        }
    }))
}

/// The view with the open conversation beside the list.
fn beside(screen: &Screen<'_>) -> Option<Shown> {
    let border = |row: &str, near: &dyn Fn(usize) -> Option<usize>| {
        let mut cell = 0;
        row.char_indices()
            .filter_map(|(index, character)| {
                let at = cell;
                cell += char_width(character);
                (character == BORDER).then_some((near(at)?, index, at))
            })
            .min()
            .map(|(_, index, at)| (index, at))
    };
    let (_, at) = border(screen.rows.first()?, &Some)?;
    let near = |cell: usize| Some(cell.abs_diff(at)).filter(|off| *off <= OFF);
    let mut rows = Vec::with_capacity(screen.rows.len());
    let mut keys = "";
    for row in screen.rows {
        let (index, _) = border(row, &near)?;
        let open = &row[index + BORDER.len_utf8()..];
        rows.push(open.strip_prefix(' ').unwrap_or(open).to_owned());
        keys = &row[..index];
    }
    if !rows.remove(0).starts_with(OPEN) {
        return None;
    }
    Some(Shown {
        keys: keys.trim().to_owned(),
        open: Some(Part::new(screen, 1, at + 2, rows)?),
    })
}

/// The view with the open conversation under the list.
fn under(screen: &Screen<'_>) -> Option<Shown> {
    let rule = "─".repeat(usize::from(screen.columns));
    let rows = screen.rows;
    let at = (1..rows.len().saturating_sub(1))
        .find(|&at| rows[at] == rule && rows[at + 1].starts_with(OPEN))?;
    let open = rows[at + 2..].to_vec();
    Some(Shown {
        keys: rows[at - 1].trim().to_owned(),
        open: Some(Part::new(screen, at + 2, 0, open)?),
    })
}
