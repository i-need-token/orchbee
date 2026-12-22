//! Moves one Tab, or one Tab Group whole, to another Area of Tabs, to a new docked Area beside a
//! docked Area or along the layout's edge, or to its Workspace's floating window, in one commit. The
//! Tabs keep their identities, Panels and terminals; an Area they leave empty goes as the candidate
//! settles.

use std::ops::Range;

use orchbee_workbench_protocol::{
    AreaNode, MAXIMUM_AREAS_PER_WORKSPACE, MAXIMUM_PANEL_NODES_PER_CONTEXT,
    MAXIMUM_TAB_GROUPS_PER_CONTEXT, MAXIMUM_TABS_PER_CONTEXT, Snapshot, Tab, TabGroup,
    TerminalContext, WorkbenchRejectionReason, WorkbenchTabGroupId, WorkbenchTabId,
    WorkbenchTabInsertIndex, WorkbenchTabRelocateDestination, WorkbenchTerminalContextId,
};

use super::docked_area::{self, Beside};
use super::{PlanFailure, WorkbenchAuthority, allocate, creation_machine, floating_area, identity};

/// What `tab.relocate` moves: one Tab, or one Tab Group with every Tab it holds.
pub(super) enum RelocatedTabs {
    Tab(WorkbenchTabId),
    Group(WorkbenchTabGroupId),
}

pub(super) enum TabRelocatePlan {
    /// The candidate holds the move; the Tab, or the group's first Tab, now sits in this Area.
    Relocated {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
    },
    /// An open Close or a terminal still settling covers a moved Tab, its emptied Area or the
    /// destination Area.
    Busy,
}

/// Where the moved Tabs go, resolved before any fence or change.
enum Destination {
    Area {
        terminal_context_id: WorkbenchTerminalContextId,
        position: usize,
    },
    NewArea {
        beside: Beside,
        direction: orchbee_workbench_protocol::WorkbenchPanelSplitDirection,
    },
    /// The floating window, which the Workspace lacks.
    Float,
}

