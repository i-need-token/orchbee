//! A Workspace's floating window: its one floating Area, which holds Tabs. What floats joins it, and
//! the first Panel, content or Tab to float opens it inside the Workspace it leaves. The File Bar
//! stays docked.

use super::{PlanFailure, allocate, area_merge, identity};
use orchbee_workbench_protocol::{
    AreaNode, FileBarSide, FloatingArea, MAXIMUM_AREAS_PER_WORKSPACE, PanelOrientation, Snapshot,
    TerminalContext, WorkbenchAreaId, WorkbenchAreaSlotId, WorkbenchAreaSplitId,
    WorkbenchRejectionReason, WorkbenchTerminalContextId, Workspace, WorkspaceLayout,
};

/// The floating window `workspace` has, which what floats there joins.
pub(super) fn held(workspace: &Workspace) -> Option<&WorkbenchTerminalContextId> {
    workspace
        .layout
        .as_ref()?
        .floating_terminal_contexts()
        .next()
}

/// Leaves every Workspace of `candidate` at most its floating window afloat: the Tabs of a later
/// floating Area join the oldest one, and a floating File Bar docks at its side, from the
/// identities after `last_identity`, which it advances. A template can hold such Areas, and
/// development builds stored them.
pub(super) fn gather(
    candidate: &mut Snapshot,
    last_identity: &mut u128,
) -> Result<(), PlanFailure> {
    let mut joining = Vec::new();
    for layout in candidate
        .navigation
        .workspaces
        .iter_mut()
        .filter_map(|workspace| workspace.layout.as_mut())
    {
        let mut window: Option<WorkbenchTerminalContextId> = None;
        for area in std::mem::take(&mut layout.floating) {
            match area {
                FloatingArea::Tabs {
                    terminal_context_id,
                    raised,
                } => {
                    if let Some(window) = &window {
                        joining.push((terminal_context_id, window.clone()));
                        continue;
                    }
                    window = Some(terminal_context_id.clone());
                    layout.floating.push(FloatingArea::Tabs {
                        terminal_context_id,
                        raised,
                    });
                }
                FloatingArea::FileBar { area_id, side } => {
                    let top = allocate(*last_identity, 3)?;
                    layout.root.dock(
                        None,
                        AreaNode::FileBar { area_id },
                        PanelOrientation::Horizontal,
                        side == FileBarSide::Left,
                        parse(WorkbenchAreaSplitId::parse, top - 2)?,
                        [
                            parse(WorkbenchAreaSlotId::parse, top - 1)?,
                            parse(WorkbenchAreaSlotId::parse, top)?,
                        ],
                    );
                    *last_identity = top;
                }
            }
        }
    }
    for (source, window) in joining {
        area_merge::join_tabs(candidate, &source, &window)?;
        candidate
            .terminal_contexts
            .retain(|context| context.terminal_context_id != source);
    }
    Ok(())
}

/// The identities the floating window takes as it opens in `workspace`: its Tab and Terminal
/// Context, and the File Bar, split and two slots that make the implicit layout explicit while it
/// has none.
pub(super) fn identity_count(workspace: &Workspace) -> Result<u128, PlanFailure> {
    if workspace.terminal_contexts().len() >= MAXIMUM_AREAS_PER_WORKSPACE {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::ResourceLimit,
        ));
    }
    Ok(if workspace.layout.is_some() { 2 } else { 6 })
}

/// The Terminal Context of the floating window that opens with the identities ending at
/// `last_identity`, which its Tab takes.
pub(super) fn terminal_context_id(
    last_identity: u128,
) -> Result<WorkbenchTerminalContextId, PlanFailure> {
    parse(WorkbenchTerminalContextId::parse, last_identity - 1)
}

/// Opens the floating window, empty, in the Workspace holding `anchor`, which has none, from the
/// identities that end at `last_identity`, `raised` in every window when a command asks for that. A
/// Workspace without a layout first takes the one it shows: its one Area of Tabs with the File Bar
/// on its right.
pub(super) fn open(
    candidate: &mut Snapshot,
    anchor: &WorkbenchTerminalContextId,
    last_identity: u128,
    raised: bool,
) -> Result<WorkbenchTerminalContextId, PlanFailure> {
    open_below(candidate, anchor, last_identity - 1, raised)
}

/// Opens the floating window for Tabs that move in, as [`open`] does from the identities that end at
/// `last_identity`, which its Terminal Context takes since it opens no Tab of its own.
pub(super) fn open_for_tabs(
    candidate: &mut Snapshot,
    anchor: &WorkbenchTerminalContextId,
    last_identity: u128,
) -> Result<WorkbenchTerminalContextId, PlanFailure> {
    open_below(candidate, anchor, last_identity, false)
}

/// Opens the window with the Terminal Context `context_identity` and takes the identities below it
/// for a layout the Workspace lacks.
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
