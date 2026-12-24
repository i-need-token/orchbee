use super::model::{
    Command, DEADLINE, Delivery, Event, LEFT_ALONE, OVERTIME, OVERTIME_POLL, Observation, POLL,
    Prompt, RUNNING_DEADLINE, Refusal,
    StartCommand::{self, Ended, Followed, Runs, Untold},
    TYPED_WATCH,
};
use orchbee_terminal_protocol::TerminalLaunchKind::{
    self, Cmd, ManagedBash, ManagedFish, ManagedPowershell, ManagedZsh, Other,
};
use orchbee_workbench_protocol::AgentStartFailureReason::{
    self as Fact, Exited, NotFound, PromptUnconfirmed, TerminalTooOld, UnsupportedShell,
};
use std::{
    ops::RangeInclusive,
    sync::LazyLock,
    time::{Duration, Instant},
};

/// When each driven launch was accepted, so that a script can name an instant.
static ACCEPTED: LazyLock<Instant> = LazyLock::new(Instant::now);

/// What the terminal shows at `elapsed` from the launch's acceptance, given when the Host typed
/// the line, if it did.
type Script = fn(Duration, Option<Duration>) -> Event;

/// One row of the table: its name, the terminal's script, the answers to its sends, and the run it
/// must come to.
type Case<'a> = (&'a str, Script, &'a [Event], usize, bool, Option<Fact>);

/// One row of a timed table: its name, the terminal's script, the answers to its sends, the fact
/// it must end with, and when, from the launch's acceptance, it may end.
type TimedCase<'a> = (
    &'a str,
    Script,
    &'a [Event],
    Option<Fact>,
    RangeInclusive<Duration>,
);

/// What the readiness rule makes of a read whose shell is, or is not, at its marked prompt.
const fn marked(prompt: bool) -> Prompt {
    if prompt {
        Prompt::Marked
    } else {
        Prompt::Unknown
    }
}

const fn read(kind: Option<TerminalLaunchKind>, idle: bool, provider: bool, prompt: bool) -> Event {
    shows(kind, idle, provider, marked(prompt))
}

/// One read with what the readiness rule made of it.
const fn shows(
    kind: Option<TerminalLaunchKind>,
    idle: bool,
    provider: bool,
    prompt: Prompt,
) -> Event {
    Event::Read {
        observation: Some(Observation {
            kind,
            idle,
            provider,
            prompt,
            command: Untold,
        }),
        touched: false,
        input: None,
        awaited: false,
    }
}

/// A read of a terminal that gave no sample.
const UNREAD: Event = Event::Read {
    observation: None,
    touched: false,
    input: None,
    awaited: false,
};

/// `event` after Client input reached the terminal at its start.
fn typed_into(event: Event) -> Event {
    let Event::Read {
        observation,
        awaited,
        ..
    } = event
    else {
        panic!("only a read tells of input");
    };
    Event::Read {
        observation,
        touched: true,
        input: Some(*ACCEPTED),
        awaited,
    }
}

const fn ms(milliseconds: u64) -> Duration {
    Duration::from_millis(milliseconds)
}

const fn s(seconds: u64) -> Duration {
    Duration::from_secs(seconds)
}

/// A shell at its prompt with nothing else running.
const fn at_prompt(kind: TerminalLaunchKind) -> Event {
    read(Some(kind), true, false, true)
}

/// The provider's process runs under the shell.
const fn running(kind: TerminalLaunchKind) -> Event {
    read(Some(kind), false, true, false)
}

/// Something other than the provider runs under the shell.
const fn busy(kind: TerminalLaunchKind) -> Event {
    read(Some(kind), false, false, false)
}

#[derive(Debug, Eq, PartialEq)]
struct Run {
    /// Gated sends the candidate asked for.
    sends: usize,
    /// Whether the Host typed the line.
    typed: bool,
    fact: Option<Fact>,
    /// Whether the terminal stays because a person uses its shell.
    left: bool,
}

fn drive(script: Script, answers: &[Event]) -> Run {
    drive_timed(script, answers).0
}

/// Drives a creation's candidate.
fn drive_timed(script: Script, answers: &[Event]) -> (Run, Duration) {
    drive_from(Delivery::new, script, answers)
}

/// Drives the candidate of a typed start in a terminal that already ran.
fn drive_running(
    script: impl Fn(Duration, Option<Duration>) -> Event,
    answers: &[Event],
) -> (Run, Duration) {
    drive_from(Delivery::in_running_terminal, script, answers)
}

