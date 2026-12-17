//! Each recording reads as the one surface it shows, with what it shows; a screen missing one
//! of a surface's marks, or drawn for another width or agy version, reads as nothing.
use super::super::{
    Anchor, Choice, Composer, DialogKind, Main, Meaning, Notice, OptionMeaning, Queued, Reading,
    Recognizers, Screen, SubagentRequest, Surface, interface,
};
use super::{Capture, RECORDED, STOP_LINE, capture, recording};
use crate::agent_screen::Version;
use orchbee_workbench_protocol::AgentInterface;

fn read(recognizers: &Recognizers, capture: &Capture, version: Option<&str>) -> Option<Reading> {
    let version = version.map(|version| Version::parse(version).expect("version"));
    recognizers.read(
        &Screen {
            rows: &capture.rows,
            columns: capture.columns,
            cursor: capture.cursor,
        },
        version.as_ref(),
    )
}

fn idle() -> Main {
    Main {
        composer: Composer::Empty,
        activity: None,
        cancel_key: None,
        queued: Vec::new(),
        notice: None,
        subagent: None,
        menu: None,
    }
}

fn choices(labels: &[&str]) -> Vec<Choice> {
    labels
        .iter()
        .zip(1..)
        .map(|(label, number)| Choice {
            number: Some(number),
            label: (*label).to_owned(),
        })
        .collect()
}

/// What each option does, as a conversation view words it, and whether it writes agy's settings.
fn meanings(options: &[Option<(Meaning, bool)>]) -> Vec<Option<OptionMeaning>> {
    options
        .iter()
        .map(|option| option.map(|(meaning, settings)| OptionMeaning { meaning, settings }))
        .collect()
}

fn draft(text: &str) -> Composer {
    Composer::Draft(vec![text.to_owned()])
}

/// The row of `capture` that starts with `prefix`, searching from the bottom.
fn row(capture: &Capture, prefix: &str) -> usize {
    capture
        .rows
        .iter()
        .rposition(|row| row.starts_with(prefix))
        .unwrap_or_else(|| panic!("no row {prefix}"))
}

fn last_row(capture: &Capture) -> usize {
    capture
        .rows
        .iter()
        .rposition(|row| !row.trim_end().is_empty())
        .expect("a drawn row")
}

const PLAN: &str =
    r"C:\work\demo-workspace\sample-application\documentation\drafts\weekend\plan.txt";
const LIST: &str =
    r"C:\work\demo-workspace\sample-application\documentation\drafts\weekend\list.txt";

const SPINNER: [char; 8] = ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'];

