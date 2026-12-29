//! The page as a person sees and works it, over one Session in the whole shell.

mod story;

use crate::localization::Locale;
use crate::tui_hit_map::UsagePart;
use crate::tui_render::test_capture::capture_screen;
use crate::tui_theme::{ColorLevel, GlyphSet, Theme, ThemeName};
use crate::usage_page::count::{Dimension, ListKey, Metric};
use orchbee_workbench_protocol::UsageFailure;
use std::time::Duration;
use story::{Place, Story};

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
    plain.glyphs = GlyphSet::ASCII;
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

/// However small its Panel is, a page says the amount first; from 60 columns on the curve is there
/// without scrolling, too, and from 100 on who it was.
#[test]
fn every_size_says_the_amount_the_curve_and_who_it_was() {
    let agents = ListKey::Members(Dimension::Agent);
    for place in [Place::Tab, Place::Split] {
        let mut story = Story::new(place);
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
                        &format!("usage-{place:?}-{width}x{height}-{locale:?}-{name}"),
                        locale,
                        &theme,
                    );
                    let text = frame.text();
                    let says = format!("{width}x{height} {locale:?} {name}:\n{text}");
                    let amount = story.amount(locale);
                    assert!(text.contains(&amount), "{amount} in {says}");
                    if width >= 60 && place == Place::Tab {
                        let has = |part: fn(&UsagePart) -> bool| frame.parts().any(part);
                        assert!(has(|part| matches!(part, UsagePart::Point(_))), "{says}");
                    }
                    if width >= 100 && place == Place::Tab {
                        let first = frame.parts().find_map(|part| match part {
                            UsagePart::Row(list, key) if *list == agents => Some(key.clone()),
                            _ => None,
                        });
                        let first = first.unwrap_or_else(|| panic!("{says}"));
                        let amount = story.amount_of(locale, Dimension::Agent, &first);
                        let name = crate::agent_provider::product_name(&first);
                        assert!(
                            text.lines()
                                .any(|line| line.contains(name) && line.contains(&amount)),
                            "{name} {amount} in {says}"
                        );
                    }
                }
            }
        }
    }
}

/// Whatever takes a press on a page changes what it shows, and pressed again gives that back.
#[test]
fn a_second_press_takes_the_first_one_back() {
    let (_, theme) = &themes()[0];
    let mut story = Story::new(Place::Tab);
    story.resize(160, 45);
    let frame = story.draw(Locale::EnUs, theme);
    let before = story.shown();
    let mut pressed = 0;
    for part in frame.parts().cloned().collect::<Vec<_>>() {
        // Of these one is always chosen, and another press on a time or a number changes nothing.
        let is_choice = matches!(
            part,
            UsagePart::Preset(_)
                | UsagePart::Step { .. }
                | UsagePart::Metric(_)
                | UsagePart::Split(_)
                | UsagePart::Order(_)
                | UsagePart::Body
        );
        if is_choice {
            continue;
        }
        story.press(&part);
        let shown = story.draw(Locale::EnUs, theme);
        assert_ne!(story.shown(), before, "{part:?}");
        // A day that is shown alone has a way back of its own.
        let back = match part {
            UsagePart::Point(_) => shown
                .parts()
                .find(|part| **part == UsagePart::Leave)
                .cloned()
                .expect("a time that is shown alone can be left"),
            _ => part.clone(),
        };
        story.press(&back);
        story.draw(Locale::EnUs, theme);
        assert_eq!(story.shown(), before, "{part:?}");
        pressed += 1;
    }
    assert!(pressed > 30, "{pressed} parts of the page take a press");

    for metric in Metric::ALL {
        story.press(&UsagePart::Metric(metric));
        let text = story.draw(Locale::EnUs, theme).text();
        assert!(text.contains(&story.amount(Locale::EnUs)), "{text}");
    }
}

/// `text` without its blanks, for a sentence that a narrow page breaks into lines.
fn unbroken(text: &str) -> String {
    text.split_whitespace().collect()
}

/// What is said about one machine never takes the place of what the others used.
#[test]
fn a_machine_that_cannot_be_read_leaves_the_others_counted() {
    let (_, theme) = &themes()[0];
    for failure in [
        UsageFailure::Denied,
        UsageFailure::Unavailable,
        UsageFailure::MachineUnreachable,
        UsageFailure::Unsupported,
    ] {
        let mut story = Story::new(Place::Tab);
        story.mac_says(Some(Err(failure)));
        for (width, height) in [(120, 36), (60, 20)] {
            story.resize(width, height);
            for locale in [Locale::EnUs, Locale::ZhCn] {
                let mut frame = story.draw(locale, theme);
                capture_screen(
                    &mut frame.terminal,
                    &format!("usage-{failure:?}-{width}x{height}-{locale:?}"),
                    locale,
                    theme,
                );
                let text = frame.text();
                assert!(text.contains(&story.amount(locale)), "{text}");
                let says = locale.usage_unread(failure, Some("mac"));
                assert!(unbroken(&text).contains(&unbroken(&says)), "{text}");
            }
        }
    }
}

/// One that takes its time is named, and until then nothing is said that a person could not read
/// before it is gone.
#[test]
fn a_machine_is_waited_for_by_name_once_that_takes_a_while() {
    let (_, theme) = &themes()[0];
    let mut story = Story::new(Place::Tab);
    story.mac_says(None);
    let says = Locale::EnUs.usage_waiting(&["mac".into()]);
    let text = story.draw(Locale::EnUs, theme).text();
    assert!(text.contains(&story.amount(Locale::EnUs)), "{text}");
    assert!(!text.contains(&says), "{text}");
    let wakes = story.wakes_at().expect("the page says it by itself");
    story.advance(Duration::from_secs(1));
    assert!(story.now() >= wakes);
    let text = story.draw(Locale::EnUs, theme).text();
    assert!(text.contains(&says), "{text}");
}

/// The machines read their records for every question, so none is asked for a page nobody sees.
#[test]
fn a_page_out_of_sight_asks_nothing() {
    let (_, theme) = &themes()[0];
    let mut story = Story::new(Place::Tab);
    story.draw(Locale::EnUs, theme);
    let asked = story.asked();
    story.advance(Duration::from_secs(60));
    story.draw(Locale::EnUs, theme);
    let again = story.asked();
    assert!(again > asked, "a page in sight stays current");

    story.hide();
    for _ in 0..5 {
        story.advance(Duration::from_secs(60));
        story.tick();
    }
    assert_eq!(story.asked(), again);
    assert_eq!(story.wakes_at(), None);

    // Back in sight it shows what it knew, and asks at once.
    let text = story.draw(Locale::EnUs, theme).text();
    assert!(text.contains(&story.amount(Locale::EnUs)), "{text}");
    assert!(story.asked() > again);
}
