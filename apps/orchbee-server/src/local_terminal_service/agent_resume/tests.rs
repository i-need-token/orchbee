//! The delivery rule's decisions: a gated resume is tried only in an idle shell the Host launched
//! with prompt marks, at its prompt or silent in the retained directory, and never in a busy, foreign or
//! too-old terminal; the line a managed POSIX shell receives; and the handover of a retried
//! reference to the driver at any point of its run. Timing, ordering, the Host's gate and wiring
//! are witnessed end to end by `cli_windows_agent_resume`.
use super::{
    Admitted, Candidate, Reason,
    admission::{Readiness, readiness},
    agent_line,
    signals::{Offer, Signals},
};
use crate::local_terminal_service::{
    prompt_readiness::{MarkedShell, ResumeFacts},
    tab_close::evidence::ShellReport,
};
use orchbee_server::{AgentResumeProvider, RetainedAgentSession};
use orchbee_terminal_protocol::{
    AttachmentId, MAXIMUM_PROCESS_SAMPLE_ROWS, TerminalId, TerminalLaunchKind, TerminalProcess,
    TerminalProcessConsole, TerminalProcessInfo,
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

#[test]
fn a_shell_at_its_prompt_in_the_retained_directory_receives_the_resume_for_its_kind() {
    for (idle, shell) in marked_shells() {
        assert_eq!(
            decide(&facts(
                Some(ShellReport::AtPrompt),
                Some(idle),
                Some(RETAINED)
            )),
            Readiness::Try(shell)
        );
    }
}

#[test]
fn a_silent_shell_in_the_retained_directory_is_offered_to_the_hosts_gate() {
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
            Readiness::Try(shell)
        );
    }
}

#[test]
fn a_busy_foreign_or_too_old_terminal_never_receives_the_resume() {
    let idle = || sample(managed_powershell(), vec![conhost(2)]);
    let at_prompt = Some(ShellReport::AtPrompt);
    // A running command skips even when its sample shows nothing else, as a cmdlet does.
    assert_eq!(
        decide(&facts(
            Some(ShellReport::Running),
            Some(idle()),
            Some(RETAINED)
        )),
        Readiness::Skip(Reason::NotIdle)
    );
    // Any program beside the shell and its console host, attached or not, whatever the report.
    for report in [at_prompt, Some(ShellReport::Silent), None] {
        let mut helper = row(3, Some("C:\\nodejs\\node.exe"), "node.exe agent.js");
        helper.console = TerminalProcessConsole::Detached;
        let busy = sample(managed_powershell(), vec![conhost(2), helper]);
        assert_eq!(
            decide(&facts(report, Some(busy), Some(RETAINED))),
            Readiness::Skip(Reason::NotIdle)
        );
    }
    // A program refutes even a sample that reached its row limit.
    let mut crowded = vec![row(3, Some("C:\\tools\\task.exe"), "task.exe")];
    crowded.extend((4..).take(MAXIMUM_PROCESS_SAMPLE_ROWS).map(conhost));
    assert_eq!(
        decide(&facts(
            at_prompt,
            Some(sample(managed_powershell(), crowded)),
            Some(RETAINED)
        )),
        Readiness::Skip(Reason::NotIdle)
    );
    // Only a shell the Host launched with prompt marks can have its prompt confirmed: its own
    // launch record decides, whatever the root's command line says.
    assert_eq!(
        decide(&facts(
            at_prompt,
            Some(launched(Some(TerminalLaunchKind::Other), cmd(), vec![])),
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
fn a_resume_never_starts_outside_the_retained_directory() {
    let idle = || Some(sample(cmd(), vec![]));
    assert_eq!(
        decide(&facts(
            Some(ShellReport::AtPrompt),
            idle(),
            Some("C:\\work\\other")
        )),
        Readiness::Skip(Reason::DirectoryMismatch)
    );
    // Without directory evidence the read cannot decide.
    assert_eq!(
        decide(&facts(Some(ShellReport::AtPrompt), idle(), None)),
        Readiness::Wait
    );
}

#[test]
fn evidence_that_cannot_decide_waits() {
    let at_prompt = Some(ShellReport::AtPrompt);
    let full: Vec<_> = (2..)
        .take(MAXIMUM_PROCESS_SAMPLE_ROWS)
        .map(conhost)
        .collect();
    for unknown in [
        // No sample at all.
        None,
        // A truncated sample may hide a program.
        Some(sample(cmd(), full)),
        // A row whose image cannot be read may be any program.
        Some(sample(cmd(), vec![row(2, None, "")])),
    ] {
        assert_eq!(
            decide(&facts(at_prompt, unknown, Some(RETAINED))),
            Readiness::Wait
        );
    }
    // No frame: nothing says what the shell shows, whatever the shell.
    for root in [cmd(), managed_powershell()] {
        assert_eq!(
            decide(&facts(None, Some(sample(root, vec![])), Some(RETAINED))),
            Readiness::Wait
        );
    }
}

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
    let token = "0123456789abcdef0123456789abcdef";
    for session in sessions() {
        for shell in [
            MarkedShell::ManagedZsh,
            MarkedShell::ManagedBash,
            MarkedShell::ManagedFish,
        ] {
            let line = agent_line::resuming(&session, shell, Some(token)).unwrap();
            // The prefix the shell's managed startup strips before the line runs with its token.
            let rest = line
                .strip_prefix(&format!(": orchbee-run:{token}; "))
                .unwrap();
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

fn presentation(admitted: Option<Admitted>) -> Option<TerminalPresentationId> {
    admitted.map(|admitted| admitted.candidate.presentation)
}

#[test]
fn a_retried_reference_is_attempted_whether_or_not_a_driver_already_ran() {
    let signals = Signals::default();
    // The startup driver runs: a Retry joins it, and it takes the reference before it ends.
    assert!(signals.activate());
    assert!(matches!(signals.offer(retried(1)), Offer::Queued));
    assert_eq!(
        presentation(signals.next_retried()),
        Some(retried(1).candidate.presentation)
    );
    assert!(signals.next_retried().is_none());
    // That driver ended: the next Retry starts a run of its own instead of waiting for a restart.
    let Offer::Start(started) = signals.offer(retried(2)) else {
        panic!("a Retry after the driver ended must start a run");
    };
    assert_eq!(
        started.candidate.presentation,
        retried(2).candidate.presentation
    );
    assert!(matches!(signals.offer(retried(3)), Offer::Queued));
    assert_eq!(
        presentation(signals.next_retried()),
        Some(retried(3).candidate.presentation)
    );
    assert!(signals.next_retried().is_none());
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
