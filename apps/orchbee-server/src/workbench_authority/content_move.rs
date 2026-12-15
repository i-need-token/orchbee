//! Moves one Panel content into another Panel, into a new Panel beside one, into a new Tab, or into
//! a new floating Area of its Workspace. The containers it leaves empty close in the same commit,
//! and its terminals keep their bindings, running where they run.

use orchbee_workbench_protocol::{
    MAXIMUM_CONTENTS_PER_PANEL, Panel, PanelContent, PanelNode, Snapshot, Tab, TerminalContext,
    WorkbenchContentId, WorkbenchContentMoveDestination, WorkbenchPanelId, WorkbenchPanelSlotId,
    WorkbenchRejectionReason, WorkbenchSplitId, WorkbenchTabId, WorkbenchTerminalContextId,
};

use super::new_tab::NewTabPlace;
use super::terminal_panel_relocate::{Minted, exceeds_shape_limits, insert_at_root};
use super::{
    PlanFailure, WorkbenchAuthority, allocate, creation_machine, floating_area, identity,
    panel_contents,
};

/// The content a move names, by its full path, so a move never acts on one that already moved.
pub(super) struct ContentSource {
    pub(super) terminal_context_id: WorkbenchTerminalContextId,
    pub(super) tab_id: WorkbenchTabId,
    pub(super) panel_id: WorkbenchPanelId,
    pub(super) content_id: WorkbenchContentId,
}

pub(super) enum ContentMovePlan {
    /// The candidate holds the move; the content now sits in this Panel.
    Moved {
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
    },
    /// The move would leave every container as it stands.
    Unchanged,
    /// An open Close or a terminal still settling covers the source or the destination.
    Busy,
}

