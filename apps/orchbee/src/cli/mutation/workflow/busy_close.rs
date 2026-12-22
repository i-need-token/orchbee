//! A close the Session refuses because another operation still holds one of its terminals: a wider
//! Close, such as its Tab's, ends them already, or one of them is still starting. It says which
//! refusals those are, how long the close is submitted again, and when its target has gone with the
//! other Close. It submits nothing itself.

use std::time::Duration;

use orchbee_workbench_protocol::{Snapshot, WorkbenchAction};

use super::{Failure, FailureKind, Receipt, Resolved, receipt};

/// How long such a close is submitted again when its command names no timeout: longer than a
/// closing program's grace and the steps that follow it.
pub(super) const WAIT: Duration = Duration::from_secs(30);

/// Whether `failure` refused the close `action` that way, before any effect.
pub(super) fn held(action: &WorkbenchAction, failure: &Failure) -> bool {
    matches!(
        action,
        WorkbenchAction::TabClose { .. }
            | WorkbenchAction::WorkspaceClose { .. }
            | WorkbenchAction::PanelClose { .. }
            | WorkbenchAction::ContentClose { .. }
    ) && failure.kind == FailureKind::ServiceUnavailable
        && failure
            .details
            .as_ref()
            .and_then(|details| details.get("reason"))
            .and_then(serde_json::Value::as_str)
            == Some("terminal-busy")
}

/// The receipt of the close `resolved` once `now` no longer shows its target, which `before` still
/// did: another Close removed it, so there is nothing left to change.
pub(super) fn gone(resolved: &Resolved, before: &Snapshot, now: &Snapshot) -> Option<Receipt> {
    let (action, ids) = target(&resolved.action, before)?;
    if target(&resolved.action, now).is_some() {
        return None;
    }
    Some(ids.into_iter().fold(
        receipt(resolved, action, "unchanged").revision(now.revision),
        |receipt, (name, id)| receipt.id(name, id),
    ))
}

/// The name of a close and the identities its receipt gives, while `snapshot` shows its target.
fn target<'a>(
    action: &'a WorkbenchAction,
    snapshot: &'a Snapshot,
) -> Option<(&'static str, Vec<(&'static str, &'a str)>)> {
    let tabs = || {
        snapshot
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
    };
    let panels = || tabs().flat_map(|tab| tab.root.panels());
    match action {
        WorkbenchAction::TabClose {
            terminal_context_id,
            tab_id,
            ..
        } => tabs().any(|tab| &tab.tab_id == tab_id).then(|| {
            (
                "tab.close",
                vec![
                    ("terminalContextId", terminal_context_id.as_str()),
                    ("tabId", tab_id.as_str()),
                ],
            )
        }),
        WorkbenchAction::WorkspaceClose { workspace_id, .. } => snapshot
            .navigation
            .workspace(workspace_id)
            .map(|workspace| {
                (
                    "workspace.close",
                    vec![
                        ("workspaceId", workspace_id.as_str()),
                        ("terminalContextId", workspace.terminal_context_id.as_str()),
                    ],
                )
            }),
        WorkbenchAction::PanelClose {
            terminal_context_id,
            tab_id,
            panel_id,
            presentation_id,
            ..
        } => {
            let mut ids = vec![
                ("terminalContextId", terminal_context_id.as_str()),
                ("tabId", tab_id.as_str()),
                ("panelId", panel_id.as_str()),
            ];
            match presentation_id {
                None => panels()
                    .any(|panel| &panel.panel_id == panel_id)
                    .then_some(("panel.close", ids)),
                Some(child) => {
                    ids.push(("presentationId", child.as_str()));
                    panels()
                        .flat_map(|panel| panel.terminals())
                        .flat_map(|terminal| &terminal.child_presentations)
                        .any(|presentation| &presentation.presentation_id == child)
                        .then_some(("terminal.close", ids))
                }
            }
        }
        WorkbenchAction::ContentClose {
            terminal_context_id,
            tab_id,
            panel_id,
            content_id,
            ..
        } => panels()
            .any(|panel| panel.holds_content(content_id.as_str()))
            .then(|| {
                (
                    "content.close",
                    vec![
                        ("contentId", content_id.as_str()),
                        ("terminalContextId", terminal_context_id.as_str()),
                        ("tabId", tab_id.as_str()),
                        ("panelId", panel_id.as_str()),
                    ],
                )
            }),
        // Every other action has receipts of its own and never waits this way.
        _ => None,
    }
}
