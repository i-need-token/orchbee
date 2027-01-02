//! What Search lists of the sidebar: every Agent and Workspace its rows name, in its order whatever
//! it folds, with the facts each row shows, and the way to a place Search chose, which is a press on
//! that place's sidebar row. A Client words the facts in its own language.

use super::{Choice, ClientContextTarget, Picker, SelectionOrigin, SidebarRow, SidebarTarget};
use crate::machine_agents::checkpoint::{Row as Agent, Target};
use crate::machine_overview::display_label;
use crate::machines::ProfileId;
use crate::workbench_projection::ClientContextLocation;
use orchbee_workbench_protocol::{MetadataState, WorkbenchMachineId};

/// The Agents and the Workspaces Search lists, each in the sidebar's order. Every text is safe to
/// paint as it is.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct SearchPlaces {
    pub(crate) agents: Vec<AgentPlace>,
    pub(crate) workspaces: Vec<WorkspacePlace>,
    /// The saved machines by the names their marks show.
    pub(crate) machines: Vec<(WorkbenchMachineId, String)>,
}

/// An Agent as Search lists it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AgentPlace {
    machine: Choice,
    pub(crate) target: Target,
    /// What names it ahead of its provider; none where only its provider does.
    pub(crate) title: Option<String>,
    pub(crate) provider: String,
    /// Its Workspace's name; blank for an unnamed one.
    pub(crate) workspace: String,
    /// The machine it runs on, where that is not this computer.
    pub(crate) runs_on: Option<String>,
    pub(crate) state: MetadataState,
    /// The word its Agent reports for its state; else `state_key` names the state.
    pub(crate) state_label: Option<String>,
    pub(crate) state_key: &'static str,
    /// Its terminal is the one in focus.
    pub(crate) current: bool,
    /// The machine it runs on, and the one whose Workspace list holds it, are connected.
    pub(crate) connected: bool,
}

/// A Workspace as Search lists it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct WorkspacePlace {
    machine: Choice,
    pub(crate) target: ClientContextTarget,
    /// Its name; blank for an unnamed one.
    pub(crate) name: String,
    /// What its location line shows: its branch, else its folder.
    pub(crate) line: Option<String>,
    /// The machine its directory is on, where that is not this computer.
    pub(crate) runs_on: Option<String>,
    /// The person is in it.
    pub(crate) current: bool,
    /// The machine its directory is on, and the one whose Workspace list holds it, are connected.
    pub(crate) connected: bool,
}

impl AgentPlace {
    /// The sidebar row a choice of this Agent presses.
    pub(crate) fn sidebar_target(&self) -> SidebarTarget {
        SidebarTarget::Agent {
            machine: self.machine.clone(),
            target: Box::new(self.target.clone()),
        }
    }
}

impl WorkspacePlace {
    /// The sidebar row a choice of this Workspace presses.
    pub(crate) fn sidebar_target(&self) -> SidebarTarget {
        SidebarTarget::Context {
            machine: self.machine.clone(),
            target: self.target.clone(),
        }
    }
}

impl Picker {
    /// Whether Search is open or a Ports & Processes page is painted, which name Agents and
    /// Workspaces from the sidebar's sources while they are.
    pub fn settle_search_open(&mut self, open: bool) {
        self.search_reads = open;
    }