/// Drives one candidate as the driver does, on a controlled clock: a read at every instant it
/// asks for, and `answers` in order to its sends. Also returns when, from the start's
/// acceptance, it ended.
fn drive_from(
    candidate: fn(Instant) -> Delivery,
    script: impl Fn(Duration, Option<Duration>) -> Event,
    answers: &[Event],
) -> (Run, Duration) {
    let accepted = *ACCEPTED;
    let mut delivery = candidate(accepted);
    let mut now = accepted;
    let mut typed_at = None;
    let mut sends = 0;
    let mut command = delivery.step(script(Duration::ZERO, None), now);
    for _ in 0..1000 {
        command = match command {
            Command::ReadAt(at) => {
                assert!(at > now, "a read is asked for in the future");
                now = at;
                delivery.step(script(now - accepted, typed_at), now)
            }
            Command::Send => {
                let answer = answers[sends];
                sends += 1;
                if answer == Event::Accepted {
                    typed_at = Some(now - accepted);
                }
                delivery.step(answer, now)
            }
            Command::End(fact) | Command::Leave(fact) => {
                let run = Run {
                    sends,
                    typed: delivery.typed(),
                    fact,
                    left: matches!(command, Command::Leave(_)),
                };
                return (run, now - accepted);
            }
        };
    }
    panic!("the candidate never ended");
}

/// Design 2.5: the launch kind and what reads and sends show decide what is typed and which
/// fact, if any, ends the candidate.
#[test]
fn launch_kind_and_reads_decide_the_line_and_the_fact() {
    let refused = Event::Refused(Refusal::Unconfirmed);
    let settling = Event::Refused(Refusal::Settling);
    // One gated send every poll from the launch's acceptance until the deadline.
    let refusals_until_deadline = usize::try_from(DEADLINE.as_millis() / POLL.as_millis()).unwrap();
    let cases: [Case<'_>; 17] = [
        (
            "PowerShell runs the Agent past its watch",
            |t, _| {
                if t < ms(1500) {
                    at_prompt(ManagedPowershell)
                } else {
                    running(ManagedPowershell)
                }
            },
            &[],
            0,
            false,
            None,
        ),
        (
            "PowerShell stays idle with no Agent seen",
            |_, _| at_prompt(ManagedPowershell),
            &[],
            0,
            false,
            Some(NotFound),
        ),
        (
            "PowerShell's Agent exits inside the watch",
            |t, _| {
                if t > ms(1000) && t < ms(4000) {
                    running(ManagedPowershell)
                } else {
                    at_prompt(ManagedPowershell)
                }
            },
            &[],
            0,
            false,
            Some(Exited),
        ),
        (
            "PowerShell reads fail after the first",
            |t, _| {
                if t.is_zero() {
                    at_prompt(ManagedPowershell)
                } else {
                    UNREAD
                }
            },
            &[],
            0,
            false,
            None,
        ),
        (
            "cmd types once and its Agent runs",
            |t, typed| match typed {
                Some(typed) if t > typed => running(Cmd),
                _ => at_prompt(Cmd),
            },
            &[Event::Accepted],
            1,
            true,
            None,
        ),
        (
            "cmd types once and the command is not found",
            |_, _| at_prompt(Cmd),
            &[Event::Accepted],
            1,
            true,
            Some(NotFound),
        ),
        (
            "cmd types once and the Agent exits",
            |t, typed| match typed {
                Some(typed) if t > typed && t < typed + ms(1000) => running(Cmd),
                _ => at_prompt(Cmd),
            },
            &[Event::Accepted],
            1,
            true,
            Some(Exited),
        ),
        (
            "cmd waits for its prompt, then types",
            |t, typed| match typed {
                Some(typed) if t > typed => running(Cmd),
                _ if t < ms(2000) => read(Some(Cmd), true, false, false),
                _ => at_prompt(Cmd),
            },
            &[Event::Accepted],
            1,
            true,
            None,
        ),
        (
            "cmd's prompt is never confirmed",
            |_, _| read(Some(Cmd), true, false, false),
            &[],
            0,
            false,
            Some(PromptUnconfirmed),
        ),
        (
            "cmd retries refusals that typed nothing, then types once",
            |t, typed| match typed {
                Some(typed) if t > typed => running(Cmd),
                _ => at_prompt(Cmd),
            },
            &[settling, refused, Event::Accepted],
            3,
            true,
            None,
        ),
        (
            "cmd is refused until the deadline",
            |_, _| at_prompt(Cmd),
            &[refused; 200],
            refusals_until_deadline,
            false,
            Some(PromptUnconfirmed),
        ),
        (
            "cmd's Host has no prompt gate",
            |_, _| at_prompt(Cmd),
            &[Event::GateUnsupported],
            1,
            false,
            Some(TerminalTooOld),
        ),
        (
            "cmd's send fails and is never replayed",
            |_, _| at_prompt(Cmd),
            &[Event::Failed],
            1,
            false,
            None,
        ),
        (
            "another shell takes no start command",
            |_, _| at_prompt(Other),
            &[],
            0,
            false,
            Some(UnsupportedShell),
        ),
        (
            "a Host without launch kinds is too old",
            |_, _| read(None, true, false, true),
            &[],
            0,
            false,
            Some(TerminalTooOld),
        ),
        (
            "a terminal never sampled",
            |_, _| UNREAD,
            &[],
            0,
            false,
            None,
        ),
        (
            "the Presentation leaves",
            |t, _| {
                if t < ms(1000) {
                    read(Some(Cmd), true, false, false)
                } else {
                    Event::Refuted
                }
            },
            &[],
            0,
            false,
            None,
        ),
    ];
    for (name, script, answers, sends, typed, fact) in cases {
        let run = Run {
            sends,
            typed,
            fact,
            left: false,
        };
        assert_eq!(drive(script, answers), run, "{name}");
    }
}

