//! The browser module of the Orchbee TUI, which the web application loads: the terminal interface
//! a page sizes and the frames it draws, in the codes of the terminal frame protocol. The module
//! runs only in a JavaScript host, so other targets build an empty library.

#![cfg(all(target_family = "wasm", target_os = "unknown"))]

use orchbee_tui::frame::{self, CellFrame};
use ratatui::{buffer::Buffer, layout::Rect};
use wasm_bindgen::prelude::wasm_bindgen;

/// The terminal interface a page drives. Its frames are blank until the Workbench Client's
/// composition draws into them.
#[wasm_bindgen]
pub struct Tui {
    buffer: Buffer,
    /// Whether the page holds the current frame.
    drawn: bool,
}

#[wasm_bindgen]
impl Tui {
    #[wasm_bindgen(constructor)]
    pub fn new(columns: u16, rows: u16) -> Self {
        Self {
            buffer: Buffer::empty(Rect::new(0, 0, columns, rows)),
            drawn: false,
        }
    }

    /// Takes the page's grid size; the next frame has that size.
    pub fn resize(&mut self, columns: u16, rows: u16) {
        self.buffer.resize(Rect::new(0, 0, columns, rows));
        self.drawn = false;
    }

    /// The frame for the page to draw, or `undefined` while the page holds the current one.
    pub fn draw(&mut self) -> Option<TuiFrame> {
        if self.drawn {
            return None;
        }
        self.drawn = true;
        Some(TuiFrame(frame::cells(&self.buffer, None)))
    }
}

/// One frame, row-major.
#[wasm_bindgen]
pub struct TuiFrame(CellFrame);

#[wasm_bindgen]
impl TuiFrame {
    #[wasm_bindgen(getter)]
    pub fn columns(&self) -> u16 {
        self.0.columns
    }

    #[wasm_bindgen(getter)]
    pub fn rows(&self) -> u16 {
        self.0.rows
    }

    /// Each cell's grapheme; a wide grapheme's spacer tail holds an empty string.
    #[wasm_bindgen(getter)]
    pub fn graphemes(&self) -> Vec<String> {
        self.0.graphemes.clone()
    }

    /// Each cell's width code: narrow 0, wide 1, spacer tail 2.
    #[wasm_bindgen(getter)]
    pub fn widths(&self) -> Vec<u8> {
        self.0.widths.clone()
    }

    /// Each cell's index into the styles.
    #[wasm_bindgen(getter, js_name = styleIndices)]
    pub fn style_indices(&self) -> Vec<u16> {
        self.0.style_indices.clone()
    }

    /// Five numbers per style, the default style first: the foreground, background, and underline
    /// color codes, the style flags, and the underline kind.
    #[wasm_bindgen(getter)]
    pub fn styles(&self) -> Vec<u32> {
        self.0
            .styles
            .iter()
            .flat_map(|style| {
                [
                    style.foreground,
                    style.background,
                    style.underline_color,
                    u32::from(style.flags),
                    u32::from(style.underline),
                ]
            })
            .collect()
    }

    /// The cursor's column, or `undefined` when the frame shows no cursor.
    #[wasm_bindgen(getter, js_name = cursorColumn)]
    pub fn cursor_column(&self) -> Option<u16> {
        self.0.cursor.map(|cursor| cursor.x)
    }

    /// The cursor's row, or `undefined` when the frame shows no cursor.
    #[wasm_bindgen(getter, js_name = cursorRow)]
    pub fn cursor_row(&self) -> Option<u16> {
        self.0.cursor.map(|cursor| cursor.y)
    }
}
