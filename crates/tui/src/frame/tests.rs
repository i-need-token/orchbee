use orchbee_terminal_protocol::{COLOR_DEFAULT, COLOR_NONE, COLOR_PALETTE, TerminalTextStyle};
use ratatui::{
    buffer::Buffer,
    layout::{Position, Rect},
    style::{Color, Modifier, Style},
};

use super::cells;

#[test]
fn cells_carry_the_terminal_frame_codes_a_browser_host_draws() {
    let mut buffer = Buffer::empty(Rect::new(0, 0, 4, 2));
    buffer.set_string(
        0,
        0,
        "a界",
        Style::new()
            .fg(Color::Red)
            .bg(Color::Indexed(196))
            .add_modifier(Modifier::BOLD | Modifier::UNDERLINED),
    );
    buffer[(3, 0)].set_symbol("界");
    buffer.set_string(
        0,
        1,
        "b",
        Style::new()
            .fg(Color::Rgb(1, 2, 3))
            .bg(Color::Indexed(244))
            .add_modifier(Modifier::RAPID_BLINK | Modifier::REVERSED),
    );

    let frame = cells(&buffer, Some(Position::new(1, 1)));

    assert_eq!((frame.columns, frame.rows), (4, 2));
    assert_eq!(
        frame.graphemes,
        ["a", "界", "", " ", "b", " ", " ", " "].map(String::from)
    );
    assert_eq!(frame.widths, [0, 1, 2, 0, 0, 0, 0, 0]);
    assert_eq!(frame.style_indices, [1, 1, 1, 0, 2, 0, 0, 0]);
    let style = |foreground, background, flags, underline| TerminalTextStyle {
        foreground,
        background,
        underline_color: COLOR_NONE,
        flags,
        underline,
    };
    assert_eq!(
        frame.styles,
        [
            style(COLOR_DEFAULT, COLOR_DEFAULT, 0, 0),
            // ANSI red stays palette entry 1; xterm color 196 is #ff0000; bold; single underline.
            style(COLOR_PALETTE | 1, 0xff_0000, 1, 1),
            // xterm color 244 is #808080; blink and inverse.
            style(0x01_0203, 0x80_8080, 8 | 16, 0),
        ]
    );
    assert_eq!(frame.cursor, Some(Position::new(1, 1)));
    assert_eq!(cells(&buffer, Some(Position::new(4, 0))).cursor, None);
}
