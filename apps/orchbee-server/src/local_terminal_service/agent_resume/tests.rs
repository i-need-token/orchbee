//! The delivery rule's decisions: a gated resume is tried in a shell the Host launched with prompt
//! marks, at its prompt or silent, whatever else runs beside it, in any other shell while nothing
//! else holds the terminal, and never in a foreign or too-old
//! terminal; the line each shell receives, which goes to the retained directory first where the
//! shell stands elsewhere; and the handover of a retried reference to the driver at any point of
//! its run. Timing, ordering, the Host's gate and wiring are witnessed end to end by
//! `cli_windows_agent_resume`.
use super::{
    Admitted, Candidate, Reason,
    admission::{Readiness, readiness},
    agent_line,
    signals::{Next, Offer, Signals},
};
use crate::local_terminal_service::{
    prompt_readiness::{MarkedShell, ResumeFacts, WaitingCursor},
    tab_close::evidence::ShellReport,
};
use orchbee_local_runtime::TypedLineShell;
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_terminal_protocol::{
    AttachmentId, TerminalId, TerminalLaunchKind, TerminalProcess, TerminalProcessConsole,
    TerminalProcessInfo,
};
use orchbee_workbench_protocol::{TerminalPresentationId, WorkbenchDirectoryPath};

const RETAINED: &str = "C:\\work\\project";

fn row(pid: u32, image: Option<&str>, command: &str) -> TerminalProcess {
    TerminalProcess {
        pid,
        parent_pid: (pid != 1).then_some(1),
        creation_time: 1,
        console: TerminalProcessConsole::Attached,
        image: image.map(Into::into),
        command_line: Some(command.into()),
        current_directory: None,
    }
}

/// A sample of a terminal the Host launched as `root` with `launch_kind`.
fn launched(
    launch_kind: Option<TerminalLaunchKind>,
    root: TerminalProcess,
    others: Vec<TerminalProcess>,
) -> TerminalProcessInfo {
    TerminalProcessInfo {
        attachment_id: AttachmentId::from_bytes([1; 16]).unwrap(),
        terminal_id: TerminalId::from_bytes([2; 16]).unwrap(),
        root_pid: 1,
        processes: std::iter::once(root).chain(others).collect(),
        launch_kind,
        resume_evidence: Default::default(),
    }
}

/// A sample of a marked cmd or managed PowerShell, as its root's image says.
fn sample(root: TerminalProcess, others: Vec<TerminalProcess>) -> TerminalProcessInfo {
    let kind = if root.image.as_deref() == Some(PWSH) {
        TerminalLaunchKind::ManagedPowershell
    } else {
        TerminalLaunchKind::Cmd
    };
    launched(Some(kind), root, others)
}

/// The Windows rule for one quoted command-line argument.
fn quoted(value: &str) -> String {
    let mut quoted = String::from("\"");
    let mut slashes = 0;
    for character in value.chars() {
        if character == '\\' {
            slashes += 1;
        } else {
            let escapes = if character == '"' {
                slashes * 2 + 1
            } else {
                slashes
            };
            quoted.extend(std::iter::repeat_n('\\', escapes));
            quoted.push(character);
            slashes = 0;
        }
    }
    quoted.extend(std::iter::repeat_n('\\', slashes * 2));
    quoted.push('"');
    quoted
}

const PWSH: &str = "C:\\Program Files\\PowerShell\\7\\pwsh.exe";
const CMD: &str = "C:\\Windows\\System32\\cmd.exe";

fn managed_powershell() -> TerminalProcess {
    let initialization = orchbee_local_runtime::windows_interactive_powershell_initialization();
    row(
        1,
        Some(PWSH),
        &format!(
            "{} -NoLogo -NoProfile -NoExit -Command {}",
            quoted(PWSH),
            quoted(&initialization)
        ),
    )
}

fn cmd() -> TerminalProcess {
    row(1, Some(CMD), &format!("{} /D /Q", quoted(CMD)))
}

