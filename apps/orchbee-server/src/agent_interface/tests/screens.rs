//! Each recording reads as the one surface it shows, with what it shows; a screen missing one
//! of a surface's marks, or drawn for another width or agy version, reads as nothing.
use super::super::{
    Anchor, AtWork, Choice, Composer, DialogKind, Draft, Editing, Efforts, Ended, Failure, Intent,
    Main, Meaning, Mode, Offers, OptionMeaning, PageRequest, Queued, Reading, Recognizers, Retry,
    Shell, ShellState, Side, SubagentPage, SubagentRequest, Surface, ToldSettings, interface,
    past_colors, takes_mark,
};
use super::{
    Capture, EARLIER, RECORDED, STOP_LINE, capture, long_answer, recording, screen, tall_message,
};
use crate::agent_screen::Version;
use orchbee_workbench_protocol::{
    AgentInterface, AgentInterfaceFormField, AgentInterfaceModel, AgentInterfaceModels,
    AgentInterfacePage, AgentInterfacePageAction, AgentInterfacePageAsk, AgentInterfaceRowKind,
    AgentInterfaceSurface,
};

fn read(recognizers: &Recognizers, capture: &Capture, version: Option<&str>) -> Option<Reading> {
    let version = version.map(|version| Version::parse(version).expect("version"));
    recognizers.read(&screen(capture), version.as_ref())
}

fn idle() -> Main {
    Main {
        composer: Composer::Empty,
        refused: false,
        activity: None,
        retry: None,
        cancel_key: None,
        queued: Vec::new(),
        send_key: None,
        ended: None,
        subagent: None,
        menu: None,
        completing: false,
        artifacts: 0,
        said: None,
        elsewhere: false,
        shells: Vec::new(),
        mode: None,
        model: None,
        background: false,
        at_work: None,
        side: None,
        armed: false,
        editing: None,
        footed: true,
    }
}

/// The model the recorded sessions used.
pub(super) const MODEL: &str = "example/model-flash-01";

/// The models of the recorded lists; agy offers a choice of efforts for the first eight.
const MODELS: [&str; 11] = [
    "Sample 4 Neon",
    "Sample 4 Carbon",
    "Sample 4 Hydrogen",
    "Sample 4 Argon",
    "Sample 3.8 Flash",
    "Sample 3.7 Flash",
    "Sample 3.6 Flash",
    "Sample 3.1 Pro",
    MODEL,
    "example/model-lite-03",
    "example/model-pro-02",
];
/// What agy says of the last three, where the screen has room for it.
const SAID: &str = "team/example-01 (images, toolCalls, thinking)";