impl WorkbenchAuthority {
    /// Plans `tab.relocate` into `candidate`, advancing `last_identity` past the identities it
    /// mints. Typed refusals come before `Busy`.
    pub(super) fn plan_tab_relocate(
        &self,
        candidate: &mut Snapshot,
        last_identity: &mut u128,
        source: &WorkbenchTerminalContextId,
        moved: &RelocatedTabs,
        destination: &WorkbenchTabRelocateDestination,
    ) -> Result<TabRelocatePlan, PlanFailure> {
        let snapshot = self.projection.snapshot();
        let source_context = context(snapshot, source)?;
        let workspace = snapshot
            .navigation
            .context_workspace(source)
            .ok_or(PlanFailure::Internal)?;
        let range = moved_range(source_context, moved)?;
        let tabs = source_context
            .tabs
            .get(range.clone())
            .ok_or(PlanFailure::Internal)?;
        let whole = tabs.len() == source_context.tabs.len();
        let floats = workspace.floats(source);
        let group = matches!(moved, RelocatedTabs::Group(_));
        // Tabs that float join the floating window the Workspace has, at its end.
        let joined = match (destination, floating_area::held(workspace)) {
            (WorkbenchTabRelocateDestination::Float {}, Some(window)) => {
                Some(WorkbenchTabRelocateDestination::Area {
                    terminal_context_id: window.clone(),
                    index: None,
                })
            }
            _ => None,
        };
        let (destination, count) = match joined.as_ref().unwrap_or(destination) {
            WorkbenchTabRelocateDestination::Area {
                terminal_context_id,
                index,
            } => {
                let target = context(snapshot, terminal_context_id)?;
                if terminal_context_id == source {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::AreaUnavailable,
                    ));
                }
                let position = position(target, *index, tabs.iter().any(|tab| tab.pinned))?;
                let nodes = target
                    .tabs
                    .iter()
                    .chain(tabs)
                    .map(|tab| tab.root.node_count())
                    .sum::<usize>();
                if target.tabs.len() + tabs.len() > MAXIMUM_TABS_PER_CONTEXT
                    || target.groups.len() + usize::from(group) > MAXIMUM_TAB_GROUPS_PER_CONTEXT
                    || nodes > MAXIMUM_PANEL_NODES_PER_CONTEXT
                {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::ResourceLimit,
                    ));
                }
                (
                    Destination::Area {
                        terminal_context_id: terminal_context_id.clone(),
                        position,
                    },
                    0,
                )
            }
            WorkbenchTabRelocateDestination::NewArea { target, direction } => {
                let beside = Beside::resolve(snapshot, workspace, target.as_ref())?;
                // Every Tab of a docked Area beside itself, or of the whole tree's only Area along
                // its edge, would stand where it stands.
                let stands = match &beside {
                    Beside::Tabs(target) => target == source,
                    Beside::Layout => workspace.layout.as_ref().is_some_and(|layout| {
                        layout.root
                            == AreaNode::Tabs {
                                terminal_context_id: source.clone(),
                            }
                    }),
                    Beside::FileBar | Beside::Split(_) => false,
                };
                if whole && !floats && stands {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::AreaUnavailable,
                    ));
                }
                if workspace.terminal_contexts().len() >= MAXIMUM_AREAS_PER_WORKSPACE {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::ResourceLimit,
                    ));
                }
                (
                    Destination::NewArea {
                        beside,
                        direction: *direction,
                    },
                    // The Area's Terminal Context, its split and two slots, after a layout the
                    // Workspace lacks.
                    docked_area::explicit_identity_count(workspace) + 4,
                )
            }
            // No Tab of its own: the moved Tabs fill it.
            WorkbenchTabRelocateDestination::Float {} => (
                Destination::Float,
                floating_area::identity_count(workspace)? - 1,
            ),
        };
        let target = match &destination {
            Destination::Area {
                terminal_context_id,
                ..
            } => Some(terminal_context_id),
            Destination::NewArea { .. } | Destination::Float => None,
        };
        if self.open_close_fences_context(source)
            || tabs
                .iter()
                .any(|tab| self.pending_terminal_covers_tab(source, &tab.tab_id))
            || (whole && self.pending_terminal_covers_context(source))
            || target.is_some_and(|target| self.open_close_fences_context(target))
        {
            return Ok(TabRelocatePlan::Busy);
        }
        let top = allocate(*last_identity, count)?;
        let (mut tabs, group) = take(context_mut(candidate, source)?, range, moved)?;
        let tab_id = tabs.first().ok_or(PlanFailure::Internal)?.tab_id.clone();
        let terminal_context_id = match destination {
            Destination::Area {
                terminal_context_id,
                position,
            } => {
                // Tabs keep running where they run and keep placing new terminals where they did.
                let from = snapshot.navigation.context_placement(source);
                let to = snapshot.navigation.context_placement(&terminal_context_id);
                if from != to {
                    for tab in &mut tabs {
                        creation_machine::rehome(&mut tab.root, &from, &to);
                        let placement = tab.placement(&from);
                        tab.machine = (placement != to).then_some(placement);
                    }
                }
                let target = context_mut(candidate, &terminal_context_id)?;
                if position > target.tabs.len() {
                    return Err(PlanFailure::Internal);
                }
                target.tabs.splice(position..position, tabs);
                target.groups.extend(group);
                if context(candidate, source)?.tabs.is_empty() {
                    super::panel_contents::close_emptied_workspace(
                        candidate,
                        source,
                        &terminal_context_id,
                    )?;
                }
                terminal_context_id
            }
            Destination::NewArea { beside, direction } => {
                let terminal_context_id = parse(WorkbenchTerminalContextId::parse, top - 3)?;
                let workspace = candidate
                    .navigation
                    .workspaces
                    .iter_mut()
                    .find(|workspace| workspace.holds_terminal_context(source))
                    .ok_or(PlanFailure::Internal)?;
                let layout = docked_area::explicit(workspace, top - 4)?;
                docked_area::dock(
                    layout,
                    &beside,
                    AreaNode::Tabs {
                        terminal_context_id: terminal_context_id.clone(),
                    },
                    direction,
                    top,
                )?;
                candidate.terminal_contexts.push(TerminalContext {
                    groups: group.into_iter().collect(),
                    tabs,
                    terminal_context_id: terminal_context_id.clone(),
                });
                terminal_context_id
            }
            Destination::Float => {
                let terminal_context_id = floating_area::open_for_tabs(candidate, source, top)?;
                let context = context_mut(candidate, &terminal_context_id)?;
                context.tabs = tabs;
                context.groups.extend(group);
                terminal_context_id
            }
        };
        *last_identity = top;
        Ok(TabRelocatePlan::Relocated {
            terminal_context_id,
            tab_id,
        })
    }
}