/// An idle terminal of every shell kind the Host launches with prompt marks.
fn marked_shells() -> [(TerminalProcessInfo, MarkedShell); 5] {
    [
        (
            sample(managed_powershell(), vec![conhost(2)]),
            MarkedShell::ManagedPowerShell,
        ),
        (sample(cmd(), vec![conhost(2)]), MarkedShell::Cmd),
        (
            launched(
                Some(TerminalLaunchKind::ManagedZsh),
                row(1, Some("/bin/zsh"), "-zsh"),
                vec![],
            ),
            MarkedShell::ManagedZsh,
        ),
        (
            launched(
                Some(TerminalLaunchKind::ManagedBash),
                row(1, Some("/bin/bash"), "-bash"),
                vec![],
            ),
            MarkedShell::ManagedBash,
        ),
        (
            launched(
                Some(TerminalLaunchKind::ManagedFish),
                row(1, Some("/usr/bin/fish"), "/usr/bin/fish"),
                vec![],
            ),
            MarkedShell::ManagedFish,
        ),
    ]
}

fn conhost(pid: u32) -> TerminalProcess {
    row(
        pid,
        Some("C:\\Windows\\System32\\conhost.exe"),
        "conhost.exe 0x4",
    )
}

fn facts(
    report: Option<ShellReport>,
    sample: Option<TerminalProcessInfo>,
    directory: Option<&str>,
) -> ResumeFacts {
    ResumeFacts {
        report,
        directory: directory.map(|path| WorkbenchDirectoryPath::parse(path).unwrap()),
        sample,
        ..ResumeFacts::default()
    }
}

fn decide(facts: &ResumeFacts) -> Readiness {
    readiness(facts, &WorkbenchDirectoryPath::parse(RETAINED).unwrap())
}

/// A try in the directory the shell already stands in.
const fn there(shell: MarkedShell) -> Readiness {
    Readiness::Try {
        shell,
        elsewhere: false,
    }
}

#[test]
fn a_shell_at_its_prompt_receives_the_resume_for_its_kind() {
    for (idle, shell) in marked_shells() {
        assert_eq!(
            decide(&facts(
                Some(ShellReport::AtPrompt),
                Some(idle),
                Some(RETAINED)
            )),
            there(shell)
        );
    }
}

#[test]
fn a_silent_shell_is_offered_to_the_hosts_gate() {
    // The viewing Client's resize repaints the console, or the shell redraws its prompt line, which
    // erases the prompt's marks from every later frame while the Host's gate still holds the
    // prompt: only the gate can tell.
    for (idle, shell) in marked_shells() {
        assert_eq!(
            decide(&facts(
                Some(ShellReport::Silent),
                Some(idle),
                Some(RETAINED)
            )),
            there(shell)
        );
    }
}

#[test]
fn a_program_that_stays_beside_the_shell_never_costs_the_agent() {
    // The helper of a prompt theme runs as long as its shell, and a program whose image cannot be
    // read says nothing either: whether one holds the terminal is the Host's gate to tell.
    for image in [Some("C:\\tools\\gitstatusd.exe"), None] {
        let mut helper = row(3, image, "");
        helper.console = TerminalProcessConsole::Detached;
        let beside = sample(managed_powershell(), vec![conhost(2), helper]);
        assert_eq!(
            decide(&facts(
                Some(ShellReport::AtPrompt),
                Some(beside),
                Some(RETAINED)
            )),
            there(MarkedShell::ManagedPowerShell)
        );
    }
}

#[test]
fn a_foreign_or_too_old_terminal_never_receives_the_resume() {
    let at_prompt = Some(ShellReport::AtPrompt);
    let ssh = row(
        1,
        Some("C:\\Windows\\System32\\OpenSSH\\ssh.exe"),
        "ssh host",
    );
    assert_eq!(
        decide(&facts(
            at_prompt,
            Some(launched(Some(TerminalLaunchKind::Other), ssh, vec![])),
            Some(RETAINED)
        )),
        Readiness::Skip(Reason::UnsupportedShell)
    );
    // A Host that records no launch kind predates the prompt gate.
    assert_eq!(
        decide(&facts(
            at_prompt,
            Some(launched(None, managed_powershell(), vec![])),
            Some(RETAINED)
        )),
        Readiness::Skip(Reason::TerminalTooOld)
    );
}

