//! Canonical placement of a newly reserved terminal, independent of dispatch and settlement.
use super::{
    PanelSplitReplacement, PlanFailure, allocate, count_panel_nodes, identity, replace_panel,
    split_ids,
};
use orchbee_workbench_protocol::{
    MAXIMUM_PANEL_NODES_PER_CONTEXT, PanelNode, Presentation, PresentationBinding,
    PresentationLaunchProgram, PresentationNewConversation, TerminalContext,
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
    Unbound,
}

/// The terminal a placement adds: its binding, the program it launched, and the machine it runs on
/// while that differs from its Workspace's; or, for a new split only, the draft of an Agent's
/// start it holds in place of a terminal.
pub(super) struct PlacedTerminal {
    pub(super) binding: Option<PresentationBinding>,
    pub(super) agent_draft: Option<Box<orchbee_workbench_protocol::AgentDraft>>,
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
            Self::Child | Self::Unbound => existing,
        }
    }

    pub(super) const fn direction(&self) -> Option<WorkbenchPanelSplitDirection> {
        match self {
            Self::Split { direction, .. } => Some(*direction),
            Self::Child | Self::Unbound => None,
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
            agent_draft,
            launch_program,
            machine,
        } = terminal;
        // Only a split holds a draft; every other placement binds a terminal.
        if binding.is_some() == agent_draft.is_some()
            || (agent_draft.is_some() && !matches!(self, Self::Split { .. }))
        {
            return false;
        }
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
                    agent_draft,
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
                            ..
                        },
                    ..
                },
            ) => {
                let Some(terminal) = root
                    .panel_mut(panel_id)
                    .and_then(|panel| panel.sole_terminal_mut())
                else {
                    return false;
                };
                terminal.child_presentations.push(Presentation {
                    conversation_title: None,
                    new_conversation: None,
                    machine,
                    presentation_id: presentation_id.clone(),
                    label: label.as_str().to_owned(),
                    custom_label: custom_label.clone(),
                    binding,
                    launch_failure: None,
                    agent_draft: None,
                    agent_not_resumed: None,
                    agent_start_failure: None,
                    launch_program,
                });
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
                member.binding = binding;
                // A restore hold describes only the unbound member; the new binding replaces it,
                // and a shell started in a draft's place ends the draft.
                member.launch_failure = None;
                member.launch_program = launch_program;
                member.agent_not_resumed = None;
                member.agent_start_failure = None;
                member.agent_draft = None;
                member.new_conversation = None;
                member.conversation_title = None;
                true
            }
            (
                Self::Unbound,
                WorkbenchAction::PanelStartAgentDraft {
                    presentation_id: requested,
                    draft,
                    ..
                },
            ) if requested == presentation_id => {
                let Some(member) = root
                    .panel_mut(panel_id)
                    .and_then(|panel| panel.sole_terminal_mut())
                    .map(|terminal| &mut terminal.primary_presentation)
                    .filter(|p| {
                        &p.presentation_id == presentation_id
                            && p.binding.is_none()
                            && p.agent_draft.is_some()
                    })
                else {
                    return false;
                };
                // While its terminal runs, the Presentation holds no draft; the start's own copy
                // returns it when the start goes back to it. Its new conversation names it until
                // the Agent exits or the start fails.
                member.new_conversation =
                    binding.is_some().then_some(PresentationNewConversation {
                        provider_id: draft.provider_id,
                    });
                member.binding = binding;
                member.agent_draft = None;
                member.launch_failure = None;
                member.launch_program = launch_program;
                member.agent_not_resumed = None;
                member.agent_start_failure = None;
                member.conversation_title = None;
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
            target: WorkbenchPanelTerminalTarget::Child { .. },
            ..
        } => {
            // A child joins the Panel's terminal; a Panel holding a file has none, and a draft
            // has none yet.
            if panel
                .sole_terminal()
                .is_none_or(|terminal| terminal.primary_presentation.agent_draft.is_some())
            {
                return Err(PlanFailure::Rejected(
                    WorkbenchRejectionReason::PanelUnavailable,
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
        // Only the Panel's main Presentation holds a draft, and only while it is unbound.
        WorkbenchAction::PanelStartAgentDraft {
            presentation_id, ..
        } => {
            if !panel.sole_terminal().is_some_and(|terminal| {
                let primary = &terminal.primary_presentation;
                &primary.presentation_id == presentation_id
                    && primary.binding.is_none()
                    && primary.agent_draft.is_some()
            }) {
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
