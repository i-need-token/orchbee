//! Rows of a terminal's screen as the Panel Agent contract carries them to a Client that shows them
//! as text: the characters with their colors and weight, and nothing else a terminal draws.
use std::ops::Range;

use orchbee_terminal_protocol::{
    COLOR_RGB_MASK, TerminalTextCell, TerminalTextRow, TerminalTextStyle, terminal_palette_index,
};
use orchbee_workbench_protocol::{
    AgentScreenColor, AgentScreenRow, AgentScreenStretch, MAXIMUM_AGENT_SCREEN_STRETCHES,
    MAXIMUM_AGENT_SCREEN_TEXT_BYTES,
};

/// The style flags of a cell.
const BOLD: u16 = 1;
const ITALIC: u16 = 1 << 1;
const FAINT: u16 = 1 << 2;
const INVERSE: u16 = 1 << 4;
const INVISIBLE: u16 = 1 << 5;
/// The width code of the cell a wide character takes besides its own.
const SPACER_TAIL: u8 = 2;

fn color(value: u32) -> Option<AgentScreenColor> {
    if value <= COLOR_RGB_MASK {
        return Some(AgentScreenColor::Rgb(format!("#{value:06x}")));
    }
    terminal_palette_index(value).map(AgentScreenColor::Palette)
}

/// A stretch of no text yet, drawn in `style`.
fn drawn(style: TerminalTextStyle) -> AgentScreenStretch {
    let set = |flag| style.flags & flag != 0;
    AgentScreenStretch {
        text: String::new(),
        foreground: color(style.foreground),
        background: color(style.background),
        bold: set(BOLD),
        dim: set(FAINT),
        italic: set(ITALIC),
        underline: style.underline != 0,
        inverse: set(INVERSE),
    }
}

/// Whether blanks in `stretch` show nothing.
fn bare(stretch: &AgentScreenStretch) -> bool {
    stretch.background.is_none() && !stretch.underline && !stretch.inverse
}

/// The row that `cells` draw, without the blanks at its end that show nothing.
fn row(cells: &[TerminalTextCell]) -> AgentScreenRow {
    let mut row = AgentScreenRow::new();
    let mut last = None;
    for cell in cells.iter().filter(|cell| cell.width != SPACER_TAIL) {
        let hidden = cell.style.flags & INVISIBLE != 0
            || cell.text.is_empty()
            || cell.text.chars().any(char::is_control);
        let text = if hidden { " " } else { &cell.text };
        if let Some(stretch) = row.last_mut()
            && (last == Some(cell.style)
                || (text == " " && bare(stretch) && bare(&drawn(cell.style))))
        {
            stretch.text.push_str(text);
        } else {
            let mut stretch = drawn(cell.style);
            stretch.text.push_str(text);
            row.push(stretch);
            last = Some(cell.style);
        }
    }
    while let Some(stretch) = row.last_mut().filter(|stretch| bare(stretch)) {
        let shown = stretch.text.trim_end_matches(' ').len();
        stretch.text.truncate(shown);
        if shown > 0 {
            break;
        }
        row.pop();
    }
    row
}

/// The rows of a `screen` that stand at `shown`, from the column `left` on: as many of the last ones
/// as a reading carries together. Where they are too many-colored for that, the upper ones go
/// without their colors.
pub(crate) fn screen_rows(
    screen: &[TerminalTextRow],
    shown: Range<usize>,
    left: usize,
) -> Vec<AgentScreenRow> {
    let mut stretches = MAXIMUM_AGENT_SCREEN_STRETCHES;
    let mut bytes = MAXIMUM_AGENT_SCREEN_TEXT_BYTES;
    let mut rows = Vec::new();
    for (above, index) in shown.enumerate().rev() {
        let cells = (screen.iter())
            .find(|row| usize::from(row.index) == index)
            .and_then(|row| row.cells.get(left..))
            .unwrap_or_default();
        let mut row = row(cells);
        // Each row above takes one stretch at least.
        if row.len() > stretches.saturating_sub(above) {
            row = vec![AgentScreenStretch {
                text: row.into_iter().map(|stretch| stretch.text).collect(),
                ..AgentScreenStretch::default()
            }];
        }
        let text = row.iter().map(|stretch| stretch.text.len()).sum();
        let Some(rest) = bytes.checked_sub(text) else {
            break;
        };
        bytes = rest;
        stretches = stretches.saturating_sub(row.len());
        rows.push(row);
    }
    rows.reverse();
    rows
}
