//! Pure routing over one canonical snapshot and one bounded Client observation.
use crate::{
    cli::{Failure, FailureKind, results},
    invocation::{ClientLayoutTarget, ClientNavigationTarget, MaximizeMode, Resource, Target},
};
use orchbee_workbench_protocol::{
    ClientViewAvailability, ClientViewIntent, ClientViewPhase, ClientViewRecord, Snapshot,
    TerminalPresentationId, WorkbenchClientId, WorkbenchContentId, WorkbenchPanelId,
    WorkbenchTabId, WorkbenchTerminalContextId,
};
use serde_json::{Map, json};

const FAILURE_SCHEMA: &str = "orchbee.cli.failure.client-control";

pub(in crate::cli) fn failure(
    kind: FailureKind,
    reason: &'static str,
    candidates: Vec<String>,
) -> Failure {
    Failure::new(kind)
        .failure_schema(FAILURE_SCHEMA)
        .details(Map::from_iter([
            ("stage".into(), json!("client-selection")),
            ("reason".into(), json!(reason)),
            ("candidates".into(), json!(candidates)),
        ]))
}

/// Publishes the reason a Client gave for refusing a read. A failure its owner already named, and
/// one no Client gave a reason for, keep their own contract.
pub(in crate::cli) fn client_refused(failure: Failure) -> Failure {
    match failure.client_refusal {
        Some(reason) if failure.details.is_none() && failure.failure_schema.is_none() => failure
            .failure_schema(FAILURE_SCHEMA)
            .details(Map::from_iter([
                ("stage".into(), json!("client-read")),
                ("reason".into(), json!("client-refused")),
                ("clientReason".into(), json!(reason)),
            ])),
        _ => failure,
    }
}

/// A selection failure naming `clients`, whose kinds its text names: a Desktop window or a TUI.
pub(in crate::cli) fn refusal(
    kind: FailureKind,
    reason: &'static str,
    clients: &[&ClientViewRecord],
) -> Failure {
    failure(
        kind,
        reason,
        clients
            .iter()
            .map(|client| client.client_id.to_string())
            .collect(),
    )
    .client_kinds(clients.iter().map(|client| client.client_kind).collect())
}

/// `client` reported no member of `panel`, which holds a terminal: it shows none of that Panel's
/// terminals, whatever the cause.
pub(in crate::cli) fn terminal_unavailable(
    client: &ClientViewRecord,
    panel: &WorkbenchPanelId,
) -> Failure {
    failure(
        FailureKind::NotFound,
        "client-terminal-unavailable",
        vec![client.client_id.to_string()],
    )
    .client_panel(client.client_kind, panel.to_string())
}
/// The Client a command addresses: the one `explicit` names; else, for a command run in a terminal,
/// the one current view that focuses the caller's Panel, or failing that the one whose Areas of Tabs
/// show the Panel's Tab; else the sole current view. Several equally matching views are ambiguous.
pub(in crate::cli) fn select<'a>(
    clients: &'a [ClientViewRecord],
    explicit: Option<&WorkbenchClientId>,
    caller: Option<&Target>,
    snapshot: &Snapshot,
) -> Result<&'a ClientViewRecord, Failure> {
    if let Some(id) = explicit {
        let client = clients
            .iter()
            .find(|client| &client.client_id == id)
            .ok_or_else(|| failure(FailureKind::NotFound, "client-not-found", vec![]))?;
        if client.availability != ClientViewAvailability::Current {
            return Err(refusal(
                FailureKind::ServiceUnavailable,
                "client-stale",
                &[client],
            ));
        }
        return Ok(client);
    }
    let current = clients
        .iter()
        .filter(|client| client.availability == ClientViewAvailability::Current);
    let candidates: Vec<_> = match caller {
        None => current.collect(),
        Some(caller) => {
            let focusing: Vec<_> = current
                .clone()
                .filter(|client| focuses(client, caller))
                .collect();
            if focusing.is_empty() {
                let tab = results::panel_entries(snapshot)
                    .into_iter()
                    .find(|(panel, ..)| panel.as_str() == caller.text())
                    .map(|(_, _, tab)| &tab.tab_id);
                current
                    .filter(|client| tab.is_some_and(|tab| shows(client, tab)))
                    .collect()
            } else {
                focusing
            }
        }
    };
    match candidates.as_slice() {
        [client] => Ok(client),
        [] => Err(failure(FailureKind::NotFound, "client-not-found", vec![])),
        _ => Err(refusal(
            FailureKind::Ambiguous,
            "client-ambiguous",
            &candidates,
        )),
    }
}