/// What `name`'s surface must read as, with the rows its decisions must and must not rest on.
fn check(name: &str, capture: &Capture, reading: &Reading) {
    let usage = name.starts_with("usage-");
    let surface = name
        .trim_start_matches("usage-")
        .rsplitn(3, '-')
        .nth(2)
        .unwrap_or_else(|| panic!("recording name {name}"));
    let full = name.ends_with("-full");
    let footer = last_row(capture) - usize::from(usage);
    // agy's usage row moves on its own, so no decision rests on it.
    if usage {
        assert!(capture.rows[footer + 1].starts_with("Ctx: "), "{name}");
        for anchor in [
            Anchor::Block,
            Anchor::Composer,
            Anchor::ComposerFooter,
            Anchor::Subagent,
        ] {
            let gated = reading.region(anchor).unwrap_or_default();
            assert!(!gated.contains(&(footer + 1)), "{name} {anchor:?}");
        }
    }
    let main = |expected: Main| assert_eq!(reading.surface, Surface::Main(expected), "{name}");
    let gated = |anchor: Anchor| reading.region(anchor).expect("gated rows");
    let spinner = || {
        capture
            .rows
            .iter()
            .rposition(|row| row.starts_with(SPINNER))
            .expect("spinner row")
    };
    match surface {
        "idle" | "rewind-armed" => {
            main(idle());
            // An idle screen's footer names no key for cancelling: a stop rests on it.
            assert!(gated(Anchor::ComposerFooter).contains(&footer), "{name}");
        }
        "draft" => main(Main {
            composer: draft("a short draft about the harbor"),
            ..idle()
        }),
        "working" => {
            let Surface::Main(read) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            assert!(read.activity.is_some(), "{name}");
            main(Main {
                activity: read.activity.clone(),
                cancel_key: Some("esc".into()),
                ..idle()
            });
            let rows = gated(Anchor::ComposerFooter);
            assert!(
                rows.contains(&footer) && !rows.contains(&spinner()),
                "{name}"
            );
        }
        "compacting" => {
            let Surface::Main(read) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let activity = read.activity.as_deref().unwrap_or_default();
            assert!(activity.starts_with("Compacting conversation… ("), "{name}");
            main(Main {
                activity: read.activity.clone(),
                cancel_key: Some("esc".into()),
                ..idle()
            });
        }
        "queued" => {
            let Surface::Main(read) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            assert!(read.activity.is_some(), "{name}");
            main(Main {
                activity: read.activity.clone(),
                queued: vec![Queued {
                    text: "then say the word done".into(),
                    send_key: Some("alt+m".into()),
                }],
                ..idle()
            });
            assert!(read.busy(), "{name}");
            let rows = gated(Anchor::Composer);
            assert!(
                rows.contains(&row(capture, "▸ ")) && !rows.contains(&spinner()),
                "{name}"
            );
        }
        // A full-screen recording kept the message that waited, which agy puts back into the
        // box; the log line agy's runtime printed into it is no part of it.
        "interrupted" | "stop-line" => main(Main {
            composer: if full {
                draft("then say the word done")
            } else {
                Composer::Empty
            },
            notice: Some(Notice::Interrupted),
            ..idle()
        }),
        "error" => main(Main {
            notice: Some(Notice::Error),
            ..idle()
        }),
        "subagent" => {
            main(Main {
                cancel_key: Some("esc".into()),
                subagent: Some(SubagentRequest {
                    name: "self".into(),
                    tool: "Bash".into(),
                    call: "Bash(dir)".into(),
                    approve_key: "ctrl+k".into(),
                }),
                ..idle()
            });
            // The timers below the box tick on their own and stay out of the gated rows.
            let rows = gated(Anchor::Subagent);
            assert!(rows.contains(&row(capture, " ┃ ● ")), "{name}");
            assert!(!rows.contains(&row(capture, "  ● [")), "{name}");
        }
        "slash-menu" => {
            let Surface::Main(read) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let menu = read.menu.as_deref().unwrap_or_default();
            assert!(
                matches!(menu, [only] if only.label.starts_with("/compact  Compact the conversation")),
                "{name}"
            );
            main(Main {
                composer: draft("/compact"),
                menu: read.menu.clone(),
                ..idle()
            });
        }
        "question" | "write-in" | "write-in-typed" => {
            let Surface::Question(asked) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let (question, labels) = if full {
                ("Which color do you prefer?", ["Red", "Blue", "Write-in..."])
            } else {
                (
                    "Which drink do you prefer?",
                    ["Tea", "Coffee", "Write-in..."],
                )
            };
            assert_eq!((asked.index, asked.total), (1, 1), "{name}");
            assert_eq!(asked.text, question, "{name}");
            assert_eq!(asked.options, choices(&labels), "{name}");
            let (marked, skip, answer) = match surface {
                "question" => (0, Some("esc"), None),
                "write-in" => (2, None, Some("")),
                _ => (2, None, Some("green tea please")),
            };
            assert_eq!(asked.marked, marked, "{name}");
            assert_eq!(asked.skip_key.as_deref(), skip, "{name}");
            assert_eq!(asked.answer.as_deref(), answer, "{name}");
            assert_eq!(
                reading.meanings(),
                meanings(&[None, None, Some((Meaning::WriteIn, false))]),
                "{name}"
            );
        }
        "command" | "command-strict" | "create-file" | "trust" => {
            let Surface::Dialog(dialog) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let (kind, subject, options) = match surface {
                "command" => (
                    DialogKind::Command,
                    "echo hi",
                    choices(&[
                        "Yes, run command",
                        "Yes, and always allow in this conversation for commands that start with 'echo hi'",
                        "Yes, and always allow for commands that start with 'echo hi' (Persist to settings.json)",
                        "No, cancel",
                    ]),
                ),
                "command-strict" => (
                    DialogKind::Command,
                    if full { "echo maple" } else { "echo cedar" },
                    choices(&["Yes, run command", "No, cancel"]),
                ),
                "create-file" => (
                    DialogKind::FileWrite,
                    if full { PLAN } else { LIST },
                    choices(&["Yes, allow creation", "No, deny creation"]),
                ),
                _ => (
                    DialogKind::Trust,
                    r"C:\work\demo-workspace\sample-application\checkouts\review-branch-for-the-weekend-release",
                    ["Yes, I trust this folder", "No, exit"]
                        .iter()
                        .map(|label| Choice {
                            number: None,
                            label: (*label).to_owned(),
                        })
                        .collect(),
                ),
            };
            assert_eq!(dialog.kind, kind, "{name}");
            // A path wraps at the screen's width.
            assert_eq!(dialog.subject.concat(), subject, "{name}");
            assert_eq!(dialog.options, options, "{name}");
            assert_eq!(dialog.marked, 0, "{name}");
            // Every option that writes agy's settings says so.
            let known = match surface {
                "command" => meanings(&[
                    Some((Meaning::Allow, false)),
                    Some((Meaning::AllowInConversation, false)),
                    Some((Meaning::AllowAlways, true)),
                    Some((Meaning::Deny, false)),
                ]),
                "command-strict" | "create-file" => {
                    meanings(&[Some((Meaning::Allow, false)), Some((Meaning::Deny, false))])
                }
                _ => meanings(&[Some((Meaning::Trust, true)), Some((Meaning::Exit, false))]),
            };
            assert_eq!(reading.meanings(), known, "{name}");
        }
        _ => panic!("recording {name} has no expectation"),
    }
}

