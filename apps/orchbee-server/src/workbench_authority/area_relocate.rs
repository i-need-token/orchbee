//! Moves a whole Area of a Workspace: docked beside another docked Area or along the layout's
//! edge, or an Area of Tabs out of the split tree into the floating window, and that window back
//! into the layout. The File Bar stays docked.

use orchbee_workbench_protocol::{
    AreaNode, FloatingArea, MAXIMUM_AREA_NODE_DEPTH, PanelOrientation, Snapshot,
    WorkbenchAreaReference, WorkbenchAreaRelocateDestination, WorkbenchAreaSlotId,
    WorkbenchAreaSplitId, WorkbenchPanelSplitDirection, WorkbenchRejectionReason as Reason,
    WorkbenchSplitRatio, WorkbenchWorkspaceId, Workspace, WorkspaceLayout,
};

use super::docked_area::{self, Beside, parse};
use super::{PlanFailure, WorkbenchAuthority, allocate, area_merge, floating_area};

/// What `area.relocate` decided.
pub(super) enum AreaRelocatePlan {
    Relocated,
    /// A Workspace Close is still removing the Areas the move rearranges.
    Busy,
}

impl WorkbenchAuthority {
    /// Plans `area.relocate` into `candidate`, advancing `last_identity` past the identities it
    /// takes. Typed refusals come before `Busy`.
    pub(super) fn plan_area_relocate(
        &self,
        candidate: &mut Snapshot,
        last_identity: &mut u128,
        workspace_id: &WorkbenchWorkspaceId,
        area: &WorkbenchAreaReference,
        destination: &WorkbenchAreaRelocateDestination,
    ) -> Result<AreaRelocatePlan, PlanFailure> {
        let workspace = candidate
            .navigation
            .workspace(workspace_id)
            .ok_or(PlanFailure::Rejected(Reason::WorkspaceUnavailable))?;
        if let WorkbenchAreaReference::Tabs {
            terminal_context_id,
        } = area
        {
            let owner = candidate
                .navigation
                .context_workspace(terminal_context_id)
                .ok_or(PlanFailure::Rejected(Reason::TerminalContextUnavailable))?;
            if &owner.workspace_id != workspace_id {
                return Err(PlanFailure::Rejected(Reason::AreaUnavailable));
            }
        }
        let count = match destination {
            WorkbenchAreaRelocateDestination::Edge { .. }
            | WorkbenchAreaRelocateDestination::SplitEdge { .. } => {
                docked_area::explicit_identity_count(workspace) + 3
            }
            WorkbenchAreaRelocateDestination::Float {} => {
                docked_area::explicit_identity_count(workspace)
            }
            WorkbenchAreaRelocateDestination::Layout {} => 3,
        };
        let top = allocate(*last_identity, count)?;
        // An Area of Tabs that floats joins the floating window the Workspace has.
        let joined = match (destination, area, floating_area::held(workspace)) {
            (
                WorkbenchAreaRelocateDestination::Float {},
                WorkbenchAreaReference::Tabs {
                    terminal_context_id,
                },
                Some(window),
            ) => Some((terminal_context_id, window.clone())),
            _ => None,
        };
        let moved = match &joined {
            Some(_) => workspace.clone(),
            None => relocated(candidate, workspace, area, destination, top)?,
        };
        let fenced = workspace
            .terminal_contexts()
            .into_iter()
            .any(|context| self.open_close_fences_context(context));
        if let Some((source, window)) = &joined {
            area_merge::merge(candidate, source, window)?;
        }
        if fenced
            || joined
                .as_ref()
                .is_some_and(|(source, _)| self.pending_terminal_covers_context(source))
        {
            return Ok(AreaRelocatePlan::Busy);
        }
        *candidate
            .navigation
            .workspaces
            .iter_mut()
            .find(|workspace| &workspace.workspace_id == workspace_id)
            .ok_or(PlanFailure::Internal)? = moved;
        *last_identity = top;
        Ok(AreaRelocatePlan::Relocated)
    }
}

