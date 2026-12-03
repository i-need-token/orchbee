//! The release confirmation rule cannot run in a development or test build, so its decisions are
//! judged here rather than through a staged release binary.
use super::{
    Console, Decision, DestructiveCommand, Host, OutputFormat, Refusal, Typed, Wording, admit_with,
    decide,
};
use crate::localization::Locale;

const INTERACTIVE: Console = Console {
    stdin: true,
    stdout: true,
};

#[test]
fn development_and_test_builds_run_on_the_grammar_confirmation_without_a_prompt() {
    for stdin in [false, true] {
        for stdout in [false, true] {
            let console = Console { stdin, stdout };
            assert_eq!(
                decide(false, console, true, Some("work"), None),
                Decision::Run
            );
            assert_eq!(decide(false, console, true, None, None), Decision::Run);
        }
    }
}

#[test]
fn release_refuses_the_confirm_option_even_from_a_console_with_the_right_name() {
    assert_eq!(
        decide(true, INTERACTIVE, true, Some("work"), Some("work")),
        Decision::Refuse(Refusal::ConfirmOption)
    );
    assert_eq!(
        decide(
            true,
            Console {
                stdin: false,
                stdout: false
            },
            true,
            Some("work"),
            None
        ),
        Decision::Refuse(Refusal::ConfirmOption)
    );
}

#[test]
fn release_refuses_unless_both_standard_input_and_output_are_consoles() {
    for console in [
        Console {
            stdin: false,
            stdout: false,
        },
        Console {
            stdin: true,
            stdout: false,
        },
        Console {
            stdin: false,
            stdout: true,
        },
    ] {
        assert_eq!(
            decide(true, console, false, Some("work"), Some("work")),
            Decision::Refuse(Refusal::NotInteractive)
        );
    }
}

#[test]
fn release_runs_only_after_the_exact_session_name_is_typed() {
    assert_eq!(
        decide(true, INTERACTIVE, false, Some("work"), None),
        Decision::Prompt
    );
    assert_eq!(
        decide(true, INTERACTIVE, false, None, None),
        Decision::Refuse(Refusal::SessionUnknown)
    );
    for typed in ["work", "work\r\n", "  work \n"] {
        assert_eq!(
            decide(true, INTERACTIVE, false, Some("work"), Some(typed)),
            Decision::Run,
            "{typed:?}"
        );
    }
    for typed in ["", "\r\n", "Work", "wor", "work2", "default"] {
        assert_eq!(
            decide(true, INTERACTIVE, false, Some("work"), Some(typed)),
            Decision::Refuse(Refusal::NameMismatch),
            "{typed:?}"
        );
    }
}

/// A scripted platform: what the build and its consoles are, the line a person types, and what the
/// admission prompted and logged.
struct Script {
    release: bool,
    console: Console,
    typed: &'static str,
    terminals: Option<u32>,
    prompts: Vec<String>,
    records: Vec<(String, Option<String>, String)>,
}

impl Script {
    fn new(release: bool, console: Console, typed: &'static str) -> Self {
        Self {
            release,
            console,
            typed,
            terminals: None,
            prompts: Vec::new(),
            records: Vec::new(),
        }
    }
}

impl Host for Script {
    fn release(&self) -> bool {
        self.release
    }
    fn console(&self) -> Console {
        self.console
    }
    fn prompt(&mut self, text: &str) -> Typed {
        self.prompts.push(text.to_owned());
        Ok(self.typed.to_owned())
    }
    fn terminals(&mut self) -> Option<u32> {
        self.terminals
    }
    fn record(&mut self, command: &str, target: Option<&str>, _console: Console, outcome: &str) {
        self.records.push((
            command.to_owned(),
            target.map(str::to_owned),
            outcome.to_owned(),
        ));
    }
}

/// A local stop's prompt says what ends ahead of asking for the name: the Session's terminals when
/// it can count them, every terminal when it cannot, and nothing more for a Session holding none.
/// A delete never counts.
#[test]
fn a_local_stop_prompt_states_its_terminals_before_the_name_request() {
    let prompt = |command, terminals| {
        let mut script = Script::new(true, INTERACTIVE, "work");
        script.terminals = terminals;
        let wording = Wording::Session(command);
        assert!(
            admit_with(
                &mut script,
                &wording,
                false,
                Some("work"),
                OutputFormat::Json,
                Locale::EnUs
            )
            .is_ok()
        );
        let [prompt] = script.prompts.as_slice() else {
            panic!("one prompt: {:?}", script.prompts);
        };
        prompt.clone()
    };
    let today = prompt(DestructiveCommand::SessionStop, Some(0));
    for command in [
        DestructiveCommand::ServerStop,
        DestructiveCommand::SessionStop,
    ] {
        assert_eq!(prompt(command, Some(0)), today);
        for terminals in [Some(1), Some(3), None] {
            let counted = prompt(command, terminals);
            let lead = counted
                .strip_suffix(today.as_str())
                .expect("the name request closes it");
            assert!(!lead.is_empty() && lead.contains("work"), "{counted}");
            if let Some(count) = terminals {
                assert!(lead.contains(&count.to_string()), "{counted}");
            }
        }
    }
    let delete = prompt(DestructiveCommand::SessionDelete, Some(3));
    assert!(!delete.contains('3'), "{delete}");
}