fn choices(labels: &[&str]) -> Vec<Choice> {
    labels
        .iter()
        .zip(1..)
        .map(|(label, number)| Choice {
            number: Some(number),
            label: (*label).to_owned(),
            checked: None,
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

/// A draft of one row on a screen `columns` wide.
fn draft(text: &str, columns: u16) -> Composer {
    drawn(text, columns, true)
}

/// A one-row draft of `text`, with the cursor after it or not.
fn drawn(text: &str, columns: u16, end: bool) -> Composer {
    Composer::Draft(Draft {
        shell: false,
        above: 0,
        rows: vec![text.to_owned()],
        below: 0,
        width: usize::from(columns) - 2,
        end,
    })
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

/// The folder of the files outside the workspace, and one whose path wraps over several rows.
const FAR: &str = r"C:\work\another-workspace\sample-application\documentation\drafts\weekend\";
const LONG_PATH: &str = r"a-rather-long-folder-name-for-wrapping\another-long-folder-name-to-go-on\and-one-more-for-good-measure\the-very-last-of-all-my-list.txt";
/// What a hook of the person's says of why it has agy ask.
const RULES: &str = "The release rules of this repository want a person to look at every change of the \
    files that a release is made of, and at every command that could change what is on its way out.";

/// Texts agy wraps over several rows, the last two inside a word too long for one.
const LONG_QUESTION: &str = "Which of these plans should we follow for the long weekend trip \
    along the northern coast with the two children, given that the ferry only leaves in the \
    morning and that the weather report promises rain for the second day of the journey?";
const LONG_OPTION: &str = "Take the early train to the harbor, walk the last part along the \
    beach and have lunch in the small village near the old lighthouse before the ferry leaves in \
    the late afternoon for the islands";
const SHORT_OPTION: &str = "Drive there after lunch and stay for two nights near the harbor";
const WIDE_QUESTION: &str = "这次周末去北方海岸旅行要带两个孩子而且渡轮只在早上开船还预报第二天下雨\
    那么我们应该选下面哪一个安排才好呢？";
const WIDE_OPTION: &str = "坐早班火车到港口然后沿着海滩走完最后一段路在旧灯塔旁边的小村子里吃午饭\
    再赶傍晚之前的那班渡轮去岛上";
const PATH_OPTION: &str = r"C:\work\demo-workspace\sample-application\documentation\drafts\weekend\reports\harbor\summary-of-the-long-weekend";

/// A command agy wraps over three rows, and one it cuts after five in a low window.
const LONG_COMMAND: &str = "node -e \"const parts = []; for (let i = 0; i < 12; i += 1) { \
    parts.push('part number ' + i + ' of the long line that is here only to make this command long \
    enough to wrap over several rows of the screen'); } console.log(parts.length, \
    parts.join(' | ').length); process.stdout.write('finished without a problem, and this is the \
    very end of the command');\"";
const LOW_COMMAND: &str = "echo 'part 1 of a long command line'; echo 'part 2 of a long command \
    line'; echo 'part 3 of a long command line'; echo 'part 4 of a long command line'; echo 'part 5 \
    of a long command line'; echo 'part 6 of a long command line'; echo 'part 7 of a long command \
    line'; echo 'part 8 of a long command line'; echo 'part 9 of a long command line'; echo 'part \
    10 of a long...";
/// A call agy wraps above the prompt box and cuts on the sub-agent's page.
const LONG_CALL: &str = "git log --oneline --max-count=5 --since=yesterday -- notes.txt plans.txt \
    drafts.txt harbor.txt kettle.txt lantern.txt";
const EDITED: &str = "C:/Works/demo/Samples/Notes/Plan/harbor/s/summer_trips/lighthouse/ferrys/\
    two-better-days/notes.txt";

/// A script as agy frames it, without the indentation of its lines.
const SCRIPT: &str =
    "$a = 'lantern'\n\nforeach ($n in 1..2) {\nWrite-Output \"$a $n\"\n}\n\nWrite-Output 'end'";

const SPINNER: [char; 8] = ['⣾', '⣽', '⣻', '⢿', '⡿', '⣟', '⣯', '⣷'];

/// Side questions agy wraps at 48, 80 and 200 columns, and the one asked beside a turn at work.
const SIDE_QUESTIONS: [(u16, &str); 4] = [
    (
        48,
        "In one sentence of about twenty words, why is the sky blue?",
    ),
    (
        80,
        "In two short paragraphs, what are clouds made of, and why do some clouds look grey \
         rather than white?",
    ),
    (120, "What is the capital of France? One word."),
    (
        200,
        "In one paragraph of about sixty words, how do bees make honey from flower nectar, step \
         by step, from the field back to the hive and the sealed comb?",
    ),
];

/// What `name`'s surface must read as, with the rows its decisions must and must not rest on.
fn check(name: &str, capture: &Capture, reading: &Reading) {
    let usage = name.starts_with("usage-");
    let surface = name
        .trim_start_matches("usage-")
        .trim_start_matches("vim-")
        .rsplitn(3, '-')
        .nth(2)
        .unwrap_or_else(|| panic!("recording name {name}"));
    let full = name.ends_with("-full");
    // agy shortens a waiting message and cuts a path at this width.
    let narrow = capture.columns < 80;
    let footer = last_row(capture) - usize::from(usage);
    // The person's own status line changes on its own, so no decision rests on it.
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
    // The footer tells mode and model where it has room, and the hint in the box only the mode.
    let told = capture.rows[footer].contains(MODEL);
    let hinted = match surface {
        "accept-edits" | "accept-edits-queued" | "accept-edits-effort" => Some(Mode::AcceptEdits),
        "plan" | "plan-draft" => Some(Mode::Plan),
        _ => None,
    };
    let editing = [
        ("-- INSERT --", Editing::Insert),
        ("-- VISUAL --", Editing::Visual),
    ]
    .into_iter()
    .find(|(badge, _)| capture.rows[footer].starts_with(badge));
    assert_eq!(editing.is_some(), name.starts_with("vim-"), "{name}");
    let idle = || Main {
        composer: match hinted {
            Some(_) => Composer::Placeholder,
            None => Composer::Empty,
        },
        editing: editing.map(|(_, editing)| editing),
        // What the footer counts has a test of its own.
        at_work: match &reading.surface {
            Surface::Main(main) | Surface::Survey(main) => main.at_work,
            _ => None,
        },
        mode: hinted.or(told.then_some(Mode::Default)),
        model: told.then(|| MODEL.to_owned()),
        ..idle()
    };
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
        "idle" | "rewind-armed" | "compact-stop-line" | "accept-edits" | "plan" => {
            main(Main {
                armed: surface == "rewind-armed",
                ..idle()
            });
            // An idle screen's footer names no key for cancelling: a stop rests on it.
            assert!(gated(Anchor::ComposerFooter).contains(&footer), "{name}");
        }
        "survey" => assert_eq!(reading.surface, Surface::Survey(idle()), "{name}"),
        _ if surface.starts_with("models") => {
            let Surface::Models(list) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let (shown, marked, current) = match surface {
                "models" | "models-queued" => (&MODELS[..], 8, Some(8)),
                "models-family" => (&MODELS[..], 1, Some(8)),
                "models-current-family" => (&MODELS[..], 1, Some(1)),
                "models-four" => (&MODELS[..], 0, Some(8)),
                // A low window shows the models around the marked one.
                "models-low" => (&MODELS[4..9], 4, Some(4)),
                _ => (&MODELS[1..2], 0, None),
            };
            let labels: Vec<&str> = list.models.iter().map(|m| m.label.as_str()).collect();
            assert_eq!(labels, shown, "{name}");
            assert_eq!(list.marked, marked, "{name}");
            assert_eq!(
                list.models.iter().position(|model| model.current),
                current,
                "{name}"
            );
            for model in &list.models {
                // A description the edge cuts is none.
                let told = (capture.rows.iter())
                    .filter(|row| row.ends_with(SAID))
                    .any(|row| row[2..].starts_with(&model.label));
                let said = told.then_some(SAID);
                assert_eq!(model.description.as_deref(), said, "{name} {}", model.label);
            }
            let levels = |names: &[&str]| Efforts::Levels {
                names: names.iter().map(|name| (*name).to_owned()).collect(),
                chosen: 1,
            };
            let efforts = match surface {
                "models" | "models-queued" | "models-low" => Efforts::Fixed,
                "models-four" => levels(&["low", "medium", "high", "xhigh"]),
                _ => levels(&["low", "medium", "high"]),
            };
            assert_eq!(list.efforts, efforts, "{name}");
            assert_eq!(list.close_key, "esc", "{name}");
            assert_eq!(list.more, surface.starts_with("models-low"), "{name}");
            assert!(list.roomy, "{name}");
            let model = match surface {
                "models-low" | "models-low-family" => None,
                "models-current-family" => Some("Sample 4 Carbon · medium"),
                _ => Some(MODEL),
            };
            let mode = match surface {
                "models-four" => Mode::AcceptEdits,
                _ => Mode::Default,
            };
            let read = &list.main;
            assert_eq!(read.composer, Composer::Empty, "{name}");
            assert_eq!(read.model.as_deref(), model, "{name}");
            assert_eq!(read.mode, model.map(|_| mode), "{name}");
            assert_eq!(read.busy(), surface == "models-queued", "{name}");
            assert_eq!(read.queued.len(), usize::from(read.busy()), "{name}");
            // Every key rests on the whole list, from the prompt box to its hints and the footer.
            let title = row(capture, "Switch Model");
            let decided = gated(Anchor::Composer);
            assert!(decided.start <= title - 3 && decided.end > footer, "{name}");
        }
        "draft" => main(Main {
            composer: draft("a short draft about the harbor", capture.columns),
            ..idle()
        }),
        "draft-folded" => main(Main {
            composer: draft("[Pasted text #1 +20 lines]", capture.columns),
            ..idle()
        }),
        // The box shows the message's last rows, as many as half the window holds.
        "draft-long" | "draft-long-low" | "draft-long-words" => {
            let (above, shown) = match surface {
                "draft-long-words" => (2, 20),
                "draft-long-low" => (38, 8),
                // The message's first line takes two rows here.
                _ if narrow => (27, 20),
                _ => (26, 20),
            };
            let message = tall_message(surface == "draft-long-words");
            let Surface::Main(Main {
                composer: Composer::Draft(draft),
                ..
            }) = &reading.surface
            else {
                panic!("{name} reads {:?}", reading.surface)
            };
            assert_eq!((draft.above, draft.rows.len()), (above, shown), "{name}");
            let plain = |text: &str| text.split_whitespace().collect::<String>();
            let rows = plain(&draft.rows.join("\n"));
            assert!(plain(&message).ends_with(&rows), "{name}");
            main(Main {
                composer: Composer::Draft(draft.clone()),
                ..idle()
            });
        }
        "plan-draft" => main(Main {
            composer: draft("a short draft", capture.columns),
            ..idle()
        }),
        "accept-edits-effort" => main(Main {
            model: Some("Example Model 1 · medium".into()),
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
        // The service failed, and the row counts down to the next try, cut in a narrow window.
        "retrying" => {
            let Surface::Main(read) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            assert!(read.activity.is_some(), "{name}");
            main(Main {
                activity: read.activity.clone(),
                retry: Some(Retry {
                    attempt: if narrow { 1 } else { 5 },
                    attempts: 9,
                    seconds: (!narrow).then_some(27),
                }),
                cancel_key: Some("esc".into()),
                ..idle()
            });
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
        "queued" | "queued-key" | "accept-edits-queued" => {
            let Surface::Main(read) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            assert!(read.activity.is_some(), "{name}");
            main(Main {
                activity: read.activity.clone(),
                queued: vec![Queued {
                    text: if narrow {
                        "then say the wo".into()
                    } else {
                        "then say the word done".into()
                    },
                    cut: narrow,
                    sending: false,
                }],
                send_key: Some("alt+m".into()),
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
                draft("then say the word done", capture.columns)
            } else {
                Composer::Empty
            },
            ended: Some(Ended::Interrupted),
            ..idle()
        }),
        "error" => main(Main {
            ended: Some(Ended::Failed(Failure {
                text: concat!(
                    "Your current account is not eligible for Gemini Code Assist for individuals ",
                    "because it is not currently available in your location."
                )
                .into(),
                step: Some(1),
            })),
            ..idle()
        }),
        // Its number takes two rows here.
        "error-wrapped" => main(Main {
            ended: Some(Ended::Failed(Failure {
                text: concat!(
                    "agent executor error: generating and executing: Error 401, Message: API key ",
                    "not valid. Please pass a valid API key., Status: UNAUTHENTICATED, Details: []"
                )
                .into(),
                step: Some(5),
            })),
            ..idle()
        }),
        // agy asked no model, so nothing numbers the error, which stands under a heading of its own.
        "eligibility" => main(Main {
            ended: Some(Ended::Failed(Failure {
                text: concat!(
                    r#"Eligibility check failed: Post "https://daily-cloudcode-pa.googleapis.com"#,
                    r#"/v1internal:loadCodeAssist": unexpected EOF"#
                )
                .into(),
                step: None,
            })),
            ..idle()
        }),
        // agy says in full mode that a turn was interrupted too.
        "unsent" => main(Main {
            ended: Some(Ended::Unsent),
            ..idle()
        }),
        // The run opened a conversation that another one had open.
        "elsewhere" => main(Main {
            elsewhere: true,
            ..idle()
        }),
        "subagent-working" => main(Main {
            background: true,
            ..idle()
        }),
        // agy 1.6.2 draws what the last four ask without a mark and without the tool's name.
        "subagent" | "subagent-wrapped" | "subagent-lines" | "subagent-file"
        | "subagent-unnamed" | "subagent-path" | "subagent-script" | "subagent-beside"
        | "subagent-stopped" => {
            let path = EDITED.replace('/', r"\");
            let (tool, what) = match surface {
                "subagent-wrapped" => ("Bash", LONG_CALL),
                "subagent-lines" => ("Bash", "echo maple\necho cedar"),
                "subagent-file" => ("Edit", EDITED),
                "subagent-unnamed" => ("RunCommand", ""),
                "subagent-path" => ("Create", path.as_str()),
                "subagent-script" => ("Bash", SCRIPT),
                "subagent-beside" => ("Bash", r#"node -e "console.log(6*7)""#),
                "subagent-stopped" => ("RunCommand", "echo lantern"),
                _ if narrow => ("Bash", "echo lantern"),
                _ => ("Bash", "dir"),
            };
            let asker = if surface == "subagent-path" {
                "self: Errand writer"
            } else {
                "self"
            };
            let Surface::Main(read) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            main(Main {
                cancel_key: read.cancel_key.clone(),
                subagent: Some(SubagentRequest {
                    name: asker.into(),
                    tool: tool.into(),
                    call: format!("{tool}({what})"),
                    approve_key: "ctrl+k".into(),
                    manage_key: Some("alt+j".into()),
                }),
                background: true,
                side: (surface == "subagent-beside").then(|| Side {
                    question: "What is the capital of Spain? One word.".into(),
                    answered: true,
                    close_keys: "Enter/Esc".into(),
                }),
                ended: (surface == "subagent-stopped").then_some(Ended::Interrupted),
                ..idle()
            });
            // The timers below the box tick on their own and stay out of the gated rows.
            let rows = gated(Anchor::Subagent);
            let timer = row(capture, "  ● ");
            for at in row(capture, &format!(" ┃ {asker} needs approval for"))
                ..=row(capture, " ┃ ctrl+k approve")
            {
                assert!(rows.contains(&at), "{name}");
            }
            assert!(!rows.contains(&timer), "{name}");
        }
        "page-request"
        | "page-request-cut"
        | "page-request-lines"
        | "page-request-file"
        | "page-request-left"
        | "page-request-script" => {
            let cut = |text: &str| {
                let room = usize::from(capture.columns) - 6;
                (text[..text.len().min(room)].to_owned(), text.len() >= room)
            };
            let (tool, rows) = match surface {
                "page-request-cut" => ("Bash", vec![cut(LONG_CALL)]),
                "page-request-lines" => ("Bash", vec![cut("echo maple"), cut("echo cedar")]),
                "page-request-file" => {
                    let (row, cut) = cut(&format!("Write: {}", EDITED.replace('/', r"\")));
                    ("Edit", vec![(row["Write: ".len()..].to_owned(), cut)])
                }
                "page-request-left" => ("RunCommand", vec![cut("echo lantern")]),
                "page-request-script" => ("Bash", SCRIPT.split('\n').map(cut).collect()),
                _ => ("Bash", vec![cut("echo lantern")]),
            };
            let request = PageRequest {
                tool: tool.into(),
                rows,
                offers: if surface == "page-request-left" {
                    Offers::Key("a".into())
                } else {
                    Offers::Options { deny: 2 }
                },
            };
            assert_eq!(
                reading.surface,
                Surface::Page(SubagentPage {
                    name: Some("self".into()),
                    request: Some(request),
                    asks: surface != "page-request-left",
                    back_key: Some("esc".into()),
                }),
                "{name}"
            );
            // The page's timer and its history move on their own.
            let rows = gated(Anchor::Subagent);
            let request = row(capture, "  ⚠ Approval Required");
            let last = (capture.rows.iter())
                .rposition(|row| row.ends_with(" 2. No, deny"))
                .unwrap_or(request + 2);
            assert!((request..=last).all(|at| rows.contains(&at)), "{name}");
            assert!(!rows.contains(&row(capture, "  ● running")), "{name}");
            assert!(!rows.contains(&row(capture, "  Trajectory — ")), "{name}");
        }
        "page-refused" | "page-refused-end" | "page-folded" => {
            assert_eq!(
                reading.surface,
                Surface::Page(SubagentPage {
                    name: (surface != "page-refused-end").then(|| "self".into()),
                    request: None,
                    asks: surface == "page-folded",
                    back_key: Some("esc".into()),
                }),
                "{name}"
            );
            assert!(
                gated(Anchor::Hint).contains(&row(capture, "  ↑/↓ ")),
                "{name}"
            );
        }
        "slash-menu" | "clear-menu" | "resume-menu" => {
            let (command, said) = match surface {
                "slash-menu" => ("/compact", "Compact the conversation"),
                "clear-menu" => ("/clear", "Clear conversation and start a new one"),
                _ => ("/resume", "Browse and resume past conversations"),
            };
            let Surface::Main(read) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let menu = read
                .menu
                .as_ref()
                .map(|menu| menu.commands.as_slice())
                .unwrap_or_default();
            assert!(
                matches!(menu, [only] if only.label.starts_with(&format!("{command}  {said}"))),
                "{name}"
            );
            let marked = read.menu.as_ref().and_then(|menu| menu.marked_command());
            assert_eq!(marked, Some(command), "{name}");
            main(Main {
                composer: draft(command, capture.columns),
                menu: read.menu.clone(),
                completing: true,
                ..idle()
            });
        }
        // A side question right above a question from agy: the key that closes it rests on its
        // question, and no key decided on the question rests on any of its rows.
        "side-question" => {
            let Surface::Question(asked) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            assert_eq!(asked.text, "Which drink do you prefer?", "{name}");
            assert_eq!(asked.options, choices(&["Tea", "Coffee", "Write-in..."]));
            assert_eq!(
                (asked.marked, asked.skip_key.as_deref(), &asked.answer),
                (0, Some("esc"), &None),
                "{name}"
            );
            assert!(asked.roomy, "{name}");
            let side = Side {
                question: "Name a fish that is orange. One word.".into(),
                answered: true,
                close_keys: "Enter/Esc".into(),
            };
            assert_eq!(asked.side.as_ref(), Some(&side), "{name}");
            let framed: Vec<usize> = (0..capture.rows.len())
                .filter(|at| capture.rows[*at].starts_with(" ┃"))
                .collect();
            let asked_row = framed[0];
            assert!(gated(Anchor::Side).contains(&asked_row), "{name}");
            let form = gated(Anchor::Block);
            assert!(framed.iter().all(|at| !form.contains(at)), "{name}");
            assert!(
                form.contains(&row(capture, "Question")) && form.contains(&row(capture, "  ↑/↓ ")),
                "{name}"
            );
        }
        // A side question beside the prompt box: while agy works on its answer and once it shows
        // it, cut or expanded, beside a turn at work and a message waiting, a draft and the `/`
        // menu. The key that closes it rests on its question, and no key decided on the prompt box
        // rests on any of its rows, which change on their own.
        _ if surface.starts_with("side-") => {
            let Surface::Main(read) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let question = match surface {
                "side-truncated" | "side-expanded" => {
                    "List the numbers one to twenty as a Markdown numbered list of words."
                }
                "side-slash-menu" => "Name a fruit that is yellow. One word.",
                "side-draft" => "Name a colour of the rainbow. One word.",
                "side-generating" => "In two sentences, why do cats purr?",
                _ => SIDE_QUESTIONS
                    .iter()
                    .find(|(columns, _)| *columns == capture.columns)
                    .map(|(_, question)| *question)
                    .expect("question"),
            };
            let answered = !matches!(
                surface,
                "side-answering" | "side-busy-answering" | "side-busy-queued" | "side-generating"
            );
            let busy = surface.starts_with("side-busy-");
            assert_eq!(read.activity.is_some(), busy, "{name}");
            let menu = (surface == "side-slash-menu")
                .then(|| read.menu.clone())
                .flatten();
            if let Some(menu) = &menu {
                assert_eq!(menu.commands.len(), 5, "{name}");
                assert_eq!(menu.marked_command(), Some("/add-dir"), "{name}");
            }
            main(Main {
                composer: match surface {
                    "side-draft" => draft("made up draft words", capture.columns),
                    "side-slash-menu" => draft("/", capture.columns),
                    _ => Composer::Empty,
                },
                activity: read.activity.clone(),
                cancel_key: (surface == "side-busy-answering").then(|| "esc".into()),
                queued: if surface.ends_with("-queued") {
                    vec![Queued {
                        text: "Say ok in one word.".into(),
                        cut: false,
                        sending: false,
                    }]
                } else {
                    Vec::new()
                },
                send_key: surface.ends_with("-queued").then(|| "alt+m".into()),
                completing: menu.is_some(),
                menu,
                side: Some(Side {
                    question: question.into(),
                    answered,
                    close_keys: "Enter/Esc".into(),
                }),
                ..idle()
            });
            let framed: Vec<usize> = (0..capture.rows.len())
                .filter(|at| capture.rows[*at].starts_with(" ┃"))
                .collect();
            let (first, last) = (framed[0], framed[framed.len() - 1]);
            let asked = gated(Anchor::Side);
            assert!(asked.contains(&first) && !asked.contains(&last), "{name}");
            let composer = gated(Anchor::Composer);
            assert!(framed.iter().all(|at| !composer.contains(at)), "{name}");
        }
        // A page of agy's own, such as its list of earlier conversations: its key hints tell what
        // its keys do, and a key decided on them rests on them alone, since anything else on the
        // page may go on by itself.
        _ if surface.starts_with("conversations") || surface.starts_with("own-") => {
            let Surface::AgentPage(page) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            // `/help` and `/plugin` start with their tabs, which agy names the page after or not.
            let (title, tab) = match surface {
                "own-agents" | "own-agents-busy" => ("Create New Agents", None),
                "own-config" | "own-config-low" => ("Settings", None),
                "own-context" => ("Context Usage", None),
                "own-credits" => ("Antigravity CLI", None),
                "own-help" if full => (
                    "Antigravity CLI understands your codebase, makes",
                    Some("general"),
                ),
                "own-help" => ("Antigravity CLI", Some("general")),
                "own-mcp" => ("MCP Servers", None),
                "own-plugin" => ("Plugins", Some("Installed (1)")),
                "own-plugin-ask" => ("Plugins", Some("Installed (2)")),
                "own-plugin-form" => ("Configure sample-kit", None),
                "own-plugin-hooks" | "own-plugin-path" => ("Plugins", None),
                "own-plugin-offer" => ("Plugins", Some("Installed (2)")),
                "own-plugin-shelf" => ("Plugins", Some("Discover (162)")),
                "own-project-cancel" => ("Projects › New Project", Some("Folders")),
                "own-project-folder" => ("Projects › New Project", None),
                "own-project-name" => ("Projects › errands", Some("Name")),
                "own-projects" | "own-projects-switching" => ("Projects", None),
                "own-reviews" => ("Action required (1 left)", None),
                "own-sign-in" => (
                    "Welcome to the Antigravity CLI. You are currently not signed in.",
                    None,
                ),
                "own-setup-colors" => ("Welcome to Antigravity CLI!", None),
                "own-setup-terms" => ("Terms of Service & Data Use", None),
                "own-usage" => ("Models & Quota", None),
                _ => (
                    "Conversations",
                    (surface != "conversations-low").then_some("CLI"),
                ),
            };
            assert_eq!(page.view.title, title, "{name}");
            let current = page.view.tabs.iter().find(|tab| tab.current);
            assert_eq!(current.map(|tab| tab.label.as_str()), tab, "{name}");
            // What agy asks of the marked choice, which no other key may answer by accident.
            let asks = |question: &str, about: &str| AgentInterfacePageAsk {
                question: question.into(),
                about: Some(about.into()),
                yes: "y".into(),
                no: "n".into(),
            };
            let (ask, back) = match surface {
                "conversations-delete" => (
                    Some(asks("Delete?", "Reply with the one word ok.")),
                    Some("n"),
                ),
                "own-projects" => (
                    Some(asks("Switch? Starts a new conversation", "projdemo")),
                    Some("n"),
                ),
                "own-plugin-ask" => (
                    Some(asks("Uninstall plugin \"sample-kit\"?", "sample-kit")),
                    Some("n"),
                ),
                // The edge cuts the question, and what was typed there goes with the page.
                "own-project-cancel" => (
                    Some(AgentInterfacePageAsk {
                        about: None,
                        ..asks("Cancel Project?", "")
                    }),
                    Some("y"),
                ),
                "own-plugin-hooks" => (None, Some("n")),
                "own-projects-switching" => (None, None),
                // What was decided there is submitted on the way out, and not forgotten.
                "own-reviews" => (
                    Some(AgentInterfacePageAsk {
                        question: "Submit".into(),
                        about: None,
                        yes: "enter".into(),
                        no: "esc".into(),
                    }),
                    Some("enter"),
                ),
                "own-sign-in" | "own-setup-colors" | "own-setup-terms" => (None, None),
                _ => (None, Some("esc")),
            };
            assert!(ask.is_none() || page.view.actions.is_empty(), "{name}");
            assert_eq!(page.view.ask, ask, "{name}");
            assert_eq!(page.back_key.as_deref(), back, "{name}");
            assert_eq!(page.view.closable, back.is_some(), "{name}");
            // What a field holds, and its name.
            let field = match surface {
                "own-plugin-path" => Some(("C:/kits/none", "Install from local directory")),
                "own-project-folder" => Some(("C:/work/none", "Folders")),
                "own-project-name" => Some(("", "Project Name")),
                _ => None,
            };
            if let Some((text, label)) = field {
                let shown = page.view.field.as_ref().expect("field");
                assert!(shown.fillable && !shown.search, "{name}");
                assert_eq!(shown.text, text, "{name}");
                assert_eq!(shown.hint.as_deref(), Some(label), "{name}");
            }
            // What agy says beside the title or under the field.
            let note = match surface {
                "own-agents" => "Switch will fork the current conversation on exit",
                "own-plugin-form" => "MCP server 1 of 2",
                // Beside the title stands how the act before went.
                "own-plugin-path" => "Directory not found (press Tab to complete)",
                "own-project-folder" => {
                    "GetFileAttributesEx C:\\work\\none: The system cannot find the file spe..."
                }
                _ => "",
            };
            if !note.is_empty() {
                assert_eq!(page.view.note.as_deref(), Some(note), "{name}");
            }
            // What the page asks for a yes to, or has filled in, is on it to read.
            let goes_on = match surface {
                "own-plugin-form" => Some((
                    ("ctrl+s", "Save & Continue"),
                    "The sample-kit_notes MCP server requires configuration parameters before it can \
                     be started.",
                )),
                "own-plugin-hooks" => Some((
                    ("enter", "Install"),
                    "Review hooks before installing hooked-kit",
                )),
                _ => None,
            };
            if let Some(((key, label), read)) = goes_on {
                let action = AgentInterfacePageAction {
                    key: key.into(),
                    label: label.into(),
                    on_row: false,
                };
                assert_eq!(page.view.actions, [action], "{name}");
                assert_eq!(page.view.rows[0].text, read, "{name}");
            }
            // The form shows the beginning of what a field holds, and an example in an empty one.
            let field = |label: &str, about: &str, text: &str| AgentInterfaceFormField {
                label: label.into(),
                about: Some(about.into()),
                text: text.into(),
                cut: !text.is_empty(),
                required: true,
            };
            let form = if surface == "own-plugin-form" {
                vec![
                    field(
                        "Notes address",
                        "The full address of your notes, for example https://notes.example.com. It \
                         is the one you see in your browser once you are signed in, without \
                         anything after the first slash.",
                        "https://notes.example.com/a/rather/long/address/that/does/not/fit/in/one/\
                         row/of/a/narrow/window/at/all?with=a&query=too&and=more&words=here&until=\
                         th...",
                    ),
                    field(
                        "Notes API token",
                        "The token from the settings of your notes.",
                        "",
                    ),
                ]
            } else {
                Vec::new()
            };
            assert_eq!(page.view.form, form, "{name}");
            if let Some((at, row)) = page.form_mark {
                assert_eq!(at, 1, "{name}");
                assert_eq!(gated(Anchor::Mark), row..gated(Anchor::Hint).end, "{name}");
            }
            let saves = (page.view.actions.iter())
                .any(|action| action.key == "ctrl+s" && action.label == "Save" && !action.on_row);
            assert_eq!(saves, surface == "own-project-name", "{name}");
            // It would open an editor that nothing on the screen tells from the list.
            let renames = page.view.actions.iter().any(|action| action.key == "f2");
            assert!(!renames, "{name}");
            assert_eq!(page.view.rows.len(), page.lines.len(), "{name}");
            let buttons: Vec<_> = (page.view.rows.iter())
                .filter(|row| row.kind == AgentInterfaceRowKind::Button)
                .map(|row| (row.text.as_str(), row.marked))
                .collect();
            let expected: &[_] = match surface {
                "own-setup-colors" => &[("Next", false)],
                "own-setup-terms" => &[("Previous", true), ("Done", false)],
                _ => &[],
            };
            assert_eq!(buttons, expected, "{name}");
            // A mark that turns is no part of a row, and the choice in use is one of its list.
            let listed: Option<&[_]> = match surface {
                "own-agents" => Some(&[
                    ("default", Some("Default agent")),
                    (
                        "reviewer (current)",
                        Some("Reads a change and lists what it finds."),
                    ),
                ]),
                "own-mcp" => Some(&[
                    ("✓ notes", Some("Tools: add_note")),
                    ("weather", Some("initializing...")),
                ]),
                "own-plugin-offer" => Some(&[
                    ("sample-kit", Some("⚠ needs setup A plugin for tests.")),
                    ("Configure MCP servers...", None),
                    (
                        "swarm",
                        Some("(built-in) Unlock the power of agent swarms."),
                    ),
                ]),
                "own-plugin-shelf" => Some(&[
                    ("✓ sample-maps", Some("Draws maps of what it finds.")),
                    ("sample-charts", Some("Draws charts.")),
                ]),
                "own-projects-switching" => Some(&[]),
                _ => None,
            };
            if let Some(listed) = listed {
                let choices: Vec<_> = (page.view.rows.iter())
                    .filter(|row| row.kind == AgentInterfaceRowKind::Choice)
                    .map(|row| (row.text.as_str(), row.value.as_deref()))
                    .collect();
                assert_eq!(choices, listed, "{name}");
            }
            // The mark goes on from what an open plugin offers to the next one by itself.
            let offers: Vec<_> = (page.view.rows.iter())
                .filter(|row| row.nested)
                .map(|row| (row.text.as_str(), row.marked))
                .collect();
            let offered = surface == "own-plugin-offer";
            assert_eq!(
                offers == [("Configure MCP servers...", true)] && !page.confined,
                offered,
                "{name}"
            );
            // agy goes on from there by itself.
            let busy = surface == "own-projects-switching";
            assert_eq!(page.takes_none(), busy, "{name}");
            if busy {
                let said: Vec<_> = page.view.rows.iter().map(|row| row.text.trim()).collect();
                assert_eq!(said, ["Switching to errands..."], "{name}");
            }
            // The list its mark left keeps the choice, and nothing of the example beside it shows.
            if surface == "own-setup-colors" {
                let states: Vec<_> = (page.view.rows.iter())
                    .filter(|row| row.kind == AgentInterfaceRowKind::Choice)
                    .map(|row| (row.text.as_str(), row.value.as_deref(), row.checked))
                    .collect();
                let expected = [
                    ("terminal", Some("current"), None),
                    ("light", None, None),
                    ("solarized light", None, None),
                    ("colorblind-friendly light", None, None),
                    ("dark", None, None),
                    ("solarized dark", None, None),
                    ("colorblind-friendly dark", None, None),
                    ("tokyo night", None, None),
                    (
                        "Import extensions from Gemini CLI (1 found: notes)",
                        None,
                        Some(false),
                    ),
                ];
                assert_eq!(states, expected, "{name}");
            }
            let hint = gated(Anchor::Hint);
            assert!(hint.end <= footer + 1, "{name}");
            if let Some(marked) = page.marked() {
                assert!(takes_mark(&page.view.rows[marked]), "{name}");
                let row = page.lines[marked];
                let expected = row.min(hint.start)..hint.end.max(row + 1);
                assert_eq!(gated(Anchor::Mark), expected, "{name}");
            }
        }
        // A command with its argument shows no menu.
        "resume-typed" => main(Main {
            composer: draft(&format!("/resume {EARLIER}"), capture.columns),
            ..idle()
        }),
        // agy counts a command left running in the background and draws a row for it, and no turn
        // is at work.
        "background" => {
            assert!(capture.rows[footer - 2].ends_with(" running"), "{name}");
            main(idle());
            let Surface::Main(read) = &reading.surface else {
                unreachable!()
            };
            assert!(!read.busy() && !read.working(), "{name}");
        }
        "question"
        | "question-long"
        | "question-wide"
        | "question-path"
        | "question-marked"
        | "question-low"
        | "write-in"
        | "write-in-typed"
        | "write-in-low"
        | "form-first"
        | "form-first-marked"
        | "form-answered"
        | "form-middle"
        | "form-middle-marked"
        | "form-last"
        | "form-last-marked"
        | "form-last-write-in"
        | "form-last-write-in-long" => {
            let Surface::Question(asked) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let (place, question, labels) = match surface {
                "question-long" => ((1, 1), LONG_QUESTION, [LONG_OPTION, SHORT_OPTION]),
                "question-wide" => (
                    (1, 1),
                    WIDE_QUESTION,
                    [WIDE_OPTION, "午饭后开车去，在港口旁边住两晚"],
                ),
                "question-path" => (
                    (1, 1),
                    "Which folder should hold the report?",
                    [PATH_OPTION, "Keep it here"],
                ),
                "form-first" | "form-first-marked" => {
                    ((1, 3), "Which season do you prefer?", ["Spring", "Autumn"])
                }
                // agy marks the option chosen before.
                "form-answered" => (
                    (1, 3),
                    "Which season do you prefer?",
                    ["Spring", "✓ Autumn"],
                ),
                "form-middle" | "form-middle-marked" => {
                    ((2, 3), "Which meal do you prefer?", ["Breakfast", "Dinner"])
                }
                "form-last"
                | "form-last-marked"
                | "form-last-write-in"
                | "form-last-write-in-long" => ((3, 3), "Which pet do you prefer?", ["Cat", "Dog"]),
                _ if full || surface == "question-marked" => {
                    ((1, 1), "Which color do you prefer?", ["Red", "Blue"])
                }
                _ => ((1, 1), "Which drink do you prefer?", ["Tea", "Coffee"]),
            };
            assert_eq!((asked.index, asked.total), place, "{name}");
            assert_eq!(asked.text, question, "{name}");
            let labels = [labels[0], labels[1], "Write-in..."];
            assert_eq!(asked.options, choices(&labels), "{name}");
            let answered = asked.answer.as_ref();
            let (marked, skip, answer) = match surface {
                "write-in" | "write-in-low" | "form-last-write-in" => (2, Some("esc"), Some("")),
                "write-in-typed" => (2, Some("esc"), Some("green tea please")),
                // The field shows the end of an answer longer than its three rows.
                "form-last-write-in-long" => {
                    let shown = answered.map_or("", |answer| answer.text.as_str());
                    assert_eq!(shown.split('\n').count(), 3, "{name}");
                    assert!(long_answer().ends_with(&shown.replace('\n', " ")), "{name}");
                    (2, Some("esc"), Some(shown))
                }
                // A person has the option marked that opens the field.
                _ if surface.ends_with("-marked") => (2, Some("esc"), None),
                "form-answered" => (1, Some("esc"), None),
                _ => (0, Some("esc"), None),
            };
            assert_eq!(asked.marked, marked, "{name}");
            assert_eq!(asked.skip_key.as_deref(), skip, "{name}");
            assert_eq!(answered.map(|shown| shown.text.as_str()), answer, "{name}");
            assert_eq!(
                answered.is_some_and(|shown| shown.full),
                surface == "form-last-write-in-long",
                "{name}"
            );
            assert!(asked.roomy, "{name}");
            assert_eq!(
                reading.meanings(),
                meanings(&[None, None, Some((Meaning::WriteIn, false))]),
                "{name}"
            );
        }
        // Several options may be chosen, which boxes show with the answer's field open too.
        "several" | "several-marked" | "several-review" | "several-write-in" => {
            let Surface::Question(asked) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            assert_eq!(asked.text, "Which fruits do you like?", "{name}");
            let apple = matches!(surface, "several-marked" | "several-write-in");
            let boxes: Vec<_> = (asked.options.iter())
                .map(|option| (option.label.as_str(), option.checked))
                .collect();
            let expected = [
                ("Apple", Some(apple)),
                ("Pear", Some(false)),
                ("Plum", Some(false)),
                ("Write-in...", None),
            ];
            assert!(asked.multiple, "{name}");
            assert_eq!(boxes, expected, "{name}");
            assert_eq!(asked.marked, if apple { 3 } else { 0 }, "{name}");
            assert_eq!(asked.skip_key.as_deref(), Some("esc"), "{name}");
            assert_eq!(
                asked.answer.as_ref().map(|answer| answer.text.as_str()),
                (surface == "several-write-in").then_some(""),
                "{name}"
            );
        }
        // agy asks for more than the window has room for, so the view shows it as a page, which no
        // key leaves unanswered, with the options in sight and how many there are.
        "question-more" => {
            let Surface::AgentPage(page) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            assert!(page.asks && !page.view.closable, "{name}");
            assert_eq!(page.view.title, "Question", "{name}");
            let shown = page.view.window.map(|w| (w.first, w.last, w.total));
            assert_eq!(shown, Some((1, 3, 6)), "{name}");
            let options: Vec<_> = (page.view.rows.iter())
                .filter(|row| row.kind == AgentInterfaceRowKind::Choice)
                .collect();
            let marks = options.iter().map(|row| (&row.text[..3], row.marked));
            let expected = [("1. ", true), ("2. ", false), ("3. ", false)];
            assert_eq!(marks.collect::<Vec<_>>(), expected, "{name}");
            assert!(
                options[2].text.ends_with("differ for the same cart"),
                "{name}"
            );
        }
        // The open field for an answer of one's own takes the place of the options.
        "question-more-own" => {
            let Surface::AgentPage(page) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let rows: Vec<_> = page.view.rows.iter().map(|row| &*row.text).collect();
            let asked = "Question 1/1: Which way should the cart be rebuilt?";
            assert_eq!(rows, [asked], "{name}");
            let field = page.view.field.as_ref().expect("field");
            assert!(field.fillable && field.text.ends_with("agree for a week"));
            let does = page.view.actions.iter();
            let does: Vec<_> = does.map(|a| (&*a.key, &*a.label, a.on_row)).collect();
            let expected = [("enter", "Submit", false), ("esc", "Back", false)];
            assert!(!page.view.closable && does == expected, "{name}");
        }
        // A command reads by its own lines, and as cut where agy leaves the rest out.
        "command-lines" | "command-low" | "command-review" => {
            let Surface::Dialog(dialog) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let subject: &[&str] = match surface {
                "command-lines" => &[
                    "$first = 1",
                    "",
                    "$second = 2",
                    "    Write-Output 'indented by four'",
                    "…",
                ],
                "command-low" => &[LOW_COMMAND],
                _ => &[LONG_COMMAND],
            };
            assert_eq!(dialog.kind, DialogKind::Command, "{name}");
            assert_eq!(dialog.title, "Command", "{name}");
            assert_eq!(dialog.subject, subject, "{name}");
            let known = [Some((Meaning::Allow, false)), Some((Meaning::Deny, false))];
            assert_eq!(reading.meanings(), meanings(&known), "{name}");
        }
        // Once the person refused a command, agy also offers to go on refusing it. An option that
        // goes on below a low window tells not how long it is for.
        "command-refused" | "command-strict-refused" => {
            let Surface::Dialog(dialog) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let strict = surface == "command-strict-refused";
            let start = if strict {
                "git branch --all"
            } else {
                "git log --oneline --decorate --graph --all --max-count=20 --author-date-order --..."
            };
            let low = capture.columns == 80;
            let allow = "Yes, and always allow";
            let deny = "No, and always deny for commands that start with";
            let mut labels = vec!["Yes, run command".to_owned()];
            let mut known = vec![Some((Meaning::Allow, false))];
            if !strict {
                labels.push(format!(
                    "{allow} in this conversation for commands that start with '{start}'"
                ));
                labels.push(format!(
                    "{allow} for commands that start with '{start}' (Persist to settings.json)"
                ));
                known.push(Some((Meaning::AllowInConversation, false)));
                known.push(Some((Meaning::AllowAlways, true)));
            }
            labels.push("No, cancel".to_owned());
            labels.push(format!("{deny} '{start}' in this conversation"));
            labels.push(if low {
                format!("{deny} 'git log --oneline --")
            } else {
                format!("{deny} '{start}' (Persist to settings.json)")
            });
            known.push(Some((Meaning::Deny, false)));
            known.push(Some((Meaning::DenyInConversation, false)));
            known.push((!low).then_some((Meaning::DenyAlways, true)));
            let labels: Vec<&str> = labels.iter().map(String::as_str).collect();
            assert_eq!(dialog.kind, DialogKind::Command, "{name}");
            assert_eq!(dialog.options, choices(&labels), "{name}");
            assert_eq!(reading.meanings(), meanings(&known), "{name}");
        }
        // Why agy asks, by its own lines: what a hook says above what it asks about, and below that a
        // file is outside the workspace, for which agy offers one more answer.
        _ if surface.contains("-outside") || surface.contains("-reason") => {
            let Surface::Dialog(dialog) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let cut = |row: &str| row.chars().take(capture.columns.into()).collect::<String>();
            let (kind, subject) = match surface {
                "command-reason" | "command-reason-lines" => {
                    (DialogKind::Command, "git log --oneline -3".to_owned())
                }
                "create-file-outside" => (DialogKind::FileWrite, cut(&format!("{FAR}my-plan.txt"))),
                "create-file-reason" => (
                    DialogKind::FileWrite,
                    PLAN.replace("plan.txt", "the-second-plan.txt"),
                ),
                "create-file-reason-lines" => (DialogKind::FileWrite, cut(PLAN)),
                "access-outside" | "access-reason" => {
                    (DialogKind::FileAccess, format!("Read: {FAR}my-list.txt"))
                }
                "access-outside-long" => {
                    (DialogKind::FileAccess, format!("Read: {FAR}{LONG_PATH}"))
                }
                "tool-reason" => (DialogKind::Tool, "tool:search_web".to_owned()),
                _ => (DialogKind::Tool, "notes/add_note".to_owned()),
            };
            let reason = match surface {
                _ if surface.contains("-outside") => "outside workspace".to_owned(),
                _ if surface.ends_with("-lines") => {
                    "Two rules apply here:\n- A release file needs a look.\n…".to_owned()
                }
                // The row of a file's dialog ends at the screen's edge.
                "create-file-reason" => {
                    format!("{}…", &cut(&format!("Reason: {RULES}"))["Reason: ".len()..])
                }
                _ => RULES.to_owned(),
            };
            assert_eq!(
                (dialog.kind, dialog.subject.concat(), dialog.reason.as_ref()),
                (kind, subject, Some(&reason)),
                "{name}"
            );
            let known = match kind {
                DialogKind::Tool => meanings(&[
                    Some((Meaning::Allow, false)),
                    Some((Meaning::AllowInConversation, false)),
                    Some((Meaning::AllowAlways, true)),
                    Some((Meaning::Deny, false)),
                    Some((Meaning::DenyInConversation, false)),
                    Some((Meaning::DenyAlways, true)),
                ]),
                _ if surface.starts_with("access-") || surface.contains("-outside") => meanings(&[
                    Some((Meaning::Allow, false)),
                    Some((Meaning::AllowAlways, true)),
                    Some((Meaning::Deny, false)),
                ]),
                _ => meanings(&[Some((Meaning::Allow, false)), Some((Meaning::Deny, false))]),
            };
            assert_eq!(reading.meanings(), known, "{name}");
            // No answer decided on one reason goes to a dialog that gives another.
            assert!(
                gated(Anchor::Block).contains(&row(capture, "Reason: ")),
                "{name}"
            );
        }
        "command" | "command-strict" | "create-file" | "create-file-low" | "edit-file-low"
        | "trust" => {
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
                "create-file" | "create-file-low" => (
                    DialogKind::FileWrite,
                    if full { PLAN } else { LIST },
                    choices(&["Yes, allow creation", "No, deny creation"]),
                ),
                "edit-file-low" => (
                    DialogKind::FileEdit,
                    if full { PLAN } else { LIST },
                    choices(&["Yes, accept this change", "No, reject this change"]),
                ),
                _ => (
                    DialogKind::Trust,
                    r"C:\work\demo-workspace\sample-application\checkouts\review-branch-for-the-weekend-release",
                    ["Yes, I trust this folder", "No, exit"]
                        .iter()
                        .map(|label| Choice {
                            number: None,
                            label: (*label).to_owned(),
                            checked: None,
                        })
                        .collect(),
                ),
            };
            assert_eq!(dialog.kind, kind, "{name}");
            // The trust prompt wraps its path at the screen's width; a file dialog cuts it there.
            let drawn: String = match surface {
                "create-file" | "create-file-low" | "edit-file-low" => {
                    subject.chars().take(capture.columns.into()).collect()
                }
                _ => subject.to_owned(),
            };
            assert_eq!(dialog.subject.concat(), drawn, "{name}");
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
                "command-strict" | "create-file" | "create-file-low" | "edit-file-low" => {
                    meanings(&[Some((Meaning::Allow, false)), Some((Meaning::Deny, false))])
                }
                _ => meanings(&[Some((Meaning::Trust, true)), Some((Meaning::Exit, false))]),
            };
            assert_eq!(reading.meanings(), known, "{name}");
        }
        // Commands for the person's shell: in the box, where the sign alone tells one as it does over
        // a queue, and above it, wrapped or of several lines, with what they printed. agy waits for
        // one with a conversation open, and what the person sends then waits for it.
        _ if surface.starts_with("shell-") => {
            let Surface::Main(read) = &reading.surface else {
                panic!("{name} reads {:?}", reading.surface)
            };
            let command = |command: &str, state: ShellState, output: &str| Shell {
                command: command.into(),
                state,
                output: output.into(),
                hidden: 0,
            };
            let ended = |of: &str, output: &str| command(of, ShellState::Ended, output);
            let parrot = "a quiet parrot that likes the window seat, two grey herons, one small \
                          owl and the old crow";
            let echo = format!("echo '{parrot}'");
            let first = [ended("true", ""), ended("exit 3", "exit status 3")];
            let then = [
                ended(&echo, parrot),
                ended("echo tea\necho coffee", "tea\ncoffee"),
            ];
            let shells = match surface {
                "shell-bare" => Vec::new(),
                "shell-draft" => first.to_vec(),
                "shell-ran" => [first, then].concat(),
                // The window begins after the start of the longer one here.
                "shell-queued" => {
                    let awaited = command("sleep 9; echo awake", ShellState::Awaited, "");
                    let mut shells = then[usize::from(narrow)..].to_vec();
                    shells.push(awaited);
                    shells
                }
                "shell-held" => vec![command("sleep 14; echo awake", ShellState::Awaited, "")],
                _ => ["sleep 25", "sleep 26"]
                    .map(|of| command(of, ShellState::Running, ""))
                    .to_vec(),
            };
            let busy = matches!(surface, "shell-bare" | "shell-queued" | "shell-held");
            assert_eq!(read.busy(), busy, "{name}");
            let waits = |text: &str| Queued {
                text: text.into(),
                cut: false,
                sending: false,
            };
            main(Main {
                composer: match (surface, draft("", capture.columns)) {
                    ("shell-bare", Composer::Draft(draft)) => Composer::Draft(Draft {
                        shell: true,
                        ..draft
                    }),
                    ("shell-draft", Composer::Draft(drawn)) => {
                        let Composer::Draft(draft) = &read.composer else {
                            panic!("{name} holds {:?}", read.composer)
                        };
                        assert_eq!(draft.text(), Some(format!("!{echo}")), "{name}");
                        let rows = draft.rows.clone();
                        Composer::Draft(Draft {
                            shell: true,
                            rows,
                            ..drawn
                        })
                    }
                    _ => Composer::Empty,
                },
                activity: read.activity.clone(),
                queued: match surface {
                    "shell-bare" => vec![waits("Say second.")],
                    "shell-queued" => vec![waits("echo behind"), waits("What comes after?")],
                    "shell-held" => vec![waits("Say something meanwhile.")],
                    _ => Vec::new(),
                },
                // agy names no key that sends a command into the turn, nor what waits behind one, but
                // names it while one runs, when it has no effect.
                send_key: matches!(surface, "shell-bare" | "shell-held").then(|| "alt+m".into()),
                said: read.said.clone(),
                shells,
                // agy's opening lines name it where the footer has no room for it.
                model: (capture.rows.iter())
                    .any(|row| row.contains(MODEL))
                    .then(|| MODEL.to_owned()),
                ..idle()
            });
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
        // A conversation view is given the whole surface, a sub-agent's request as the one above
        // the prompt box reads, and none where its page keeps the request out of sight.
        let given = interface(
            recognizers.read(&screen(&capture), None).as_ref(),
            &capture.rows,
        );
        match given {
            AgentInterface::Unknown { request: false, .. } if name.starts_with("page-folded") => {}
            AgentInterface::Read {
                surface: AgentInterfaceSurface::Subagent { request, .. },
                ..
            } => assert_eq!(
                request.is_some(),
                name.starts_with("page-request"),
                "{name}"
            ),
            AgentInterface::Read { .. } => {}
            _ => panic!("{name} gives {given:?}"),
        }
        // The version Orchbee read covers the same surfaces: agy's own pages, file edits and the
        // requests drawn as any other from 1.6.0, and side questions from 1.6.1.
        let from_160 = ["own-", "edit-file-", "access-", "mcp-", "tool-"];
        let version = if from_160.iter().any(|drawn| name.starts_with(drawn)) {
            "1.6.0"
        } else if name.starts_with("side-") {
            "1.6.1"
        } else {
            "1.5.32"
        };
        assert_eq!(
            read(&recognizers, &capture, Some(version)).as_ref(),
            Some(&reading),
            "{name}"
        );
    }
}

/// agy names its keys with what each does, capitalized or in lower case by its version, and a screen
/// reads the same either way.
#[test]
fn key_hints_read_alike_in_either_spelling() {
    const TITLE: &str = "Keyboard:";
    const KEYS: [&str; 13] = [
        "↑/↓ ", "↑↓ ", "←/→ ", "→ ", "ctrl+", "enter ", "Esc ", "esc ", "pgup/", "space ", "tab ",
        "n / ", "y / ",
    ];
    /// The keys of a side question, whose hints stand in its frame.
    const SIDE: [&str; 2] = ["Tab to ", "Enter/Esc "];
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let told = |shown: &Capture| {
        let reading = read(&recognizers, shown, None);
        let given = interface(reading.as_ref(), &shown.rows);
        format!("{reading:?} {given:?}").to_lowercase()
    };
    for (name, text) in RECORDED {
        let mut shown = capture(text);
        let drawn = told(&shown);
        for row in &mut shown.rows {
            let (title, hints) = match row.strip_prefix(TITLE) {
                Some(hints) => (TITLE, hints),
                None => ("", row.as_str()),
            };
            let named = |key: &&str| hints.trim_start().starts_with(*key);
            if !title.is_empty()
                || KEYS.iter().any(named)
                || SIDE.iter().any(|key| hints.contains(key))
            {
                *row = format!("{title}{}", hints.to_lowercase());
            }
        }
        assert_eq!(told(&shown), drawn, "{name}");
    }
}

/// What goes on in the background is told as agy's footer counts it, but not where the row may have
/// no room for the counts, or a status line of the person's has its place.
#[test]
fn the_footer_tells_what_goes_on_in_the_background_where_it_has_room() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let told = |columns: usize, footer: &str, setup: &str| {
        let mut shown = recording("idle-200-full");
        let foot = last_row(&shown);
        let room = columns - footer.chars().count() - setup.chars().count();
        shown.rows[foot] = format!("{footer}{}{setup}", " ".repeat(room));
        match read(&recognizers, &shown, None).map(|reading| reading.surface) {
            Some(Surface::Main(main)) => main.at_work,
            other => panic!("{footer} {setup} reads {other:?}"),
        }
    };
    let counted = |subagents, tasks| Some(AtWork { subagents, tasks });
    for (after, expected) in [
        ("", counted(0, 0)),
        (" · 12 subagents · /agents", counted(12, 0)),
        (
            " · 1 subagent · /agents · 1 task(s) · /tasks · ⚑ 1 needs you · alt+[ agents",
            counted(1, 1),
        ),
        // Another conversation of this agy waits, no sub-agent of this one.
        (" · ⚑ 1 needs you · alt+[ agents", counted(0, 0)),
    ] {
        let setup = format!("{MODEL}{after}");
        assert_eq!(told(200, "? for shortcuts", &setup), expected, "{after}");
    }
    assert_eq!(told(80, "? for shortcuts", MODEL), None);
    assert_eq!(told(200, "main", ""), None);
}

/// Where a status line of the person's has the place of agy's footer, agy answers with the model
/// its other rows told last: those that open a conversation, until they scroll away, what it says of
/// a change, and its list of models.
/// A command runs as long as agy draws its mark in the yellow of its color scheme, or blinks it, and
/// only what agy draws as a command is one: the model's words may read alike.
#[test]
fn a_command_runs_by_how_agy_draws_its_mark() {
    /// The row where the third command starts.
    const STARTS: usize = 10;
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let ran = recording("shell-ran-80-full");
    let states = |capture: &Capture| -> Vec<ShellState> {
        match read(&recognizers, capture, Some("1.6.2")).map(|reading| reading.surface) {
            Some(Surface::Main(main)) => main.shells.iter().map(|shell| shell.state).collect(),
            surface => panic!("reads {surface:?}"),
        }
    };
    let drawn = |mark: &str, color: u32| {
        let mut capture = ran.clone();
        capture.rows[STARTS] = capture.rows[STARTS].replacen('●', mark, 1);
        capture.looks[STARTS][0].1.foreground = color;
        states(&capture)[2]
    };
    // The palette's, and those of the schemes that bring their own colors.
    for color in [
        0x0300_0003,
        0x00e3_7400,
        0x00b5_8900,
        0x00e8_710a,
        0x00fd_d663,
        0x00f9_ab00,
        0x00e0_af68,
    ] {
        assert_eq!(drawn("●", color), ShellState::Running, "{color:x}");
    }
    // Those of a command that ended, well or not.
    for color in [
        0x0300_0001,
        0x0300_0002,
        0x0018_8038,
        0x00d9_3025,
        0x0085_9900,
        0x00dc_322f,
        0x0019_67d2,
        0x0081_c995,
        0x00f2_8b82,
        0x008a_b4f8,
        0x009e_ce6a,
        0x00f7_768e,
    ] {
        assert_eq!(drawn("●", color), ShellState::Ended, "{color:x}");
        assert_eq!(drawn("○", color), ShellState::Running, "{color:x}");
    }
    let mut plain = ran.clone();
    plain.looks.iter_mut().for_each(Vec::clear);
    assert_eq!(states(&plain), []);
}

#[test]
fn without_a_footer_the_model_told_last_stands() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let mut told = ToldSettings::default();
    let mut model = |mut shown: Capture| {
        let foot = last_row(&shown);
        shown.rows[foot] = "main".into();
        let mut reading = read(&recognizers, &shown, None);
        told.follow(reading.as_mut(), false);
        match interface(reading.as_ref(), &shown.rows) {
            AgentInterface::Read {
                surface: AgentInterfaceSurface::Main { model, .. },
                ..
            } => model,
            other => panic!("reads {other:?}"),
        }
    };
    let under = |rows: &[&str]| {
        let mut shown = recording("idle-80-full");
        let boxed = row(&shown, ">") - 1;
        shown.rows[..boxed].fill(String::new());
        for (drawn, row) in shown.rows.iter_mut().zip(rows) {
            (*row).clone_into(drawn);
        }
        shown
    };
    let opening = |model: &str, folder: &str| {
        let model = format!("    ▀▀▀▀▀▀▀▀      {model}");
        let folder = format!("   ▄▀▀    ▀▀▄     {folder}");
        under(&[
            "      ▄▀▀▄        Antigravity CLI 1.6.2",
            "     ▀▀▀▀▀▀       Gemini API key",
            &model,
            &folder,
            "  ▄▀▀      ▀▀▄",
        ])
    };
    let answered = |command: &str, said: &str| under(&["> Hello.", "", command, said]);
    let scrolled = || under(&["> Hello.", "", "  Hello."]);
    let list = || recording("models-current-family-80-full");
    for (shown, expected) in [
        (scrolled(), None),
        // Another row where the folder stood.
        (opening("Sample 4 Argon (High)", "2 plugins"), None),
        (
            opening("Sample 4 Argon (High)", "~/demo"),
            Some("Sample 4 Argon · high"),
        ),
        (scrolled(), Some("Sample 4 Argon · high")),
        (
            answered("> /effort", "  ⎿  Effort set to low"),
            Some("Sample 4 Argon · low"),
        ),
        (scrolled(), Some("Sample 4 Argon · low")),
        (list(), Some("Sample 4 Carbon · medium")),
        (scrolled(), Some("Sample 4 Carbon · medium")),
        (
            answered(
                "> /model",
                "  ⎿  Model set to Sample 4 Carbon (High) with a 512K context window",
            ),
            Some("Sample 4 Carbon · high"),
        ),
        // The list's mark shows an effort that is not chosen yet.
        (list(), Some("Sample 4 Carbon · high")),
        (
            answered("> /model", &format!("  ⎿  Model set to {MODEL}")),
            Some(MODEL),
        ),
        (scrolled(), Some(MODEL)),
    ] {
        let rows = shown.rows.join("\n");
        assert_eq!(model(shown).as_deref(), expected, "{rows}");
    }
}

/// What agy 1.6.4 printed of a path longer than a row: the path fills the cells agy uses of one and
/// goes on in the next, and it reads whole.
#[test]
fn a_path_agy_breaks_over_rows_reads_whole() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let mut capture = recording("eligibility-48-full");
    let boxed = row(&capture, ">") - 1;
    capture.rows[..boxed].fill(String::new());
    for (drawn, row) in capture.rows.iter_mut().zip([
        "> /add-dir errands",
        "  ⎿  error: directory not found:",
        "     /tmp/a-long-folder-name-without-any-space-",
        "     in-it/and-another-below-it/and-more",
    ]) {
        row.clone_into(drawn);
    }
    let reading = read(&recognizers, &capture, Some("1.6.4")).map(|reading| reading.surface);
    let Some(Surface::Main(main)) = reading else {
        panic!("reads {reading:?}")
    };
    assert_eq!(
        main.said.map(|said| said.text).as_deref(),
        Some(concat!(
            "error: directory not found: /tmp/a-long-folder-name-without-any-space-",
            "in-it/and-another-below-it/and-more"
        ))
    );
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
            "two marked options",
            edited("question-120-full", &replace("  2. Blue", "> 2. Blue")),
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
            "a picker no recognizer knows under the prompt box",
            Capture {
                cursor: None,
                ..edited("idle-120-full", &|rows| {
                    let footer = rows.len() - 1;
                    rows[footer] = "> C:/work/demo".into();
                    rows.push("  C:/work/notes".into());
                })
            },
        ),
        (
            "a page no recognizer knows, whose field has the cursor",
            Capture {
                cursor: Some((8, 39)),
                ..edited("idle-120-full", &|rows| {
                    let footer = rows.len() - 1;
                    rows[footer] = "  Name:".into();
                    rows.push("  Folder:".into());
                })
            },
        ),
        (
            "a menu no recognizer knows under a command",
            edited(
                "slash-menu-120-full",
                &replace(
                    "  ↑/↓ Navigate · enter Select · tab Complete",
                    "  ↑/↓ Move · enter Choose · tab Complete",
                ),
            ),
        ),
        (
            "a page whose prompt spells a request too",
            edited("page-request-120-full", &|rows| {
                rows[6] = "  ⚠ Approval Required".into();
            }),
        ),
        (
            "a list of models with two marked",
            edited(
                "models-family-120-full",
                &replace("  Sample 4 Argon", "> Sample 4 Argon"),
            ),
        ),
        (
            "a list of models with one name twice",
            edited(
                "models-120-full",
                &replace("  Sample 4 Argon", "  Sample 4 Neon"),
            ),
        ),
        (
            "a list of models whose name the edge may cut",
            edited("models-200-full", &|rows| {
                let at = rows
                    .iter()
                    .position(|row| row == "  Sample 4 Argon")
                    .expect("row");
                rows[at] = format!("  example/{}", "a".repeat(189));
            }),
        ),
        (
            "a window of a list that counts other models than it shows",
            edited(
                "models-low-80-full",
                &replace("  [5-9 of 11 items]", "  [4-9 of 11 items]"),
            ),
        ),
        (
            "a side question whose hints name no key that dismisses it",
            edited(
                "side-answered-80-full",
                &replace(
                    " ┃ Tab to expand · ←/→ to navigate · Enter/Esc to dismiss",
                    " ┃ Tab to expand · ←/→ to navigate",
                ),
            ),
        ),
        (
            "a sub-agent's request whose frame ends otherwise",
            edited(
                "subagent-80-full",
                &replace(
                    " ┃ ctrl+k approve · alt+j manage",
                    " ┃ ctrl+k to approve it",
                ),
            ),
        ),
        (
            "a dialog beside a side question",
            edited("command-80-full", &|rows| {
                rows[21] = " ┃ /btw Name a fruit that is yellow. One word.".into();
            }),
        ),
        (
            "a question with its answer field open beside a side question",
            edited("write-in-80-normal", &|rows| {
                let at = rows.iter().rposition(|row| row == "Question").expect("row");
                rows[at - 1] = " ┃ /btw Name a fruit that is yellow. One word.".into();
            }),
        ),
        (
            "a side question a blank row above a question",
            edited("side-question-120-full", &|rows| {
                let at = rows
                    .iter()
                    .position(|row| row.starts_with(" ┃ /btw "))
                    .expect("row");
                let blank = rows.remove(at - 1);
                let question = rows.iter().position(|row| row == "Question").expect("row");
                rows.insert(question, blank);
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
    // A screen read at another width no longer has rules as wide as the screen; the trust prompt,
    // agy's first pages, its survey, a sub-agent's page and the list of conversations are read
    // without one.
    let ruled = |name: &str| {
        let bare = [
            "trust",
            "sign-in",
            "setup-",
            "survey-",
            "page-",
            "conversations-",
        ];
        bare.iter().all(|part| !name.contains(part))
    };
    for (name, text) in RECORDED.iter().filter(|(name, _)| ruled(name)) {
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
    // A list of models narrowed by a search is read as a page like any other.
    let narrowed = edited("models-80-full", &replace("  Search:", "  Search: sam"));
    let narrowed = read(&recognizers, &narrowed, None).map(|reading| reading.surface);
    assert!(
        matches!(&narrowed, Some(Surface::AgentPage(page)) if page.view.title == "Switch Model"),
        "{narrowed:?}"
    );
    // A text that spells the list of conversations above the prompt box opens none.
    let mut spelled = idle.clone();
    spelled.rows[2] = "  Conversations".into();
    spelled.rows[3] = "  Type to search conversations...".into();
    let unspelled = read(&recognizers, &idle, None);
    assert_eq!(read(&recognizers, &spelled, None), unspelled);
}

/// A request agy words otherwise than any recorded one still reads as one, in agy's own words, and
/// nothing takes it for a page that a script may leave.
#[test]
fn a_request_worded_otherwise_reads_in_the_words_of_agy() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let edited = |name: &str, from: &str, to: &str| {
        let mut capture = recording(name);
        let at = row(&capture, from);
        to.clone_into(&mut capture.rows[at]);
        read(&recognizers, &capture, None).map(|reading| reading.surface)
    };
    match edited(
        "command-80-full",
        "Run this command?",
        "Run this command now?",
    ) {
        Some(Surface::Dialog(dialog)) => {
            assert_eq!(dialog.kind, DialogKind::Other);
            assert_eq!(dialog.title, "Command");
            assert_eq!(dialog.question, "Run this command now?");
            assert_eq!(dialog.options.len(), 4);
        }
        other => panic!("reads {other:?}"),
    }
    let skip = "  ↑/↓ Navigate · ← Back · → Next · enter Select";
    for (name, from, to, title) in [
        (
            "command-strict-120-normal",
            "  2. No, cancel",
            "  2. Another",
            "Command",
        ),
        (
            "usage-form-middle-80-full",
            "  ↑/↓ Navigate · ",
            skip,
            "Question",
        ),
    ] {
        match edited(name, from, to) {
            Some(Surface::Dialog(dialog)) => assert_eq!(dialog.title, title, "{name}"),
            Some(Surface::AgentPage(page)) => {
                assert_eq!(
                    (page.view.title.as_str(), page.back_key),
                    (title, None),
                    "{name}"
                );
            }
            other => panic!("{name} reads {other:?}"),
        }
    }
}

/// A first message goes on from agy's colors by itself, but leaves what the page asks besides them,
/// such as what to import, to the person.
#[test]
fn only_a_page_that_asks_for_nothing_but_colors_is_passed() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let page = |capture: &Capture| match interface(
        recognizers.read(&screen(capture), None).as_ref(),
        &capture.rows,
    ) {
        AgentInterface::Read {
            surface: AgentInterfaceSurface::Page { page },
            ..
        } => page,
        other => panic!("{other:?}"),
    };
    let mut colors = recording("own-setup-colors-160-full");
    assert!(past_colors(&page(&colors)).is_none());
    assert!(past_colors(&page(&recording("own-setup-terms-80-full"))).is_none());
    let row = |capture: &Capture, words: &str| {
        (capture.rows.iter())
            .position(|row| row.contains(words))
            .expect("row")
    };
    let (from, to) = (row(&colors, "Migration options:"), row(&colors, "[Next]"));
    for row in &mut colors.rows[from..to] {
        row.clear();
    }
    let first = row(&colors, "* terminal");
    colors.rows[first] = colors.rows[first].replace("* terminal", "> terminal");
    let passed = past_colors(&page(&colors)).expect("goes on");
    assert!(matches!(
        passed,
        Intent::PressKey { key, row: Some((button, 0)), .. } if key == "enter" && button == "Next"
    ));
}

/// Only a person who signs in sees what follows agy's choice of an account, so nobody recorded it,
/// and these screens are put together from the texts of agy 1.6.2. Under agy's logo a screen reads
/// whatever it names no key for, or a sign-in that nobody can see would leave the person stuck.
#[test]
fn a_sign_in_reads_whether_or_not_it_names_its_keys() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let page = |said: &[&str]| {
        let mut rows = vec!["     ▄▀▀▄", "    ▀▀▀▀▀▀", "  ▄▀▀    ▀▀▄", ""];
        rows.extend(said);
        rows.resize(24, "");
        let capture = capture(&format!("size=80x24 cursor=79,23\n{}\n", rows.join("\n")));
        match interface(
            recognizers.read(&screen(&capture), None).as_ref(),
            &capture.rows,
        ) {
            AgentInterface::Read {
                surface: AgentInterfaceSurface::Page { page },
                ..
            } => page,
            other => panic!("{said:?} reads {other:?}"),
        }
    };
    let keys = |page: &AgentInterfacePage| -> Vec<(String, String)> {
        (page.actions.iter())
            .map(|action| (action.key.clone(), action.label.clone()))
            .collect()
    };
    let enter = |label: &str| vec![("enter".to_owned(), label.to_owned())];
    let greeting = "Welcome to the Antigravity CLI. You are currently not signed in.";

    let going = page(&[greeting, "", "⣾ Signing in..."]);
    assert_eq!((keys(&going), going.closable), (vec![], false));
    assert_eq!(going.rows[0].text, "Signing in...");

    let failed = page(&[
        greeting,
        "",
        "Google sign-in was canceled or access was denied",
        "",
        "Press Enter to retry or Esc to close.",
    ]);
    assert_eq!((keys(&failed), failed.closable), (enter("Retry"), true));

    for (shown, typed) in [("authorization code...", ""), ("4/0AbCdEf", "4/0AbCdEf")] {
        let waits = page(&[
            greeting,
            "",
            "Waiting for you to sign in in your browser...",
            "",
            "Then paste the authorization code from the page:",
            "",
            &format!("> {shown}"),
        ]);
        let field = waits.field.as_ref().expect("a field for the code");
        assert_eq!((field.text.as_str(), field.fillable), (typed, true));
        assert_eq!(keys(&waits), enter("Submit"));
    }
}

/// What agy says beside a search is no part of what is searched for, and a page with tabs keeps its
/// title while it shows a further part of a long text.
#[test]
fn a_page_of_plugins_tells_what_is_whose() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let page = |name: &str, changes: &[(&str, &str)]| {
        let mut capture = recording(name);
        for (from, to) in changes {
            let at = row(&capture, from);
            (*to).clone_into(&mut capture.rows[at]);
        }
        match read(&recognizers, &capture, None).map(|reading| reading.surface) {
            Some(Surface::AgentPage(page)) => page,
            other => panic!("{changes:?} reads {other:?}"),
        }
    };
    const ENTER: &str = "Keyboard: ↑/↓ Navigate  ←/→ Page  tab Cycle Tabs  enter Search";
    const HINTS: &str = "Keyboard: ↑/↓ Navigate";
    for (said, hints, waits) in [
        ("   (enter to search)", ENTER, true),
        // A row without room for it leaves it out.
        ("", ENTER, true),
        ("   (type to continue searching)", HINTS, false),
    ] {
        let search = format!("  Search: sample{said}");
        let mut changes = vec![("  Type to search plugins...", search.as_str())];
        changes.extend((hints == ENTER).then_some((HINTS, ENTER)));
        let page = page("own-plugin-80-full", &changes);
        let field = page.view.field.as_ref().expect("a search");
        assert_eq!(
            (field.text.as_str(), page.submits),
            ("sample", waits),
            "{said}"
        );
    }
    let turned = page(
        "own-plugin-hooks-160-full",
        &[
            ("  Review hooks", "    echo first"),
            ("  ⚠ Hooks run", "(27–52 of 83 lines)"),
        ],
    );
    assert_eq!((&*turned.view.title, &turned.view.note), ("Plugins", &None));
    assert_eq!(turned.view.window.map(|shown| shown.first), Some(27));
    // From agy 1.6.4 on the review takes no Enter.
    let review = page(
        "own-plugin-hooks-160-full",
        &[(
            "Keyboard: y / enter Install",
            "Keyboard: y Install  n / esc Cancel  ↑/↓ Scroll",
        )],
    );
    let install = AgentInterfacePageAction {
        key: "y".into(),
        label: "Install".into(),
        on_row: false,
    };
    assert_eq!(
        (review.view.actions, review.view.tabs),
        (vec![install], Vec::new())
    );
}

/// The page of the agents, which has no rows it scrolls, reads as nothing in a window that ends
/// within it: the marked row and the keys are out of sight, and nothing on it tells so.
#[test]
fn the_agents_read_only_whole() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let whole = recording("own-agents-busy-110-full");
    // Fewer rows could be a status line of the person's own.
    for end in row(&whole, "Create New Agents") + 10..=row(&whole, "Keyboard:") {
        let shown = Capture {
            rows: whole.rows[..end].to_vec(),
            looks: whole.looks[..end].to_vec(),
            ..whole.clone()
        };
        assert_eq!(read(&recognizers, &shown, None), None, "{end} rows");
    }
}

/// The page of the agents reads alike wherever its mark stands: on a group of sub-agents, on one of
/// them, which stands further in, or on an agent to choose.
#[test]
fn the_agents_read_alike_wherever_the_mark_stands() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let mut capture = recording("own-agents-busy-110-full");
    let shown = row(&capture, "  Global:") + 1..row(&capture, "Keyboard:");
    let stops: Vec<usize> = shown
        .filter(|&at| capture.rows[at].starts_with([' ', '>']))
        .collect();
    for (at, &stop) in stops.iter().enumerate() {
        for &line in &stops {
            capture.rows[line].replace_range(..1, if line == stop { ">" } else { " " });
        }
        let page = match read(&recognizers, &capture, None).map(|reading| reading.surface) {
            Some(Surface::AgentPage(page)) => page,
            other => panic!("the mark in row {stop} reads {other:?}"),
        };
        let choices: Vec<_> = (page.view.rows.iter())
            .filter(|row| row.kind == AgentInterfaceRowKind::Choice)
            .collect();
        let listed: Vec<_> = (choices.iter())
            .map(|row| (&*row.text, row.value.as_deref().unwrap_or(""), row.nested))
            .collect();
        assert_eq!(
            listed,
            [
                (
                    "▾ Check the three long notes for wrong words and lis...",
                    "(2 running, 1 done)",
                    false
                ),
                ("self: Shop list", "Done · worked 1s", true),
                (
                    "painter: Travel note · Sample 4 Argon",
                    "Working · 12s",
                    true
                ),
                ("self: Work note", "Working · 12s", true),
                (
                    "▾ Find out which shops open on Sunday and when the l...",
                    "(2 done)",
                    false
                ),
                ("self: Library readers", "Done · worked 1s", true),
                ("self: Shop hour", "Done · worked 1s", true),
                ("default (current)", "Default agent", false),
                ("painter", "Draws what is asked for.", false),
                ("reviewer", "Reads a change and lists what it finds.", false),
            ],
            "row {stop}"
        );
        assert!(choices[at].marked && !page.confined, "row {stop}");
    }
}

#[test]
fn a_view_is_given_the_open_list_of_models() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let given = |name: &str| match interface(
        recognizers.read(&screen(&recording(name)), None).as_ref(),
        &recording(name).rows,
    ) {
        AgentInterface::Read {
            surface: AgentInterfaceSurface::Main { busy, models, .. },
            ..
        } => (busy, models.map(|models| *models)),
        other => panic!("{name}: {other:?}"),
    };
    assert_eq!(given("idle-80-full"), (false, None));
    let (busy, models) = given("models-low-80-full");
    assert!(!busy);
    let model = |label: &str, current| AgentInterfaceModel {
        label: label.to_owned(),
        description: None,
        current,
        marked: current,
    };
    let expected = AgentInterfaceModels {
        choices: vec![
            model("Sample 3.8 Flash", false),
            model("Sample 3.7 Flash", false),
            model("Sample 3.6 Flash", false),
            model("Sample 3.1 Pro", false),
            model(MODEL, true),
        ],
        more: true,
        efforts: Vec::new(),
        effort: None,
        writes_settings: true,
    };
    assert_eq!(models, Some(expected));
    let efforts = |models: Option<AgentInterfaceModels>| {
        let models = models.expect("the open list");
        (models.efforts, models.effort)
    };
    let four = ["low", "medium", "high", "xhigh"].map(str::to_owned);
    assert_eq!(
        efforts(given("models-four-48-full").1),
        (four.to_vec(), Some("medium".to_owned()))
    );
    assert!(given("models-queued-80-full").0);
}

#[test]
fn a_hint_cut_at_the_edge_reads_as_agy_measures_it() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let mut capture = recording("usage-command-strict-48-full");
    let whole = read(&recognizers, &capture, None);
    assert!(whole.is_some());
    // Where agy takes `·`, `↑` and `↓` as two cells each, the same hint ends four cells earlier.
    let hint = row(&capture, "  ↑/↓ Navigate");
    capture.rows[hint] = "  ↑/↓ Navigate · tab Amend · ctrl+g edit/exp".into();
    assert_eq!(read(&recognizers, &capture, None), whole);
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
fn a_mode_and_a_model_are_told_only_where_the_screen_is_sure_of_them() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let plan = recording("plan-120-full");
    let footer = last_row(&plan);
    let mode = |mode, model: &str| (Some(mode), Some(model.to_owned()));
    let hinted = (Some(Mode::Plan), None);
    // What the footer's right part tells, with the box empty and with the plan mode's hint in it.
    for (drawn, alone, with_hint) in [
        (
            "auto · example/model-flash-01",
            mode(Mode::Auto, MODEL),
            (None, Some(MODEL.to_owned())),
        ),
        (
            "plan · Example · xhigh · 1 subagent(s) · 12 task(s) · /tasks",
            mode(Mode::Plan, "Example · xhigh"),
            mode(Mode::Plan, "Example · xhigh"),
        ),
        // The model of an Agent the person defined.
        (
            "plan · reviewer (Example · xhigh)  /agents · 1 task(s) · /tasks",
            mode(Mode::Plan, "Example · xhigh"),
            mode(Mode::Plan, "Example · xhigh"),
        ),
        // While agy goes over to such an Agent.
        (
            "plan · Example · xhigh -> reviewer...",
            mode(Mode::Plan, "Example · xhigh"),
            mode(Mode::Plan, "Example · xhigh"),
        ),
        // A model spelled like an effort or a mode, or a part agy has not drawn before.
        ("plan · high", (None, None), hinted.clone()),
        ("accept-edits · auto", (None, None), hinted.clone()),
        ("plan · Example · 3 errands", (None, None), hinted.clone()),
        ("plan · Example · fast · high", (None, None), hinted.clone()),
    ] {
        for (hint, expected) in [(false, alone), (true, with_hint)] {
            let mut capture = plan.clone();
            if !hint {
                capture.rows[footer - 2] = ">".into();
            }
            capture.rows[footer] = format!("? for shortcuts    {drawn}");
            match read(&recognizers, &capture, None).map(|reading| reading.surface) {
                Some(Surface::Main(main)) => {
                    assert_eq!((main.mode, main.model), expected, "{drawn} {hint}");
                }
                other => panic!("{drawn} reads {other:?}"),
            }
        }
    }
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
                    assert_eq!(main.ended, Some(Ended::Interrupted), "{name}");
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
            draft(message, recorded.columns),
            "{name}"
        );
        let drawn_over = format!("> {message}{}", &STOP_LINE[message.len()..]);
        assert_eq!(
            boxed(drawn_over, after),
            draft(message, recorded.columns),
            "{name}"
        );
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
        for (cursor, end) in [(Some((column(STOP_LINE), y)), true), (None, false)] {
            assert_eq!(
                boxed(alone.clone(), cursor),
                drawn(STOP_LINE, recorded.columns, end),
                "{name}"
            );
        }
        // A cursor inside the line refutes taking it out.
        assert_eq!(
            boxed(printed_after, Some((40, y))),
            drawn(&format!("{message}{STOP_LINE}"), recorded.columns, false),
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
                draft(long, recorded.columns),
                "{name}"
            );
        }
    }
}