/// A first command or typed line still running at the end of its watch with no process of the
/// provider seen is watched on: the shell back at its own prompt is `not-found` at the first read
/// after it, an Agent it then starts is watched like one seen in time, and the cap ends it with no
/// fact.
#[test]
fn a_command_past_its_watch_is_watched_until_it_ends() {
    let cases: [TimedCase<'_>; 6] = [
        (
            "PowerShell's first command fails after its watch",
            |t, _| match t {
                t if t < ms(1500) => at_prompt(ManagedPowershell),
                t if t < s(51) => busy(ManagedPowershell),
                _ => at_prompt(ManagedPowershell),
            },
            &[],
            Some(NotFound),
            s(51)..=s(51) + OVERTIME_POLL,
        ),
        (
            "a moment between its children or without a sample is not its prompt",
            |t, _| match t {
                t if t < ms(1500) => at_prompt(ManagedPowershell),
                t if t >= s(20) && t < s(21) => read(Some(ManagedPowershell), true, false, false),
                t if t >= s(25) && t < s(35) => UNREAD,
                t if t < s(51) => busy(ManagedPowershell),
                _ => at_prompt(ManagedPowershell),
            },
            &[],
            Some(NotFound),
            s(51)..=s(51) + OVERTIME_POLL,
        ),
        (
            "PowerShell's first command starts the Agent after its watch",
            |t, _| match t {
                t if t < ms(1500) => at_prompt(ManagedPowershell),
                t if t < s(51) => busy(ManagedPowershell),
                _ => running(ManagedPowershell),
            },
            &[],
            None,
            s(51)..=OVERTIME - OVERTIME_POLL,
        ),
        (
            "the Agent it starts after its watch exits at once",
            |t, _| match t {
                t if t < ms(1500) => at_prompt(ManagedPowershell),
                t if t < s(51) => busy(ManagedPowershell),
                t if t < s(52) => running(ManagedPowershell),
                _ => at_prompt(ManagedPowershell),
            },
            &[],
            Some(Exited),
            s(52)..=s(52) + POLL,
        ),
        (
            "PowerShell's first command runs until the cap",
            |t, _| {
                if t < ms(1500) {
                    at_prompt(ManagedPowershell)
                } else {
                    busy(ManagedPowershell)
                }
            },
            &[],
            None,
            OVERTIME..=OVERTIME + OVERTIME_POLL,
        ),
        (
            "cmd's typed command fails after its watch",
            |t, typed| match typed {
                Some(typed) if t > typed && t < s(20) => busy(Cmd),
                _ => at_prompt(Cmd),
            },
            &[Event::Accepted],
            Some(NotFound),
            s(20)..=s(20) + OVERTIME_POLL,
        ),
    ];
    for (name, script, answers, fact, ended) in cases {
        let (run, at) = drive_timed(script, answers);
        assert_eq!(run.fact, fact, "{name}");
        assert!(ended.contains(&at), "{name}: ended at {at:?}");
    }
}

