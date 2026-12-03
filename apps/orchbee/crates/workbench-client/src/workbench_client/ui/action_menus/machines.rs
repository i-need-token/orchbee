//! A level's Change machine list in the action menu: the rows it opens with, which of them can be
//! chosen, and what a choice starts. A release build moves a Workspace, and the machine manager
//! runs that move; where remote nodes run, every level changes its machine within the Session, and
//! this Client runs the change. The rows keep the order they opened with; newer facts change only
//! what they say. `apps/orchbee/docs/machines.md#change-machine` owns the rules.

use super::super::machine_placement::{Choice, Level};
use super::episode::{Intent, MachineChoices, Target};
use super::{
    ClientContextLocation, MenuAction, MenuTarget, MenuUnavailable, WorkbenchClientState,
    WorkbenchClientUi, intent_availability, visible_unavailable,
};
use crate::machine_change::{Band, Facts, Name, Request, Row};
use crate::machine_color::MachineColor;
use crate::machine_marks::{Placements, terminal_counts};
use crate::terminal_title::ChromeName;
use orchbee_workbench_protocol::WorkbenchPlacement;

/// The rows' actions in list order, then Manage machines….
pub(super) fn actions(choices: &MachineChoices) -> Vec<MenuAction> {
    (0..choices.rows.len())
        .map_while(|index| u16::try_from(index).ok())
        .map(MenuAction::MoveToMachine)
        .chain([MenuAction::ManageMachines])
        .collect()
}

/// The name a row carries to the renderer: a saved machine's name, empty for This computer, which
/// the renderer names in the interface language.
pub(super) fn row_label(row: &Row) -> String {
    row.machine
        .as_ref()
        .map_or_else(String::new, |machine| machine.label.clone())
}

/// The color of the machine this Client's Session runs on; none for this computer.
pub(super) fn here_color(facts: Option<&Facts>) -> Option<crate::machine_color::MachineColor> {
    let facts = facts?;
    let here = facts.here.as_deref()?;
    facts
        .machines
        .iter()
        .find(|machine| machine.id == here)
        .map(|machine| machine.color)
}

/// The name of the machine this Client's Session runs on; empty for this computer.
pub(super) fn here_label(facts: Option<&Facts>) -> String {
    facts
        .and_then(|facts| {
            let here = facts.here.as_deref()?;
            facts
                .machines
                .iter()
                .find(|machine| machine.id == here)
                .map(|machine| machine.label.clone())
        })
        .unwrap_or_default()
}

/// Why a row cannot be chosen now. The row of the machine the level runs on stays choosable, since
/// choosing it changes nothing. Where remote nodes run, a Workspace or a Tab may choose a machine
/// that is not connected, whose terminals then wait for it, and a terminal's change says itself
/// how to connect one.
pub(super) fn unavailable(intent: &Intent, action: &MenuAction) -> Option<MenuUnavailable> {
    let MenuAction::MoveToMachine(index) = action else {
        return None;
    };
    let choices = intent.machines()?;
    let row = choices.rows.get(usize::from(*index))?;
    if row.current {
        None
    } else if choices.moving {
        Some(MenuUnavailable::OperationBusy)
    } else if row.band == Band::Unusable && !orchbee_machine_hub_client::nodes() {
        // The row's state word says why.
        Some(MenuUnavailable::MachineUnavailable)
    } else {
        None
    }
}

/// The move a chosen row asks for; none for the machine the Workspace already runs on.
pub(super) fn request(
    intent: &Intent,
    index: u16,
    state: Option<&WorkbenchClientState>,
) -> Option<Request> {
    let row = intent.machines()?.rows.get(usize::from(index))?;
    if row.current {
        return None;
    }
    let Target::Workspace {
        location: location @ ClientContextLocation::Workspace { workspace_id, .. },
        ..
    } = intent.target()
    else {
        return None;
    };
    let label = state
        .and_then(|state| {
            state
                .cache()
                .navigation()
                .iter()
                .find(|context| &context.location == location)
        })
        .map(super::workspace_title)
        .unwrap_or_default();
    Some(Request {
        workspace: workspace_id.as_str().to_owned(),
        label,
        to: row.id().map(str::to_owned),
        to_label: row_label(row),
    })
}