#[test]
fn a_shell_without_marks_stands_at_its_prompt_while_only_shells_hold_the_terminal() {
    const GIT: &str = "C:\\Program Files\\Git";
    let prompt = Some(WaitingCursor(1));
    let decide = |root, others, waits| {
        let sample = launched(Some(TerminalLaunchKind::Other), root, others);
        decide(&ResumeFacts {
            waits,
            ..facts(Some(ShellReport::Silent), Some(sample), Some(RETAINED))
        })
    };
    let stands = |shell| Readiness::Stands {
        shell,
        waits: WaitingCursor(1),
    };
    // Git's launcher, and the bash it started.
    let launcher = || row(1, Some(&format!("{GIT}\\bin\\bash.exe")), "bash --login -i");
    let bash = || {
        row(
            3,
            Some(&format!("{GIT}\\usr\\bin\\bash.exe")),
            "bash --login -i",
        )
    };
    let beside = |mut program: TerminalProcess, console| {
        (program.pid, program.console) = (4, console);
        vec![conhost(2), bash(), program]
    };
    let agent = || row(4, Some(&format!("{GIT}\\usr\\bin\\ssh-add.exe")), "ssh-add");
    for (others, waits, decision) in [
        (
            vec![conhost(2), bash()],
            prompt,
            stands(TypedLineShell::Plain),
        ),
        // Its startup has shown nothing yet.
        (vec![conhost(2), bash()], None, Readiness::Works),
        // A program of its startup asks for something.
        (
            beside(agent(), TerminalProcessConsole::Attached),
            prompt,
            Readiness::Works,
        ),
        // One that left the terminal stays beside the shell for good.
        (
            beside(agent(), TerminalProcessConsole::None),
            prompt,
            stands(TypedLineShell::Plain),
        ),
    ] {
        assert_eq!(decide(launcher(), others, waits), decision);
    }
    // The innermost shell reads the line, whatever its parents are.
    let mut inner = managed_powershell();
    (inner.pid, inner.parent_pid) = (3, Some(1));
    let outer = row(1, Some(CMD), &format!("{} /K pwsh", quoted(CMD)));
    assert_eq!(
        decide(outer, vec![conhost(2), inner], prompt),
        stands(TypedLineShell::Powershell)
    );
    // A shell written in Python.
    let xonsh = row(
        1,
        Some("/usr/bin/python3.13"),
        "/usr/bin/python3.13 /usr/bin/xonsh",
    );
    assert_eq!(decide(xonsh, vec![], prompt), stands(TypedLineShell::Plain));
}

#[test]
fn a_resume_starts_in_the_retained_directory_wherever_the_shell_stands() {
    // Another directory, or none that is known.
    for directory in [Some("C:\\work\\other"), None] {
        for (idle, shell) in marked_shells() {
            assert_eq!(
                decide(&facts(Some(ShellReport::AtPrompt), Some(idle), directory)),
                Readiness::Try {
                    shell,
                    elsewhere: true
                }
            );
        }
    }
    let session = &sessions()[0];
    for (_, shell) in marked_shells() {
        let shell = shell.family();
        let token = shell.takes_run_mark().then_some(TOKEN);
        let there = agent_line::resuming(session, None, shell, token).unwrap();
        let marked = |line: &str| orchbee_local_runtime::run_marked_line(line, shell, token);
        // The same words after the change of folder, all of it behind the one run mark.
        let words = there.strip_prefix(&marked("")).unwrap();
        let moved = orchbee_local_runtime::line_in_directory(shell, RETAINED, words).unwrap();
        assert_eq!(
            agent_line::resuming(session, Some(RETAINED), shell, token),
            Some(marked(&moved))
        );
    }
    // A directory cmd cannot be told does not cost the Agent.
    assert_eq!(
        agent_line::resuming(session, Some("C:\\100%"), TypedLineShell::Cmd, None),
        agent_line::resuming(session, None, TypedLineShell::Cmd, None)
    );
}

