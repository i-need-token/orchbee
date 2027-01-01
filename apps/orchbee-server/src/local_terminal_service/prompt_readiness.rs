//! Whether one fresh read of a terminal makes a gated line worth trying now, later or never. Only a
//! shell the Host launched with prompt marks is worth trying: at its prompt, or silent where the
//! caller counts silence; the Host's prompt gate alone decides whether anything is typed. That gate
//! knows exactly whether a program holds the terminal, so one that only stays beside the shell, as
//! the helper of a prompt theme does, hinders nothing here. Every doubt waits, and every refutation
//! refuses. It reads evidence only and never decides timing, ordering or consumption. Agent session
//! resume reads a restored shell through it, Agent start delivery a new or a running one, and the
//! reopening of an exited Agent the one it ran in.
use crate::local_terminal_service::{TerminalPathRules, tab_close::evidence::ShellReport};
use orchbee_terminal_protocol::{
    TerminalCommandObservation, TerminalLaunchKind, TerminalProcessInfo, TerminalTextFrame,
};
use orchbee_workbench_protocol::WorkbenchDirectoryPath;
use std::hash::{DefaultHasher, Hash, Hasher};

mod directory;
#[cfg(test)]
mod tests;

use directory::same_directory_on;

/// One read of a terminal: the shell's report and reported directory from one fresh frame, then
/// one process sample, whose root directory stands in when the shell reports none.
#[derive(Clone, Debug, Default)]
pub(in crate::local_terminal_service) struct ResumeFacts {
    pub(in crate::local_terminal_service) report: Option<ShellReport>,
    pub(in crate::local_terminal_service) directory: Option<WorkbenchDirectoryPath>,
    /// The rules of the machine the terminal runs on, by which `directory` compares.
    pub(in crate::local_terminal_service) rules: TerminalPathRules,
    pub(in crate::local_terminal_service) sample: Option<TerminalProcessInfo>,
    /// What the shell's reader last marked of its commands, from the same frame as `report`.
    pub(in crate::local_terminal_service) marks: Option<TerminalCommandObservation>,
    /// The screen as an exited Agent left it, from the same frame as `report`.
    pub(in crate::local_terminal_service) rows: Option<Vec<String>>,
    /// What stands on the screen, from that frame too, whichever program shows it.
    pub(in crate::local_terminal_service) screen: Option<Vec<String>>,
    /// Where the cursor waits behind a text, in that frame.
    pub(in crate::local_terminal_service) waits: Option<WaitingCursor>,
}

/// A cursor that waits behind a text in its row, as at a shell's prompt: that place and row as one
/// number, which tells them from others and keeps nothing of them.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::local_terminal_service) struct WaitingCursor(
    pub(in crate::local_terminal_service) u64,
);

impl WaitingCursor {
    /// Nothing for a cursor that is hidden or starts its row, for a full-screen view and for a
    /// frame that is not complete.
    pub(in crate::local_terminal_service) fn of(frame: &TerminalTextFrame) -> Option<Self> {
        let cursor = frame.cursor;
        if frame.alternate_screen || frame.route.base_revision.is_some() || !cursor.visible {
            return None;
        }
        let cells = &frame.rows.get(usize::from(cursor.row))?.cells;
        let before = cells.get(..usize::from(cursor.column).min(cells.len()))?;
        if before.iter().all(|cell| cell.text.trim().is_empty()) {
            return None;
        }
        let mut row = DefaultHasher::new();
        (cursor.row, cursor.column).hash(&mut row);
        for cell in cells {
            cell.text.hash(&mut row);
        }
        Some(Self(row.finish()))
    }
}