/// Client input or a shell command that reaches a marked cmd before its line is sent ends the
/// candidate with nothing typed and leaves the terminal to the person, whether a read or the send's
/// own admission sees it; after the line was typed, or in managed PowerShell, input is the person
/// using the Agent or its command, in overtime too.
#[test]
fn client_input_before_the_send_types_nothing() {
    let run = |sends, typed, fact, left| Run {
        sends,
        typed,
        fact,
        left,
    };
    assert_eq!(
        drive(
            |t, _| if t < ms(500) {
                read(Some(Cmd), true, false, false)
            } else {
                typed_into(at_prompt(Cmd))
            },
            &[]
        ),
        run(0, false, None, true),
        "a read shows the input"
    );
    assert_eq!(
        drive(
            |t, _| if t.is_zero() {
                at_prompt(Cmd)
            } else {
                typed_into(at_prompt(Cmd))
            },
            &[Event::Touched]
        ),
        run(1, false, None, true),
        "the send's admission sees the input"
    );
    assert_eq!(
        drive(|_, _| at_prompt(Cmd), &[Event::Refuted]),
        run(1, false, None, false),
        "the send's admission sees the Presentation gone"
    );
    assert_eq!(
        drive(
            |t, typed| match typed {
                Some(typed) if t > typed => typed_into(running(Cmd)),
                _ => at_prompt(Cmd),
            },
            &[Event::Accepted]
        ),
        run(1, true, None, false),
        "input after the line"
    );
    assert_eq!(
        drive(
            |t, _| if t.is_zero() {
                read(Some(ManagedPowershell), true, false, false)
            } else {
                typed_into(running(ManagedPowershell))
            },
            &[]
        ),
        run(0, false, None, false),
        "input to PowerShell's Agent"
    );
    assert_eq!(
        drive(
            |t, _| match t {
                t if t.is_zero() => at_prompt(ManagedPowershell),
                t if t < s(15) => busy(ManagedPowershell),
                t if t < s(30) => typed_into(busy(ManagedPowershell)),
                _ => typed_into(at_prompt(ManagedPowershell)),
            },
            &[]
        ),
        run(0, false, Some(NotFound), false),
        "input to PowerShell's first command past its watch"
    );
}

/// An idle PowerShell whose marks tell `command`.
const fn told(command: StartCommand) -> Event {
    Event::Read {
        observation: Some(Observation {
            kind: Some(ManagedPowershell),
            idle: true,
            provider: false,
            prompt: marked(matches!(command, Ended)),
            command,
        }),
        touched: false,
        input: None,
        awaited: false,
    }
}

/// While the start's command runs no program, as a function that asks something first or a profile
/// that loads for long, only the shell's marks tell it from one that ended: the start goes on while
/// they say that it runs, and is over as soon as they say that it ended.
#[test]
fn the_shells_marks_tell_a_command_that_runs_no_program_from_one_that_ended() {
    let cases: [TimedCase<'_>; 3] = [
        (
            "a function that asks something, then starts the Agent",
            |t, _| {
                if t < s(51) {
                    told(Runs)
                } else {
                    running(ManagedPowershell)
                }
            },
            &[],
            None,
            s(51)..=OVERTIME - OVERTIME_POLL,
        ),
        (
            "a function that asks something, then gives up",
            |t, _| told(if t < s(51) { Runs } else { Ended }),
            &[],
            Some(NotFound),
            s(51)..=s(51) + OVERTIME_POLL,
        ),
        (
            "a command that is not there",
            |t, _| told(if t < ms(1500) { Runs } else { Ended }),
            &[],
            Some(NotFound),
            ms(1500)..=ms(1500) + POLL,
        ),
    ];
    for (name, script, answers, fact, ended) in cases {
        let (run, at) = drive_timed(script, answers);
        assert_eq!((run.fact, run.left), (fact, false), "{name}");
        assert!(ended.contains(&at), "{name}: ended at {at:?}");
    }
}