/// An account of its own stands there, and with the usual one it would go on under another.
#[test]
fn a_resumed_agent_is_given_the_configuration_directory_it_used() {
    use AgentResumeProvider::{ClaudeCode, Codex};
    let used = r"C:\Users\me\.work";
    let session = |provider, directory: Option<&str>| {
        let directory = directory.map(|path| WorkbenchDirectoryPath::parse(path).unwrap());
        RetainedAgentSession::new(provider, "0f8fad5b-d9cb-469f-a165-70867728950e")
            .unwrap()
            .in_config_directory(directory)
    };
    for (provider, variable) in [(ClaudeCode, "CLAUDE_CONFIG_DIR"), (Codex, "CODEX_HOME")] {
        for (_, shell) in marked_shells() {
            let shell = shell.family();
            let line = |directory, folder| {
                agent_line::resuming(&session(provider, directory), folder, shell, None)
            };
            let usual = line(None, None).unwrap();
            assert!(!usual.contains(variable), "{usual}");
            let given = orchbee_local_runtime::line_with_variable(shell, variable, used, &usual);
            let moved = orchbee_local_runtime::line_in_directory(shell, RETAINED, &given.unwrap());
            assert_eq!(line(Some(used), Some(RETAINED)), moved);
        }
    }
    let untellable = session(ClaudeCode, Some(r"C:\100%"));
    assert_eq!(
        agent_line::resuming(&untellable, None, TypedLineShell::Cmd, None),
        None
    );
}

#[test]
fn evidence_that_cannot_decide_waits() {
    for (idle, _) in marked_shells() {
        for (report, sample) in [
            // No sample at all.
            (Some(ShellReport::AtPrompt), None),
            // No frame: nothing says what the shell shows.
            (None, Some(idle.clone())),
            // No command was observed, so a shell that marks one is still starting.
            (Some(ShellReport::Running), Some(idle)),
        ] {
            assert_eq!(
                decide(&facts(report, sample, Some(RETAINED))),
                Readiness::Wait
            );
        }
    }
}

const TOKEN: &str = "0123456789abcdef0123456789abcdef";

/// One valid session of every provider, and Letta's stored default key.
fn sessions() -> Vec<RetainedAgentSession> {
    use AgentResumeProvider as P;
    let id = |provider| match provider {
        P::OpenCode | P::Kilo | P::Mimo | P::DevEco => "ses_0123456789abCdEfGhIjKlMnOp",
        P::Kimi => "session_0f8fad5b-d9cb-469f-a165-70867728950e",
        P::Letta => "conv-0f8fad5b-d9cb-469f-a165-70867728950e",
        P::Devin => "a1b2c3d4-e5f6",
        P::Hermes => "20261111_120000_a1b2c3",
        P::Cline => "1730000000000_a1b2c",
        P::MinimaxCode => "mvs_0123456789abcdef0123456789abcdef",
        P::Amp => "T-0f8fad5b-d9cb-469f-a165-70867728950e",
        P::Maki => "1EGKhFdhdaHqzkS3rwq7hv",
        P::Mothx => "336e451f0af513a1",
        P::Reasonix => "20270101-133512.384895200-a.b",
        P::Jcode => "session_otter_1798811900000_0a1b2c",
        P::OpenClaw => "agent:main:main",
        P::Doubao => "38435614832645122",
        _ => "0f8fad5b-d9cb-469f-a165-70867728950e",
    };
    AgentResumeProvider::ALL
        .into_iter()
        .map(|provider| RetainedAgentSession::new(provider, id(provider)).unwrap())
        .chain(RetainedAgentSession::new(
            P::Letta,
            "default:agent-0f8fad5b-d9cb-469f-a165-70867728950e",
        ))
        .collect()
}

