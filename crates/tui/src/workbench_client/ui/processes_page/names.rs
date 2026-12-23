//! What a Ports & Processes page calls the Session's Workspaces and terminals, and the machines they
//! run on: the names the sidebar and the Tabs show for them, whichever Workspace they are in.

use super::super::WorkbenchClientUi;
use crate::localization::Locale;
use crate::machine_picker::AgentPlace;
use crate::processes_page::values::{NamedTerminal, NamedWorkspace, Names};
use crate::terminal_title::{ChromeName, Program};
use crate::workbench_client::ui::WorkbenchClientView;
use crate::workbench_projection::ClientTerminalBinding;
use orchbee_workbench_protocol::{Presentation, TerminalPresentationId};
use std::collections::HashMap;

impl WorkbenchClientUi {
    pub(super) fn processes_names(&self) -> Names {
        let mut names = Names {
            machines: self.search.places().machines.iter().cloned().collect(),
            ..Names::default()
        };
        let Some(state) = self.state.as_ref() else {
            return names;
        };
        let snapshot = state.cache().canonical_snapshot();
        let navigation = &snapshot.navigation;
        let (Ok(mut workspaces), Ok(projects)) = (
            navigation.ordered_workspaces(),
            navigation.ordered_projects(),
        ) else {
            return names;
        };
        // As in the sidebar, the Workspaces of a Project stand together and those of none last.
        workspaces.sort_by_key(|(project, _)| {
            project
                .and_then(|project| {
                    projects
                        .iter()
                        .position(|listed| listed.project_id == project.project_id)
                })
                .unwrap_or(usize::MAX)
        });
        let locale = self.authored_locale();
        let agents: HashMap<&TerminalPresentationId, &AgentPlace> = self
            .search
            .places()
            .agents
            .iter()
            .filter(|agent| agent.target.context.session_id == snapshot.session_id)
            .map(|agent| (&agent.target.member, agent))
            .collect();
        let view = self.view();
        for (index, (project, workspace)) in workspaces.iter().enumerate() {
            let label = locale.workspace_display_label(&workspace.label);
            // Two Workspaces of one name are told apart by the Project the sidebar shows above
            // each.
            let alike = workspaces.iter().any(|(_, other)| {
                other.workspace_id != workspace.workspace_id
                    && locale.workspace_display_label(&other.label) == label
            });
            names.workspaces.push(NamedWorkspace {
                id: workspace.workspace_id.clone(),
                name: project.filter(|_| alike).map_or_else(
                    || label.to_owned(),
                    |project| format!("{} / {label}", project.label),
                ),
                machine: navigation.context_placement(&workspace.terminal_context_id),
            });
            let tabs = workspace
                .terminal_contexts()
                .into_iter()
                .filter_map(|id| {
                    snapshot
                        .terminal_contexts
                        .iter()
                        .find(|context| context.terminal_context_id == *id)
                })
                .flat_map(|context| &context.tabs);
            for tab in tabs {
                let panels = tab.root.panels();
                let members: Vec<(usize, &Presentation)> = panels
                    .iter()
                    .flat_map(|panel| panel.terminals())
                    .flat_map(|terminal| terminal.presentations().enumerate())
                    .collect();
                // A person who names a Tab that holds one terminal and nothing else names that
                // terminal, but not the Agent in it.
                let sole = panels.len() == 1 && members.len() == 1;
                let given = (sole && !tab.automatic_label).then_some(tab.label.as_str());
                for (position, member) in members {
                    let agent = agents.get(&member.presentation_id).copied();
                    names.terminals.insert(
                        member.presentation_id.clone(),
                        NamedTerminal {
                            workspace: index,
                            name: terminal_name(&view, member, position, given, agent, locale),
                            agent: agent.map(|agent| agent.provider.clone()),
                        },
                    );
                }
            }
        }
        names
    }
}

/// The name `member` shows at `position` of its Panel: its Agent's, as the sidebar lists it, then
/// one a person gave, then the terminal's own.
fn terminal_name(
    view: &WorkbenchClientView<'_>,
    member: &Presentation,
    position: usize,
    given: Option<&str>,
    agent: Option<&AgentPlace>,
    locale: Locale,
) -> String {
    if let Some(agent) = agent {
        return agent
            .title
            .clone()
            .unwrap_or_else(|| agent.provider.clone());
    }
    if let Some(name) = given.or_else(|| Some(member.custom_label.as_ref()?.as_str())) {
        return name.to_owned();
    }
    let binding = member.binding.as_ref().map(ClientTerminalBinding::from);
    member
        .new_conversation
        .as_ref()
        .map(|agent| {
            ChromeName::Conversation(crate::agent_provider::product_name(
                agent.provider_id.agent().id(),
            ))
        })
        .or_else(|| view.terminal_title_name(&member.presentation_id, binding.as_ref(), None))
        .or_else(|| {
            Some(ChromeName::Program {
                program: Program::from_path(member.launch_program.as_ref()?.as_str())?,
                command: None,
            })
        })
        .map_or_else(
            || locale.panel_terminal_label(position).into_owned(),
            |name| locale.chrome_name(name).into_owned(),
        )
}