/// The positions of the Tabs `moved` names in `context`: one Tab, or every Tab of one group. A
/// Tab the Area lacks is `tab-unavailable`, and a group it lacks, or one holding no Tab,
/// `tab-group-unavailable`.
fn moved_range(
    context: &TerminalContext,
    moved: &RelocatedTabs,
) -> Result<Range<usize>, PlanFailure> {
    match moved {
        RelocatedTabs::Tab(tab_id) => context
            .tabs
            .iter()
            .position(|tab| &tab.tab_id == tab_id)
            .map(|position| position..position + 1)
            .ok_or(PlanFailure::Rejected(
                WorkbenchRejectionReason::TabUnavailable,
            )),
        RelocatedTabs::Group(group_id) => {
            let member = |tab: &Tab| tab.group_id.as_ref() == Some(group_id);
            // A group's Tabs stand together, as validation requires.
            let first = context.tabs.iter().position(member);
            let last = context.tabs.iter().rposition(member);
            match (first, last) {
                (Some(first), Some(last))
                    if context
                        .groups
                        .iter()
                        .any(|group| &group.group_id == group_id) =>
                {
                    Ok(first..last + 1)
                }
                _ => Err(PlanFailure::Rejected(
                    WorkbenchRejectionReason::TabGroupUnavailable,
                )),
            }
        }
    }
}

/// Where moved Tabs join `target`: at the boundary `index` among its Tabs, else a pinned Tab at the
/// end of the pinned ones and unpinned ones at the end. A boundary past its Tabs is
/// `tab-unavailable`; one that would put a pinned Tab after an unpinned one, an unpinned one among
/// the pinned ones, or anything inside a group, `tab-move-order-conflict`.
fn position(
    target: &TerminalContext,
    index: Option<WorkbenchTabInsertIndex>,
    pinned: bool,
) -> Result<usize, PlanFailure> {
    let pinned_count = target.tabs.iter().take_while(|tab| tab.pinned).count();
    let Some(boundary) = index.map(WorkbenchTabInsertIndex::value) else {
        return Ok(if pinned {
            pinned_count
        } else {
            target.tabs.len()
        });
    };
    if boundary > target.tabs.len() {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::TabUnavailable,
        ));
    }
    let inside_group = boundary
        .checked_sub(1)
        .and_then(|before| target.tabs.get(before))
        .zip(target.tabs.get(boundary))
        .is_some_and(|(before, after)| {
            before.group_id.is_some() && before.group_id == after.group_id
        });
    if inside_group || (pinned && boundary > pinned_count) || (!pinned && boundary < pinned_count) {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::TabMoveOrderConflict,
        ));
    }
    Ok(boundary)
}

/// Takes the Tabs at `range` out of `context`. A single Tab leaves its group, which goes when no
/// other Tab holds it; a moved group goes with its Tabs, keeping its name and color.
fn take(
    context: &mut TerminalContext,
    range: Range<usize>,
    moved: &RelocatedTabs,
) -> Result<(Vec<Tab>, Option<TabGroup>), PlanFailure> {
    if range.end > context.tabs.len() {
        return Err(PlanFailure::Internal);
    }
    let mut tabs: Vec<Tab> = context.tabs.drain(range).collect();
    let group = match moved {
        RelocatedTabs::Group(group_id) => {
            let position = context
                .groups
                .iter()
                .position(|group| &group.group_id == group_id)
                .ok_or(PlanFailure::Internal)?;
            Some(context.groups.remove(position))
        }
        RelocatedTabs::Tab(_) => {
            let left = tabs.first_mut().and_then(|tab| tab.group_id.take());
            if let Some(group_id) = left
                && !context
                    .tabs
                    .iter()
                    .any(|tab| tab.group_id.as_ref() == Some(&group_id))
            {
                context.groups.retain(|group| group.group_id != group_id);
            }
            None
        }
    };
    Ok((tabs, group))
}

fn context<'a>(
    snapshot: &'a Snapshot,
    identity: &WorkbenchTerminalContextId,
) -> Result<&'a TerminalContext, PlanFailure> {
    snapshot
        .terminal_contexts
        .iter()
        .find(|context| &context.terminal_context_id == identity)
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::TerminalContextUnavailable,
        ))
}

fn context_mut<'a>(
    snapshot: &'a mut Snapshot,
    identity: &WorkbenchTerminalContextId,
) -> Result<&'a mut TerminalContext, PlanFailure> {
    snapshot
        .terminal_contexts
        .iter_mut()
        .find(|context| &context.terminal_context_id == identity)
        .ok_or(PlanFailure::Internal)
}

fn parse<T, E>(parse: impl FnOnce(&str) -> Result<T, E>, value: u128) -> Result<T, PlanFailure> {
    parse(&identity(value)).map_err(|_| PlanFailure::Internal)
}
