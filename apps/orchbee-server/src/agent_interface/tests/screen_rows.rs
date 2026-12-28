//! The rows of a screen as a Client that shows them as text is given them.
use orchbee_terminal_protocol::{
    COLOR_DEFAULT, COLOR_NONE, COLOR_PALETTE, TerminalTextCell, TerminalTextRow, TerminalTextStyle,
};
use orchbee_workbench_protocol::{
    AgentInterface, AgentScreenColor, AgentScreenRow, AgentScreenStretch,
};

use super::super::screen_rows;

const PLAIN: TerminalTextStyle = TerminalTextStyle {
    foreground: COLOR_DEFAULT,
    background: COLOR_DEFAULT,
    underline_color: COLOR_NONE,
    flags: 0,
    underline: 0,
};

/// A row of the stretches `drawn`, a wide character in two cells as the Host sends it.
fn row(index: u16, drawn: &[(&str, TerminalTextStyle)]) -> TerminalTextRow {
    let mut cells = Vec::new();
    for (text, style) in drawn {
        for character in text.chars() {
            let wide = character > '\u{2e80}';
            let cell = |text: &str, width| TerminalTextCell {
                text: text.into(),
                style: *style,
                width,
            };
            cells.push(cell(&character.to_string(), u8::from(wide)));
            cells.extend(wide.then(|| cell("", 2)));
        }
    }
    TerminalTextRow {
        index,
        flags: 0,
        prompt_class: 0,
        cells,
    }
}

fn carried(rows: Vec<AgentScreenRow>) -> bool {
    let unread = AgentInterface::Unknown {
        request: false,
        screen: Some(rows),
        version: None,
        exit_armed: false,
    };
    unread.valid()
}

/// A row keeps its characters, its colors and its weight, and no more: what the terminal hides stays
/// hidden, and blanks that show nothing neither end a row nor part its stretches.
#[test]
fn a_row_carries_what_the_terminal_shows() {
    let green = TerminalTextStyle {
        foreground: COLOR_PALETTE + 2,
        flags: 1,
        ..PLAIN
    };
    let hidden = TerminalTextStyle {
        flags: 1 << 5,
        ..PLAIN
    };
    let block = TerminalTextStyle {
        background: 0x001e_1e2e,
        ..PLAIN
    };
    let drawn = row(
        0,
        &[
            ("xx", PLAIN),
            ("果园", green),
            (" on ", PLAIN),
            ("token", hidden),
            ("ok", PLAIN),
            (" 5 ", block),
            ("  ", green),
        ],
    );
    let plain = |text: &str| AgentScreenStretch {
        text: text.into(),
        ..AgentScreenStretch::default()
    };
    let expected = vec![
        AgentScreenStretch {
            foreground: Some(AgentScreenColor::Palette(2)),
            bold: true,
            ..plain("果园 ")
        },
        plain("on      ok"),
        AgentScreenStretch {
            background: Some(AgentScreenColor::Rgb("#1e1e2e".into())),
            ..plain(" 5 ")
        },
    ];
    assert_eq!(screen_rows(&[drawn], 0..1, 2), [expected]);
}

/// However many colors a screen has, and however much text, the contract carries what is given of it,
/// which ends with its last row in color.
#[test]
fn the_rows_of_any_screen_fit_a_reading() {
    let screen = |columns: u32, text: &str| -> Vec<TerminalTextRow> {
        (0..200)
            .map(|index| {
                let drawn: Vec<_> = (0..columns)
                    .map(|column| {
                        let foreground = u32::from(index) * columns + column;
                        (
                            text,
                            TerminalTextStyle {
                                foreground,
                                ..PLAIN
                            },
                        )
                    })
                    .collect();
                row(index, &drawn)
            })
            .collect()
    };
    let colored = screen_rows(&screen(100, "a"), 0..200, 0);
    assert_eq!(colored.len(), 200);
    assert_eq!(colored.first().map(Vec::len), Some(1));
    assert_eq!(colored.last().map(Vec::len), Some(100));
    assert!(carried(colored));
    let long = screen_rows(&screen(400, "水"), 0..200, 0);
    assert!((1..200).contains(&long.len()));
    assert!(carried(long));
}