/// A person whose message waits for the Agent hears how its start ends, however long the command
/// runs. Where they typed into the terminal, as to answer what the command asked, its shell may be
/// theirs once the command ended: the end counts once they left it alone, and a terminal whose
/// shell they go on with stays.
#[test]
fn a_waiting_message_hears_the_end_and_never_costs_a_person_their_shell() {
    /// `event` for a message that waits, after Client input at `at`, if there was any by then.
    fn waited(event: Event, at: Option<Duration>) -> Event {
        let Event::Read { observation, .. } = event else {
            panic!("only a read tells of a message");
        };
        Event::Read {
            observation,
            touched: at.is_some(),
            input: at.map(|at| *ACCEPTED + at),
            awaited: true,
        }
    }
    type Waited<'a> = (
        &'a str,
        Script,
        Option<Fact>,
        bool,
        RangeInclusive<Duration>,
    );
    let cases: [Waited<'_>; 6] = [
        (
            "a command that runs past the cap, then gives up",
            |t, _| waited(told(if t < OVERTIME * 2 { Runs } else { Ended }), None),
            Some(NotFound),
            false,
            OVERTIME * 2..=OVERTIME * 2 + OVERTIME_POLL,
        ),
        (
            "an Agent that takes the message long after its watch",
            |t, _| match t {
                t if t < s(300) => waited(running(ManagedPowershell), None),
                _ => running(ManagedPowershell),
            },
            None,
            false,
            s(300)..=s(310),
        ),
        (
            "an answer, then a command that gives up",
            |t, _| match t {
                t if t < s(20) => waited(told(Runs), None),
                t if t < s(30) => waited(told(Runs), Some(s(20))),
                _ => waited(told(Ended), Some(s(20))),
            },
            Some(NotFound),
            false,
            s(30) + LEFT_ALONE..=s(30) + LEFT_ALONE + OVERTIME_POLL + POLL,
        ),
        (
            "a person who types on after the command ended",
            |t, _| match t {
                t if t < s(30) => waited(told(Runs), Some(ms(100))),
                t if t < s(32) => waited(told(Ended), Some(ms(100))),
                _ => waited(told(Ended), Some(s(32))),
            },
            Some(NotFound),
            true,
            s(32)..=s(32) + POLL,
        ),
        (
            "a line typed before the command ended",
            |t, _| {
                let line = if t < s(30) { Runs } else { Followed };
                waited(told(line), Some(s(20)))
            },
            Some(NotFound),
            true,
            s(30)..=s(30) + OVERTIME_POLL,
        ),
        (
            "a line of the person's that starts the Agent after all",
            |t, _| match t {
                t if t < s(30) => waited(told(Runs), Some(s(20))),
                _ => Event::Read {
                    observation: Some(Observation {
                        kind: Some(ManagedPowershell),
                        idle: false,
                        provider: true,
                        prompt: Prompt::Unknown,
                        command: Followed,
                    }),
                    touched: true,
                    input: Some(*ACCEPTED + s(20)),
                    awaited: true,
                },
            },
            None,
            true,
            s(30)..=s(30) + OVERTIME_POLL,
        ),
    ];
    for (name, script, fact, left, ended) in cases {
        let (run, at) = drive_timed(script, &[]);
        assert_eq!((run.fact, run.left), (fact, left), "{name}");
        assert!(ended.contains(&at), "{name}: ended at {at:?}");
    }
}

/// The shells a Host launches with prompt marks.
const MARKED_SHELLS: [TerminalLaunchKind; 5] =
    [ManagedPowershell, Cmd, ManagedZsh, ManagedBash, ManagedFish];

/// A typed start that ends at the very step it was taken or sent in.
const AT_ONCE: RangeInclusive<Duration> = Duration::ZERO..=Duration::ZERO;

/// One row of a typed start's table: its name, the terminal's script, the answers to its sends,
/// the run it must come to, and when, from its request, it may end.
type TypedStartCase<'a> = (&'a str, Script, &'a [Event], Run, RangeInclusive<Duration>);

fn assert_typed_starts<'a>(cases: impl IntoIterator<Item = TypedStartCase<'a>>) {
    for (name, script, answers, run, ended) in cases {
        let (actual, at) = drive_running(script, answers);
        assert_eq!(actual, run, "{name}");
        assert!(ended.contains(&at), "{name}: ended at {at:?}");
    }
}

/// A run the Host typed nothing for.
const fn untyped(sends: usize, fact: Option<Fact>) -> Run {
    Run {
        sends,
        typed: false,
        fact,
        left: false,
    }
}

/// A run whose one send the Host typed.
const fn typed_once(fact: Option<Fact>) -> Run {
    Run {
        sends: 1,
        typed: true,
        fact,
        left: false,
    }
}

