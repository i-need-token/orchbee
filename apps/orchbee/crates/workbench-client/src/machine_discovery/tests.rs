use super::*;
use crate::localization::Locale;
use crate::machine_overview::{Blocked, Tone, display_label};

#[test]
fn every_hub_state_reads_as_one_distinct_localized_word_and_only_online_reads_as_success() {
    let blocked = Observation::Hub(HubStatus::Blocked(Blocked::Held {
        version: "0.0.1".into(),
    }));
    let rows: Vec<_> = MachineStateName::ALL
        .iter()
        .map(|&state| Observation::State(state))
        .chain([
            Observation::Hub(HubStatus::Stopped),
            Observation::Hub(HubStatus::Unavailable),
        ])
        .collect();
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let mut words = std::collections::HashSet::new();
        for row in &rows {
            let word = locale.machine_picker_text(row.key());
            assert!(!word.is_empty(), "{locale:?} {row:?}");
            assert!(words.insert(word), "{locale:?} {row:?} repeats {word}");
        }
        // A state the hub does not report now reads as not known; a lasting cause is explained.
        assert!(
            !locale
                .machine_picker_text(Observation::Hub(HubStatus::Unknown).key())
                .is_empty()
        );
        assert!(locale.machine_hub_detail(&HubStatus::Stopped).is_some());
        let Observation::Hub(status) = &blocked else {
            unreachable!()
        };
        assert!(locale.machine_hub_detail(status).unwrap().contains("0.0.1"));
    }
    for row in rows
        .iter()
        .chain([&blocked, &Observation::Hub(HubStatus::Unknown)])
    {
        let online = matches!(row, Observation::State(MachineStateName::Online));
        assert_eq!(row.tone() == Tone::Success, online, "{row:?}");
    }
}
#[test]
fn display_labels_strip_complete_terminal_sequences_and_hidden_formats() {
    for value in [
        "\u{1b}[31mremote\u{1b}[0m",
        "\u{1b}]0;hidden title\u{7}remote",
        "\u{9d}0;hidden title\u{9c}remote",
        "\u{1b}Phidden payload\u{1b}\\remote",
        "\u{061c}\u{feff}re\u{2028}mo\u{2029}te\u{206a}",
    ] {
        assert_eq!(display_label(value), "remote", "{value:?}");
    }
    assert_eq!(display_label("remote\u{1b}]unfinished"), "remote");
}

#[test]
fn display_labels_retain_complete_graphemes_within_the_scalar_limit() {
    for grapheme in ["e\u{301}", "🇨🇳", "👩\u{200d}💻"] {
        let prefix = "a".repeat(79);
        assert_eq!(display_label(&format!("{prefix}{grapheme}z")), prefix);
        let prefix = "a".repeat(80 - grapheme.chars().count());
        let expected = format!("{prefix}{grapheme}");
        assert_eq!(display_label(&format!("{expected}z")), expected);
    }
}
