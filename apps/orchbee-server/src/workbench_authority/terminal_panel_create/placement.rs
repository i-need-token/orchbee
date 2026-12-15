//! Canonical placement of a newly reserved terminal, independent of dispatch and settlement.
use super::{
    PanelSplitReplacement, PlanFailure, allocate, count_panel_nodes, identity, replace_panel,
    split_ids,
};
use crate::workbench_authority::panel_contents;
use orchbee_workbench_protocol::{
    MAXIMUM_CONTENTS_PER_PANEL, MAXIMUM_PANEL_NODES_PER_CONTEXT, PanelContent, PanelNode,
    Presentation, PresentationBinding, PresentationLaunchProgram, TerminalContent, TerminalContext,
    TerminalPresentationId, WorkbenchAction, WorkbenchPanelId, WorkbenchPanelSlotId,
    WorkbenchPanelSplitDirection, WorkbenchPanelTerminalTarget, WorkbenchPlacement,
    WorkbenchRejectionReason, WorkbenchSplitId,
};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum TerminalPlacement {
    Split {
        new_panel_id: WorkbenchPanelId,
        split_id: WorkbenchSplitId,
        first_slot_id: WorkbenchPanelSlotId,
        second_slot_id: WorkbenchPanelSlotId,
        direction: WorkbenchPanelSplitDirection,
    },
    Child,
    /// A new terminal content at this insertion boundary among the Panel's contents.
    Content {
        index: usize,
    },
    Unbound,
}

/// The terminal a placement adds: its binding, the program it launched, and the machine it runs on
/// while that differs from its Workspace's.
pub(super) struct PlacedTerminal {
    pub(super) binding: PresentationBinding,
    pub(super) launch_program: Option<PresentationLaunchProgram>,
    pub(super) machine: Option<WorkbenchPlacement>,
}

pub(super) struct PreparedPlacement {
    pub(super) placement: TerminalPlacement,
    pub(super) presentation_id: TerminalPresentationId,
    pub(super) last_identity: u128,
}

impl TerminalPlacement {
    pub(super) fn terminal_panel<'a>(
        &'a self,
        existing: &'a WorkbenchPanelId,
    ) -> &'a WorkbenchPanelId {
        match self {
            Self::Split { new_panel_id, .. } => new_panel_id,
            Self::Child | Self::Content { .. } | Self::Unbound => existing,
        }
    }

    pub(super) const fn direction(&self) -> Option<WorkbenchPanelSplitDirection> {
        match self {
            Self::Split { direction, .. } => Some(*direction),
            Self::Child | Self::Content { .. } | Self::Unbound => None,
        }
    }

    pub(super) fn apply(
        &self,
        root: &mut PanelNode,
        panel_id: &WorkbenchPanelId,
        presentation_id: &TerminalPresentationId,
        action: &WorkbenchAction,
        terminal: PlacedTerminal,
    ) -> bool {
        let PlacedTerminal {
            binding,
            launch_program,
            machine,
        } = terminal;
        match (self, action) {
            (
                Self::Split {
                    new_panel_id,
                    split_id,
                    first_slot_id,
                    second_slot_id,
                    direction,
                },
                WorkbenchAction::PanelSplit {
                    label,
                    custom_label,
                    ..
                },
            ) => replace_panel(
                root,
                &PanelSplitReplacement {
                    target_panel_id: panel_id,
                    direction: *direction,
                    new_panel_id,
                    split_id,
                    first_slot_id,
                    second_slot_id,
                    presentation_id,
                    label: label.as_str(),
                    custom_label: custom_label.as_ref(),
                    binding,
                    launch_program,
                    machine,
                },
            ),
            (
                Self::Child,
                WorkbenchAction::PanelCreateTerminal {
                    target:
                        WorkbenchPanelTerminalTarget::Child {
                            label,
                            custom_label,
                            primary_presentation_id,
                            ..
                        },
                    ..
                },
            ) => {
                let Some(panel) = root.panel_mut(panel_id) else {
                    return false;
                };
                let Some(terminal) =
                    panel_contents::child_parent_mut(panel, primary_presentation_id.as_ref())
                else {
                    return false;
                };
                terminal.child_presentations.push(Presentation {
                    machine,
                    presentation_id: presentation_id.clone(),
                    label: label.as_str().to_owned(),
                    custom_label: custom_label.clone(),
                    binding: Some(binding),
                    launch_failure: None,
                    agent_not_resumed: None,
                    agent_start_failure: None,
                    launch_program,
                });
                true
            }
            (
                Self::Content { index },
                WorkbenchAction::PanelCreateTerminal {
                    target:
                        WorkbenchPanelTerminalTarget::Content {
                            label,
                            custom_label,
                            ..
                        },
                    ..
                },
            ) => {
                let Some(panel) = root.panel_mut(panel_id) else {
                    return false;
                };
                if *index > panel.contents.len() {
                    return false;
                }
                panel.contents.insert(
                    *index,
                    PanelContent::Terminal(TerminalContent {
                        child_presentations: Vec::new(),
                        primary_presentation: Presentation {
                            machine,
                            presentation_id: presentation_id.clone(),
                            label: label.as_str().to_owned(),
                            custom_label: custom_label.clone(),
                            binding: Some(binding),
                            launch_failure: None,
                            agent_not_resumed: None,
                            agent_start_failure: None,
                            launch_program,
                        },
                    }),
                );
                true
            }
            (
                Self::Unbound,
                WorkbenchAction::PanelCreateTerminal {
                    target:
                        WorkbenchPanelTerminalTarget::Unbound {
                            presentation_id: requested,
                        },
                    ..
                },
            ) if requested == presentation_id => {
                let Some(panel) = root.panel_mut(panel_id) else {
                    return false;
                };
                let Some(member) = panel
                    .presentations_mut()
                    .find(|p| &p.presentation_id == presentation_id && p.binding.is_none())
                else {
                    return false;
                };
                member.binding = Some(binding);
                // A restore hold describes only the unbound member; the new binding replaces it.
                member.launch_failure = None;
                member.launch_program = launch_program;
                member.agent_not_resumed = None;
                member.agent_start_failure = None;
                true
            }
            // This adapter owns a specific Workbench action subset; other commands use their own admission and receipt paths.
            _ => false,
        }
    }
}

