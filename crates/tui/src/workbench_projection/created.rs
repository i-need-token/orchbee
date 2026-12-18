//! Verifies creation against its original full canonical baseline, including placement and fresh IDs.
//! The binding and its launched program are Server-chosen, so replay takes both from the candidate.
use super::{
    ClientContextTabs, ClientProjectionDivergence, CreatedTabExpectation,
    ValidatedCreatedProjection, validate_canonical_candidate,
};
use orchbee_workbench_protocol::{
    NewTerminalTab, PanelNode, TabCreationPlacement, create_terminal_tab,
};

pub(crate) fn validate_created_tab(
    current: &ClientContextTabs,
    expected: &CreatedTabExpectation,
    candidate: ClientContextTabs,
) -> Result<ValidatedCreatedProjection, ClientProjectionDivergence> {
    validate_canonical_candidate(current, &candidate)?;
    if current.revision.value().checked_add(1) != Some(expected.committed_revision.value())
        || candidate.revision < expected.committed_revision
        || current.terminal_context_id() != Some(&expected.terminal_context_id)
        || candidate.terminal_context_id() != Some(&expected.terminal_context_id)
        || current
            .canonical_snapshot()
            .terminal_contexts
            .iter()
            .any(|context| {
                context.tabs.iter().any(|tab| {
                    tab.tab_id == expected.tab_id || contains_identity(&tab.root, expected)
                })
            })
    {
        return Err(ClientProjectionDivergence);
    }
    let created_index = candidate.tab_index(&expected.tab_id);
    if candidate.revision == expected.committed_revision {
        let index = created_index.ok_or(ClientProjectionDivergence)?;
        let created = &candidate
            .canonical_context()
            .ok_or(ClientProjectionDivergence)?
            .tabs[index];
        let Some(primary_presentation) = (match &created.root {
            PanelNode::Panel(panel) => panel
                .sole_terminal()
                .map(|terminal| &terminal.primary_presentation),
            _ => None,
        }) else {
            return Err(ClientProjectionDivergence);
        };
        let new_group = matches!(expected.placement, Some(TabCreationPlacement::NewGroup {}))
            .then_some(created.group_id.as_ref())
            .flatten();
        if new_group.is_some_and(|id| {
            current
                .canonical_snapshot()
                .terminal_contexts
                .iter()
                .any(|context| context.groups.iter().any(|group| &group.group_id == id))
        }) {
            return Err(ClientProjectionDivergence);
        }
        let context = create_terminal_tab(
            current
                .canonical_context()
                .ok_or(ClientProjectionDivergence)?,
            expected.placement.as_ref(),
            NewTerminalTab {
                tab_id: expected.tab_id.clone(),
                panel_id: expected.panel_id.clone(),
                presentation_id: expected.presentation_id.clone(),
                label: expected.requested_label.clone(),
                automatic_label: expected.automatic_label,
                binding: Some(
                    primary_presentation
                        .binding
                        .clone()
                        .ok_or(ClientProjectionDivergence)?,
                ),
                // This Client never asks for a draft.
                agent_draft: None,
                launch_program: primary_presentation.launch_program.clone(),
                // Where the Server placed the Tab and its terminal rides in the commit as well.
                tab_machine: created.machine.clone(),
                machine: primary_presentation.machine.clone(),
            },
            new_group,
        )
        .map_err(|_| ClientProjectionDivergence)?;
        let mut snapshot = current.canonical_snapshot().clone();
        snapshot.revision = expected.committed_revision;
        snapshot.terminal_contexts[current
            .canonical_context
            .ok_or(ClientProjectionDivergence)?] = context;
        let exact = current
            .project_snapshot(&snapshot)
            .map_err(|_| ClientProjectionDivergence)?;
        if candidate != exact {
            return Err(ClientProjectionDivergence);
        }
    } else if let Some(index) = created_index {
        let created = &candidate.tabs[index];
        let label = match &expected.placement {
            Some(TabCreationPlacement::Duplicate { tab_id }) => current
                .tabs
                .iter()
                .find(|tab| tab.tab_id() == tab_id)
                .ok_or(ClientProjectionDivergence)?
                .tab_label(),
            // Only explicit relative placements require the anchor postcondition checked here.
            _ => &expected.requested_label,
        };
        let panel = created.panels.first().ok_or(ClientProjectionDivergence)?;
        let primary = panel.sole_primary().ok_or(ClientProjectionDivergence)?;
        if panel.panel_id != expected.panel_id
            || primary.presentation_id != expected.presentation_id
            || &primary.presentation_label != label
        {
            return Err(ClientProjectionDivergence);
        }
    } else if candidate
        .canonical_snapshot()
        .terminal_contexts
        .iter()
        .any(|context| {
            context
                .tabs
                .iter()
                .any(|tab| contains_identity(&tab.root, expected))
        })
    {
        return Err(ClientProjectionDivergence);
    }
    Ok(ValidatedCreatedProjection {
        candidate,
        created_index,
    })
}

fn contains_identity(node: &PanelNode, expected: &CreatedTabExpectation) -> bool {
    match node {
        PanelNode::Panel(panel) => {
            panel.panel_id == expected.panel_id
                || panel
                    .presentations()
                    .any(|presentation| presentation.presentation_id == expected.presentation_id)
        }
        PanelNode::Split { children, .. } => children
            .iter()
            .any(|child| contains_identity(&child.node, expected)),
    }
}