/// The shell's own report, or another program in its console, says a command runs.
const fn command_runs(kind: TerminalLaunchKind, idle: bool) -> Event {
    shows(Some(kind), idle, false, Prompt::Busy)
}

/// An idle shell with no prompt mark left on its screen.
const fn silent(kind: TerminalLaunchKind) -> Event {
    shows(Some(kind), true, false, Prompt::Silent)
}

/// An idle shell whose read cannot tell whether it waits at its prompt.
const fn undecided(kind: TerminalLaunchKind) -> Event {
    read(Some(kind), true, false, false)
}

/// A typed start goes into a terminal that already ran. Every shell the Host marks takes its
/// line, once, when a read shows it idle at its prompt, or idle and silent where only the Host's
/// gate can tell; the Agent that then runs ends the candidate with no fact.
#[test]
fn a_typed_start_types_once_into_any_marked_shell_at_an_idle_prompt() {
    for kind in MARKED_SHELLS {
        for prompt in [Prompt::Marked, Prompt::Silent] {
            let (run, _) = drive_running(
                |t, typed| match typed {
                    Some(typed) if t > typed => running(kind),
                    _ => shows(Some(kind), true, false, prompt),
                },
                &[Event::Accepted],
            );
            assert_eq!(run, typed_once(None), "{kind:?} {prompt:?}");
        }
    }
}

/// A typed start never types into a running program, after Client input that followed its
/// request, at a prompt the Host does not confirm as fresh and empty, or into a terminal whose
/// Host marks no prompt, and whoever asked for it is told why nothing was typed. Only a prompt
/// still settling and a shell still starting are asked again, and only until the deadline. A send
/// that may have typed part of the line is never replayed, and a Presentation that left says
/// nothing.
#[test]
fn a_typed_start_types_nothing_unless_its_prompt_is_confirmed() {
    let unconfirmed = Event::Refused(Refusal::Unconfirmed);
    let settling = Event::Refused(Refusal::Settling);
    let unmarked = Event::Refused(Refusal::Unmarked);
    // One gated send every poll from the request until the deadline.
    let sends_until_deadline =
        usize::try_from(RUNNING_DEADLINE.as_millis() / POLL.as_millis()).unwrap();
    let cases: [TypedStartCase<'_>; 17] = [
        (
            "another program runs in the shell",
            |_, _| command_runs(ManagedZsh, false),
            &[],
            untyped(0, Some(PromptUnconfirmed)),
            AT_ONCE,
        ),
        (
            "the shell reports its own command running, with no other process",
            |_, _| command_runs(ManagedBash, true),
            &[],
            untyped(0, Some(PromptUnconfirmed)),
            AT_ONCE,
        ),
        (
            "a command starts while the read cannot tell yet",
            |t, _| {
                if t < s(1) {
                    undecided(ManagedFish)
                } else {
                    command_runs(ManagedFish, false)
                }
            },
            &[],
            untyped(0, Some(PromptUnconfirmed)),
            s(1)..=s(1),
        ),
        (
            "a read that never tells ends at the deadline",
            |_, _| undecided(Cmd),
            &[],
            untyped(0, Some(PromptUnconfirmed)),
            RUNNING_DEADLINE..=RUNNING_DEADLINE + POLL,
        ),
        (
            "a terminal never sampled ends at the deadline",
            |_, _| UNREAD,
            &[],
            untyped(0, Some(PromptUnconfirmed)),
            RUNNING_DEADLINE..=RUNNING_DEADLINE + POLL,
        ),
        (
            "Client input after the request, seen by a read",
            |t, _| {
                if t < ms(500) {
                    undecided(ManagedPowershell)
                } else {
                    typed_into(at_prompt(ManagedPowershell))
                }
            },
            &[],
            untyped(0, Some(PromptUnconfirmed)),
            ms(500)..=ms(500),
        ),
        (
            "Client input after the request, seen by the send's own admission",
            |_, _| at_prompt(ManagedBash),
            &[Event::Touched],
            untyped(1, Some(PromptUnconfirmed)),
            AT_ONCE,
        ),
        (
            "a silent shell the Host does not find at a fresh, empty prompt is not asked again",
            |_, _| silent(ManagedPowershell),
            &[unconfirmed],
            untyped(1, Some(PromptUnconfirmed)),
            AT_ONCE,
        ),
        (
            "a prompt still settling and a shell still starting are asked again",
            |t, typed| match typed {
                Some(typed) if t > typed => running(ManagedPowershell),
                _ => at_prompt(ManagedPowershell),
            },
            &[settling, unmarked, Event::Accepted],
            Run {
                sends: 3,
                typed: true,
                fact: None,
                left: false,
            },
            TYPED_WATCH..=TYPED_WATCH + s(1),
        ),
        (
            "a shell that never marks a prompt is asked until the deadline",
            |_, _| silent(ManagedZsh),
            &[unmarked; 200],
            untyped(sends_until_deadline, Some(PromptUnconfirmed)),
            RUNNING_DEADLINE - POLL..=RUNNING_DEADLINE,
        ),
        (
            "another program's terminal",
            |_, _| at_prompt(Other),
            &[],
            untyped(0, Some(UnsupportedShell)),
            AT_ONCE,
        ),
        (
            "a Host without launch kinds is too old",
            |_, _| read(None, true, false, true),
            &[],
            untyped(0, Some(TerminalTooOld)),
            AT_ONCE,
        ),
        (
            "the Host has no prompt gate",
            |_, _| at_prompt(ManagedZsh),
            &[Event::GateUnsupported],
            untyped(1, Some(TerminalTooOld)),
            AT_ONCE,
        ),
        (
            "the line does not fit the shell's prompt line",
            |_, _| at_prompt(Cmd),
            &[Event::CommandUnsupported],
            untyped(1, Some(UnsupportedShell)),
            AT_ONCE,
        ),
        (
            "a send that may have typed part of the line is never replayed",
            |_, _| at_prompt(ManagedPowershell),
            &[Event::Failed],
            untyped(1, None),
            AT_ONCE,
        ),
        (
            "the Presentation leaves before a prompt is read",
            |t, _| {
                if t < s(1) {
                    undecided(Cmd)
                } else {
                    Event::Refuted
                }
            },
            &[],
            untyped(0, None),
            s(1)..=s(1),
        ),
        (
            "the Presentation leaves as the line is sent",
            |_, _| at_prompt(Cmd),
            &[Event::Refuted],
            untyped(1, None),
            AT_ONCE,
        ),
    ];
    assert_typed_starts(cases);
}

