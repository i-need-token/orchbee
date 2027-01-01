use super::*;
use crate::tui_theme::GlyphSet;

const AREA: Rect = Rect::new(0, 0, 64, 22);

fn text(lines: &[Line<'_>]) -> Vec<String> {
    lines
        .iter()
        .map(|line| {
            line.spans
                .iter()
                .map(|span| span.content.as_ref())
                .collect()
        })
        .collect()
}

#[test]
fn the_box_opens_wholly_below_else_above_from_the_pointer_column_and_never_covers_what_it_keeps() {
    let row = Rect::new(3, 4, 26, 1);
    assert_eq!(
        place(AREA, row, (9, 4), (20, 3), &[]),
        Some(Rect::new(9, 5, 20, 3))
    );
    // It shifts left to stay on screen.
    assert_eq!(
        place(AREA, Rect::new(40, 4, 24, 1), (62, 4), (20, 3), &[]),
        Some(Rect::new(44, 5, 20, 3))
    );
    // No room below the foot of the screen, or over the floating status: it opens above.
    let foot = Rect::new(25, 19, 3, 1);
    assert_eq!(
        place(AREA, foot, (26, 19), (20, 3), &[]),
        Some(Rect::new(26, 16, 20, 3))
    );
    let status = Rect::new(30, 7, 10, 1);
    assert_eq!(
        place(AREA, row, (9, 4), (24, 3), &[status]),
        Some(Rect::new(9, 1, 24, 3))
    );
    // A two-row target keeps both rows clear.
    assert_eq!(
        place(AREA, Rect::new(0, 4, 29, 2), (6, 4), (20, 3), &[]),
        Some(Rect::new(6, 6, 20, 3))
    );
    // With room in neither direction, or wider than the screen, it does not open.
    assert_eq!(
        place(
            Rect::new(0, 0, 64, 5),
            Rect::new(3, 2, 26, 1),
            (9, 2),
            (20, 3),
            &[]
        ),
        None
    );
    assert_eq!(place(AREA, row, (9, 4), (65, 3), &[]), None);
}

#[test]
fn text_wraps_within_two_lines_and_keeps_an_action_key_whole() {
    let theme = Theme::rgb_test_dark();
    let action = TooltipContent::Action {
        label: "Close Workspace…".to_owned(),
        key: Some("Ctrl+b Shift+D".to_owned()),
    };
    assert_eq!(
        text(&lines(&action, 40, &theme)),
        ["Close Workspace…  Ctrl+b Shift+D"]
    );
    assert_eq!(
        text(&lines(&action, 24, &theme)),
        ["Close W…  Ctrl+b Shift+D"]
    );

    let describe = |text: &str| TooltipContent::Describe {
        text: text.to_owned(),
    };
    // Spaces break lines; whatever two lines cannot hold ends the last with the ellipsis.
    assert_eq!(
        text(&lines(
            &describe("Claude Code · tooltip placement rules for every edge"),
            20,
            &theme
        )),
        ["Claude Code ·", "tooltip placement r…"]
    );
    // Chinese may break between characters, two cells each.
    assert_eq!(
        text(&lines(
            &describe("侧栏提示的放置规则与关闭方式"),
            10,
            &theme
        )),
        ["侧栏提示的", "放置规则…"]
    );
}

#[test]
fn tooltip_sizes_to_display_width_of_cross_cluster_ligatures() {
    use ratatui::{Terminal, backend::TestBackend};

    let theme = Theme::rgb_test_dark().with_glyphs(GlyphSet::ASCII);
    let lam_alefs = "\u{644}\u{627}".repeat(4);
    let content = TooltipContent::Describe { text: lam_alefs };
    let target = Rect::new(2, 2, 10, 1);
    let mut terminal = Terminal::new(TestBackend::new(40, 10)).unwrap();
    let mut drawn = None;
    terminal
        .draw(|frame| {
            drawn = paint(
                frame,
                &OpenTooltip {
                    content: content.clone(),
                    target,
                    pointer: (2, 2),
                },
                &[],
                &theme,
            );
        })
        .unwrap();
    let box_rect = drawn.expect("tooltip box painted");
    // Four Lam-Alef pairs occupy 8 cells plus 4 frame/padding columns, not 4 + 4.
    assert_eq!(box_rect.width, 8 + FRAME_COLUMNS as u16);
    let buffer = terminal.backend().buffer();
    assert_eq!(buffer[(box_rect.right() - 1, box_rect.y + 1)].symbol(), "│");
}