/// A sub-agent's request higher than the window reads as nothing above the prompt box, and its page
/// as one that asks what it does not show, until the options are put away.
#[test]
fn a_request_higher_than_the_window_shows_in_part() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    let shown = |name: &str| {
        let capture = recording(name);
        let reading = read(&recognizers, &capture, None);
        let given = interface(reading.as_ref(), &capture.rows);
        (reading.map(|reading| reading.surface), given)
    };
    let part = |request| AgentInterface::Unknown {
        request,
        screen: None,
        version: None,
        exit_armed: false,
    };
    assert_eq!(shown("subagent-high-160-full"), (None, part(true)));
    let page = |name: Option<&str>, asks| {
        Some(Surface::Page(SubagentPage {
            name: name.map(str::to_owned),
            request: None,
            asks,
            back_key: Some("esc".into()),
        }))
    };
    let (asked, given) = shown("page-request-high-160-full");
    assert_eq!(asked, page(Some("self: Errand writer"), true));
    assert_eq!(given, part(false));
    let (away, given) = shown("page-request-high-away-160-full");
    assert_eq!(away, page(None, false));
    let ends = AgentInterfaceSurface::Subagent {
        name: None,
        request: None,
    };
    let ends = AgentInterface::Read {
        surface: ends,
        status_line: None,
        exit_armed: false,
    };
    assert_eq!(given, ends);
}

/// A request whose beginning is off the screen of a low window either still reads as all of it, or
/// not at all: no one is to answer what they cannot read.
#[test]
fn a_request_reads_whole_or_not_at_all() {
    let recognizers = Recognizers::bundled().expect("bundled recognizers");
    for (name, text) in RECORDED {
        let whole = capture(text);
        let surface = |shown: &Capture| {
            let mut reading = read(&recognizers, shown, None)?;
            if let Surface::Question(question) = &mut reading.surface {
                (question.side, question.roomy) = (None, false);
            }
            Some(reading.surface)
        };
        let Some(request @ (Surface::Dialog(_) | Surface::Question(_))) = surface(&whole) else {
            continue;
        };
        for top in 1..whole.rows.len() {
            let cut = Capture {
                rows: whole.rows[top..].to_vec(),
                looks: whole.looks[top..].to_vec(),
                cursor: None,
                ..whole.clone()
            };
            if let Some(shown) = surface(&cut) {
                assert_eq!(shown, request, "{name} without {top} rows");
            }
        }
    }
}