#[test]
fn a_posix_resume_line_is_the_run_prefix_then_the_resume_words() {
    for session in sessions() {
        for (shell, prefix) in [
            // The prefix the shell's managed startup strips before the line runs with its token.
            (TypedLineShell::Posix, format!(": orchbee-run:{TOKEN}; ")),
            (TypedLineShell::Plain, String::new()),
        ] {
            let line = agent_line::resuming(&session, None, shell, Some(TOKEN)).unwrap();
            let rest = line.strip_prefix(&prefix).unwrap();
            // The shell reads back the program and exactly the arguments that bind the id.
            let words = orchbee_terminal_protocol::split_posix_command_line(rest).unwrap();
            assert_eq!(
                words.get(1..),
                Some(crate::session_coordinator::resume_arguments(&session).as_slice()),
                "{line}"
            );
        }
    }
}

fn retried(seed: u8) -> Admitted {
    Admitted {
        candidate: Candidate {
            presentation: TerminalPresentationId::parse(&format!("{seed:032x}")).unwrap(),
            directory: WorkbenchDirectoryPath::parse(RETAINED).unwrap(),
        },
        committed: None,
        retried: Some(std::time::Instant::now()),
    }
}

/// The Presentation of the retried candidate that joins the run now; none where the run ends.
fn joined(signals: &Signals) -> Option<TerminalPresentationId> {
    match signals.next(None) {
        Next::Joined(admitted) => Some(admitted.candidate.presentation),
        Next::Ended => None,
        Next::Stopped | Next::Due => panic!("the run neither stops nor waits for a look"),
    }
}

#[test]
fn a_retried_reference_is_attempted_whether_or_not_a_driver_already_ran() {
    let signals = Signals::default();
    // The startup driver runs: a Retry joins it, and it takes the reference before it ends.
    assert!(signals.activate());
    assert!(matches!(signals.offer(retried(1)), Offer::Queued));
    assert_eq!(joined(&signals), Some(retried(1).candidate.presentation));
    assert_eq!(joined(&signals), None);
    // That driver ended: the next Retry starts a run of its own instead of waiting for a restart.
    let Offer::Start(started) = signals.offer(retried(2)) else {
        panic!("a Retry after the driver ended must start a run");
    };
    assert_eq!(
        started.candidate.presentation,
        retried(2).candidate.presentation
    );
    assert!(matches!(signals.offer(retried(3)), Offer::Queued));
    assert_eq!(joined(&signals), Some(retried(3).candidate.presentation));
    assert_eq!(joined(&signals), None);
}

#[test]
fn a_terminal_lost_again_before_its_resume_is_attempted_once_in_the_newest_one() {
    let signals = Signals::default();
    assert!(signals.activate());
    for seed in [1, 2, 1] {
        assert!(matches!(signals.offer(retried(seed)), Offer::Queued));
    }
    assert!(signals.rejoins(&retried(1).candidate.presentation));
    let mut joining = [joined(&signals), joined(&signals)].map(Option::unwrap);
    joining.sort();
    assert_eq!(
        joining,
        [1, 2].map(|seed| retried(seed).candidate.presentation)
    );
    assert!(!signals.rejoins(&retried(1).candidate.presentation));
    assert_eq!(joined(&signals), None);
}

#[test]
fn a_stopping_server_attempts_no_retried_reference_and_keeps_it_pending() {
    let signals = Signals::default();
    assert!(signals.activate());
    assert!(matches!(signals.offer(retried(1)), Offer::Queued));
    signals.stop();
    // The driver returns early: the waiting reference is left to the final checkpoint.
    assert_eq!(signals.finish(), 1);
    assert!(matches!(signals.offer(retried(2)), Offer::Refused));
}