#[test]
fn every_recording_reads_as_the_surface_it_shows() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (name, text) in RECORDED {
        let capture = capture(text);
        let reading =
            read(&recognizers, &capture, None).unwrap_or_else(|| panic!("{name} reads as nothing"));
        check(name, &capture, &reading);
        if let Surface::Main(_) = reading.surface {
            assert!(reading.meanings().is_empty(), "{name}");
        }
        // A conversation view is given the whole surface.
        let screen = Screen {
            rows: &capture.rows,
            columns: capture.columns,
            cursor: capture.cursor,
        };
        assert!(
            matches!(
                interface(&recognizers, &screen),
                AgentInterface::Read { .. }
            ),
            "{name}"
        );
        // The version Orchbee read covers the same surfaces.
        assert_eq!(
            read(&recognizers, &capture, Some("1.5.32")).as_ref(),
            Some(&reading),
            "{name}"
        );
    }
}

#[test]
fn a_screen_missing_a_mark_or_drawn_otherwise_reads_as_nothing() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let edited = |name: &str, edit: &dyn Fn(&mut Vec<String>)| {
        let mut capture = recording(name);
        edit(&mut capture.rows);
        capture
    };
    let replace = |from: &'static str, to: &'static str| {
        move |rows: &mut Vec<String>| {
            let at = rows
                .iter()
                .rposition(|row| row == from)
                .unwrap_or_else(|| panic!("no row {from}"));
            rows[at] = to.to_owned();
        }
    };
    let cases: Vec<(&str, Capture)> = vec![
        (
            "a dialog question worded otherwise",
            edited(
                "command-80-full",
                &replace("Run this command?", "Run this command now?"),
            ),
        ),
        (
            "two marked options",
            edited("question-120-full", &replace("  2. Blue", "> 2. Blue")),
        ),
        (
            "an option the dialog never offers",
            edited("command-strict-120-normal", &|rows| {
                let at = rows
                    .iter()
                    .position(|row| row == "  2. No, cancel")
                    .expect("row");
                rows[at + 1] = "  3. Yes, and remember".into();
            }),
        ),
        (
            "a file dialog without its hint",
            edited(
                "create-file-200-full",
                &replace("  ↑/↓ Navigate · f full diff", ""),
            ),
        ),
        (
            "a prompt box whose rule is short",
            edited("idle-120-normal", &|rows| {
                let at = rows
                    .iter()
                    .rposition(|row| row.starts_with('─') && row.chars().count() == 120)
                    .expect("rule");
                rows[at] = "─".repeat(119);
            }),
        ),
        (
            "a usage row worded otherwise",
            edited("usage-idle-120-full", &|rows| {
                let at = rows.len() - 1;
                rows[at] = rows[at].replace("Ctx: ", "Context: ");
            }),
        ),
        (
            "a picker no recognizer knows",
            edited("idle-80-full", &|rows| {
                let footer = rows.len() - 1;
                rows[footer - 3] = "Select model".into();
                rows[footer - 2] = "> example/model-flash-01".into();
                rows[footer - 1] = "  example/model-pro-02".into();
            }),
        ),
    ];
    for (case, capture) in &cases {
        assert_eq!(read(&recognizers, capture, None), None, "{case}");
    }
    // A screen read at another width no longer has rules as wide as the screen.
    for (name, text) in RECORDED
        .iter()
        .filter(|(name, _)| !name.starts_with("trust"))
    {
        let mut capture = capture(text);
        capture.columns += 1;
        assert_eq!(
            read(&recognizers, &capture, None),
            None,
            "{name} one column wider"
        );
    }
    // A version before the recognizers' range reads nothing; a later one keeps them.
    let idle = recording("idle-120-full");
    assert_eq!(read(&recognizers, &idle, Some("1.5.31")), None);
    assert!(read(&recognizers, &idle, Some("1.6.0")).is_some());
}

