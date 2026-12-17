//! Resolve explicit destination authority; exported identifiers never route application.
use super::error;
use crate::{
    cli::{Failure, FailureKind, results},
    invocation::{LayoutApplyCommand, LayoutDestination, Resource, TabContext, Target},
};
use orchbee_workbench_protocol::{
    ClientViewRecord, Snapshot, Tab, WorkbenchLabel, WorkbenchPanelId, WorkbenchTerminalContextId,
};
pub(super) struct Destination {
    pub(super) context: WorkbenchTerminalContextId,
    pub(super) old: Option<Tab>,
    pub(super) label: WorkbenchLabel,
    pub(super) automatic: bool,
    pub(super) focus: bool,
    /// The Panel in the destination Area whose directory a new Tab starts in when the layout names
    /// none: the caller's, else the selected Client's focused one.
    pub(super) source: Option<WorkbenchPanelId>,
}
/// Where the layout goes. A new Tab without a destination opens in the caller's Area of Tabs, else
/// in the selected Client's focused one.
pub(super) fn resolve(
    command: &LayoutApplyCommand,
    snapshot: &Snapshot,
    client: Option<&ClientViewRecord>,
    caller: Option<&Target>,
) -> Result<Destination, Failure> {
    let selected = client.and_then(|client| client.view.selection.as_ref());
    let caller = caller.and_then(|caller| {
        results::panel_entries(snapshot)
            .into_iter()
            .find(|(panel, ..)| panel.as_str() == caller.text())
            .map(|(panel, context, _)| (panel, &context.terminal_context_id))
    });
    let (context, old) = match &command.destination {
        LayoutDestination::Replace(target) => {
            let (context, tab) = results::resolve_or_fail(
                snapshot.terminal_contexts.iter().flat_map(|context| {
                    context.tabs.iter().enumerate().map(move |(index, tab)| {
                        (
                            tab.tab_id.as_str(),
                            tab.display_label(index),
                            (context, tab),
                        )
                    })
                }),
                target,
                Resource::Tab,
            )?;
            (context.terminal_context_id.clone(), Some(tab.clone()))
        }
        LayoutDestination::New(context) => {
            let context = match context {
                Some(TabContext::Workspace(target)) => results::resolve_or_fail(
                    snapshot.navigation.workspaces.iter().map(|workspace| {
                        (
                            workspace.workspace_id.as_str(),
                            workspace.label.as_str(),
                            workspace,
                        )
                    }),
                    target,
                    Resource::Workspace,
                )?
                .terminal_context_id
                .clone(),
                Some(TabContext::Area(id)) => id.clone(),
                None => match caller {
                    Some((_, context)) => context.clone(),
                    None => selected
                        .ok_or_else(|| error(FailureKind::NotFound, "destination-unavailable"))?
                        .terminal_context_id
                        .clone(),
                },
            };
            (context, None)
        }
    };
    // Replacing a Tab would close a Panel that applying a layout cannot open again.
    if old
        .as_ref()
        .is_some_and(|tab| !super::super::model::terminals_only(&tab.root))
    {
        return Err(error(
            FailureKind::Denied,
            super::super::model::CONTENT_UNSUPPORTED,
        ));
    }
    let destination = snapshot
        .terminal_contexts
        .iter()
        .find(|entry| entry.terminal_context_id == context)
        .ok_or_else(|| error(FailureKind::NotFound, "destination-unavailable"))?;
    let label = command.label.clone().or_else(|| {
        old.as_ref()
            .filter(|tab| !tab.automatic_label)
            .and_then(|tab| WorkbenchLabel::parse(&tab.label).ok())
    });
    let automatic = label.is_none();
    let label = label
        .map(Ok)
        .unwrap_or_else(|| WorkbenchLabel::parse(&(destination.tabs.len() + 1).to_string()))
        .map_err(|_| error(FailureKind::InvalidUsage, "invalid-layout"))?;
    let focus = command.focus
        || old.as_ref().is_some_and(|old| {
            selected.is_some_and(|selection| selection.tab_id.as_ref() == Some(&old.tab_id))
        });
    let source = match caller {
        Some((panel, area)) if *area == context => Some(panel.clone()),
        _ => selected
            .filter(|selection| selection.terminal_context_id == context)
            .and_then(|selection| selection.panel_id.clone()),
    };
    Ok(Destination {
        context,
        old,
        label,
        automatic,
        focus,
        source,
    })
}
