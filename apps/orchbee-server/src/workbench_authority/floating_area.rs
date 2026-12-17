//! Opens the floating Area of Tabs that a moved Panel, content or Tab lands in, inside the Workspace
//! it leaves.

use super::{PlanFailure, identity};
use orchbee_workbench_protocol::{
    FileBarSide, FloatingArea, MAXIMUM_AREAS_PER_WORKSPACE, Snapshot, TerminalContext,
    WorkbenchAreaId, WorkbenchAreaSlotId, WorkbenchAreaSplitId, WorkbenchRejectionReason,
    WorkbenchTerminalContextId, Workspace, WorkspaceLayout,
};

/// The identities a new floating Area of `workspace` takes: its Tab and Terminal Context, and the
/// File Bar, split and two slots that make the implicit layout explicit while it has none.
pub(super) fn identity_count(workspace: &Workspace) -> Result<u128, PlanFailure> {
    if workspace.terminal_contexts().len() >= MAXIMUM_AREAS_PER_WORKSPACE {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::ResourceLimit,
        ));
    }
    Ok(if workspace.layout.is_some() { 2 } else { 6 })
}

/// The Terminal Context of the floating Area whose identities end at `last_identity`, which its
/// Tab takes.
pub(super) fn terminal_context_id(
    last_identity: u128,
) -> Result<WorkbenchTerminalContextId, PlanFailure> {
    parse(WorkbenchTerminalContextId::parse, last_identity - 1)
}

/// Adds an empty floating Area of Tabs to the Workspace holding `anchor`, from the identities that
/// end at `last_identity`, `raised` in every window when a command asks for that. A Workspace
/// without a layout first takes the one it shows: its one Area of Tabs with the File Bar on its
/// right.
pub(super) fn open(
    candidate: &mut Snapshot,
    anchor: &WorkbenchTerminalContextId,
    last_identity: u128,
    raised: bool,
) -> Result<WorkbenchTerminalContextId, PlanFailure> {
    open_below(candidate, anchor, last_identity - 1, raised)
}

/// Adds an empty floating Area of Tabs for Tabs that move in, as [`open`] does from the identities
/// that end at `last_identity`, which its Terminal Context takes since it opens no Tab of its own.
pub(super) fn open_for_tabs(
    candidate: &mut Snapshot,
    anchor: &WorkbenchTerminalContextId,
    last_identity: u128,
) -> Result<WorkbenchTerminalContextId, PlanFailure> {
    open_below(candidate, anchor, last_identity, false)
}

/// Opens the Area with the Terminal Context `context_identity` and takes the identities below it for
/// a layout the Workspace lacks.
fn open_below(
    candidate: &mut Snapshot,
    anchor: &WorkbenchTerminalContextId,
    context_identity: u128,
    raised: bool,
) -> Result<WorkbenchTerminalContextId, PlanFailure> {
    let terminal_context_id = parse(WorkbenchTerminalContextId::parse, context_identity)?;
    let workspace = candidate
        .navigation
        .workspaces
        .iter_mut()
        .find(|workspace| workspace.holds_terminal_context(anchor))
        .ok_or(PlanFailure::Internal)?;
    if workspace.layout.is_none() {
        workspace.layout = Some(WorkspaceLayout::single(
            workspace.terminal_context_id.clone(),
            parse(WorkbenchAreaId::parse, context_identity - 1)?,
            FileBarSide::Right,
            parse(WorkbenchAreaSplitId::parse, context_identity - 2)?,
            [
                parse(WorkbenchAreaSlotId::parse, context_identity - 3)?,
                parse(WorkbenchAreaSlotId::parse, context_identity - 4)?,
            ],
        ));
    }
    workspace
        .layout
        .as_mut()
        .ok_or(PlanFailure::Internal)?
        .floating
        .push(FloatingArea::Tabs {
            terminal_context_id: terminal_context_id.clone(),
            raised,
        });
    candidate.terminal_contexts.push(TerminalContext {
        groups: Vec::new(),
        tabs: Vec::new(),
        terminal_context_id: terminal_context_id.clone(),
    });
    Ok(terminal_context_id)
}

fn parse<T, E>(parse: impl FnOnce(&str) -> Result<T, E>, value: u128) -> Result<T, PlanFailure> {
    parse(&identity(value)).map_err(|_| PlanFailure::Internal)
}