    /// The Agents and the Workspaces the sidebar names, whatever it folds, with what Search shows
    /// of each. `home` is this computer's home folder, which a location line reads as `~`.
    pub fn search_places(&self, home: Option<&str>) -> SearchPlaces {
        let mut places = SearchPlaces {
            machines: self
                .rows
                .iter()
                .filter_map(|row| match &row.choice {
                    Choice::Local => None,
                    Choice::Remote(id) => WorkbenchMachineId::parse(id.as_str()).ok(),
                })
                .map(|machine| {
                    let name = self.remote_name(&machine);
                    (machine, name)
                })
                .collect(),
            ..SearchPlaces::default()
        };
        // An Agent's row follows its Workspace's, whose name and machine it repeats.
        let mut workspace: Option<(String, Option<&WorkbenchMachineId>)> = None;
        for row in self.navigation_rows(false) {
            match row {
                SidebarRow::Context { row, .. } => {
                    workspace = None;
                    let Some(context) = row.context() else {
                        continue;
                    };
                    if context.target.location == ClientContextLocation::NoWorkspace {
                        continue;
                    }
                    let name = display_label(self.workspace_name(row).unwrap_or_default());
                    let home = home.filter(|_| row.choice == Choice::Local);
                    let folder = self
                        .workspace_directory(row)
                        .map(|path| super::folder_name(path, home));
                    // The branch or the repositories, else the folder, as the sidebar's location
                    // line names them.
                    let line = self
                        .workspace_git(row)
                        .and_then(|git| {
                            git.repositories_line(self.workspace_name(row))
                                .or_else(|| git.branch.clone())
                        })
                        .or(folder)
                        .map(|line| display_label(&line));
                    let runs_on = self
                        .space_checkpoint_row(row)
                        .and_then(|observed| observed.directory.as_ref())
                        .and_then(|directory| directory.machine.as_ref());
                    workspace = Some((name.clone(), runs_on));
                    places.workspaces.push(WorkspacePlace {
                        machine: row.choice.clone(),
                        target: context.target.clone(),
                        name,
                        line: line.filter(|line| !line.is_empty()),
                        runs_on: runs_on.map(|machine| self.remote_name(machine)),
                        current: self.current_workspace(row),
                        connected: self.unconnected_state(&row.choice).is_none()
                            && runs_on.is_none_or(|machine| self.runs_connected(machine)),
                    });
                }
                SidebarRow::Agent { machine, agent } => {
                    let Some((name, workspace_runs_on)) = &workspace else {
                        continue;
                    };
                    let place = self.agent_place(machine, agent, name, *workspace_runs_on);
                    places.agents.push(place);
                }
                SidebarRow::Project { .. }
                | SidebarRow::Recents { .. }
                | SidebarRow::FirstWorkspace { .. }
                | SidebarRow::MainTerminal { .. } => {}
            }
        }
        places
    }

    fn agent_place(
        &self,
        machine: &Choice,
        agent: &Agent,
        workspace: &str,
        workspace_runs_on: Option<&WorkbenchMachineId>,
    ) -> AgentPlace {
        // Where its terminal runs: its own mark, else its main terminal's, else its Workspace's.
        let mark = agent
            .mark
            .as_ref()
            .or_else(|| agent.primary.as_ref().and_then(|main| main.mark.as_ref()));
        let runs_on = match mark {
            Some(placement) => placement.machine(),
            None => workspace_runs_on,
        };
        AgentPlace {
            machine: machine.clone(),
            target: agent.target.clone(),
            title: agent.identity_title(),
            provider: display_label(agent.provider()),
            workspace: workspace.to_owned(),
            runs_on: runs_on.map(|machine| self.remote_name(machine)),
            state: agent.display_state(),
            state_label: agent
                .state_label()
                .map(display_label)
                .filter(|label| !label.is_empty()),
            state_key: agent.state_word_key(),
            current: self.current_agent(machine, agent),
            connected: self.unconnected_state(machine).is_none()
                && runs_on.is_none_or(|machine| self.runs_connected(machine)),
        }
    }

    /// The name another machine than this computer goes by after `@`, as its mark names it.
    fn remote_name(&self, machine: &WorkbenchMachineId) -> String {
        self.remote_mark(machine).name
    }

    /// Whether the saved machine a place runs on is connected: neither disabled nor in any state but
    /// online. A machine no saved row names shows no state, so it counts as connected.
    fn runs_connected(&self, machine: &WorkbenchMachineId) -> bool {
        let Some(choice) = ProfileId::parse(machine.as_str()).map(Choice::Remote) else {
            return true;
        };
        self.rows
            .iter()
            .find(|row| row.choice == choice)
            .is_none_or(|row| row.enabled && self.unconnected_state(&choice).is_none())
    }

    /// Goes to the Agent or the Workspace Search chose, as a press on its sidebar row does, whether
    /// or not the sidebar shows that row now. Returns whether the selection began.
    pub(crate) fn go_to_search_place(&mut self, target: &SidebarTarget) -> bool {
        if !self.available || self.open {
            return false;
        }
        let reachable = self.navigation_rows(false).iter().any(|row| match row {
            SidebarRow::Context { row, .. } => {
                row.sidebar_target().as_ref() == Some(target) && self.workspace_reachable(row)
            }
            SidebarRow::Agent { .. } => &row.target() == target,
            SidebarRow::Project { .. }
            | SidebarRow::Recents { .. }
            | SidebarRow::FirstWorkspace { .. }
            | SidebarRow::MainTerminal { .. } => false,
        });
        let Some(selection) = target.selection().filter(|_| reachable) else {
            return false;
        };
        if !self.begin_selection(SelectionOrigin::Direct) {
            return false;
        }
        // The Session decides exact-current after its in-flight selection guards, as it does for
        // a sidebar row.
        self.cancel_sidebar_scroll();
        self.request = Some(selection);
        self.error = None;
        true
    }
}
