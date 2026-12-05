//! The canonical xterm sRGB values of the 256 indexed terminal colors: the sixteen ANSI names, the
//! 6x6x6 cube, and the gray ramp. Host palettes vary; theme quantization and the cell frames a
//! browser host draws target these documented values, not a live palette read.

// module-layer: values

use ratatui::style::Color;

/// The sixteen ANSI names in palette order, each with its xterm sRGB value.
pub const ANSI16_SRGB: [(Color, (u8, u8, u8)); 16] = [
    (Color::Black, (0, 0, 0)),
    (Color::Red, (205, 0, 0)),
    (Color::Green, (0, 205, 0)),
    (Color::Yellow, (205, 205, 0)),
    (Color::Blue, (0, 0, 238)),
    (Color::Magenta, (205, 0, 205)),
    (Color::Cyan, (0, 205, 205)),
    (Color::Gray, (229, 229, 229)),
    (Color::DarkGray, (127, 127, 127)),
    (Color::LightRed, (255, 0, 0)),
    (Color::LightGreen, (0, 255, 0)),
    (Color::LightYellow, (255, 255, 0)),
    (Color::LightBlue, (92, 92, 255)),
    (Color::LightMagenta, (255, 0, 255)),
    (Color::LightCyan, (0, 255, 255)),
    (Color::White, (255, 255, 255)),
];

/// The sRGB value of every indexed color.
pub const INDEXED_SRGB: [(u8, u8, u8); 256] = build_indexed_srgb();

const fn build_indexed_srgb() -> [(u8, u8, u8); 256] {
    let mut table = [(0_u8, 0_u8, 0_u8); 256];
    let mut index = 0;
    while index < 16 {
        table[index] = ANSI16_SRGB[index].1;
        index += 1;
    }
    let levels = [0_u8, 95, 135, 175, 215, 255];
    while index < 232 {
        let cube = index - 16;
        table[index] = (levels[cube / 36], levels[(cube / 6) % 6], levels[cube % 6]);
        index += 1;
    }
    while index < 256 {
        let gray = 8 + 10 * (index - 232) as u8;
        table[index] = (gray, gray, gray);
        index += 1;
    }
    table
}
