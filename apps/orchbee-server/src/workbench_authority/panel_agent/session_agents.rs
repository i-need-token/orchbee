//! The Session's Agents as a reader outside the Session lists them, such as the Session switcher of
//! a window that shows another Session.
use super::{BindingKey, ReportMembership, TerminalAgentBinding, WorkbenchAuthority, key};
use orchbee_workbench_protocol::{
    AgentCompletion, PanelAgentState, PanelNode, Presentation, TerminalPresentationId,
    WorkbenchMachineId, WorkbenchRevision,
};
use std::collections::BTreeMap;

/// The characters of a label a row carries; a longer label ends in `…`.
const LABEL_CHARACTERS: usize = 64;

/// One terminal's Agent and where the terminal sits.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SessionAgent {
    pub presentation_id: TerminalPresentationId,
    /// The terminal's incarnation; a terminal that replaces it has another.
    pub generation: String,
    /// The Terminal Host's epoch and its terminal, which an opening checks the terminal against.
    pub host_epoch: String,
    pub host_terminal_id: String,
    /// Advances when the Agent's label or state changes.
    pub sequence: WorkbenchRevision,
    pub agent: String,
    pub state: PanelAgentState,
    pub completion: AgentCompletion,
    pub workspace: String,
    /// The Tab's name as its terminal context shows it.
    pub tab: String,
    /// The Panel's place among its Tab's Panels, from 1.
    pub panel: usize,
    /// The terminal's place among its Panel's child terminals, from 1; none for the primary one.
    pub child: Option<usize>,
    /// The terminal's own label.
    pub label: String,
}

impl WorkbenchAuthority {
    /// At most `limit` of the Session's Agents in Workspace, Tab and Panel order: each terminal of
    /// `facts`, the physical generations the panel Agent reads take, that holds one now, leaving
    /// out the terminals an accepted Close is removing.
    #[must_use]
    pub fn session_agents(
        &self,
        facts: &[TerminalAgentBinding],
        limit: usize,
    ) -> Vec<SessionAgent> {
        let snapshot = self.snapshot();
        let removing = self.removing_terminals(&ReportMembership::read(snapshot));
        let physical: BTreeMap<BindingKey, &TerminalAgentBinding> = facts
            .iter()
            .map(|fact| (key(&fact.binding), fact))
            .collect();
        let mut agents = Vec::new();
        let areas = snapshot.navigation.workspaces.iter().flat_map(|workspace| {
            workspace
                .terminal_contexts()
                .into_iter()
                .filter_map(move |id| {
                    let context = snapshot
                        .terminal_contexts
                        .iter()
                        .find(|context| &context.terminal_context_id == id)?;
                    Some((workspace, context))
                })
        });
        for (workspace, context) in areas {
            for (position, tab) in context.tabs.iter().enumerate() {
                let mut panels = Vec::new();
                leaves(&tab.root, &mut panels);
                let terminals = (1_usize..)
                    .zip(panels)
                    .flat_map(|(panel, (primary, children))| {
                        std::iter::once((panel, None, primary)).chain(
                            (1_usize..)
                                .zip(children)
                                .map(move |(child, p)| (panel, Some(child), p)),
                        )
                    });
                for (panel, child, presentation) in terminals {
                    if agents.len() >= limit {
                        return agents;
                    }
                    let Some(terminal) = presentation.binding.as_ref().map(key) else {
                        continue;
                    };
                    if removing.contains(&terminal) {
                        continue;
                    }
                    let Some(fact) = physical.get(&terminal) else {
                        continue;
                    };
                    let Some(resource) = self
                        .panel_agent
                        .resources
                        .get(&terminal)
                        .filter(|resource| resource.physical == **fact)
                    else {
                        continue;
                    };
                    let view = resource.reports.view();
                    let Some(agent) = view.agent else {
                        continue;
                    };
                    agents.push(SessionAgent {
                        presentation_id: presentation.presentation_id.clone(),
                        generation: hex(fact.identity.creation_id().as_bytes()),
                        host_epoch: hex(fact.identity.host_epoch().as_bytes()),
                        host_terminal_id: hex(fact.identity.terminal_id().as_bytes()),
                        sequence: resource.semantic.sequence(),
                        agent: bounded(&agent),
                        state: view.state,
                        completion: view.completion,
                        workspace: bounded(&workspace.label),
                        tab: bounded(&tab.display_label(position)),
                        panel,
                        child,
                        label: bounded(presentation.display_label()),
                    });
                }
            }
        }
        agents
    }

    /// The name a page operation from the terminal `presentation_id` shows for its operator, the
    /// label of the Agent it runs, by `facts`, else the terminal's own label, and the remote
    /// machine the terminal runs on, if any; none when no Tab holds that terminal.
    #[must_use]
    pub fn terminal_operator(
        &self,
        facts: &[TerminalAgentBinding],
        presentation_id: &TerminalPresentationId,
    ) -> Option<(String, Option<WorkbenchMachineId>)> {
        let presentation = self
            .snapshot()
            .terminal_contexts
            .iter()
            .flat_map(|context| &context.tabs)
            .flat_map(|tab| tab.root.panels())
            .flat_map(|panel| panel.presentations())
            .find(|presentation| &presentation.presentation_id == presentation_id)?;
        let agent = presentation.binding.as_ref().map(key).and_then(|terminal| {
            let fact = facts.iter().find(|fact| key(&fact.binding) == terminal)?;
            self.panel_agent
                .resources
                .get(&terminal)
                .filter(|resource| resource.physical == *fact)?
                .reports
                .view()
                .agent
        });
        let machine = presentation
            .binding
            .as_ref()
            .and_then(|binding| self.node_machines().remove(&binding.worker_id));
        Some((
            agent.unwrap_or_else(|| presentation.display_label().to_owned()),
            machine,
        ))
    }
}

/// Every Panel under `node` in reading order, with its primary and child terminals.
fn leaves<'a>(node: &'a PanelNode, panels: &mut Vec<(&'a Presentation, &'a [Presentation])>) {
    match node {
        PanelNode::Panel(panel) => panels.extend(panel.terminals().map(|terminal| {
            (
                &terminal.primary_presentation,
                terminal.child_presentations.as_slice(),
            )
        })),
        PanelNode::Split { children, .. } => {
            for child in children.iter() {
                leaves(&child.node, panels);
            }
        }
    }
}

/// An identity as the panel Agent reads spell it: 32 lowercase hexadecimal digits.
fn hex(bytes: [u8; 16]) -> String {
    format!("{:032x}", u128::from_be_bytes(bytes))
}

fn bounded(label: &str) -> String {
    if label.chars().count() <= LABEL_CHARACTERS {
        return label.to_owned();
    }
    let mut shortened: String = label.chars().take(LABEL_CHARACTERS - 1).collect();
    shortened.push('…');
    shortened
}
