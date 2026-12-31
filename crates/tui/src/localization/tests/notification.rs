//! The second line of an Agent's notification, by the cases both Clients share.

use crate::localization::{Locale, NoticePlace, NoticeTerminal};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Corpus {
    contract_version: u32,
    cases: Vec<Case>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Case {
    name: String,
    place: Place,
    expected: Vec<Part>,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
struct Place {
    session: Option<String>,
    workspace: Option<String>,
    tab_name: Option<String>,
    tab_name_repeats: bool,
    tab_position: Option<usize>,
    checkout: Option<String>,
    panel_name: Option<String>,
    panel_name_repeats: bool,
    panel_position: Option<usize>,
    terminal: Option<Terminal>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Terminal {
    position: usize,
    name: Option<String>,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Part {
    Name(String),
    Place(PartPlace),
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
enum PartPlace {
    Tab(usize),
    Panel(usize),
    Terminal(usize),
}

#[test]
fn a_notification_says_every_corpus_case_as_the_shared_rule_says() {
    let corpus: Corpus = serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/agent-notice-bodies-conformance-v1.json"
    ))
    .unwrap();
    assert_eq!(corpus.contract_version, 1);
    assert!(!corpus.cases.is_empty());
    for locale in [Locale::EnUs, Locale::ZhCn] {
        // A Tab's only other Panel has no name but its place, so its words are the place's.
        let panel = |position| {
            locale
                .agent_notification_body(
                    "claude",
                    &NoticePlace {
                        panel_position: Some(position),
                        ..NoticePlace::default()
                    },
                )
                .unwrap()
        };
        for case in &corpus.cases {
            let place = &case.place;
            let body = locale.agent_notification_body(
                "claude",
                &NoticePlace {
                    session: place.session.as_deref(),
                    workspace: Some(place.workspace.as_deref().unwrap_or("storefront")),
                    tab_name: place.tab_name.as_deref(),
                    tab_name_repeats: place.tab_name_repeats,
                    branch: place.checkout.as_deref(),
                    tab_position: place.tab_position,
                    panel_name: place.panel_name.as_deref(),
                    panel_name_repeats: place.panel_name_repeats,
                    panel_position: place.panel_position,
                    terminal: place
                        .terminal
                        .as_ref()
                        .map(|terminal| match terminal.position {
                            0 => NoticeTerminal::Main,
                            position => NoticeTerminal::Child {
                                name: terminal.name.as_deref(),
                                position,
                            },
                        }),
                },
            );
            let expected: Vec<String> = case
                .expected
                .iter()
                .map(|part| match part {
                    Part::Name(name) => name.clone(),
                    Part::Place(PartPlace::Tab(position)) => locale.automatic_tab_label(*position),
                    Part::Place(PartPlace::Panel(position)) => panel(*position),
                    Part::Place(PartPlace::Terminal(position)) => {
                        locale.panel_terminal_label(*position).into_owned()
                    }
                })
                .collect();
            assert_eq!(
                body.as_deref(),
                Some(expected.join(" · ").as_str()),
                "{locale:?}: {}",
                case.name
            );
        }
    }
}
