//! Shared canonical proof for Agent and metadata report submission.
use super::{Failure, FailureKind, results};
use crate::invocation::Target;
use orchbee_workbench_protocol::{
    PresentationBinding, Snapshot, TerminalPresentationId, WorkbenchPanelId,
};

/// The Panel `target` names with the binding of the terminal a report names: `presentation_id`,
/// one of its terminals, else the main terminal of the one terminal the Panel stands for.
pub(super) fn resolve(
    snapshot: &Snapshot,
    target: &Target,
    presentation_id: Option<&TerminalPresentationId>,
) -> Result<(WorkbenchPanelId, PresentationBinding), Failure> {
    let unavailable = || {
        Failure::new(FailureKind::Rejected).details(serde_json::Map::from_iter([
            ("stage".to_owned(), serde_json::json!("command")),
            ("reason".to_owned(), serde_json::json!("panel-unavailable")),
            ("revision".to_owned(), serde_json::json!(snapshot.revision)),
        ]))
    };
    let (panel, member) = match presentation_id {
        None => {
            let found = results::panel_terminal(snapshot, target)?;
            (found.located.panel, &found.terminal.primary_presentation)
        }
        Some(id) => {
            let panel = results::locate_panel(snapshot, target)?.panel;
            let member = panel
                .presentations()
                .find(|member| &member.presentation_id == id)
                .ok_or_else(unavailable)?;
            (panel, member)
        }
    };
    let binding = member.binding.clone().ok_or_else(unavailable)?;
    Ok((panel.panel_id.clone(), binding))
}
