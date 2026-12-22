//! Whose path rules a terminal's reported directory follows: those of the machine that runs it.

use orchbee_terminal_protocol::TerminalProcessInfo;
use orchbee_workbench_protocol::{Snapshot, TerminalPresentationId, WorkbenchTerminalContextId};

/// Whether the terminal of `presentation` in `context` runs on this computer. One that names no
/// machine runs on the Session's, which is another one for a command a remote node's terminal runs.
#[must_use]
pub fn runs_here(
    snapshot: &Snapshot,
    context: &WorkbenchTerminalContextId,
    presentation: &TerminalPresentationId,
) -> bool {
    let workspace = snapshot.navigation.context_placement(context);
    snapshot
        .terminal_contexts
        .iter()
        .find(|found| &found.terminal_context_id == context)
        .into_iter()
        .flat_map(|found| &found.tabs)
        .flat_map(|tab| tab.root.panels())
        .flat_map(|panel| panel.presentations())
        .find(|found| &found.presentation_id == presentation)
        .is_some_and(|found| found.placement(&workspace).machine().is_none())
        && !crate::local_activation::in_remote_node()
}

/// The directory a terminal reported as `value`, an OSC 7 report or a process directory: read by
/// this computer's rules for a terminal that runs `here`, else by those the processes in `sample`,
/// that terminal's own, show. None while no process of a terminal elsewhere shows its directory,
/// since nothing else tells which rules its machine follows.
#[must_use]
pub fn reported_directory(
    value: &str,
    here: bool,
    sample: Option<&TerminalProcessInfo>,
) -> Option<String> {
    if here {
        return orchbee_local_runtime::reported_directory(value);
    }
    let spelled = sample?
        .processes
        .iter()
        .find_map(|process| process.current_directory.as_deref())?;
    orchbee_local_runtime::other_machine_reported_directory(value, spelled)
}