/// A shell the Host launched with prompt marks, as its own launch record names it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::local_terminal_service) enum MarkedShell {
    /// `powershell` or `pwsh` running the Worker's fixed initialization, which strips the run
    /// prefix and echoes its token in the command's start and finish markers.
    ManagedPowerShell,
    /// An interactive `cmd` whose prompt the Host marks.
    Cmd,
    /// `zsh` running the Host's managed startup, which marks its prompt and every command.
    ManagedZsh,
    /// `bash` running the Host's managed startup, which marks its prompt and every command.
    ManagedBash,
    /// `fish` running the Host's managed startup, which marks its prompt and every command.
    ManagedFish,
}

impl MarkedShell {
    /// The family whose typed line and run mark this shell takes.
    pub(in crate::local_terminal_service) const fn family(
        self,
    ) -> orchbee_local_runtime::TypedLineShell {
        use orchbee_local_runtime::TypedLineShell as Family;
        match self {
            Self::ManagedPowerShell => Family::Powershell,
            Self::Cmd => Family::Cmd,
            Self::ManagedZsh | Self::ManagedBash | Self::ManagedFish => Family::Posix,
        }
    }
}

/// Why a read refutes the line.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::local_terminal_service) enum Refusal {
    /// The shell's own marks say that a command runs in it.
    Running,
    /// The Host launched a program without prompt marks.
    UnsupportedShell,
    /// The terminal's Host records no launch kind, so it predates the prompt gate.
    TerminalTooOld,
}

/// What one read admits.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(in crate::local_terminal_service) enum Readiness {
    /// Worth one gated send of the line for this shell now: its frame shows it at its prompt.
    Try(MarkedShell),
    /// Everything but the frame admits the line: the shell is silent, with no prompt mark at or
    /// above the cursor. A console host repaints its screen after a resize, which erases those
    /// marks from every later frame while the Host's prompt gate still holds the prompt, so only
    /// that gate can tell whether the shell waits at it.
    Silent(MarkedShell),
    /// The read cannot decide yet.
    Wait,
    /// The terminal must never receive the line.
    Refuse(Refusal),
}

/// Decides one read. A shell that says a command runs refuses. The Host's own launch record names
/// the shell: managed PowerShell, marked cmd and managed zsh, bash or fish are tried, another
/// program refuses as unsupported, and a Host that records no launch kind predates the prompt gate
/// and refuses as too old. A missing sample or frame waits. A shell at its prompt is tried, and a
/// silent one is named for the caller to decide.
pub(in crate::local_terminal_service) fn readiness(facts: &ResumeFacts) -> Readiness {
    if facts.report == Some(ShellReport::Running) {
        return Readiness::Refuse(Refusal::Running);
    }
    let Some(sample) = &facts.sample else {
        return Readiness::Wait;
    };
    let shell = match sample.launch_kind {
        Some(TerminalLaunchKind::ManagedPowershell) => MarkedShell::ManagedPowerShell,
        Some(TerminalLaunchKind::Cmd) => MarkedShell::Cmd,
        Some(TerminalLaunchKind::ManagedZsh) => MarkedShell::ManagedZsh,
        Some(TerminalLaunchKind::ManagedBash) => MarkedShell::ManagedBash,
        Some(TerminalLaunchKind::ManagedFish) => MarkedShell::ManagedFish,
        Some(TerminalLaunchKind::Other) => return Readiness::Refuse(Refusal::UnsupportedShell),
        None => return Readiness::Refuse(Refusal::TerminalTooOld),
    };
    match facts.report {
        Some(ShellReport::AtPrompt) => Readiness::Try(shell),
        Some(ShellReport::Silent) => Readiness::Silent(shell),
        None | Some(ShellReport::Running) => Readiness::Wait,
    }
}

/// Whether the shell is known to stand in `directory`, by the rules of the machine it runs on.
pub(in crate::local_terminal_service) fn stands_in(
    facts: &ResumeFacts,
    directory: &WorkbenchDirectoryPath,
) -> bool {
    (facts.directory.as_ref())
        .is_some_and(|stands| same_directory_on(facts.rules, stands.as_str(), directory.as_str()))
}
