//! The interface's screen as a page draws it: one frame of cells, row-major, in the codes of the
//! terminal frame protocol.

use orchbee_tui::frame::CellFrame;
use wasm_bindgen::prelude::wasm_bindgen;

/// One frame, row-major.
#[wasm_bindgen]
pub struct TuiFrame(pub(crate) CellFrame);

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
