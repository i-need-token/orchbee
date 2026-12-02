//! The Sidebar nests Agent rows by their exact canonical Panel and main terminal.

use super::{Choice, ContextIdentity, Row, SidebarRow, SidebarTarget, context_identity};
use crate::machine_agents::checkpoint::{MainTerminal, Row as Agent};
use crate::workbench_projection::ClientMemberTarget;
use orchbee_workbench_protocol::{SessionId, TerminalPresentationId};
use std::collections::BTreeMap;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct MainKey {
    machine: Choice,
    session: SessionId,
    presentation: TerminalPresentationId,
}

pub(crate) struct PanelAgents<'a> {
    machine: &'a Choice,
    representative: &'a Agent,
    primary: Option<&'a Agent>,
    pub(crate) children: Vec<&'a Agent>,
}

impl<'a> PanelAgents<'a> {
    pub(crate) fn main(&self) -> SidebarRow<'a> {
        let machine = self.machine;
        match self.primary {
            Some(agent) => SidebarRow::Agent { machine, agent },
            None => SidebarRow::MainTerminal {
                machine,
                child: self.representative,
            },
        }
    }

    pub(crate) fn child_rows(&self) -> impl Iterator<Item = SidebarRow<'a>> {
        let machine = self.machine;
        self.children
            .iter()
            .map(move |&agent| SidebarRow::Agent { machine, agent })
    }

    pub(super) fn workspace(&self) -> SidebarTarget {
        SidebarTarget::Context {
            machine: self.machine.clone(),
            target: self.representative.target.context.clone(),
        }
    }

    pub(super) fn key(&self) -> MainKey {
        let agent = self.representative;
        MainKey {
            machine: self.machine.clone(),
            session: agent.target.context.session_id.clone(),
            presentation: main_presentation(agent).clone(),
        }
    }
}

pub(super) fn group<'a>(mut rows: Vec<(&'a Choice, &'a Agent)>) -> Vec<PanelAgents<'a>> {
    rows.sort_by_key(|(_, agent)| (agent.order.tab, agent.order.pane));
    let mut by_main = BTreeMap::new();
    let mut groups = Vec::new();
    for (machine, agent) in rows {
        let index = *by_main
            .entry(main_presentation(agent).as_str())
            .or_insert_with(|| {
                let index = groups.len();
                groups.push(PanelAgents {
                    machine,
                    representative: agent,
                    primary: None,
                    children: Vec::new(),
                });
                index
            });
        let group = &mut groups[index];
        if agent.primary.is_some() {
            group.children.push(agent);
        } else {
            group.primary = Some(agent);
        }
    }
    groups
}

pub(super) fn by_workspace(rows: &[Row]) -> BTreeMap<ContextIdentity<'_>, Vec<PanelAgents<'_>>> {
    let mut workspaces = BTreeMap::<_, Vec<_>>::new();
    for row in rows.iter().filter(|row| row.enabled) {
        if let Some(agent) = &row.agent {
            workspaces
                .entry(context_identity(&row.choice, &agent.target.context))
                .or_default()
                .push((&row.choice, agent));
        }
    }
    workspaces
        .into_iter()
        .map(|(id, rows)| (id, group(rows)))
        .collect()
}

pub(super) fn main_presentation(agent: &Agent) -> &TerminalPresentationId {
    agent
        .primary
        .as_ref()
        .map_or(&agent.target.member, |main| &main.presentation)
}

pub(super) fn main_target(machine: &Choice, agent: &Agent) -> Option<SidebarTarget> {
    Some(SidebarTarget::MainTerminal {
        machine: machine.clone(),
        context: agent.target.context.clone(),
        member: Box::new(ClientMemberTarget {
            tab: agent.target.tab.clone(),
            panel: agent.target.panel.clone(),
            presentation: agent.primary.as_ref()?.presentation.clone(),
        }),
    })
}

pub(crate) fn main_label(main: &MainTerminal, locale: crate::localization::Locale) -> String {
    use crate::terminal_title::{ChromeName, Program};
    main.label
        .clone()
        .or_else(|| {
            let program = Program::from_path(main.program.as_deref()?)?;
            Some(
                locale
                    .chrome_name(ChromeName::Program {
                        program,
                        command: None,
                    })
                    .into_owned(),
            )
        })
        .unwrap_or_else(|| locale.panel_terminal_label(1, "").into_owned())
}