#[test]
fn a_placeholder_needs_the_cursor_where_text_would_start() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let mut capture = recording("idle-80-full");
    let composer = capture
        .rows
        .iter()
        .rposition(|row| row == ">")
        .expect("prompt row");
    // Narrow screens cut the hint with three dots.
    capture.rows[composer] = "> Plan mode: research & plan only (shift+tab to...".into();
    let at = |cursor| {
        let mut capture = capture.clone();
        capture.cursor = cursor;
        match read(&recognizers, &capture, None).map(|reading| reading.surface) {
            Some(Surface::Main(main)) => main.composer,
            other => panic!("reads {other:?}"),
        }
    };
    let row = u16::try_from(composer).expect("row");
    assert_eq!(at(Some((2, row))), Composer::Placeholder);
    assert!(matches!(at(Some((50, row))), Composer::Draft(_)));
    assert!(matches!(at(None), Composer::Draft(_)));
}

#[test]
fn a_log_line_agy_printed_into_the_prompt_box_reads_as_no_part_of_it() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let message = "then say the word done";
    let long = "then say the word done and list every errand once more";
    let column = |text: &str| u16::try_from(2 + text.len()).expect("column");
    for (name, text) in RECORDED
        .iter()
        .filter(|(name, _)| name.starts_with("interrupted-"))
    {
        let recorded = capture(text);
        let at = row(&recorded, ">");
        let y = u16::try_from(at).expect("row");
        let columns = usize::from(recorded.columns);
        let composer = |rows: &[(usize, String)], cursor: Option<(u16, u16)>| {
            let mut capture = recorded.clone();
            for (index, text) in rows {
                capture.rows[*index].clone_from(text);
            }
            capture.cursor = cursor;
            match read(&recognizers, &capture, None).map(|reading| reading.surface) {
                Some(Surface::Main(main)) => {
                    assert_eq!(main.notice, Some(Notice::Interrupted), "{name}");
                    main.composer
                }
                other => panic!("{name} reads {other:?}"),
            }
        };
        let boxed = |text: String, cursor| composer(&[(at, text)], cursor);
        let after = Some((column(message), y));
        // Printed after the message agy put back, or first and then drawn over by it.
        let printed_after = format!("> {message}{STOP_LINE}");
        assert_eq!(
            boxed(printed_after.clone(), after),
            draft(message),
            "{name}"
        );
        let drawn_over = format!("> {message}{}", &STOP_LINE[message.len()..]);
        assert_eq!(boxed(drawn_over, after), draft(message), "{name}");
        // The message deleted again: agy clears only the cells its own text took.
        let cleared = format!(
            ">{}{}",
            " ".repeat(1 + message.len()),
            &STOP_LINE[message.len()..]
        );
        assert_eq!(boxed(cleared, Some((2, y))), Composer::Empty, "{name}");
        let alone = format!("> {STOP_LINE}");
        assert_eq!(
            boxed(alone.clone(), Some((2, y))),
            Composer::Empty,
            "{name}"
        );
        // A person who typed the same text leaves the cursor after it, and without the cursor
        // on the row an empty box is never read.
        for cursor in [Some((column(STOP_LINE), y)), None] {
            assert_eq!(boxed(alone.clone(), cursor), draft(STOP_LINE), "{name}");
        }
        // A cursor inside the line refutes taking it out.
        assert_eq!(
            boxed(printed_after, Some((40, y))),
            draft(&format!("{message}{STOP_LINE}")),
            "{name}"
        );
        // After a longer message the line goes on over the start of the rule below the box.
        if 2 + long.len() + STOP_LINE.len() > columns {
            let cut = columns - 2 - long.len();
            let rule = format!(
                "{}{}",
                &STOP_LINE[cut..],
                "─".repeat(columns - (STOP_LINE.len() - cut))
            );
            let rows = [
                (at, format!("> {long}{}", &STOP_LINE[..cut])),
                (at + 1, rule),
            ];
            assert_eq!(
                composer(&rows, Some((column(long), y))),
                draft(long),
                "{name}"
            );
        }
    }
}
