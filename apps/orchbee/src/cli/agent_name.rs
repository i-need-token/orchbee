//! Agents by name. An Agent's name is the title of its terminal: the one a person or
//! `agent start --name` gave its Panel or child terminal. The snapshot holds it, so every machine
//! and every later version reads the same name. A title Orchbee derives itself is never a name.

use orchbee_workbench_protocol::{Presentation, Snapshot, WorkbenchPlacement};

/// Every terminal of the Session with the machine it runs on.
fn terminals(snapshot: &Snapshot) -> impl Iterator<Item = (&Presentation, WorkbenchPlacement)> {
    snapshot.terminal_contexts.iter().flat_map(|context| {
        let workspace = snapshot
            .navigation
            .context_placement(&context.terminal_context_id);
        context
            .tabs
            .iter()
            .flat_map(|tab| tab.root.panels())
            .flat_map(|panel| panel.presentations())
            .map(move |presentation| (presentation, presentation.placement(&workspace)))
    })
}

/// The name of the terminal `presentation`, where someone gave it one.
pub(super) fn of<'a>(snapshot: &'a Snapshot, presentation: &str) -> Option<&'a str> {
    terminals(snapshot)
        .find(|(candidate, _)| candidate.presentation_id.as_str() == presentation)
        .and_then(|(found, _)| found.custom_label.as_ref())
        .map(|label| label.as_str())
}

/// The machine the terminal `presentation` runs on.
pub(super) fn machine(snapshot: &Snapshot, presentation: &str) -> Option<WorkbenchPlacement> {
    terminals(snapshot)
        .find(|(candidate, _)| candidate.presentation_id.as_str() == presentation)
        .map(|(_, machine)| machine)
}

/// The terminals named exactly `name`.
pub(super) fn titled<'a>(snapshot: &'a Snapshot, name: &str) -> Vec<&'a str> {
    terminals(snapshot)
        .filter(|(presentation, _)| {
            presentation
                .custom_label
                .as_ref()
                .is_some_and(|label| label.as_str() == name)
        })
        .map(|(presentation, _)| presentation.presentation_id.as_str())
        .collect()
}