impl WorkbenchClientUi {
    /// The rows the Change machine list of `target`'s level opens with, from the newest facts:
    /// where remote nodes run, with the level's own machine checked and each machine's terminals
    /// counted.
    pub(super) fn machine_choices(&self, target: &Target) -> MachineChoices {
        let facts = self.machine_facts.clone().unwrap_or_default();
        let level = orchbee_machine_hub_client::nodes()
            .then(|| {
                self.level(target)
                    .and_then(|level| self.level_placement(&level))
            })
            .flatten();
        let rows = match (level, self.state.as_ref()) {
            (Some(placement), Some(state)) => crate::machine_change::level_rows(
                &facts,
                &placement,
                &terminal_counts(state.cache().canonical_snapshot()),
            ),
            _ => crate::machine_change::rows(&facts),
        };
        MachineChoices {
            rows,
            moving: facts.moving || self.machine_placement.busy(),
        }
    }

    /// The level whose machine `target`'s Change machine changes; `None` for one with no
    /// Workspace.
    pub(super) fn level(&self, target: &Target) -> Option<Level> {
        let state = self.state.as_ref()?;
        match target {
            Target::Global => match state.cache().location() {
                ClientContextLocation::Workspace { workspace_id, .. } => {
                    Some(Level::Workspace(workspace_id.clone()))
                }
                ClientContextLocation::NoWorkspace => None,
            },
            Target::Workspace {
                location: ClientContextLocation::Workspace { workspace_id, .. },
                ..
            } => Some(Level::Workspace(workspace_id.clone())),
            Target::Workspace { .. } | Target::Project { .. } => None,
            Target::Tab { location, tab, .. } => Some(Level::Tab {
                context: location.terminal_context_id()?.clone(),
                tab: tab.tab_id().clone(),
            }),
            // A Panel's machine is its main terminal's.
            Target::Pane { pane, .. } => {
                let tab = state
                    .cache()
                    .tab_index(pane.anchor().tab_id())
                    .and_then(|index| state.cache().tabs().get(index))?;
                let panel = tab
                    .panel_index(pane.pane().panel())
                    .and_then(|index| tab.panel(index))?;
                Some(Level::Terminal {
                    context: state.cache().terminal_context_id()?.clone(),
                    tab: pane.anchor().tab_id().clone(),
                    panel: pane.pane().panel().clone(),
                    member: panel.presentation_id().clone(),
                    main: true,
                })
            }
            Target::Agent { target } => {
                let context = target.context.location.terminal_context_id()?.clone();
                let (_, main) = Placements::of(state.cache().canonical_snapshot(), &context)
                    .terminal(&target.member)?;
                Some(Level::Terminal {
                    context,
                    tab: target.tab.clone(),
                    panel: target.panel.clone(),
                    member: target.member.clone(),
                    main,
                })
            }
            Target::MainTerminal { context, member } => Some(Level::Terminal {
                context: context.location.terminal_context_id()?.clone(),
                tab: member.tab.clone(),
                panel: member.panel.clone(),
                member: member.presentation.clone(),
                main: true,
            }),
        }
    }

    /// Where `level` runs now.
    pub(super) fn level_placement(&self, level: &Level) -> Option<WorkbenchPlacement> {
        let snapshot = self.state.as_ref()?.cache().canonical_snapshot();
        match level {
            Level::Workspace(workspace) => Some(
                snapshot.navigation.context_placement(
                    &snapshot
                        .navigation
                        .workspace(workspace)?
                        .terminal_context_id,
                ),
            ),
            Level::Tab { context, tab } => Placements::of(snapshot, context).tab(tab).cloned(),
            Level::Terminal {
                context, member, ..
            } => Placements::of(snapshot, context)
                .terminal(member)
                .map(|(machine, _)| machine.clone()),
        }
    }

