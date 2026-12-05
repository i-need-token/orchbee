//! The cells of a painted frame as a browser host draws them: each cell's grapheme, its OBTF width
//! code, and an index into the frame's distinct styles, with the cursor. The sixteen palette colors
//! stay palette codes, so the host's palette paints them, and the other indexed colors take their
//! canonical sRGB values; modifiers become the OBTF style flags that terminal frames carry.

// module-layer: values

use std::collections::HashMap;

use orchbee_terminal_protocol::{COLOR_DEFAULT, COLOR_NONE, COLOR_PALETTE, TerminalTextStyle};
use ratatui::{
    buffer::{Buffer, Cell, CellWidth},
    layout::Position,
    style::{Color, Modifier},
};

use crate::xterm_palette::{ANSI16_SRGB, INDEXED_SRGB};

const NARROW: u8 = 0;
const WIDE: u8 = 1;
const SPACER_TAIL: u8 = 2;

/// The OBTF style flag of each modifier; OBTF has one blink.
const STYLE_FLAGS: [(Modifier, u16); 7] = [
    (Modifier::BOLD, 1),
    (Modifier::ITALIC, 1 << 1),
    (Modifier::DIM, 1 << 2),
    (Modifier::SLOW_BLINK.union(Modifier::RAPID_BLINK), 1 << 3),
    (Modifier::REVERSED, 1 << 4),
    (Modifier::HIDDEN, 1 << 5),
    (Modifier::CROSSED_OUT, 1 << 6),
];
const SINGLE_UNDERLINE: u8 = 1;

const DEFAULT_STYLE: TerminalTextStyle = TerminalTextStyle {
    foreground: COLOR_DEFAULT,
    background: COLOR_DEFAULT,
    underline_color: COLOR_NONE,
    flags: 0,
    underline: 0,
};

/// A painted frame in row-major order.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CellFrame {
    pub columns: u16,
    pub rows: u16,
    /// Each cell's grapheme; the spacer tail of a wide grapheme holds an empty string.
    pub graphemes: Vec<String>,
    /// Each cell's OBTF width code: narrow 0, wide 1, spacer tail 2.
    pub widths: Vec<u8>,
    /// Each cell's index into `styles`.
    pub style_indices: Vec<u16>,
    /// The frame's distinct styles, the default style first.
    pub styles: Vec<TerminalTextStyle>,
    /// The cursor's cell, when the frame shows one.
    pub cursor: Option<Position>,
}

impl CellFrame {
    fn push(&mut self, grapheme: &str, width: u8, style: u16) {
        self.graphemes.push(grapheme.to_owned());
        self.widths.push(width);
        self.style_indices.push(style);
    }
}

/// Reads the cells of `buffer`, with `cursor` when it falls inside the buffer. A grapheme wider
/// than one cell takes two, as the terminal grid places it; one with no second cell left in its row
/// draws as a blank. A frame holds at most 65,536 distinct styles, as many as the terminal frame
/// protocol indexes; a cell with a further style draws in the default one.
pub fn cells(buffer: &Buffer, cursor: Option<Position>) -> CellFrame {
    let area = buffer.area;
    let count = buffer.content.len();
    let mut frame = CellFrame {
        columns: area.width,
        rows: area.height,
        graphemes: Vec::with_capacity(count),
        widths: Vec::with_capacity(count),
        style_indices: Vec::with_capacity(count),
        styles: vec![DEFAULT_STYLE],
        cursor: cursor
            .filter(|position| area.contains(*position))
            .map(|position| Position::new(position.x - area.x, position.y - area.y)),
    };
    let mut indices = HashMap::from([(style_key(DEFAULT_STYLE), 0_u16)]);
    for row in buffer.content.chunks(usize::from(area.width.max(1))) {
        let mut column = 0;
        while let Some(cell) = row.get(column) {
            let style = style(cell);
            let index = match indices.get(&style_key(style)) {
                Some(index) => *index,
                None => match u16::try_from(frame.styles.len()) {
                    Ok(index) => {
                        frame.styles.push(style);
                        indices.insert(style_key(style), index);
                        index
                    }
                    Err(_) => 0,
                },
            };
            let wide = cell.cell_width() > 1;
            if wide && column + 1 < row.len() {
                frame.push(cell.symbol(), WIDE, index);
                frame.push("", SPACER_TAIL, index);
                column += 2;
            } else {
                frame.push(if wide { " " } else { cell.symbol() }, NARROW, index);
                column += 1;
            }
        }
    }
    frame
}

fn style(cell: &Cell) -> TerminalTextStyle {
    TerminalTextStyle {
        foreground: color_code(cell.fg),
        background: color_code(cell.bg),
        underline_color: COLOR_NONE,
        flags: STYLE_FLAGS
            .iter()
            .filter(|(modifier, _)| cell.modifier.intersects(*modifier))
            .fold(0, |flags, (_, flag)| flags | flag),
        underline: if cell.modifier.contains(Modifier::UNDERLINED) {
            SINGLE_UNDERLINE
        } else {
            0
        },
    }
}

const fn style_key(style: TerminalTextStyle) -> (u32, u32, u32, u16, u8) {
    (
        style.foreground,
        style.background,
        style.underline_color,
        style.flags,
        style.underline,
    )
}

fn color_code(color: Color) -> u32 {
    match color {
        Color::Reset => COLOR_DEFAULT,
        Color::Rgb(red, green, blue) => rgb_code(red, green, blue),
        Color::Indexed(index) if index < 16 => COLOR_PALETTE | u32::from(index),
        Color::Indexed(index) => {
            let (red, green, blue) = INDEXED_SRGB[usize::from(index)];
            rgb_code(red, green, blue)
        }
        named => (0_u32..)
            .zip(ANSI16_SRGB)
            .find_map(|(index, (name, _))| (name == named).then_some(COLOR_PALETTE | index))
            .unwrap_or(COLOR_DEFAULT),
    }
}

fn rgb_code(red: u8, green: u8, blue: u8) -> u32 {
    (u32::from(red) << 16) | (u32::from(green) << 8) | u32::from(blue)
}

#[cfg(test)]
mod tests;