impl WorkbenchAuthority {
    /// Plans `content.move` into `candidate`, advancing `last_identity` past the identities it
    /// mints. Typed refusals come before `Busy`.
    pub(super) fn plan_content_move(
        &self,
        candidate: &mut Snapshot,
        last_identity: &mut u128,
        source: &ContentSource,
        destination: &WorkbenchContentMoveDestination,
    ) -> Result<ContentMovePlan, PlanFailure> {
        let snapshot = self.projection.snapshot();
        let source_tabs = &context(snapshot, &source.terminal_context_id)?.tabs;
        let source_position = source_tabs
            .iter()
            .position(|tab| tab.tab_id == source.tab_id)
            .ok_or(PlanFailure::Rejected(
                WorkbenchRejectionReason::TabUnavailable,
            ))?;
        let source_tab = &source_tabs[source_position];
        let source_panel = source_tab
            .root
            .panel(&source.panel_id)
            .ok_or(PlanFailure::Rejected(
                WorkbenchRejectionReason::PanelUnavailable,
            ))?;
        let position = source_panel
            .content_position(source.content_id.as_str())
            .ok_or(PlanFailure::Rejected(
                WorkbenchRejectionReason::ContentUnavailable,
            ))?;
        // The source Panel closes when the content was its only one, and its Tab with it when the
        // Panel was the whole Tab.
        let empties_panel = source_panel.contents.len() == 1;
        let empties_tab = empties_panel && matches!(source_tab.root, PanelNode::Panel(_));
        let target_context_id = match destination {
            WorkbenchContentMoveDestination::Panel {
                terminal_context_id,
                ..
            }
            | WorkbenchContentMoveDestination::Split {
                terminal_context_id,
                ..
            }
            | WorkbenchContentMoveDestination::NewTab {
                terminal_context_id,
                ..
            } => Some(
                terminal_context_id
                    .as_ref()
                    .unwrap_or(&source.terminal_context_id),
            ),
            WorkbenchContentMoveDestination::Float {} => None,
        };
        let target = target_context_id
            .map(|identity| context(snapshot, identity))
            .transpose()?;
        let same_tab = |context_id: &WorkbenchTerminalContextId, tab_id: &WorkbenchTabId| {
            context_id == &source.terminal_context_id && tab_id == &source.tab_id
        };
        // Resolve the destination before any fence or mutation.
        let place = match destination {
            WorkbenchContentMoveDestination::NewTab { index, .. } => NewTabPlace::resolve(
                target.ok_or(PlanFailure::Internal)?,
                *index,
                (empties_tab && target_context_id == Some(&source.terminal_context_id))
                    .then_some(source_position),
            )?,
            WorkbenchContentMoveDestination::Panel { .. }
            | WorkbenchContentMoveDestination::Split { .. }
            | WorkbenchContentMoveDestination::Float {} => NewTabPlace::default(),
        };
        let mut reorder = None;
        let count = match destination {
            WorkbenchContentMoveDestination::Panel {
                tab_id,
                panel_id,
                index,
                ..
            } => {
                let panel = target_tab(target, tab_id)?.root.panel(panel_id).ok_or(
                    PlanFailure::Rejected(WorkbenchRejectionReason::PanelUnavailable),
                )?;
                let boundary = panel_contents::insertion_index(panel, *index)?;
                if target_context_id.is_some_and(|context_id| same_tab(context_id, tab_id))
                    && panel_id == &source.panel_id
                {
                    // Within its own Panel the content reorders around its own position.
                    let destination = boundary - usize::from(position < boundary);
                    if destination == position {
                        return Ok(ContentMovePlan::Unchanged);
                    }
                    reorder = Some(destination);
                } else if panel.contents.len() >= MAXIMUM_CONTENTS_PER_PANEL {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::ResourceLimit,
                    ));
                }
                0
            }
            WorkbenchContentMoveDestination::Split {
                tab_id,
                target_panel_id,
                ..
            } => {
                let tab = target_tab(target, tab_id)?;
                if let Some(panel_id) = target_panel_id
                    && tab.root.panel(panel_id).is_none()
                {
                    return Err(PlanFailure::Rejected(
                        WorkbenchRejectionReason::PanelUnavailable,
                    ));
                }
                // A Panel's only content split beside that same Panel, or beside the whole Tab it
                // alone fills, would stand where it stood.
                if target_context_id.is_some_and(|context_id| same_tab(context_id, tab_id))
                    && empties_panel
                    && (target_panel_id.as_ref() == Some(&source.panel_id)
                        || (target_panel_id.is_none() && empties_tab))
                {
                    return Ok(ContentMovePlan::Unchanged);
                }
                4
            }
            WorkbenchContentMoveDestination::NewTab { .. } => 2,
            WorkbenchContentMoveDestination::Float {} => {
                floating_area::identity_count(
                    snapshot
                        .navigation
                        .context_workspace(&source.terminal_context_id)
                        .ok_or(PlanFailure::Internal)?,
                )? + 1
            }
        };
        if self.content_move_busy(source, target_context_id, destination) {
            return Ok(ContentMovePlan::Busy);
        }
        if let Some(destination) = reorder {
            let panel = context_mut(candidate, &source.terminal_context_id)?
                .tabs
                .iter_mut()
                .find(|tab| tab.tab_id == source.tab_id)
                .and_then(|tab| tab.root.panel_mut(&source.panel_id))
                .ok_or(PlanFailure::Internal)?;
            let content = panel.contents.remove(position);
            panel.contents.insert(destination, content);
            return Ok(ContentMovePlan::Moved {
                terminal_context_id: source.terminal_context_id.clone(),
                tab_id: source.tab_id.clone(),
                panel_id: source.panel_id.clone(),
            });
        }
        let top = allocate(*last_identity, count)?;
        let mut content = panel_contents::take_content(
            context_mut(candidate, &source.terminal_context_id)?,
            &source.tab_id,
            &source.panel_id,
            source.content_id.as_str(),
        )
        .ok_or(PlanFailure::Internal)?;
        let target_context_id = match target_context_id {
            Some(target_context_id) => {
                if context(candidate, &source.terminal_context_id)?
                    .tabs
                    .is_empty()
                {
                    panel_contents::close_emptied_workspace(
                        candidate,
                        &source.terminal_context_id,
                        target_context_id,
                    )?;
                }
                target_context_id.clone()
            }
            // The new floating Area mints its Terminal Context and Tab below the Panel's identity.
            None => floating_area::open(candidate, &source.terminal_context_id, top - 1)?,
        };
        if let PanelContent::Terminal(terminal) = &mut content {
            // A moved terminal keeps running where it runs, naming its machine wherever that
            // differs from its new Workspace's; a file content's machine never changes.
            let from = snapshot
                .navigation
                .context_placement(&source.terminal_context_id);
            let to = candidate.navigation.context_placement(&target_context_id);
            for presentation in terminal.presentations_mut() {
                creation_machine::rehome_presentation(presentation, &from, &to);
            }
        }
        let target = context_mut(candidate, &target_context_id)?;
        let (tab_id, panel_id) = match destination {
            WorkbenchContentMoveDestination::Panel {
                tab_id,
                panel_id,
                index,
                ..
            } => {
                let panel = target
                    .tabs
                    .iter_mut()
                    .find(|tab| &tab.tab_id == tab_id)
                    .and_then(|tab| tab.root.panel_mut(panel_id))
                    .ok_or(PlanFailure::Internal)?;
                let boundary = index.map_or(panel.contents.len(), |index| index.value());
                if boundary > panel.contents.len() {
                    return Err(PlanFailure::Internal);
                }
                panel.contents.insert(boundary, content);
                (tab_id.clone(), panel_id.clone())
            }
            WorkbenchContentMoveDestination::Split {
                tab_id,
                target_panel_id,
                direction,
                ..
            } => {
                let new_panel_id = parse(WorkbenchPanelId::parse, top - 3)?;
                let minted = Minted::Split {
                    split_id: parse(WorkbenchSplitId::parse, top - 2)?,
                    first_slot_id: parse(WorkbenchPanelSlotId::parse, top - 1)?,
                    second_slot_id: parse(WorkbenchPanelSlotId::parse, top)?,
                };
                let tab = target
                    .tabs
                    .iter_mut()
                    .find(|tab| &tab.tab_id == tab_id)
                    .ok_or(PlanFailure::Internal)?;
                let graft = match target_panel_id {
                    Some(panel_id) => {
                        super::panel_mut(&mut tab.root, panel_id).ok_or(PlanFailure::Internal)?
                    }
                    None => &mut tab.root,
                };
                insert_at_root(graft, holding(content, &new_panel_id), *direction, &minted);
                (tab_id.clone(), new_panel_id)
            }
            WorkbenchContentMoveDestination::NewTab { label, .. } => {
                let new_panel_id = parse(WorkbenchPanelId::parse, top - 1)?;
                let tab_id = parse(WorkbenchTabId::parse, top)?;
                place.open(
                    target,
                    tab_id.clone(),
                    label.as_ref(),
                    holding(content, &new_panel_id),
                )?;
                (tab_id, new_panel_id)
            }
            WorkbenchContentMoveDestination::Float {} => {
                let new_panel_id = parse(WorkbenchPanelId::parse, top)?;
                let tab_id = parse(WorkbenchTabId::parse, top - 1)?;
                target.tabs.push(Tab {
                    machine: None,
                    automatic_label: true,
                    label: (target.tabs.len() + 1).to_string(),
                    tab_id: tab_id.clone(),
                    group_id: None,
                    pinned: false,
                    root: holding(content, &new_panel_id),
                });
                (tab_id, new_panel_id)
            }
        };
        if exceeds_shape_limits(candidate) {
            return Err(PlanFailure::Rejected(
                WorkbenchRejectionReason::ResourceLimit,
            ));
        }
        *last_identity = top;
        Ok(ContentMovePlan::Moved {
            terminal_context_id: target_context_id,
            tab_id,
            panel_id,
        })
    }

    /// An open Close or a terminal still settling over the source Panel, or over the place the
    /// content joins, would no longer find what it captured.
    fn content_move_busy(
        &self,
        source: &ContentSource,
        target_context_id: Option<&WorkbenchTerminalContextId>,
        destination: &WorkbenchContentMoveDestination,
    ) -> bool {
        let source_busy = self
            .aggregate_close_fences_tab(&source.terminal_context_id, &source.tab_id)
            || self.open_close_covers_panel(
                &source.terminal_context_id,
                &source.tab_id,
                &source.panel_id,
            )
            || self.pending_terminal_covers_panel(&source.terminal_context_id, &source.panel_id);
        source_busy
            || target_context_id.is_some_and(|context_id| {
                self.open_close_fences_context(context_id)
                    || match destination {
                        WorkbenchContentMoveDestination::Panel {
                            tab_id, panel_id, ..
                        } => {
                            self.aggregate_close_fences_tab(context_id, tab_id)
                                || self.open_close_covers_panel(context_id, tab_id, panel_id)
                                || self.pending_terminal_covers_panel(context_id, panel_id)
                        }
                        WorkbenchContentMoveDestination::Split { tab_id, .. } => {
                            self.aggregate_close_fences_tab(context_id, tab_id)
                                || self.pending_terminal_covers_tab(context_id, tab_id)
                        }
                        WorkbenchContentMoveDestination::NewTab { .. }
                        | WorkbenchContentMoveDestination::Float {} => false,
                    }
            })
    }
}

/// A new Panel holding only `content`.
fn holding(content: PanelContent, panel_id: &WorkbenchPanelId) -> PanelNode {
    PanelNode::Panel(Panel {
        contents: vec![content],
        panel_id: panel_id.clone(),
    })
}

fn target_tab<'a>(
    target: Option<&'a TerminalContext>,
    tab_id: &WorkbenchTabId,
) -> Result<&'a Tab, PlanFailure> {
    target
        .ok_or(PlanFailure::Internal)?
        .tabs
        .iter()
        .find(|tab| &tab.tab_id == tab_id)
        .ok_or(PlanFailure::Rejected(
            WorkbenchRejectionReason::TabUnavailable,
        ))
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

#[cfg(test)]
mod tests;