pub(super) fn prepare(
    context: &TerminalContext,
    root: &PanelNode,
    panel_id: &WorkbenchPanelId,
    action: &WorkbenchAction,
    last_identity: u128,
) -> Result<PreparedPlacement, PlanFailure> {
    let Some(panel) = root.panel(panel_id) else {
        return Err(PlanFailure::Rejected(
            WorkbenchRejectionReason::PanelUnavailable,
        ));
    };
    match action {
        WorkbenchAction::PanelSplit { direction, .. } => {
            if count_panel_nodes(context)
                .checked_add(2)
                .is_none_or(|count| count > MAXIMUM_PANEL_NODES_PER_CONTEXT)
            {
                return Err(PlanFailure::Rejected(
                    WorkbenchRejectionReason::ResourceLimit,
                ));
            }
            let last_identity = allocate(last_identity, 5)?;
            let ids = split_ids(last_identity).ok_or(PlanFailure::Internal)?;
            Ok(PreparedPlacement {
                placement: TerminalPlacement::Split {
                    new_panel_id: ids.new_panel_id,
                    split_id: ids.split_id,
                    first_slot_id: ids.first_slot_id,
                    second_slot_id: ids.second_slot_id,
                    direction: *direction,
                },
                presentation_id: ids.presentation_id,
                last_identity,
            })
        }
        WorkbenchAction::PanelCreateTerminal {
            target:
                WorkbenchPanelTerminalTarget::Child {
                    primary_presentation_id,
                    ..
                },
            ..
        } => {
            if panel_contents::child_parent(panel, primary_presentation_id.as_ref()).is_none() {
                // A named terminal content the Panel lacks is unavailable; without a name, the
                // Panel needs exactly one terminal content.
                return Err(PlanFailure::Rejected(
                    if primary_presentation_id.is_some() {
                        WorkbenchRejectionReason::ContentUnavailable
                    } else {
                        WorkbenchRejectionReason::PanelUnavailable
                    },
                ));
            }
            let last_identity = allocate(last_identity, 1)?;
            Ok(PreparedPlacement {
                placement: TerminalPlacement::Child,
                presentation_id: TerminalPresentationId::parse(&identity(last_identity))
                    .map_err(|_| PlanFailure::Internal)?,
                last_identity,
            })
        }
        WorkbenchAction::PanelCreateTerminal {
            target: WorkbenchPanelTerminalTarget::Content { index, .. },
            ..
        } => {
            let index = panel_contents::insertion_index(panel, *index)?;
            if panel.contents.len() >= MAXIMUM_CONTENTS_PER_PANEL {
                return Err(PlanFailure::Rejected(
                    WorkbenchRejectionReason::ResourceLimit,
                ));
            }
            let last_identity = allocate(last_identity, 1)?;
            Ok(PreparedPlacement {
                placement: TerminalPlacement::Content { index },
                presentation_id: TerminalPresentationId::parse(&identity(last_identity))
                    .map_err(|_| PlanFailure::Internal)?,
                last_identity,
            })
        }
        WorkbenchAction::PanelCreateTerminal {
            target: WorkbenchPanelTerminalTarget::Unbound { presentation_id },
            ..
        } => {
            if !panel
                .presentations()
                .any(|p| &p.presentation_id == presentation_id && p.binding.is_none())
            {
                return Err(PlanFailure::Rejected(
                    WorkbenchRejectionReason::PanelUnavailable,
                ));
            }
            Ok(PreparedPlacement {
                placement: TerminalPlacement::Unbound,
                presentation_id: presentation_id.clone(),
                last_identity,
            })
        }
        // This adapter owns a specific Workbench action subset; other commands use their own admission and receipt paths.
        _ => Err(PlanFailure::Internal),
    }
}
