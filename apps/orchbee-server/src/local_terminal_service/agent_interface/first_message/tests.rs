use super::*;
use orchbee_workbench_protocol::{TerminalId, WorkerId};

fn held(now: Instant) -> Held {
    Held {
        session: SessionId::parse(&format!("{:032x}", 1)).unwrap(),
        presentation: TerminalPresentationId::parse(&format!("{:032x}", 2)).unwrap(),
        binding: PresentationBinding {
            worker_id: WorkerId::parse(&format!("{:032x}", 3)).unwrap(),
            terminal_id: TerminalId::parse(&format!("{:032x}", 4)).unwrap(),
        },
        provider: "antigravity",
        kind: AgentMessageKind::Send,
        text: Some("text".to_owned()),
        state: State::Starting,
        reason: None,
        began: now,
        ended: None,
        seen: true,
        ready: None,
        idle: None,
        gone: None,
        attempts: 0,
        passes: 0,
        due: now,
        stream: None,
        draft: None,
        returning: false,
        returned: false,
        rows: None,
        answer: None,
    }
}

const NO_AGENT: AgentInterface = AgentInterface::Absent {
    reason: AgentInterfaceAbsence::NoAgent,
};

/// The Host counts the line it types to start an Agent in cmd as a person's input. A key that goes
/// in within the quiet time after it, or counts from before it, is refused as one beside a person.
#[test]
fn the_line_that_started_the_agent_keeps_no_message_back() {
    let main = AgentInterface::Read {
        surface: serde_json::from_value(serde_json::json!({
            "kind": "main", "busy": false, "draft": null, "queued": [], "reviews": 0,
            "subagent": null, "mode": null, "model": null, "models": null,
        }))
        .unwrap(),
    };
    let start = Instant::now();
    let typed = start + PAUSE;
    let mut waiting = held(start);
    waiting.line_typed(typed);
    let mut now = typed;
    while !matches!(next(&mut waiting, &main, Some(true), now), Next::Type) {
        now += PAUSE;
        assert!(now < start + QUIET * 2, "the message goes in");
    }
    assert!(now >= typed + QUIET && waiting.began >= typed + QUIET);

    // What a person types meanwhile reaches the Server, and still keeps the message back.
    let messages = FirstMessages::default();
    let terminal = [4; 16];
    let mut waiting = held(start);
    waiting.line_typed(typed);
    messages.held().insert(terminal, waiting);
    messages.note_input(terminal);
    let messages = messages.held();
    let ended = messages.get(&terminal).unwrap();
    assert_eq!(
        (ended.state, ended.reason),
        (State::Failed, Some(Reason::PersonTyped))
    );
}

/// Live agy runs helpers whose parent ends before them and that read as another Agent, so no run
/// is named for seconds while agy runs: that is no exit, however long it lasts.
#[test]
fn no_named_run_while_the_agents_process_runs_is_no_exit() {
    let start = Instant::now();
    let mut held = held(start);
    for step in 0..20 {
        let now = start + PAUSE * step;
        assert!(matches!(
            next(&mut held, &NO_AGENT, Some(true), now),
            Next::Wait(State::Starting)
        ));
    }
    // Unknown process facts never end it either.
    let later = start + GONE * 4;
    assert!(matches!(
        next(&mut held, &NO_AGENT, None, later),
        Next::Wait(_)
    ));
    assert!(matches!(
        next(&mut held, &NO_AGENT, None, later + GONE),
        Next::Wait(_)
    ));
}

/// agy signs in by itself at a start, for a moment: a page with nothing to do on it calls for a
/// person only once it stays, where one with a choice does at once.
#[test]
fn a_page_with_nothing_to_do_calls_for_a_person_only_once_it_stays() {
    let page = |kind: &str, text: &str| AgentInterface::Read {
        surface: serde_json::from_value(serde_json::json!({
            "kind": "page",
            "page": {
                "title": "Welcome", "note": null, "tabs": [], "field": null, "form": [],
                "rows": [{
                    "kind": kind, "text": text, "value": null, "marked": false, "checked": null,
                    "nested": false,
                }],
                "window": null, "actions": [], "ask": null, "closable": false,
            },
        }))
        .unwrap(),
    };
    fn told(held: &mut Held, interface: &AgentInterface, now: Instant) -> State {
        let Next::Wait(state) = next(held, interface, Some(true), now) else {
            panic!("the message waits");
        };
        held.state = state;
        state
    }
    let (going, asking) = (page("text", "Signing in..."), page("choice", "1. Sign in"));
    let start = Instant::now();
    let mut alone = held(start);
    assert_eq!(told(&mut alone, &going, start), State::Starting);
    assert_eq!(
        told(&mut alone, &going, start + IDLE - PAUSE),
        State::Starting
    );
    assert_eq!(told(&mut alone, &going, start + IDLE), State::Waiting);
    // Someone who signs in goes on seeing how it goes.
    let mut person = held(start);
    assert_eq!(told(&mut person, &asking, start), State::Waiting);
    assert_eq!(told(&mut person, &going, start + PAUSE), State::Waiting);
}

#[test]
fn an_agent_whose_processes_are_gone_for_the_whole_window_exited() {
    let start = Instant::now();
    let mut held = held(start);
    assert!(matches!(
        next(&mut held, &NO_AGENT, Some(false), start),
        Next::Wait(_)
    ));
    // A process of it back within the window restarts the wait, as a release starting itself
    // again in its place does.
    let back = start + GONE / 2;
    assert!(matches!(
        next(&mut held, &NO_AGENT, Some(true), back),
        Next::Wait(_)
    ));
    assert!(matches!(
        next(&mut held, &NO_AGENT, Some(false), back + PAUSE),
        Next::Wait(_)
    ));
    assert!(matches!(
        next(&mut held, &NO_AGENT, Some(false), back + PAUSE + GONE),
        Next::End(Reason::Exited)
    ));
}

