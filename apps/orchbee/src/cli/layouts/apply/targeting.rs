//! Resolve explicit destination authority; exported identifiers never route application.
use super::error;
use crate::{
    cli::{Failure, FailureKind, caller_context::CallerTerminal, results},
    invocation::{LayoutApplyCommand, LayoutTabDestination, Resource, TabContext, Target},
};
use orchbee_workbench_protocol::{
    ClientViewRecord, Snapshot, Tab, WorkbenchLabel, WorkbenchPanelId, WorkbenchTerminalContextId,
    WorkbenchWorkspaceId, WorkbenchWorkspaceLayoutTemplate,
};

/// What one application changes, as the first snapshot resolves it.
pub(super) enum Destination<'a> {
    Tab(Box<NewTab>),
    /// The Workspace whose whole layout `layout` replaces.
    Workspace {
        workspace_id: WorkbenchWorkspaceId,
        layout: &'a WorkbenchWorkspaceLayoutTemplate,
    },
}

pub(super) struct NewTab {
    pub(super) context: WorkbenchTerminalContextId,
    /// The Tab it replaces, as last read, until that has closed.
    pub(super) old: Option<Tab>,
    pub(super) label: WorkbenchLabel,
    pub(super) automatic: bool,
    pub(super) focus: bool,
    /// The Panel in the destination Area whose directory a new Tab starts in when the layout names
    /// none: the caller's, else the selected Client's focused one.
    pub(super) source: Option<WorkbenchPanelId>,
}
/// The Workspace `target` names, unless the command runs in one of its terminals: the replacement
/// would end it there, with no terminal of the new layout started.
pub(super) fn workspace(
    target: &Target,
    snapshot: &Snapshot,
    caller: Option<&CallerTerminal>,
) -> Result<WorkbenchWorkspaceId, Failure> {
    let workspace = results::resolve_workspace(snapshot, target)?;
    let own = caller.is_some_and(|caller| {
        results::terminal_rows(snapshot).iter().any(|row| {
            caller.binds(row)
                && workspace
                    .terminal_contexts()
                    .iter()
                    .any(|context| context.as_str() == row.terminal_context_id)
        })
    });
    if own {
        return Err(error(FailureKind::InvalidUsage, "own-workspace"));
    }
    Ok(workspace.workspace_id.clone())
}

/// Where the new Tab goes. Without a destination it opens in the caller's Area of Tabs, else in the
/// selected Client's focused one.
pub(super) fn tab(
    command: &LayoutApplyCommand,
    destination: &LayoutTabDestination,
    snapshot: &Snapshot,
    client: Option<&ClientViewRecord>,
    caller: Option<&Target>,
) -> Result<NewTab, Failure> {
    let selected = client.and_then(|client| client.view.selection.as_ref());
    let caller = caller.and_then(|caller| {
        results::panel_entries(snapshot)
            .into_iter()
            .find(|(panel, ..)| panel.as_str() == caller.text())
            .map(|(panel, context, _)| (panel, &context.terminal_context_id))
    });
    let (context, old) = match destination {
        LayoutTabDestination::Replace(target) => {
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
        LayoutTabDestination::New(context) => {
            let context = match context {
                Some(TabContext::Workspace(target)) => {
                    results::resolve_workspace(snapshot, target)?
                        .terminal_context_id
                        .clone()
                }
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
    Ok(NewTab {
        context,
        old,
        label,
        automatic,
        focus,
        source,
    })
}