/// Whether `client`'s view focuses the caller's Panel.
pub(in crate::cli) fn focuses(client: &ClientViewRecord, caller: &Target) -> bool {
    client
        .view
        .selection
        .as_ref()
        .and_then(|selection| selection.panel_id.as_ref())
        .is_some_and(|panel| panel.as_str() == caller.text())
}

/// Whether one of `client`'s Areas of Tabs shows `tab`, as its view's shown Tabs name it, or as the
/// selection of a view that names none does.
fn shows(client: &ClientViewRecord, tab: &WorkbenchTabId) -> bool {
    match &client.view.shown_tab_ids {
        Some(shown) => shown.ids().contains(tab),
        None => client
            .view
            .selection
            .as_ref()
            .is_some_and(|selection| selection.tab_id.as_ref() == Some(tab)),
    }
}
/// A read must not silently follow a moved Panel away from the observed Client location.
pub(in crate::cli) fn current_panel(
    client: &ClientViewRecord,
    snapshot: &Snapshot,
) -> Result<Target, Failure> {
    selected_panel(client, snapshot, false)
}

/// Read-only Panel projections may observe a stable Busy Client, including history mode.
pub(in crate::cli) fn observed_panel(
    client: &ClientViewRecord,
    snapshot: &Snapshot,
) -> Result<Target, Failure> {
    selected_panel(client, snapshot, true)
}

fn selected_panel(
    client: &ClientViewRecord,
    snapshot: &Snapshot,
    allow_busy: bool,
) -> Result<Target, Failure> {
    if client.view.phase != ClientViewPhase::Ready
        && !(allow_busy && client.view.phase == ClientViewPhase::Busy)
    {
        return Err(refusal(
            FailureKind::ServiceUnavailable,
            "client-not-ready",
            &[client],
        ));
    }
    let selected = client.view.selection.as_ref();
    let panel = selected.and_then(|selected| selected.panel_id.as_ref());
    if let (Some(selected), Some(panel)) = (selected, panel)
        && results::panel_entries(snapshot)
            .into_iter()
            .any(|(id, context, tab)| {
                id == panel
                    && context.terminal_context_id == selected.terminal_context_id
                    && Some(&tab.tab_id) == selected.tab_id.as_ref()
            })
    {
        return Ok(Target::Id(panel.to_string()));
    }
    Err(refusal(
        FailureKind::NotFound,
        "client-panel-unavailable",
        &[client],
    ))
}