/// A screen of `rows`, each a line's text with its prompt class and flags, the cursor on `cursor`.
fn screen(cursor: u16, rows: &[(&str, u8, u8)]) -> TerminalTextFrame {
    use orchbee_terminal_protocol::{
        AttachmentId, HostEpoch, TerminalFrameRoute, TerminalInteraction, TerminalPixelGeometry,
        TerminalTextCell, TerminalTextCursor, TerminalTextStyle,
    };
    let style = TerminalTextStyle {
        foreground: 0,
        background: 0,
        underline_color: 0,
        flags: 0,
        underline: 0,
    };
    TerminalTextFrame {
        route: TerminalFrameRoute {
            attachment_id: AttachmentId::parse(&format!("{:032x}", 1)).unwrap(),
            host_epoch: HostEpoch::parse(&format!("{:032x}", 2)).unwrap(),
            sequence: std::num::NonZeroU64::MIN,
            generation: std::num::NonZeroU64::MIN,
            revision: 1,
            base_revision: None,
        },
        geometry: TerminalPixelGeometry {
            cell_pixel_height: 16,
            cell_pixel_width: 8,
            columns: 80,
            rows: 24,
        },
        cursor: TerminalTextCursor {
            column: 0,
            row: cursor,
            visible: true,
        },
        alternate_screen: false,
        interaction: TerminalInteraction::default(),
        foreground: 0,
        background: 0,
        theme_revision: 1,
        scrollback_rows: 0,
        progress: None,
        program_status: None,
        graphics_present: None,
        graphics: None,
        command_completion: None,
        command_observation: None,
        title: None,
        current_directory: None,
        rows: (0u16..)
            .zip(rows)
            .map(|(index, (text, prompt_class, flags))| TerminalTextRow {
                index,
                flags: *flags,
                prompt_class: *prompt_class,
                cells: text
                    .chars()
                    .map(|character| TerminalTextCell {
                        text: character.to_string().into(),
                        style,
                        width: 0,
                    })
                    .collect(),
            })
            .collect(),
    }
}

/// What the view shows of an exited start is what the Agent printed: the shell's marked prompts,
/// the command line wrapped across rows included, stay out, and an unmarked screen gives all of
/// its non-blank stretch.
#[test]
fn exit_rows_are_what_the_agent_printed_between_marked_prompts() {
    let marked = screen(
        5,
        &[
            ("PS C:\\project> agy --model one", 1, 0),
            ("  --mode plan", 0, ROW_WRAP_CONTINUATION),
            ("Error: no such model", 0, 0),
            ("", 0, 0),
            ("Resume with -c", 0, 0),
            ("PS C:\\project> ", 1, 0),
        ],
    );
    assert_eq!(
        exit_rows(&marked),
        Some(vec![
            "Error: no such model".to_owned(),
            String::new(),
            "Resume with -c".to_owned(),
        ])
    );
    let unmarked = screen(
        4,
        &[
            ("", 0, 0),
            ("agy started", 0, 0),
            ("goodbye", 0, 0),
            ("$ ", 0, 0),
            ("", 0, 0),
        ],
    );
    assert_eq!(
        exit_rows(&unmarked),
        Some(vec![
            "agy started".to_owned(),
            "goodbye".to_owned(),
            "$".to_owned(),
        ])
    );
    let mut alternate = marked.clone();
    alternate.alternate_screen = true;
    assert_eq!(
        exit_rows(&alternate),
        None,
        "an alternate screen gives no rows"
    );
    let nothing = screen(
        1,
        &[("PS C:\\project> agy", 1, 0), ("PS C:\\project> ", 1, 0)],
    );
    assert_eq!(
        exit_rows(&nothing),
        None,
        "an Agent that printed nothing gives no rows"
    );
}

/// The start delivery asks after every step whether a draft's start goes back: a message still
/// waiting keeps its draft, and one that failed before it went in gives it up once. Live, a draft
/// taken at the first step left an exited start in its terminal.
#[test]
fn a_draft_goes_back_once_and_only_after_its_message_failed_before_going_in() {
    let mut held = held(Instant::now());
    held.draft = Some(Box::new(AgentDraft {
        provider_id: orchbee_workbench_protocol::AgentStartSelector::parse("antigravity").unwrap(),
        choices: None,
        directory: None,
        machine: orchbee_workbench_protocol::WorkbenchPlacement::Local,
    }));
    for _ in 0..3 {
        assert!(
            held.returning_draft().is_none(),
            "a waiting message keeps its draft"
        );
    }
    held.end(State::Failed, Some(Reason::PersonTyped));
    assert!(
        held.returning_draft().is_none(),
        "a person's input keeps the terminal"
    );
    assert_eq!(held.told(), (State::Failed, Some(Reason::PersonTyped)));
    held.end(State::Failed, Some(Reason::Exited));
    assert_eq!(held.told(), (State::Starting, None));
    assert!(held.returning_draft().is_some());
    // Told now, the exit would come without what the Agent showed last.
    assert_eq!(held.told(), (State::Starting, None));
    assert!(held.returning_draft().is_none(), "it goes back once");
    // It stays in its terminal where it cannot go back, and tells there why it ended.
    assert_eq!(held.told(), (State::Failed, Some(Reason::Exited)));
}