    /// The name and color the Change machine row of `target`'s level ends with: where remote
    /// nodes run, the machine the level runs on; otherwise the one this Client's Session runs on.
    /// This computer has an empty name and no color.
    pub(super) fn level_machine(&self, target: &Target) -> (String, Option<MachineColor>) {
        let facts = self.machine_facts.as_ref();
        if !orchbee_machine_hub_client::nodes() {
            return (here_label(facts), here_color(facts));
        }
        let Some(WorkbenchPlacement::Machine(machine)) = self
            .level(target)
            .and_then(|level| self.level_placement(&level))
        else {
            return (String::new(), None);
        };
        facts
            .and_then(|facts| {
                facts
                    .machines
                    .iter()
                    .find(|saved| saved.id == machine.as_str())
            })
            .map_or_else(
                // A machine no longer saved goes by the start of its identity, as its mark does.
                || (machine.as_str().chars().take(8).collect(), None),
                |saved| (saved.label.clone(), Some(saved.color)),
            )
    }

    /// The change a chosen row asks for, where remote nodes run; none for the machine the level
    /// already runs on.
    pub(super) fn machine_choice(&self, intent: &Intent, index: u16) -> Option<Choice> {
        let row = intent.machines()?.rows.get(usize::from(index))?;
        if row.current {
            return None;
        }
        Some(Choice {
            level: self.level(intent.target())?,
            machine: row.placement()?,
            label: row_label(row),
            name: self.terminal_name(intent),
        })
    }

    /// What a terminal's question names it by: an Agent by the name its row shows, a Panel's
    /// main terminal by the name its Panel shows where that is no program's own.
    fn terminal_name(&self, intent: &Intent) -> Option<Name> {
        match (intent.target(), intent.entry()) {
            (Target::Agent { .. }, MenuTarget::Machines(level)) => match level.as_ref() {
                MenuTarget::Agent { title, .. } if !title.is_empty() => {
                    Some(Name::Agent(title.clone()))
                }
                _ => None,
            },
            (Target::Pane { pane, .. }, _) => {
                let view = self.view();
                let state = self.state.as_ref()?;
                let tab = state
                    .cache()
                    .tab_index(pane.anchor().tab_id())
                    .and_then(|index| state.cache().tabs().get(index))?;
                let panel = tab
                    .panel_index(pane.pane().panel())
                    .and_then(|index| tab.panel(index))?;
                match view.panel_name(panel)? {
                    ChromeName::Text(name) => Some(Name::Shown(name.to_owned())),
                    ChromeName::Program { .. } => None,
                }
            }
            _ => None,
        }
    }

    /// Takes the machine manager's newest facts; an open list shows what changed. True when the
    /// list needs a new draw.
    pub(in crate::workbench_client) fn observe_machine_change(&mut self, facts: Facts) -> bool {
        if self.machine_facts.as_ref() == Some(&facts) {
            return false;
        }
        let changed = self.menus.refresh_machines(&facts);
        self.machine_facts = Some(facts);
        if changed && let Some(intent) = self.menus.intent() {
            let facts = self.row_facts(intent.target());
            let state = self.state.as_ref();
            let (menu, intent, discovery) = self.menus.menu_with_facts();
            if let Some(intent) = intent {
                menu.refresh_availability(|action| {
                    visible_unavailable(intent_availability(
                        intent, state, discovery, action, facts,
                    ))
                });
            }
        }
        changed
    }

    /// The move the person chose in the list, once.
    pub(in crate::workbench_client) fn take_machine_change_request(&mut self) -> Option<Request> {
        self.machine_request.take()
    }

    /// Whether an open menu offers Change machine or is its list, so the machine manager keeps
    /// what the machines have free current.
    pub(in crate::workbench_client) fn machine_change_wanted(&self) -> bool {
        self.menus.view().is_some_and(|menu| {
            menu.actions.iter().any(|action| {
                matches!(
                    action,
                    MenuAction::ChangeMachine | MenuAction::MoveToMachine(_)
                )
            })
        })
    }

    /// Whether the machine list itself is open, the only place that shows free capacity; a
    /// menu that only offers Change machine reads no capacity, so it never starts the hub.
    pub(in crate::workbench_client) fn machine_list_open(&self) -> bool {
        self.menus.view().is_some_and(|menu| {
            menu.actions
                .iter()
                .any(|action| matches!(action, MenuAction::MoveToMachine(_)))
        })
    }
}
