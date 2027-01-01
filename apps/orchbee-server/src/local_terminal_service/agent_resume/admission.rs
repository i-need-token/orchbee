//! Whether one fresh read of a restored terminal makes its resume worth trying now, later or never:
//! the shared prompt readiness rule, with what it says read for a resume. Every shell the rule
//! tries has a resume line: managed PowerShell and marked cmd on Windows, managed zsh, bash and
//! fish on macOS and Linux.
//!
//! A silent shell is tried as well. The Client that views a restored Panel resizes it within the
//! settle, and the console host's repaint, or a POSIX shell's own redraw of the prompt line, erases
//! the prompt's marks from every later frame while the Host's gate still holds the prompt;
//! waiting would let the viewed Panel's resume run out its time. The guards have already refuted
//! any Client input at its prompt and any command since the restore, so the gate, which types only
//! at its confirmed prompt, decides.
//!
//! A shell that says a command runs is waited for: no command was observed, so it is its own
//! startup that works below a prompt it already drew.
//!
//! A shell the Host does not mark, as Git Bash on Windows, Nushell or a prompt of Visual Studio's
//! or Anaconda's, has no gate to ask. It seems to stand at its prompt while nothing but shells
//! holds its terminal and the cursor waits behind a text; the caller types once that has stood for
//! a moment.
use super::Reason;
use crate::{
    local_terminal_service::prompt_readiness::{
        self, MarkedShell, Refusal, ResumeFacts, WaitingCursor, stands_in,
    },
    terminal_coordinator::prompting_shell,
};
use orchbee_agent_observation_protocol::stays_beside_shell;
use orchbee_local_runtime::TypedLineShell;
use orchbee_terminal_protocol::{TerminalProcess, TerminalProcessConsole, TerminalProcessInfo};
use orchbee_workbench_protocol::WorkbenchDirectoryPath;

/// What one read admits for a resume.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Readiness {
    /// Worth one gated send of the resume line for this shell now. One that is not known to stand
    /// in the retained directory, as where its startup took it elsewhere, goes there first.
    Try { shell: MarkedShell, elsewhere: bool },
    /// A shell the Host does not mark seems to stand at its prompt, where the cursor `waits`.
    Stands {
        shell: TypedLineShell,
        waits: WaitingCursor,
    },
    /// A shell the Host does not mark is not at its prompt.
    Works,
    /// The read cannot decide yet.
    Wait,
    /// The terminal must never receive this resume.
    Skip(Reason),
}

/// Decides one read for a resume in `retained`.
pub(super) fn readiness(facts: &ResumeFacts, retained: &WorkbenchDirectoryPath) -> Readiness {
    match prompt_readiness::readiness(facts) {
        prompt_readiness::Readiness::Try(shell) | prompt_readiness::Readiness::Silent(shell) => {
            Readiness::Try {
                shell,
                elsewhere: !stands_in(facts, retained),
            }
        }
        prompt_readiness::Readiness::Wait
        | prompt_readiness::Readiness::Refuse(Refusal::Running) => Readiness::Wait,
        prompt_readiness::Readiness::Refuse(Refusal::UnsupportedShell) => unmarked(facts),
        prompt_readiness::Readiness::Refuse(Refusal::TerminalTooOld) => {
            Readiness::Skip(Reason::TerminalTooOld)
        }
    }
}

/// Decides one read of a terminal whose Host marks no prompt.
fn unmarked(facts: &ResumeFacts) -> Readiness {
    let Some(sample) = &facts.sample else {
        return Readiness::Wait;
    };
    match shell_alone(sample) {
        Alone::Shell(shell) => facts
            .waits
            .map_or(Readiness::Works, |waits| Readiness::Stands { shell, waits }),
        Alone::NoShell => Readiness::Skip(Reason::UnsupportedShell),
        Alone::Other => Readiness::Works,
    }
}

/// What holds a terminal.
enum Alone {
    /// Shells and nothing else, of which this one reads the line.
    Shell(TypedLineShell),
    /// The program the terminal was started with is no shell that comes to a prompt.
    NoShell,
    /// Another program beside the shell, or what cannot be told.
    Other,
}

/// A terminal can hold several shells, as Git Bash's launcher and the bash it starts, or a fork of
/// the shell for a moment: the one that started none of the others reads the line.
fn shell_alone(sample: &TerminalProcessInfo) -> Alone {
    let mut shells = Vec::new();
    for row in &sample.processes {
        let root = row.pid == sample.root_pid;
        let holds = !matches!(
            row.console,
            TerminalProcessConsole::Detached | TerminalProcessConsole::None
        ) && !row.image.as_deref().is_some_and(stays_beside_shell);
        if !root && !holds {
            continue;
        }
        match shell_of(row) {
            Some(shell) => shells.push((row.pid, row.parent_pid, shell)),
            None if root && row.image.is_some() => return Alone::NoShell,
            None => return Alone::Other,
        }
    }
    let mut last = (shells.iter())
        .filter(|(pid, ..)| !(shells.iter()).any(|(_, parent, _)| *parent == Some(*pid)))
        .map(|(.., shell)| *shell);
    match last.next() {
        Some(shell) if last.all(|other| other == shell) => Alone::Shell(shell),
        _ => Alone::Other,
    }
}

/// The shell a process is, when it comes to a prompt. A Python runs the shell its script names, as
/// xonsh.
fn shell_of(row: &TerminalProcess) -> Option<TypedLineShell> {
    let (image, arguments) = (row.image.as_deref()?, row.arguments()?);
    let given = arguments.get(1..).unwrap_or_default();
    prompting_shell(image, given).or_else(|| {
        let (script, given) = given.split_first()?;
        let python = (image.rsplit(['/', '\\']).next())
            .is_some_and(|name| name.to_ascii_lowercase().starts_with("python"));
        prompting_shell(script, given).filter(|_| python)
    })
}