/// `workspace` with its Area `area` moved to `destination`, from the identities that end at `top`.
fn relocated(
    snapshot: &Snapshot,
    workspace: &Workspace,
    area: &WorkbenchAreaReference,
    destination: &WorkbenchAreaRelocateDestination,
    top: u128,
) -> Result<Workspace, PlanFailure> {
    let mut moved = workspace.clone();
    match destination {
        WorkbenchAreaRelocateDestination::Edge { target, direction } => {
            let beside = Beside::resolve(snapshot, workspace, target.as_ref())?;
            dock_beside(&mut moved, area, &beside, *direction, top)?;
        }
        WorkbenchAreaRelocateDestination::SplitEdge {
            split_id,
            direction,
        } => {
            let beside = Beside::Split(split_id.clone());
            dock_beside(&mut moved, area, &beside, *direction, top)?;
        }
        WorkbenchAreaRelocateDestination::Float {} => {
            let WorkbenchAreaReference::Tabs {
                terminal_context_id,
            } = area
            else {
                return Err(PlanFailure::Rejected(Reason::AreaUnavailable));
            };
            let layout = docked_area::explicit(&mut moved, top)?;
            let leaf = leaf(layout, area)?;
            if layout.docked_terminal_contexts().len() == 1 {
                return Err(PlanFailure::Rejected(Reason::LastDockedArea));
            }
            layout.root.take(&leaf).ok_or(PlanFailure::Internal)?;
            layout.floating.push(FloatingArea::Tabs {
                terminal_context_id: terminal_context_id.clone(),
                raised: false,
            });
        }
        WorkbenchAreaRelocateDestination::Layout {} => {
            let layout = moved
                .layout
                .as_mut()
                .ok_or(PlanFailure::Rejected(Reason::AreaUnavailable))?;
            let leaf = leaf(layout, area)?;
            let index = floating_index(layout, &leaf)
                .ok_or(PlanFailure::Rejected(Reason::AreaUnavailable))?;
            layout.floating.remove(index);
            put_back(layout, leaf, top)?;
        }
    }
    Ok(moved)
}

/// Docks the Area `area` of `workspace` on the `direction` side of `beside`, a docked one leaving its
/// place first, from the identities that end at `top`.
fn dock_beside(
    workspace: &mut Workspace,
    area: &WorkbenchAreaReference,
    beside: &Beside,
    direction: WorkbenchPanelSplitDirection,
    top: u128,
) -> Result<(), PlanFailure> {
    let layout = docked_area::explicit(workspace, top - 3)?;
    let leaf = leaf(layout, area)?;
    if let Some(index) = floating_index(layout, &leaf) {
        layout.floating.remove(index);
        return docked_area::dock(layout, beside, leaf, direction, top);
    }
    // An Area onto its own edge, or the whole tree along its own, stays where it is.
    if beside.names(&leaf) || layout.root == leaf {
        return Err(PlanFailure::Rejected(Reason::AreaUnavailable));
    }
    let before = layout.root.clone();
    layout.root.take(&leaf).ok_or(PlanFailure::Internal)?;
    docked_area::dock(layout, beside, leaf, direction, top)?;
    if layout.root.arranged_as(&before) {
        return Err(PlanFailure::Rejected(Reason::AreaUnavailable));
    }
    Ok(())
}

/// Docks the floating window, the leaf `leaf`, in `layout` from the three identities that end at
/// `top`: as the rightmost docked Area at a third of the width, left of a File Bar at the right
/// edge.
fn put_back(layout: &mut WorkspaceLayout, leaf: AreaNode, top: u128) -> Result<(), PlanFailure> {
    let split_id = parse(WorkbenchAreaSplitId::parse, top - 2)?;
    let slot_ids = [
        parse(WorkbenchAreaSlotId::parse, top - 1)?,
        parse(WorkbenchAreaSlotId::parse, top)?,
    ];
    let docked = match &mut layout.root {
        AreaNode::Split {
            children,
            orientation: PanelOrientation::Horizontal,
            ..
        } if matches!(children[1].node, AreaNode::FileBar { .. }) => &mut children[0].node,
        AreaNode::Split {
            children,
            orientation: PanelOrientation::Horizontal,
            ..
        } if matches!(children[0].node, AreaNode::FileBar { .. }) => &mut children[1].node,
        root => root,
    };
    docked.dock(
        leaf,
        PanelOrientation::Horizontal,
        false,
        split_id.clone(),
        slot_ids,
    );
    *layout
        .root
        .split_ratio_mut(&split_id)
        .ok_or(PlanFailure::Internal)? =
        WorkbenchSplitRatio::new(2.0 / 3.0).map_err(|_| PlanFailure::Internal)?;
    if layout.root.depth() > MAXIMUM_AREA_NODE_DEPTH {
        return Err(PlanFailure::Rejected(Reason::ResourceLimit));
    }
    Ok(())
}

/// The leaf `area` names in `layout`, docked or the floating window.
fn leaf(layout: &WorkspaceLayout, area: &WorkbenchAreaReference) -> Result<AreaNode, PlanFailure> {
    Ok(match area {
        WorkbenchAreaReference::Tabs {
            terminal_context_id,
        } => AreaNode::Tabs {
            terminal_context_id: terminal_context_id.clone(),
        },
        WorkbenchAreaReference::FileBar {} => AreaNode::FileBar {
            area_id: layout
                .docked_file_bar()
                .ok_or(PlanFailure::Internal)?
                .clone(),
        },
    })
}

/// Where `leaf` stands among what floats over `layout`; none while it is docked.
fn floating_index(layout: &WorkspaceLayout, leaf: &AreaNode) -> Option<usize> {
    let AreaNode::Tabs {
        terminal_context_id,
    } = leaf
    else {
        return None;
    };
    layout
        .floating
        .iter()
        .position(|floating| floating.terminal_context_id() == Some(terminal_context_id))
}
