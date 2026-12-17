//! Moves a whole Area of a Workspace: docked beside another docked Area or along the layout's
//! edge, out of the split tree to float, or from floating back into the layout.

use orchbee_workbench_protocol::{
    AreaNode, FileBarSide, FloatingArea, MAXIMUM_AREA_NODE_DEPTH, PanelOrientation, Snapshot,
    WorkbenchAreaReference, WorkbenchAreaRelocateDestination, WorkbenchAreaSlotId,
    WorkbenchAreaSplitId, WorkbenchRejectionReason as Reason, WorkbenchSplitRatio,
    WorkbenchWorkspaceId, Workspace, WorkspaceLayout,
};

use super::docked_area::{self, Beside, parse};
use super::{PlanFailure, WorkbenchAuthority, allocate};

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
            WorkbenchAreaRelocateDestination::Edge { .. } => {
                docked_area::explicit_identity_count(workspace) + 3
            }
            WorkbenchAreaRelocateDestination::Float {} => {
                docked_area::explicit_identity_count(workspace)
            }
            WorkbenchAreaRelocateDestination::Layout {} => 3,
        };
        let top = allocate(*last_identity, count)?;
        let moved = relocated(candidate, workspace, area, destination, top)?;
        if workspace
            .terminal_contexts()
            .into_iter()
            .any(|context| self.open_close_fences_context(context))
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
            let layout = docked_area::explicit(&mut moved, top - 3)?;
            let leaf = leaf(layout, area)?;
            if let Some(index) = floating_index(layout, &leaf) {
                layout.floating.remove(index);
                docked_area::dock(layout, &beside, leaf, *direction, top)?;
            } else {
                // An Area onto its own edge, or the whole tree along its own, stays where it is.
                if beside.names(&leaf) || layout.root == leaf {
                    return Err(PlanFailure::Rejected(Reason::AreaUnavailable));
                }
                let before = layout.root.clone();
                layout.root.take(&leaf).ok_or(PlanFailure::Internal)?;
                docked_area::dock(layout, &beside, leaf, *direction, top)?;
                if layout.root.arranged_as(&before) {
                    return Err(PlanFailure::Rejected(Reason::AreaUnavailable));
                }
            }
        }
        WorkbenchAreaRelocateDestination::Float {} => {
            let layout = docked_area::explicit(&mut moved, top)?;
            let leaf = leaf(layout, area)?;
            if floating_index(layout, &leaf).is_some() {
                return Err(PlanFailure::Rejected(Reason::AreaUnavailable));
            }
            if matches!(leaf, AreaNode::Tabs { .. }) && layout.docked_terminal_contexts().len() == 1
            {
                return Err(PlanFailure::Rejected(Reason::LastDockedArea));
            }
            let side = layout.root.side(&leaf).ok_or(PlanFailure::Internal)?;
            layout.root.take(&leaf).ok_or(PlanFailure::Internal)?;
            layout.floating.push(match leaf {
                AreaNode::Tabs {
                    terminal_context_id,
                } => FloatingArea::Tabs {
                    terminal_context_id,
                    raised: false,
                },
                AreaNode::FileBar { area_id } => FloatingArea::FileBar { area_id, side },
                AreaNode::Split { .. } => return Err(PlanFailure::Internal),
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
            let floating = layout.floating.remove(index);
            put_back(layout, floating, leaf, top)?;
        }
    }
    Ok(moved)
}

/// Docks the floating Area `floating`, the leaf `leaf`, back in `layout` from the three identities
/// that end at `top`: the File Bar along the edge of its side at even shares, an Area of Tabs as
/// the rightmost docked Area at a third of the width, left of a File Bar at the right edge.
fn put_back(
    layout: &mut WorkspaceLayout,
    floating: FloatingArea,
    leaf: AreaNode,
    top: u128,
) -> Result<(), PlanFailure> {
    let split_id = parse(WorkbenchAreaSplitId::parse, top - 2)?;
    let slot_ids = [
        parse(WorkbenchAreaSlotId::parse, top - 1)?,
        parse(WorkbenchAreaSlotId::parse, top)?,
    ];
    match floating {
        FloatingArea::FileBar { side, .. } => {
            layout.root.dock(
                None,
                leaf,
                PanelOrientation::Horizontal,
                side == FileBarSide::Left,
                split_id,
                slot_ids,
            );
        }
        FloatingArea::Tabs { .. } => {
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
                None,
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
        }
    }
    if layout.root.depth() > MAXIMUM_AREA_NODE_DEPTH {
        return Err(PlanFailure::Rejected(Reason::ResourceLimit));
    }
    Ok(())
}

/// The leaf `area` names in `layout`, docked or floating.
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
                .or_else(|| {
                    layout.floating.iter().find_map(|floating| match floating {
                        FloatingArea::FileBar { area_id, .. } => Some(area_id),
                        FloatingArea::Tabs { .. } => None,
                    })
                })
                .ok_or(PlanFailure::Internal)?
                .clone(),
        },
    })
}

/// Where `leaf` stands among the floating Areas of `layout`; none while it is docked.
fn floating_index(layout: &WorkspaceLayout, leaf: &AreaNode) -> Option<usize> {
    layout
        .floating
        .iter()
        .position(|floating| match (floating, leaf) {
            (
                FloatingArea::Tabs {
                    terminal_context_id,
                    ..
                },
                AreaNode::Tabs {
                    terminal_context_id: docked,
                },
            ) => terminal_context_id == docked,
            (FloatingArea::FileBar { area_id, .. }, AreaNode::FileBar { area_id: docked }) => {
                area_id == docked
            }
            _ => false,
        })
}