pub(in crate::cli) fn intent(
    target: &ClientNavigationTarget,
    client: &ClientViewRecord,
    caller: Option<&Target>,
    snapshot: &Snapshot,
) -> Result<ClientViewIntent, Failure> {
    match target {
        // The Windows preflight must resolve Agent observations before pure routing.
        ClientNavigationTarget::Agent(_) => Err(Failure::new(FailureKind::InternalFailure)),
        ClientNavigationTarget::SetSplitRatio {
            target,
            path,
            ratio,
        } => {
            let resolved = match target {
                ClientLayoutTarget::Tab(target) => intent(
                    &ClientNavigationTarget::Tab(target.clone()),
                    client,
                    caller,
                    snapshot,
                )?,
                ClientLayoutTarget::Panel(target) => intent(
                    &ClientNavigationTarget::Panel(target.clone()),
                    client,
                    caller,
                    snapshot,
                )?,
            };
            let (terminal_context_id, tab_id) = match resolved {
                ClientViewIntent::Tab {
                    terminal_context_id,
                    tab_id,
                }
                | ClientViewIntent::Panel {
                    terminal_context_id,
                    tab_id,
                    ..
                } => (terminal_context_id, tab_id),
                // This handler implements its own ClientView intent subset; other intents belong to their feature handlers.
                _ => unreachable!("resolved exact Tab or Panel"),
            };
            Ok(ClientViewIntent::SetSplitRatio {
                terminal_context_id,
                tab_id,
                path: path.clone(),
                ratio: *ratio,
                expected_split: None,
            })
        }
        ClientNavigationTarget::Workspace(target) => {
            let workspace = results::resolve_or_fail(
                snapshot.navigation.workspaces.iter().map(|workspace| {
                    (
                        workspace.workspace_id.as_str(),
                        workspace.label.as_str(),
                        workspace,
                    )
                }),
                target,
                Resource::Workspace,
            )?;
            Ok(ClientViewIntent::Context {
                terminal_context_id: workspace.terminal_context_id.clone(),
            })
        }
        ClientNavigationTarget::Terminal(target) => {
            let row = results::terminal_select(snapshot, target)?;
            let invalid = |_| Failure::new(FailureKind::ProtocolInvalid);
            Ok(ClientViewIntent::TerminalFocus {
                terminal_context_id: WorkbenchTerminalContextId::parse(&row.terminal_context_id)
                    .map_err(invalid)?,
                tab_id: WorkbenchTabId::parse(&row.tab_id).map_err(invalid)?,
                panel_id: WorkbenchPanelId::parse(&row.panel_id).map_err(invalid)?,
                presentation_id: TerminalPresentationId::parse(&row.presentation_id)
                    .map_err(invalid)?,
            })
        }
        ClientNavigationTarget::Content(target) => {
            let located = results::locate_content(snapshot, target)?;
            Ok(ClientViewIntent::ContentFocus {
                terminal_context_id: located.context.terminal_context_id.clone(),
                tab_id: located.tab.tab_id.clone(),
                panel_id: located.panel.panel_id.clone(),
                content_id: WorkbenchContentId::parse(located.panel.content.identity())
                    .map_err(|_| Failure::new(FailureKind::ProtocolInvalid))?,
            })
        }
        ClientNavigationTarget::Tab(target) => {
            let (context, tab) = results::resolve_or_fail(
                snapshot.terminal_contexts.iter().flat_map(|context| {
                    context.tabs.iter().enumerate().map(move |(position, tab)| {
                        (
                            tab.tab_id.as_str(),
                            tab.display_label(position),
                            (context, tab),
                        )
                    })
                }),
                target,
                Resource::Tab,
            )?;
            Ok(ClientViewIntent::Tab {
                terminal_context_id: context.terminal_context_id.clone(),
                tab_id: tab.tab_id.clone(),
            })
        }
        ClientNavigationTarget::Resize {
            target: explicit, ..
        }
        | ClientNavigationTarget::Layout {
            target: explicit, ..
        }
        | ClientNavigationTarget::FocusDirection {
            target: explicit, ..
        }
        | ClientNavigationTarget::Panel(explicit)
        | ClientNavigationTarget::Maximize {
            target: explicit, ..
        } => {
            let current = client
                .view
                .selection
                .as_ref()
                .and_then(|selection| selection.panel_id.as_ref())
                .map(|panel| Target::Id(panel.to_string()));
            let target_panel = explicit
                .as_ref()
                .or(caller)
                .or(current.as_ref())
                .ok_or_else(|| {
                    refusal(FailureKind::NotFound, "client-panel-unavailable", &[client])
                })?;
            let (panel, context, tab) = results::resolve_or_fail(
                results::panel_entries(snapshot)
                    .into_iter()
                    .map(|(panel, context, tab)| (panel.as_str(), "", (panel, context, tab))),
                target_panel,
                Resource::Panel,
            )?;
            let context_id = context.terminal_context_id.clone();
            let tab_id = tab.tab_id.clone();
            let panel_id = panel.clone();
            if let ClientNavigationTarget::Resize {
                direction, amount, ..
            } = target
            {
                return Ok(ClientViewIntent::Resize {
                    terminal_context_id: context_id,
                    tab_id,
                    panel_id,
                    direction: *direction,
                    amount: *amount,
                });
            }
            if let ClientNavigationTarget::FocusDirection { direction, .. } = target {
                return Ok(ClientViewIntent::FocusDirection {
                    terminal_context_id: context_id,
                    tab_id,
                    panel_id,
                    direction: *direction,
                    across_areas: false,
                });
            }
            if matches!(target, ClientNavigationTarget::Layout { .. }) {
                return Ok(ClientViewIntent::Layout {
                    terminal_context_id: context_id,
                    tab_id,
                    panel_id,
                });
            }
            if let ClientNavigationTarget::Maximize { mode, .. } = target {
                if *mode == MaximizeMode::Toggle {
                    return Ok(ClientViewIntent::ToggleZoom {
                        terminal_context_id: context_id,
                        tab_id,
                        panel_id,
                    });
                }
                let enabled = *mode == MaximizeMode::On;
                Ok(ClientViewIntent::Zoom {
                    terminal_context_id: context_id,
                    tab_id,
                    panel_id,
                    enabled,
                })
            } else {
                Ok(ClientViewIntent::Panel {
                    terminal_context_id: context_id,
                    tab_id,
                    panel_id,
                })
            }
        }
    }
}