/// Once its line was typed, a typed start is watched as a creation's typed line is: the shell
/// idle again with no Agent seen is `not-found`, and after one was seen `exited`. A shell that
/// reports the typed command still running is not idle yet, since the person's own function of
/// the Agent's name may run with no process to show, and input then is the person using what
/// runs.
#[test]
fn a_typed_start_is_watched_once_its_line_was_typed() {
    let cases: [TypedStartCase<'_>; 5] = [
        (
            "the command is not found",
            |_, _| at_prompt(ManagedZsh),
            &[Event::Accepted],
            typed_once(Some(NotFound)),
            TYPED_WATCH..=TYPED_WATCH + POLL,
        ),
        (
            "the Agent exits at once",
            |t, typed| match typed {
                Some(typed) if t > typed && t < typed + s(1) => running(ManagedBash),
                _ => at_prompt(ManagedBash),
            },
            &[Event::Accepted],
            typed_once(Some(Exited)),
            s(1)..=s(1) + POLL,
        ),
        (
            "the shell's own command of the Agent's name starts the Agent late",
            |t, typed| match typed {
                Some(typed) if t > typed && t < typed + s(5) => command_runs(ManagedZsh, true),
                Some(_) => running(ManagedZsh),
                None => at_prompt(ManagedZsh),
            },
            &[Event::Accepted],
            typed_once(None),
            s(8)..=s(8) + POLL,
        ),
        (
            "the shell's own command of the Agent's name returns with no Agent",
            |t, typed| match typed {
                Some(typed) if t > typed && t < typed + s(5) => command_runs(ManagedFish, true),
                _ => at_prompt(ManagedFish),
            },
            &[Event::Accepted],
            typed_once(Some(NotFound)),
            s(5)..=s(5) + OVERTIME_POLL,
        ),
        (
            "input after the line is the person using the Agent",
            |t, typed| match typed {
                Some(typed) if t > typed => typed_into(running(Cmd)),
                _ => at_prompt(Cmd),
            },
            &[Event::Accepted],
            typed_once(None),
            TYPED_WATCH..=TYPED_WATCH + POLL,
        ),
    ];
    assert_typed_starts(cases);
}
