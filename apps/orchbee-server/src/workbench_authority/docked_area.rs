//! Places Areas in a Workspace's split tree: resolves the docked Area a move goes beside, gives a
//! Workspace without a layout the one it shows, and docks an Area on one side of another docked
//! Area or along the layout's edge.

use orchbee_workbench_protocol::{
    AreaNode, FileBarSide, MAXIMUM_AREA_NODE_DEPTH, Snapshot, WorkbenchAreaId,
    WorkbenchAreaReference, WorkbenchAreaSlotId, WorkbenchAreaSplitId,
    WorkbenchPanelSplitDirection, WorkbenchRejectionReason, WorkbenchTerminalContextId, Workspace,
    WorkspaceLayout,
};

use super::terminal_panel_relocate::{move_inserts_before, move_orientation};
use super::{PlanFailure, identity};

/// The docked Area a move goes beside: an Area of Tabs or the File Bar the split tree holds, or
/// the whole tree.
pub(super) enum Beside {
    Layout,
    Tabs(WorkbenchTerminalContextId),
    FileBar,
}

impl Beside {
    /// Resolves `target` among the docked Areas of `workspace`; none is the whole layout. An Area
    /// of Tabs that no Workspace holds is `terminal-context-unavailable`, and an Area that is not
    /// docked in `workspace`, `area-unavailable`. A Workspace without a layout docks its one Area
    /// of Tabs and the File Bar.
    pub(super) fn resolve(
        snapshot: &Snapshot,
        workspace: &Workspace,
        target: Option<&WorkbenchAreaReference>,
    ) -> Result<Self, PlanFailure> {
        let docked = match target {
            None => return Ok(Self::Layout),
            Some(WorkbenchAreaReference::Tabs {
                terminal_context_id,
            }) => {
                if snapshot
                    .navigation
                    .context_workspace(terminal_context_id)
                    .is_none()
                {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::TerminalContextUnavailable,
                    ));
                }
                let docked = match &workspace.layout {
                    None => &workspace.terminal_context_id == terminal_context_id,
                    Some(layout) => layout.root.holds(&AreaNode::Tabs {
                        terminal_context_id: terminal_context_id.clone(),
                    }),
                };
                docked.then(|| Self::Tabs(terminal_context_id.clone()))
            }
            Some(WorkbenchAreaReference::FileBar {}) => workspace
                .layout
                .as_ref()
                .is_none_or(|layout| layout.docked_file_bar().is_some())
                .then_some(Self::FileBar),
        };
        docked.ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::AreaUnavailable,
        ))
    }

    /// Whether it names the Area `leaf`.
    pub(super) fn names(&self, leaf: &AreaNode) -> bool {
        match (self, leaf) {
            (
                Self::Tabs(identity),
                AreaNode::Tabs {
                    terminal_context_id,
                },
            ) => identity == terminal_context_id,
            (Self::FileBar, AreaNode::FileBar { .. }) => true,
            _ => false,
        }
    }

    /// The leaf of `layout` it names; none for the whole tree.
    fn leaf(&self, layout: &WorkspaceLayout) -> Result<Option<AreaNode>, PlanFailure> {
        Ok(match self {
            Self::Layout => None,
            Self::Tabs(terminal_context_id) => Some(AreaNode::Tabs {
                terminal_context_id: terminal_context_id.clone(),
            }),
            Self::FileBar => Some(AreaNode::FileBar {
                area_id: layout
                    .docked_file_bar()
                    .ok_or(PlanFailure::Internal)?
                    .clone(),
            }),
        })
    }
}

/// The identities [`explicit`] takes for a Workspace without a layout.
pub(super) const fn explicit_identity_count(workspace: &Workspace) -> u128 {
    if workspace.layout.is_some() { 0 } else { 4 }
}

/// The layout of `workspace`, first giving a Workspace without one the layout it shows, its one
/// Area of Tabs with the File Bar on its right, from the identities that end at `last_identity`.
pub(super) fn explicit(
    workspace: &mut Workspace,
    last_identity: u128,
) -> Result<&mut WorkspaceLayout, PlanFailure> {
    if workspace.layout.is_none() {
        workspace.layout = Some(single(
            &workspace.terminal_context_id,
            FileBarSide::Right,
            last_identity,
        )?);
    }
    workspace.layout.as_mut().ok_or(PlanFailure::Internal)
}

/// The Area of Tabs `terminal_context_id` alone with the File Bar on its `side` at even shares,
/// from the four identities that end at `last_identity`.
pub(super) fn single(
    terminal_context_id: &WorkbenchTerminalContextId,
    side: FileBarSide,
    last_identity: u128,
) -> Result<WorkspaceLayout, PlanFailure> {
    Ok(WorkspaceLayout::single(
        terminal_context_id.clone(),
        parse(WorkbenchAreaId::parse, last_identity - 3)?,
        side,
        parse(WorkbenchAreaSplitId::parse, last_identity - 2)?,
        [
            parse(WorkbenchAreaSlotId::parse, last_identity - 1)?,
            parse(WorkbenchAreaSlotId::parse, last_identity)?,
        ],
    ))
}

/// Docks `area` on the `direction` side of `beside` in `layout`, taking half of its space, from
/// the three identities that end at `last_identity`: the new split's and its two slots'. A tree
/// deeper than its bound is `resource-limit`.
pub(super) fn dock(
    layout: &mut WorkspaceLayout,
    beside: &Beside,
    area: AreaNode,
    direction: WorkbenchPanelSplitDirection,
    last_identity: u128,
) -> Result<(), PlanFailure> {
    let leaf = beside.leaf(layout)?;
    if !layout.root.dock(
        leaf.as_ref(),
        area,
        move_orientation(direction),
        move_inserts_before(direction),
        parse(WorkbenchAreaSplitId::parse, last_identity - 2)?,
        [
            parse(WorkbenchAreaSlotId::parse, last_identity - 1)?,
            parse(WorkbenchAreaSlotId::parse, last_identity)?,
        ],
    ) {
        return Err(PlanFailure::Internal);
    }
    if layout.root.depth() > MAXIMUM_AREA_NODE_DEPTH {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::ResourceLimit,
        ));
    }
    Ok(())
}

pub(super) fn parse<T, E>(
    parse: impl FnOnce(&str) -> Result<T, E>,
    value: u128,
) -> Result<T, PlanFailure> {
    parse(&identity(value)).map_err(|_| PlanFailure::Internal)
}
