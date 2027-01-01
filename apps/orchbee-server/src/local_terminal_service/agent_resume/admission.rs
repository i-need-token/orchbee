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
use super::Reason;
use crate::local_terminal_service::prompt_readiness::{
    self, MarkedShell, Refusal, ResumeFacts, stands_in,
};
use orchbee_workbench_protocol::WorkbenchDirectoryPath;

/// What one read admits for a resume.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Readiness {
    /// Worth one gated send of the resume line for this shell now. One that is not known to stand
    /// in the retained directory, as where its startup took it elsewhere, goes there first.
    Try { shell: MarkedShell, elsewhere: bool },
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
        prompt_readiness::Readiness::Refuse(Refusal::UnsupportedShell) => {
            Readiness::Skip(Reason::UnsupportedShell)
        }
        prompt_readiness::Readiness::Refuse(Refusal::TerminalTooOld) => {
            Readiness::Skip(Reason::TerminalTooOld)
        }
    }
}
