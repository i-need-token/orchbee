//! The page as a person sees and works it, over one Session in the whole shell.

mod story;

use crate::localization::{Locale, PanelDirection};
use crate::tui_render::test_capture::capture_screen;
use crate::tui_theme::{ColorLevel, Theme, ThemeName};
use crate::workbench_client::input::TabDrop;
use orchbee_workbench_protocol::{
    ProcessesMachineState, ProcessesView, TerminalRuntimeMachineState,
};
use std::time::Duration;
use story::{Place, Story, current};

/// The window sizes of the four tiers, and the terminal most people start with.
const SIZES: [(u16, u16); 7] = [
    (160, 45),
    (120, 36),
    (100, 30),
    (80, 24),
    (60, 20),
    (46, 24),
    (30, 14),
];

/// The default theme, its light sibling, and the colors and glyphs of a plain terminal.
fn themes() -> [(&'static str, Theme); 3] {
    let mut plain = Theme::selected(ThemeName::TerminalNative, ColorLevel::Ansi16);
    plain.glyphs = crate::tui_theme::GlyphSet::ASCII;
    [
        (
            "dark",
            Theme::selected(ThemeName::OrchbeeDark, ColorLevel::Truecolor),
        ),
        (
            "light",
            Theme::selected(ThemeName::OrchbeeLight, ColorLevel::Truecolor),
        ),
        ("plain", plain),
    ]
}

/// Every service keeps its port and its program at every size the page is drawn at, in both
/// languages, whatever else a narrow Panel gives up.
#[test]
fn every_size_lists_each_service_by_its_port_and_program() {
    for place in [Place::Tab, Place::Split, Place::Floating] {
        let mut story = Story::new(ProcessesView::Ports, place);
        story.report(story::ports(current()));
        for (width, height) in SIZES {
            if place == Place::Split && width < 100 {
                continue;
            }
            story.resize(width, height);
            for locale in [Locale::EnUs, Locale::ZhCn] {
                for (name, theme) in themes() {
                    let mut frame = story.draw(locale, &theme);
                    capture_screen(
                        &mut frame.terminal,
                        &format!("ports-{place:?}-{width}x{height}-{locale:?}-{name}"),
                        locale,
                        &theme,
                    );
                    let text = frame.text();
                    assert!(
                        text.lines()
                            .any(|line| line.contains("5173") && line.contains("vite")),
                        "{width}x{height} {locale:?} {name}:\n{text}"
                    );
                }
            }
        }
    }
}

#[test]
fn every_size_lists_each_terminal_with_what_it_uses() {
    let mut story = Story::new(ProcessesView::Processes, Place::Tab);
    story.report(story::processes(current()));
    for (width, height) in SIZES {
        story.resize(width, height);
        for locale in [Locale::EnUs, Locale::ZhCn] {
            for (name, theme) in themes() {
                let mut frame = story.draw(locale, &theme);
                capture_screen(
                    &mut frame.terminal,
                    &format!("processes-{width}x{height}-{locale:?}-{name}"),
                    locale,
                    &theme,
                );
                let text = frame.text();
                assert!(
                    text.lines()
                        .any(|line| line.contains("npm run api") && line.contains("146 MB")),
                    "{width}x{height} {locale:?} {name}:\n{text}"
                );
            }
        }
    }
}

/// What is said about one machine never takes the place of what runs on the others.
#[test]
fn a_machine_that_cannot_be_read_leaves_the_others_listed() {
    let unreachable = |reason| ProcessesMachineState::Unreachable { reason };
    let states = [
        ("reading", ProcessesMachineState::Reading {}),
        (
            "connecting",
            unreachable(TerminalRuntimeMachineState::Reconnecting),
        ),
        (
            "away",
            unreachable(TerminalRuntimeMachineState::Disconnected),
        ),
        (
            "update",
            unreachable(TerminalRuntimeMachineState::NeedsUpdate),
        ),
        ("too-old", ProcessesMachineState::Unsupported {}),
    ];
    let (_, theme) = &themes()[0];
    for (width, height) in [(120, 36), (80, 24), (46, 24)] {
        for locale in [Locale::EnUs, Locale::ZhCn] {
            for (name, state) in states.clone() {
                let mut story = Story::new(ProcessesView::Ports, Place::Tab);
                story.resize(width, height);
                story.report(story::ports([ProcessesMachineState::Current {}, state]));
                story.draw(locale, theme);
                story.advance(Duration::from_secs(2));
                let mut frame = story.draw(locale, theme);
                capture_screen(
                    &mut frame.terminal,
                    &format!("state-{name}-{width}x{height}-{locale:?}"),
                    locale,
                    theme,
                );
                let text = frame.text();
                assert!(
                    text.lines()
                        .any(|line| line.contains("5173") && line.contains("vite")),
                    "{width}x{height} {locale:?} {name}:\n{text}"
                );
            }
        }
    }
}

/// Out of its floating window the page goes beside the terminal under it or among the Tabs there,
/// also where the layout holds that one Area alone.
#[test]
fn the_page_leaves_its_floating_window_for_the_one_area_under_it() {
    let (_, theme) = &themes()[0];
    let mut story = Story::new(ProcessesView::Ports, Place::Floating);
    story.resize(120, 36);
    story.report(story::ports(current()));
    let frame = story.draw(Locale::EnUs, theme);
    let beside = |direction| {
        Some(TabDrop::NewArea {
            beside: story::layout_area(),
            direction,
        })
    };
    assert_eq!(
        story.drag_page(&frame, (34, 18)),
        beside(PanelDirection::Left)
    );
    assert_eq!(
        story.drag_page(&frame, (60, 33)),
        beside(PanelDirection::Down)
    );
    for onto in [(56, 14), (60, 0)] {
        let place = story.drag_page(&frame, onto);
        assert!(
            matches!(&place, Some(TabDrop::Area { area, .. }) if *area == story::layout_area()),
            "{onto:?}: {place:?}"
        );
    }
}
