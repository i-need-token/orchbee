//! One local menu intent; existing membership and action owners retain all execution authority.
//! The episode itself belongs to `episode`; this module evaluates its rules against the other
//! owners and executes what it confirms.
use super::{
    ClientAction, ClientPhaseKind, DesktopButton, Geometry, ModalPresentation, PaneRef,
    WorkbenchClientNotice, WorkbenchClientState, WorkbenchClientUi, WorkbenchClientView,
};
use crate::action_menu::{
    DrawnMenuSource, MenuAction, MenuAnchor, MenuControl, MenuDraw, MenuInputContext,
    MenuInputReadiness, MenuSearchChild, MenuTarget, MenuToken, MenuUnavailable, MenuView,
    SearchRow,
};
use crate::action_projection::ActionAvailability;
use crate::agent_board::picker::MenuAgents;
use crate::client_view::KeyEvent;
use crate::localization::SearchFilter;
use crate::one_time_hint::OneTimeHint;
use crate::processes_page::values::Waits;
use crate::tui_presentation::GeometrySettlement;
use crate::usage_page::keys::Act;
use crate::workbench_projection::{
    ClientContextLocation, MenuContextSource, project_native_context_tabs,
};
use crate::workbench_state::{PanelMoveUnavailable, ZoomUnavailable};
use episode::{
    Discovery, Intent, Origin, ParentMenu, ProjectContext, Stage, TabResolverSource, Target,
};
pub(super) use episode::{MenuEpisode, NavigationKey};
use orchbee_workbench_protocol::QuotaResumeChoice;
pub(super) use search::SearchSources;
use std::time::Duration;
mod episode;
mod machines;
mod search;
mod sidebar;
#[cfg(test)]
mod tests;

fn selected_presentation(
    state: &WorkbenchClientState,
    pane: &PaneRef,
) -> Option<orchbee_workbench_protocol::TerminalPresentationId> {
    let tab = state
        .cache()
        .tabs()
        .get(state.cache().tab_index(pane.anchor().tab_id())?)?;
    let panel = tab.panel(tab.panel_index(pane.pane().panel())?)?;
    Some(
        state
            .selected_presentation(panel)?
            .presentation_id()
            .clone(),
    )
}

/// The Agent's terminal in the canonical snapshot: whether it is its Panel's primary terminal, or
/// `None` once its Panel no longer holds that terminal.
fn agent_member(
    state: &WorkbenchClientState,
    target: &crate::machine_agents::Target,
) -> Option<bool> {
    let destination =
        project_native_context_tabs(state.cache().canonical_snapshot(), &target.context.location)
            .ok()?;
    let tab = destination
        .tabs()
        .get(destination.tab_index(&target.tab)?)?;
    let panel = tab.panel(tab.panel_index(&target.panel)?)?;
    let member = panel.presentation(panel.presentation_index(&target.member)?)?;
    let binding = member.binding()?;
    (binding.worker_id() == &target.terminal.worker_id
        && binding.terminal_id() == &target.terminal.terminal_id)
        .then(|| panel.is_main(&target.member))
}

fn main_terminal_exists(
    state: &WorkbenchClientState,
    context: &crate::client_context::ClientContextTarget,
    member: &crate::workbench_projection::ClientMemberTarget,
) -> bool {
    state.cache().session_id() == &context.session_id
        && project_native_context_tabs(state.cache().canonical_snapshot(), &context.location)
            .ok()
            .is_some_and(|destination| {
                destination
                    .tab_index(&member.tab)
                    .and_then(|index| destination.tabs().get(index))
                    .and_then(|tab| tab.panel_by_id(&member.panel))
                    .is_some_and(|panel| panel.is_main(&member.presentation))
            })
}

fn main_terminal_focused(
    state: &WorkbenchClientState,
    context: &crate::client_context::ClientContextTarget,
    member: &crate::workbench_projection::ClientMemberTarget,
) -> bool {
    state.cache().location() == &context.location
        && matches!(
            state.phase_kind(),
            ClientPhaseKind::Ready
                | ClientPhaseKind::SelectedWithoutAttachment
                | ClientPhaseKind::RetryableAttachUnavailable
        )
        && state
            .active()
            .is_some_and(|active| active.key().anchor().tab_id() == &member.tab)
        && state.focus_panel_id() == Some(&member.panel)
        && state
            .cache()
            .tab_index(&member.tab)
            .and_then(|i| state.cache().tabs()[i].panel_by_id(&member.panel))
            .and_then(|panel| state.selected_presentation(panel))
            .is_some_and(|shown| shown.presentation_id() == &member.presentation)
}

/// Whether the Agent's Panel holds focus with its terminal selected, in the Workspace it belongs to.
fn agent_focused(state: &WorkbenchClientState, target: &crate::machine_agents::Target) -> bool {
    state.cache().location() == &target.context.location
        && state.focus_pane_ref().is_some_and(|pane| {
            pane.anchor().tab_id() == &target.tab
                && pane.pane().panel() == &target.panel
                && state.desired() == Some(pane.pane())
                && selected_presentation(state, &pane).as_ref() == Some(&target.member)
        })
}

/// Whether the Agent's Panel is focused and the Client has settled on it, so its action may run.
fn agent_reached(state: &WorkbenchClientState, target: &crate::machine_agents::Target) -> bool {
    agent_focused(state, target)
        && matches!(
            state.phase_kind(),
            ClientPhaseKind::Empty
                | ClientPhaseKind::Ready
                | ClientPhaseKind::SelectedWithoutAttachment
                | ClientPhaseKind::RetryableAttachUnavailable
        )
}

/// Whether a Pane target can copy its terminal selection now. `Hidden` when the target is not the
/// focused, frame-backed pane, because the copy acts on the focused pane's selection.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum CopyReadiness {
    Hidden,
    NoSelection,
    Busy,
    Ready,
}

/// What only the UI knows about a target's rows, read by the same owners that run them.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct RowFacts {
    copy: CopyReadiness,
    /// Whether Last Panel has an earlier Panel to return to; `None` until focus settles, when only
    /// the attempt can tell.
    last_panel: Option<bool>,
    /// The addressed terminal is the focused one, whose viewer was lost and waits to reattach or
    /// whose machine stopped it, so Clear terminal and Copy mode, which need its attachment,
    /// refuse. A launch failure is left out: Copy mode then shows the failure, and the status line
    /// names it instead.
    disconnected: bool,
    /// Find in terminal would open on the addressed Panel: the same terminal rule its shortcut
    /// applies.
    find_ready: bool,
    child_terminal_actions: bool,
    /// Start in new child terminal ▸ lists more than New child terminal's own default.
    child_choices: bool,
    /// The Session changes machines and another machine is saved, so every level offers Change
    /// machine.
    machine_placement: bool,
    /// The focused Panel shows a terminal a restore holds because it had ended before the restart,
    /// which the global menu's Reopen terminal starts again; `Some(true)` while a restore of it is
    /// in flight.
    reopen: Option<bool>,
    /// The Session serves the Area commands and the focused Panel shows a content, so the global
    /// menu offers Move to… and, beside another content, that content's close.
    content_moves: bool,
    /// The Session serves the Area commands.
    areas: bool,
    /// The Session serves the Ports & Processes page.
    processes: bool,
    /// What the row of a Ports & Processes page waits for, while its menu is open.
    processes_row: Option<Waits>,
    /// The Session serves the usage page.
    usage: bool,
    /// Whether a Desktop window can show what this window shows.
    desktop: DesktopButton,
}

/// Whether `target`'s Agent rows start in a new Tab on another machine than this computer: a
/// Workspace row's in that Workspace, any other's in the current one.
fn agents_elsewhere(state: Option<&WorkbenchClientState>, target: &Target) -> bool {
    let Some(state) = state else {
        return false;
    };
    let context = match target {
        Target::Workspace { location, .. } => location.terminal_context_id(),
        _ => state.cache().terminal_context_id(),
    };
    context.is_some_and(|context| {
        state
            .cache()
            .canonical_snapshot()
            .navigation
            .context_placement(context)
            .machine()
            .is_some()
    })
}

/// The Workspace whose page a row opens: the one a Workspace's menu names, else the one in use.
fn page_workspace(
    state: Option<&WorkbenchClientState>,
    target: &Target,
) -> Option<orchbee_workbench_protocol::WorkbenchWorkspaceId> {
    let location = match target {
        Target::Workspace { location, .. } => location,
        _ => state?.cache().location(),
    };
    match location {
        ClientContextLocation::Workspace { workspace_id, .. } => Some(workspace_id.clone()),
        _ => None,
    }
}

fn action_availability(
    capabilities: crate::tui_capabilities::Capabilities,
    state: Option<&WorkbenchClientState>,
    target: &Target,
    action: MenuAction,
    pointer_released: bool,
    facts: RowFacts,
) -> ActionAvailability<MenuUnavailable> {
    if let MenuAction::Key(row) = action {
        return key_row_availability(capabilities, row);
    }
    // Search's own rows go where they name; only the terminal it would look in can be gone.
    if let MenuAction::Search(row) = action {
        return ActionAvailability::from_disabled_reason(
            (row == SearchRow::FindInTerminal && !facts.find_ready)
                .then_some(MenuUnavailable::TerminalDisconnected),
        );
    }
    if matches!(action, MenuAction::ContentMoves | MenuAction::CloseContent)
        && !(matches!(target, Target::Global) && facts.content_moves)
    {
        return ActionAvailability::Hidden;
    }
    // Floating windows come from a Session that serves the Area commands. Next Area needs one to
    // walk to, and the floating window's own rows show while this window shows one.
    match action {
        MenuAction::FloatPanel => {
            if !facts.areas {
                return ActionAvailability::Hidden;
            }
            let panel = match target {
                Target::Pane { pane, .. } => Some(pane.pane().panel()),
                Target::Global => state.and_then(WorkbenchClientState::focus_panel_id),
                _ => None,
            };
            return match (state, panel) {
                (Some(state), Some(panel)) if state.alone_in_floating_area(panel, false) => {
                    ActionAvailability::Disabled(MenuUnavailable::AlreadyFloating)
                }
                (Some(_), Some(_)) => ActionAvailability::Enabled,
                _ => ActionAvailability::Disabled(MenuUnavailable::FocusedPanelRequired),
            };
        }
        MenuAction::OpenProcesses | MenuAction::OpenUsage => {
            let served = if action == MenuAction::OpenUsage {
                facts.usage
            } else {
                facts.processes
            };
            if !served {
                return ActionAvailability::Hidden;
            }
            return ActionAvailability::from_disabled_reason(
                page_workspace(state, target)
                    .is_none()
                    .then_some(MenuUnavailable::WorkspaceRequired),
            );
        }
        MenuAction::UsageAct(act) => {
            return ActionAvailability::from_disabled_reason(match (act, facts.desktop) {
                (Act::Divide(_), _) | (Act::ShowInDesktop, DesktopButton::Enabled) => None,
                (Act::ShowInDesktop, DesktopButton::Checking) => {
                    Some(MenuUnavailable::OperationBusy)
                }
                (Act::ShowInDesktop, DesktopButton::Disabled(reason)) => {
                    Some(MenuUnavailable::Desktop(reason))
                }
            });
        }
        MenuAction::ProcessesAct(act) => {
            return ActionAvailability::from_disabled_reason(match facts.processes_row {
                Some(waits) if waits.allow(act) => None,
                Some(Waits::End) => Some(MenuUnavailable::OperationBusy),
                _ => Some(MenuUnavailable::MachineUnreachable),
            });
        }
        MenuAction::NextArea
            if !facts.areas
                || state.is_none_or(|state| state.cache().area_locations().len() < 2) =>
        {
            return ActionAvailability::Hidden;
        }
        // Several Areas in the layout, or a floating window to expand.
        MenuAction::ToggleAreaZoom
            if !facts.areas
                || state.is_none_or(|state| {
                    !state.cache().shows_floating_area()
                        && state
                            .cache()
                            .docked_tree()
                            .is_none_or(|tree| tree.areas().len() < 2)
                }) =>
        {
            return ActionAvailability::Hidden;
        }
        MenuAction::TabMoves | MenuAction::GroupMoves if !facts.areas => {
            return ActionAvailability::Hidden;
        }
        // The layout's Area this window focuses floats or closes while the layout splits another.
        MenuAction::FloatArea | MenuAction::CloseArea
            if !facts.areas
                || !matches!(target, Target::Global)
                || state.is_none_or(|state| {
                    state.cache().shows_floating_area()
                        || state
                            .cache()
                            .docked_tree()
                            .is_none_or(|tree| tree.areas().len() < 2)
                }) =>
        {
            return ActionAvailability::Hidden;
        }
        // Over a layout of one Area that holds no Tab, the merge row already reads Put back in
        // layout and fills that Area.
        MenuAction::PutBackArea
            if !facts.areas
                || !matches!(target, Target::Global)
                || state.is_none_or(|state| {
                    !state.cache().shows_floating_area()
                        || (state.docked_area().is_none()
                            && state
                                .cache()
                                .docked_tree()
                                .is_none_or(|tree| tree.areas().len() < 2))
                }) =>
        {
            return ActionAvailability::Hidden;
        }
        // A choice among the layout's Areas: the neighbours of the one this window focuses, or each
        // for a floating window, where it stands in for the merge into the one the layout focuses.
        MenuAction::AreaMerges
            if !facts.areas
                || !matches!(target, Target::Global)
                || state.is_none_or(|state| {
                    state
                        .cache()
                        .docked_tree()
                        .is_none_or(|tree| tree.areas().len() < 2)
                }) =>
        {
            return ActionAvailability::Hidden;
        }
        MenuAction::MergeFloatingArea
            if state.is_some_and(|state| {
                state
                    .cache()
                    .docked_tree()
                    .is_some_and(|tree| tree.areas().len() > 1)
            }) =>
        {
            return ActionAvailability::Hidden;
        }
        MenuAction::ShrinkFloatingArea
        | MenuAction::MergeFloatingArea
        | MenuAction::CloseFloatingArea
            if !facts.areas
                || !matches!(target, Target::Global)
                || state.is_none_or(|state| !state.cache().shows_floating_area()) =>
        {
            return ActionAvailability::Hidden;
        }
        // Only a floating window of one Tab with one Panel docks, into a Tab the layout shows.
        MenuAction::DockFloatingArea
            if !facts.areas
                || !matches!(target, Target::Global)
                || state.is_none_or(|state| state.floating_dock().is_none()) =>
        {
            return ActionAvailability::Hidden;
        }
        _ => {}
    }
    if action == MenuAction::ReopenTerminal {
        return match (target, facts.reopen) {
            (Target::Global, Some(false)) => ActionAvailability::Enabled,
            (Target::Global, Some(true)) => {
                ActionAvailability::Disabled(MenuUnavailable::OperationBusy)
            }
            _ => ActionAvailability::Hidden,
        };
    }
    // Other machines exist only where this host keeps saved machines.
    if matches!(
        action,
        MenuAction::ChangeMachine | MenuAction::MoveToMachine(_) | MenuAction::ManageMachines
    ) && !capabilities.supports(crate::tui_capabilities::Capability::SavedMachines)
    {
        return ActionAvailability::Hidden;
    }
    // Every level changes its machine within its Session, once the Session serves that and
    // another machine is saved.
    if action == MenuAction::ChangeMachine && !facts.machine_placement {
        return ActionAvailability::Hidden;
    }
    // The global row changes the machine of the Workspace in use.
    if matches!(target, Target::Global)
        && action == MenuAction::ChangeMachine
        && state.is_none_or(|state| {
            !matches!(
                state.cache().location(),
                ClientContextLocation::Workspace { .. }
            )
        })
    {
        return ActionAvailability::Disabled(MenuUnavailable::WorkspaceRequired);
    }
    // Worktrees ▸ needs the same host effect as the global Open Worktree…, and the Agent rows and
    // the submenus of them the same as Start Agent….
    let effect = match action {
        MenuAction::WorkspaceWorktrees => MenuAction::OpenWorktree.client_action(),
        MenuAction::StartAgentInTab(_)
        | MenuAction::StartAgentInChild(_)
        | MenuAction::MoreAgents
        | MenuAction::WorkspaceAgents => MenuAction::StartAgent.client_action(),
        _ => action.client_action(),
    };
    if effect
        .as_ref()
        .and_then(crate::tui_capabilities::for_action)
        .is_some_and(|capability| !capabilities.supports(capability))
    {
        return ActionAvailability::Hidden;
    }
    // These rows list this computer's Agents, which another machine may not have.
    if matches!(
        action,
        MenuAction::WorkspaceAgents | MenuAction::StartAgentInTab(_)
    ) && agents_elsewhere(state, target)
    {
        return ActionAvailability::Disabled(MenuUnavailable::OtherMachine);
    }
    if action == MenuAction::NewTab
        && !capabilities.supports(crate::tui_capabilities::Capability::DirectoryInput)
        && state.is_some_and(|state| {
            matches!(state.cache().location(), ClientContextLocation::NoWorkspace)
        })
    {
        return ActionAvailability::Hidden;
    }
    if let (
        Some(state),
        Target::Pane {
            pane, presentation, ..
        },
    ) = (state, target)
    {
        // Zoom needs another panel to hide; Take control applies only while another Client
        // holds the panel's size.
        let hidden = match action {
            // Close acts on the terminal the menu opened on: a child terminal the drawer shows
            // closes alone, and the main terminal closes with its whole Panel.
            MenuAction::ClosePane | MenuAction::CloseChildTerminal => {
                let child = state
                    .cache()
                    .tab_index(pane.anchor().tab_id())
                    .and_then(|index| state.cache().tabs()[index].panel_by_id(pane.pane().panel()))
                    .is_some_and(|panel| !panel.is_main(presentation));
                child == (action == MenuAction::ClosePane)
            }
            MenuAction::Zoom => state
                .cache()
                .tab_index(pane.anchor().tab_id())
                .and_then(|index| state.cache().tabs().get(index))
                .is_none_or(|tab| tab.panel_count() < 2),
            MenuAction::PanelTerminals => state
                .cache()
                .tab_index(pane.anchor().tab_id())
                .and_then(|index| state.cache().tabs()[index].panel_by_id(pane.pane().panel()))
                .is_none_or(|panel| state.listed_members(panel).len() < 2),
            MenuAction::ChildTerminalChoices if !facts.child_choices => true,
            MenuAction::Takeover => !state.pane_facts().any(|(record, _, mode)| {
                record == *pane
                    && matches!(mode, Some(crate::workbench_state::ControllerMode::ReadOnly))
            }),
            _ => false,
        };
        if hidden {
            return ActionAvailability::Hidden;
        }
    }
    if let Target::Agent { target: agent } = target {
        let primary = state.and_then(|state| agent_member(state, agent));
        if (matches!(action, MenuAction::RenamePanel | MenuAction::ClosePane)
            && primary != Some(true))
            || (action == MenuAction::CloseChildTerminal
                && (primary != Some(false) || !facts.child_terminal_actions))
        {
            return ActionAvailability::Hidden;
        }
    }
    if matches!(
        action,
        MenuAction::CloseChildTerminal | MenuAction::StartAgentInChild(_)
    ) && !facts.child_terminal_actions
    {
        return ActionAvailability::Hidden;
    }
    if action == MenuAction::CopySelection {
        return match (target, facts.copy) {
            (Target::Pane { .. }, CopyReadiness::Ready) => ActionAvailability::Enabled,
            (Target::Pane { .. }, CopyReadiness::Busy) => {
                ActionAvailability::Disabled(MenuUnavailable::OperationBusy)
            }
            (Target::Pane { .. }, CopyReadiness::NoSelection) => {
                ActionAvailability::Disabled(MenuUnavailable::NoSelection)
            }
            _ => ActionAvailability::Hidden,
        };
    }
    if matches!(target, Target::Global)
        && matches!(
            action,
            MenuAction::ChildTerminalCreation
                | MenuAction::ChildTerminalChoices
                | MenuAction::PanelTerminals
                | MenuAction::NextChildTerminal
                | MenuAction::PreviousChildTerminal
        )
    {
        let panel = state.and_then(|state| {
            let active = state.active()?;
            state
                .cache()
                .tabs()
                .get(active.index())?
                .panel(active.panel_index())
        });
        match (action.clone(), panel) {
            (MenuAction::PanelTerminals, panel)
                if panel.is_none_or(|panel| {
                    state.is_none_or(|state| state.listed_members(panel).len() < 2)
                }) =>
            {
                return ActionAvailability::Hidden;
            }
            (MenuAction::ChildTerminalChoices, _) if !facts.child_choices => {
                return ActionAvailability::Hidden;
            }
            (
                MenuAction::ChildTerminalCreation
                | MenuAction::NextChildTerminal
                | MenuAction::PreviousChildTerminal,
                None,
            ) => {
                return ActionAvailability::Disabled(MenuUnavailable::FocusedPanelRequired);
            }
            // The keys walk the main terminal and its child terminals, so one alone has no other.
            (MenuAction::NextChildTerminal | MenuAction::PreviousChildTerminal, Some(panel))
                if state.is_none_or(|state| state.listed_members(panel).len() < 2) =>
            {
                return ActionAvailability::Disabled(MenuUnavailable::NoChildTerminals);
            }
            _ => {}
        }
    }
    if matches!(target, Target::Global)
        && matches!(
            action,
            MenuAction::RenameTab
                | MenuAction::RenamePanel
                | MenuAction::ClearTerminal
                | MenuAction::NewTabToRight
                | MenuAction::DuplicateTab
                | MenuAction::MoveTabPrevious
                | MenuAction::MoveTabNext
                | MenuAction::MoveTabFirst
                | MenuAction::MoveTabLast
                | MenuAction::SelectAllTabs
                | MenuAction::ClearTabSelection
                | MenuAction::CloseTab
                | MenuAction::CloseTrailingTabs
                | MenuAction::LastPanel
                | MenuAction::FocusPanel(_)
                | MenuAction::ResizePanel(_)
                | MenuAction::SplitPanel(_)
                | MenuAction::Zoom
                | MenuAction::Copy
                | MenuAction::ClosePane
                | MenuAction::MovePanel(_)
        )
        && state.is_none_or(|state| state.focus_pane_ref().is_none())
    {
        return ActionAvailability::Disabled(MenuUnavailable::FocusedPanelRequired);
    }
    // Rename names the focused Panel's terminal; a Panel holding a file has nothing to name. A
    // pane's own menu opens on a terminal it shows.
    if let (Some(state), Target::Global, MenuAction::RenamePanel) = (state, target, &action)
        && state
            .active()
            .and_then(|active| {
                state
                    .cache()
                    .tabs()
                    .get(active.index())?
                    .panel(active.panel_index())
            })
            .is_some_and(|panel| panel.sole_primary().is_none())
    {
        return ActionAvailability::Hidden;
    }
    // The move admission refuses by the same rule, so an enabled row always has a Panel to trade
    // places with.
    if let (Some(state), Target::Global, MenuAction::MovePanel(direction)) =
        (state, target, &action)
        && let Err(reason) = state.panel_move_target(*direction)
    {
        return ActionAvailability::Disabled(match reason {
            PanelMoveUnavailable::FocusedPanelRequired => MenuUnavailable::FocusedPanelRequired,
            PanelMoveUnavailable::Zoomed => MenuUnavailable::PanelMaximized,
            PanelMoveUnavailable::NoNeighbor => MenuUnavailable::NoPanel(*direction),
        });
    }
    // The toggle refuses by the same rule; a maximized Tab holds another Panel, so it restores.
    if let (Some(state), Target::Global, MenuAction::Zoom) = (state, target, &action)
        && let Err(reason) = state.zoom_tab()
    {
        return ActionAvailability::Disabled(match reason {
            ZoomUnavailable::FocusedPanelRequired => MenuUnavailable::FocusedPanelRequired,
            ZoomUnavailable::SinglePanel => MenuUnavailable::MultiplePanelsRequired,
        });
    }
    if let (Some(state), Target::Global, Some(direction)) = (
        state,
        target,
        super::tab_groups::tab_move_direction(&action),
    ) && let Some(Err(reason)) = state
        .active()
        .and_then(|active| super::tab_groups::tab_move(state, active.index(), direction))
    {
        return ActionAvailability::Disabled(reason);
    }
    if matches!(target, Target::Global) && action == MenuAction::LastPanel {
        return ActionAvailability::from_disabled_reason(
            (facts.last_panel == Some(false)).then_some(MenuUnavailable::NoEarlierPanel),
        );
    }
    if action == MenuAction::FindInTerminal && !facts.find_ready {
        return ActionAvailability::Disabled(MenuUnavailable::TerminalDisconnected);
    }
    if matches!(action, MenuAction::ClearTerminal | MenuAction::Copy) && facts.disconnected {
        return ActionAvailability::Disabled(MenuUnavailable::TerminalDisconnected);
    }
    if matches!(action, MenuAction::NewTabWithProfile(_))
        && state.is_some_and(|state| {
            matches!(state.cache().location(), ClientContextLocation::NoWorkspace)
                && state.cache().tabs().is_empty()
        })
    {
        return ActionAvailability::Disabled(MenuUnavailable::WorkspaceRequired);
    }
    let addressed = match (state, target) {
        (Some(state), Target::Tab { tab, .. }) => Some((state, &**tab)),
        // The global menu's Tab rows address the current Tab.
        (Some(state), Target::Global) => {
            super::tab_groups::current_tab(state).map(|tab| (state, tab))
        }
        _ => None,
    };
    if let Some((state, tab)) = addressed
        && super::tab_groups::close_tab_ids(state, tab.tab_id(), action.clone())
            .is_some_and(|ids| ids.is_empty())
    {
        return ActionAvailability::Disabled(MenuUnavailable::NoMatchingTabs);
    }
    if setup_row(target, &action) {
        return ActionAvailability::from_disabled_reason(
            state
                .is_none_or(|state| !state.setup_row_available())
                .then_some(MenuUnavailable::OperationBusy),
        );
    }
    if (matches!(target, Target::Project { .. }) && action == MenuAction::CloseProjectWorkspaces)
        || (matches!(target, Target::Workspace { .. })
            && matches!(
                action,
                MenuAction::CloseWorkspace | MenuAction::DeleteWorkspace
            ))
    {
        let available = state.is_some_and(|state| {
            state.close_scope_available()
                || matches!(target,
                    Target::Workspace {
                        location: ClientContextLocation::Workspace { workspace_id, .. }, ..
                    } if state.can_confirm_guarded_workspace_close(workspace_id))
        });
        return ActionAvailability::from_disabled_reason(
            (!available).then_some(MenuUnavailable::OperationBusy),
        );
    }
    if matches!(target, Target::Project { .. }) && action == MenuAction::WorkspaceCreation {
        // The submenu reports each choice's own availability.
        return ActionAvailability::Enabled;
    }
    if matches!(
        action,
        MenuAction::OpenWorktreeAt(_)
            | MenuAction::NewWorktree
            | MenuAction::RemoveWorktree
            | MenuAction::WorkspaceWorktrees
    ) && matches!(target, Target::Workspace { .. } | Target::Project { .. })
    {
        return ActionAvailability::from_disabled_reason(
            state
                .and_then(WorkbenchClientState::worktree_origin)
                .is_none()
                .then_some(MenuUnavailable::OperationBusy),
        );
    }
    if matches!(target, Target::Project { context: None, .. }) {
        return ActionAvailability::Disabled(MenuUnavailable::ProjectWorkspaceRequired);
    }
    if action == MenuAction::ReleasePointer && pointer_released {
        return ActionAvailability::Disabled(MenuUnavailable::PointerReleased);
    }
    ActionAvailability::Enabled
}

impl WorkbenchClientUi {
    /// Replaces the configured commands the global menu lists; an open menu keeps its rows.
    pub fn configure_menu_commands(&mut self, commands: Vec<(String, Option<String>)>) {
        self.configured_commands = commands;
    }
}

/// A key row runs nothing, so it says where its key works; a key the host cannot use is hidden.
fn key_row_availability(
    capabilities: crate::tui_capabilities::Capabilities,
    row: crate::action_menu::KeyRow,
) -> ActionAvailability<MenuUnavailable> {
    use crate::action_menu::KeyRow;
    match row {
        KeyRow::Copy(crate::localization::PrefixDesc::CopySubmit)
            if !capabilities.supports(crate::tui_capabilities::Capability::Clipboard) =>
        {
            ActionAvailability::Hidden
        }
        KeyRow::Prefix(_) => ActionAvailability::Disabled(MenuUnavailable::KeyOnly),
        KeyRow::Copy(_) => ActionAvailability::Disabled(MenuUnavailable::KeyInCopyMode),
        KeyRow::Sidebar(_) => ActionAvailability::Disabled(MenuUnavailable::KeyInSidebar),
    }
}

/// A row that leads to a request of the setup owner, whose admission needs the refresh slot.
fn setup_row(target: &Target, action: &MenuAction) -> bool {
    matches!(
        action,
        MenuAction::WorkspaceAtDirectory
            | MenuAction::WorkspaceInFolder(_)
            | MenuAction::WorkspaceProjects
            | MenuAction::CreateWorkspaceProject
            | MenuAction::LeaveWorkspaceProject
            | MenuAction::JoinWorkspaceProject(_)
    ) || (matches!(target, Target::Project { .. })
        && matches!(
            action,
            MenuAction::QuickWorkspace | MenuAction::RenameProject | MenuAction::DeleteProject
        ))
}

/// Change machine and the rows of its list, which act on their level wherever it stands.
const fn machine_row(action: &MenuAction) -> bool {
    matches!(
        action,
        MenuAction::ChangeMachine | MenuAction::MoveToMachine(_) | MenuAction::ManageMachines
    )
}

fn visible_unavailable(
    availability: ActionAvailability<MenuUnavailable>,
) -> Option<MenuUnavailable> {
    match availability {
        ActionAvailability::Enabled => None,
        ActionAvailability::Disabled(reason) => Some(reason),
        // Callers remove hidden rows or cancel the episode before asking for a visible reason.
        ActionAvailability::Hidden => None,
    }
}

fn intent_availability(
    intent: &Intent,
    state: Option<&WorkbenchClientState>,
    discovery: Option<&Discovery>,
    action: MenuAction,
    facts: RowFacts,
) -> ActionAvailability<MenuUnavailable> {
    let availability = action_availability(
        intent.capabilities(),
        state,
        intent.target(),
        action.clone(),
        intent.pointer_released(),
        facts,
    );
    if availability.is_enabled() {
        ActionAvailability::from_disabled_reason(
            sidebar::unavailable(intent.entry(), discovery, &action)
                .or_else(|| machines::unavailable(intent, &action))
                .or_else(|| super::content_moves::unavailable(intent.entry(), state, &action))
                .or_else(|| super::area_moves::unavailable(intent.entry(), state, &action)),
        )
    } else {
        availability
    }
}

/// The rows that start `agents` by `start`: those a menu lists itself, then More Agents ▸ for the
/// others.
fn agent_rows(agents: MenuAgents, start: fn(&'static str) -> MenuAction) -> Vec<MenuAction> {
    let more = (!agents.more.is_empty()).then_some(MenuAction::MoreAgents);
    agents.listed.into_iter().map(start).chain(more).collect()
}

/// The name a Workspace's own menus carry as their heading, the one its sidebar row shows.
fn workspace_title(context: &crate::workbench_projection::ClientContext) -> String {
    context
        .workspace_label
        .as_ref()
        .map_or(String::new(), |label| label.as_str().to_owned())
}

impl WorkbenchClientView<'_> {
    /// Whether `[v]` beside `[+]` offers the new-Tab menu: more than one shell, or an Agent.
    pub(crate) fn new_tab_menu(&self) -> bool {
        self.new_tab_menu.is_some_and(|menu| {
            menu.shells
                + menu
                    .agents
                    .map_or(0, |board| board.menu_agents().listed.len())
                > 1
        })
    }

    /// Creation uses the painted context even when it contains no Tabs. Navigation marks a
    /// Workspace at its first Area of Tabs, while the strip paints the floating Area this window
    /// shows in its place, so a close or page of one of its Tabs names that Area.
    pub(crate) fn tab_create_target(&self) -> Option<crate::action_menu::DrawnTabCreate> {
        let marked = self
            .context_at(self.active_context_position()?.checked_sub(1)?)?
            .location();
        let state = self.state.as_ref()?;
        let location = if marked == state.docked_location() {
            state.location()
        } else {
            marked
        };
        Some(crate::action_menu::DrawnTabCreate {
            source: self.action_menu_source()?,
            location: location.clone(),
        })
    }
    pub(crate) fn action_menu(&self) -> Option<MenuView<'_>> {
        self.menu.and_then(MenuEpisode::view)
    }
    pub(crate) fn action_menu_cascade(&self) -> Vec<MenuView<'_>> {
        self.menu.map(MenuEpisode::cascade).unwrap_or_default()
    }
    pub(crate) fn action_menu_root(&self) -> Option<(&MenuTarget, Option<MenuAnchor>)> {
        self.menu.and_then(MenuEpisode::root)
    }
    pub(crate) fn action_menu_input_context(&self) -> Option<MenuInputContext> {
        self.menu.and_then(MenuEpisode::input_context)
    }
    pub(crate) fn action_menu_source(&self) -> Option<DrawnMenuSource> {
        if self.retirement.is_some() {
            return None;
        }
        let state = self.state.as_ref()?;
        Some(DrawnMenuSource {
            session: state.session_id().clone(),
            revision: state.revision(),
        })
    }
}

impl WorkbenchClientUi {
    /// Revalidate the drawn context before delegating to the existing create admission.
    pub fn tab_create_action(
        &mut self,
        target: &crate::action_menu::DrawnTabCreate,
    ) -> Option<ClientAction> {
        if self.action_menu_active()
            || self.modal_owns_input()
            || self.copy_mode_active()
            || self.popup.captured()
            || self.board.is_open()
        {
            return None;
        }
        if !self.menu_carrier_live() || self.view().tab_create_target().as_ref() != Some(target) {
            self.command_notice.set(
                self.clock
                    .now()
                    .checked_add(Duration::from_secs(5))
                    .map(|until| (WorkbenchClientNotice::MenuUnavailable, until)),
            );
            return None;
        }
        Some(ClientAction::CreateTab)
    }
    pub(in crate::workbench_client) fn action_menu_capture_claim(&self) -> bool {
        self.view().action_menu_input_context().is_some()
    }
    pub(in crate::workbench_client) fn action_menu_input_context(
        &self,
    ) -> Option<MenuInputContext> {
        self.view().action_menu_input_context()
    }
    pub(in crate::workbench_client) fn action_menu_active(&self) -> bool {
        self.action_menu_capture_claim()
    }

    /// Whether no action menu is open and the last one closed by taking a row; none while one is.
    pub fn action_menu_closed_by_choice(&self) -> Option<bool> {
        self.menus.menu.closed_by_choice()
    }

    pub(super) fn observe_action_menu_geometry(&mut self, geometry: Geometry) {
        self.menus.observe_geometry(geometry);
    }

    fn menu_carrier_live(&self) -> bool {
        self.retirement_failure.is_none()
            && self.state.as_ref().is_some_and(|state| {
                state.phase_kind() != ClientPhaseKind::Retired && state.retired_failure().is_none()
            })
    }

    pub fn cancel_action_menu(&mut self) {
        self.menus.cancel();
    }

    pub(super) fn fail_action_menu(&mut self) {
        // `drive_action_menu` temporarily moves the intent out while it validates the episode.
        // The retained model remains the failure authority during that interval, even though the
        // public view projection deliberately has no claim without its coordinator intent.
        if !self.menus.menu.active() {
            return;
        }
        self.cancel_action_menu();
        self.note_action_menu_unavailable();
    }

    /// Whether a chosen row waits for the refresh slot, which no further background read may take.
    pub(super) fn action_menu_awaits_refresh_slot(&self) -> bool {
        self.menus.intent().is_some_and(|intent| {
            matches!(intent.stage(), Stage::Offered(..))
                && self
                    .menus
                    .menu
                    .confirmed()
                    .is_some_and(|action| setup_row(intent.target(), &action))
        })
    }

    pub(super) fn note_action_menu_unavailable(&mut self) {
        self.command_notice.set(
            self.clock
                .now()
                .checked_add(std::time::Duration::from_secs(5))
                .map(|until| (WorkbenchClientNotice::MenuUnavailable, until)),
        );
    }

    pub fn open_action_menu(
        &mut self,
        target: MenuTarget,
        anchor: Option<MenuAnchor>,
        pointer_released: bool,
    ) -> bool {
        // A pointer-opened menu waits for the pointer or a key to choose its candidate.
        let hidden = anchor.is_some_and(MenuAnchor::pointer);
        self.open_action_menu_hidden(target, anchor, pointer_released, hidden, None)
    }

    /// Opens a menu; the global menu opens as Search on `search`'s filter.
    pub(super) fn open_action_menu_hidden(
        &mut self,
        target: MenuTarget,
        anchor: Option<MenuAnchor>,
        pointer_released: bool,
        hidden: bool,
        search: Option<SearchFilter>,
    ) -> bool {
        if self.action_menu_active()
            || self.modal_owns_input()
            || self.copy_mode_active()
            || self.popup.captured()
            || self.board.is_open()
        {
            return false;
        }
        if !self.menus.ensure_geometry(|| {
            self.state
                .as_ref()
                .map(WorkbenchClientState::latest_geometry)
        }) {
            return false;
        }
        let target = match target {
            MenuTarget::Drawn { source, target } => {
                if !self.menu_carrier_live()
                    || self.state.as_ref().is_none_or(|state| {
                        state.cache().session_id() != &source.session
                            || state.cache().revision() != source.revision
                    })
                {
                    return false;
                }
                *target
            }
            target => target,
        };
        let target = match target {
            // The key names no Agent, and the Agent a row named may have ended since.
            MenuTarget::AgentConfirmations {
                presentation,
                offer,
            } => {
                let Some(target) = self.confirmation_menu(presentation, offer) else {
                    self.note_action_menu_unavailable();
                    return false;
                };
                target
            }
            target => target,
        };
        // A Tab row's blank cells open the new-Tab menu while the Area this window focuses has no
        // menu of its own.
        let target = match target {
            MenuTarget::AreaMenu(fallback) if !self.area_menu_shown() => match fallback {
                Some(create) => MenuTarget::TabProfiles(create),
                None => return false,
            },
            target => target,
        };
        let creation_only = matches!(
            target,
            MenuTarget::Create(_) | MenuTarget::CreationWorktrees(_)
        );
        let entry = target.clone();
        let tab_creation = matches!(target, MenuTarget::TabCreate(_));
        // More Agents ▸ opens where the menu it belongs to does.
        let level = match &target {
            MenuTarget::MoreAgents { level, .. } => level.as_ref(),
            target => target,
        };
        if let MenuTarget::ChildProfiles(drawn) | MenuTarget::PanelTerminals(drawn) = level {
            if !self.menu_carrier_live() {
                return false;
            }
            if self.resolve_drawn_panel(drawn).is_none()
                || (matches!(level, MenuTarget::ChildProfiles(_))
                    && !self.drawn_terminal_focused(drawn))
            {
                return false;
            }
        }
        // Move to… opens only on a content still where its list names it, for a Session that
        // serves the Area commands.
        let content_moves = match &target {
            MenuTarget::ContentMoves(drawn) => {
                if !self.menu_carrier_live() || !self.serves_area_commands() {
                    return false;
                }
                let Some(moves) = self.content_moves(drawn) else {
                    return false;
                };
                Some(moves)
            }
            _ => None,
        };
        // Move Tab To… and Merge into Area… open only while what they move is still there.
        let tab_moves = match &target {
            MenuTarget::TabMoves(moved) => {
                if !self.menu_carrier_live() || !self.serves_area_commands() {
                    return false;
                }
                let Some(moves) = self.tab_moves(moved) else {
                    return false;
                };
                Some(moves)
            }
            _ => None,
        };
        let area_menu = match &target {
            MenuTarget::AreaMenu(_) => {
                if !self.menu_carrier_live() {
                    return false;
                }
                let Some(menu) = self.area_menu() else {
                    return false;
                };
                Some(menu)
            }
            _ => None,
        };
        let area_merges = match &target {
            MenuTarget::AreaMerges => {
                if !self.menu_carrier_live() || !self.serves_area_commands() {
                    return false;
                }
                let Some(merges) = self.area_merges() else {
                    return false;
                };
                Some(merges)
            }
            _ => None,
        };
        let processes_row = match &target {
            MenuTarget::ProcessesRow(drawn) => {
                if !self.menu_carrier_live() {
                    return false;
                }
                let Some(menu) = self.processes_row_menu(drawn) else {
                    return false;
                };
                Some(menu)
            }
            _ => None,
        };
        let usage_page = match &target {
            MenuTarget::UsagePage(drawn) => {
                if !self.menu_carrier_live() {
                    return false;
                }
                let Some(menu) = self.usage_page_menu(drawn) else {
                    return false;
                };
                Some(menu)
            }
            _ => None,
        };
        let tab_profiles = matches!(target, MenuTarget::TabProfiles(_));
        if let MenuTarget::TabCreate(drawn) | MenuTarget::TabProfiles(drawn) = level
            && self.view().tab_create_target().as_ref() != Some(drawn)
        {
            return false;
        }
        let target = match target {
            MenuTarget::WorkspaceCreation(project)
            | MenuTarget::Create(Some(project))
            | MenuTarget::CreationWorktrees(Some(project)) => MenuTarget::Project(project),
            MenuTarget::Create(None) | MenuTarget::CreationWorktrees(None) => MenuTarget::Global,
            MenuTarget::TabCreate(_)
            | MenuTarget::TabProfiles(_)
            | MenuTarget::ChildProfiles(_)
            | MenuTarget::PanelTerminals(_)
            | MenuTarget::ContentMoves(_)
            | MenuTarget::TabMoves(_)
            | MenuTarget::AreaMerges
            | MenuTarget::AreaMenu(_)
            | MenuTarget::ProcessesRow(_)
            | MenuTarget::UsagePage(_) => MenuTarget::Global,
            // A Change machine list acts on its level, which it resolves as that level's own menu.
            MenuTarget::Machines(level) => *level,
            // Of the menus that start Agents, a Workspace's alone acts on what it opened on.
            MenuTarget::MoreAgents { level, .. } => match *level {
                level @ MenuTarget::WorkspaceAgents(_) => level,
                _ => MenuTarget::Global,
            },
            target => target,
        };
        let live = self.menu_carrier_live();
        if creation_only && !live {
            return false;
        }
        // Fixed now: a lookup result that arrives while the menu is open changes no row.
        let child_profiles = matches!(entry, MenuTarget::ChildProfiles(_));
        let agents =
            if tab_profiles || tab_creation || child_profiles && self.child_terminal_actions() {
                self.new_tab_menu_agents()
            } else {
                None
            };
        let state = self.state.as_ref();
        let group_menu = match &target {
            MenuTarget::TabGroups { colors: true, .. } => Some(super::tab_groups::MenuPage::Colors),
            MenuTarget::TabGroups { colors: false, .. } => Some(super::tab_groups::MenuPage::Group),
            MenuTarget::TabGroupChoices(_) => Some(super::tab_groups::MenuPage::Choices),
            _ => None,
        };
        let (target, title, mut actions) = match target {
            MenuTarget::Global => (
                Target::Global,
                String::new(),
                crate::action_menu::GLOBAL_ACTIONS
                    .iter()
                    .cloned()
                    .chain(
                        self.configured_commands
                            .iter()
                            .map(|(id, _)| MenuAction::ConfiguredCommand(id.clone())),
                    )
                    .chain(crate::action_menu::KEY_ROWS.iter().cloned())
                    .collect(),
            ),
            MenuTarget::Pane(pane) => {
                if !live {
                    return false;
                }
                let Some(state) = state else {
                    return false;
                };
                let Some(source) = state.cache().menu_context_source(state.cache().location())
                else {
                    return false;
                };
                if state
                    .pane_by_panel(pane.pane().panel())
                    .is_none_or(|record| record.pane_ref() != pane)
                {
                    return false;
                }
                let Some(presentation) = selected_presentation(state, &pane) else {
                    return false;
                };
                let Some(tab) = state
                    .cache()
                    .tab_index(pane.anchor().tab_id())
                    .and_then(|i| state.cache().tabs().get(i))
                else {
                    return false;
                };
                let Some(panel) = tab
                    .panel_index(pane.pane().panel())
                    .and_then(|i| tab.panel(i))
                else {
                    return false;
                };
                let Some(title) = state
                    .selected_presentation(panel)
                    .map(|member| member.display_label().to_owned())
                else {
                    return false;
                };
                (
                    Target::Pane {
                        pane: pane.clone(),
                        presentation,
                        source,
                    },
                    title,
                    crate::action_menu::PANE_ACTIONS.to_vec(),
                )
            }
            MenuTarget::Tab(id)
            | MenuTarget::TabGroups { tab_id: id, .. }
            | MenuTarget::TabGroupChoices(id) => {
                if !live {
                    return false;
                }
                let Some(state) = state else {
                    return false;
                };
                let Some(source) = state.cache().menu_context_source(state.cache().location())
                else {
                    return false;
                };
                let Some(index) = state.cache().tab_index(&id) else {
                    return false;
                };
                let tab = &state.cache().tabs()[index];
                (
                    Target::Tab {
                        location: state.cache().location().clone(),
                        tab: Box::new(tab.clone()),
                        source,
                        resolver: TabResolverSource::capture(state.cache().tabs()),
                    },
                    match &entry {
                        MenuTarget::TabGroups { .. } => tab.group().map_or_else(
                            || tab.display_label(index).into_owned(),
                            |group| group.label.clone(),
                        ),
                        _ => tab.display_label(index).into_owned(),
                    },
                    super::tab_groups::menu_actions(state, tab, group_menu),
                )
            }
            MenuTarget::Project(id) => {
                if !live {
                    return false;
                }
                let Some(state) = state else {
                    return false;
                };
                let Some(project) = state.cache().projects().iter().find(|p| p.project_id == id)
                else {
                    return false;
                };
                let context = match state.cache().location() {
                    location @ ClientContextLocation::Workspace { .. }
                        if state.cache().project_id() == Some(&id) =>
                    {
                        let Some(source) = state.cache().menu_context_source(location) else {
                            return false;
                        };
                        Some(Box::new(ProjectContext {
                            location: location.clone(),
                            source,
                        }))
                    }
                    _ => None,
                };
                (
                    Target::Project {
                        project: Box::new(project.clone()),
                        context,
                    },
                    project.label.clone(),
                    crate::action_menu::PROJECT_ACTIONS.to_vec(),
                )
            }
            MenuTarget::Workspace(location)
            | MenuTarget::WorkspaceProjects(location)
            | MenuTarget::WorkspaceWorktrees(location)
            | MenuTarget::WorkspaceAgents(location) => {
                if !live {
                    return false;
                }
                let Some(state) = state else {
                    return false;
                };
                let Some(context) = state
                    .cache()
                    .navigation()
                    .iter()
                    .find(|c| c.location == location)
                else {
                    return false;
                };
                let Some(source) = state.cache().menu_context_source(&location) else {
                    return false;
                };
                let actions = crate::action_menu::WORKSPACE_ACTIONS;
                (
                    Target::Workspace { location, source },
                    workspace_title(context),
                    actions.to_vec(),
                )
            }
            MenuTarget::Agent { target, title } => {
                if !live {
                    return false;
                }
                let Some(state) = state else {
                    return false;
                };
                if agent_member(state, &target).is_none() {
                    return false;
                }
                (
                    Target::Agent { target },
                    title,
                    crate::action_menu::AGENT_ACTIONS.to_vec(),
                )
            }
            // The renderer titles the menu in the interface language, as the row names it.
            MenuTarget::MainTerminal {
                context, member, ..
            } => {
                if !live
                    || state.is_none_or(|state| !main_terminal_exists(state, &context, &member))
                {
                    return false;
                }
                (
                    Target::MainTerminal { context, member },
                    String::new(),
                    crate::action_menu::MAIN_TERMINAL_ACTIONS.to_vec(),
                )
            }
            // The answers run without a Panel taking focus, so the entry alone names the Agent.
            MenuTarget::AgentConfirmations { offer, .. } => {
                if !live {
                    return false;
                }
                (
                    Target::Global,
                    String::new(),
                    super::agent_confirmations::menu_actions(offer),
                )
            }
            MenuTarget::Drawn { .. }
            | MenuTarget::Create(_)
            | MenuTarget::TabCreate(_)
            | MenuTarget::TabProfiles(_)
            | MenuTarget::ChildProfiles(_)
            | MenuTarget::PanelTerminals(_)
            | MenuTarget::ContentMoves(_)
            | MenuTarget::TabMoves(_)
            | MenuTarget::AreaMerges
            | MenuTarget::AreaMenu(_)
            | MenuTarget::ProcessesRow(_)
            | MenuTarget::UsagePage(_)
            | MenuTarget::WorkspaceCreation(_)
            | MenuTarget::CreationWorktrees(_)
            | MenuTarget::Machines(_)
            | MenuTarget::MoreAgents { .. } => {
                return false;
            }
        };
        // The menu keeps the rows it opens with; what the lookup finds is there at the next opening.
        if self.menu_looks_for_agents(&entry, &target) {
            self.board.request_catalog_refresh();
        }
        if matches!(
            entry,
            MenuTarget::WorkspaceWorktrees(_) | MenuTarget::CreationWorktrees(_)
        ) {
            // Discovery supplies every row of a Worktrees submenu.
            actions = Vec::new();
        }
        if matches!(entry, MenuTarget::WorkspaceAgents(_)) {
            // Fixed now, as the new-Tab menu's Agents are.
            let agents = self.menu_agents().unwrap_or_default();
            actions = agent_rows(agents, MenuAction::StartAgentInTab);
        }
        if let MenuTarget::MoreAgents { level, listed } = &entry {
            let start = if matches!(**level, MenuTarget::ChildProfiles(_)) {
                MenuAction::StartAgentInChild
            } else {
                MenuAction::StartAgentInTab
            };
            // Whatever `level` does not list is here, an Agent found since it opened too.
            let agents = self.menu_agents().unwrap_or_default();
            let others = agents.all().filter(|agent| !listed.contains(agent));
            actions = listed.iter().copied().chain(others).map(start).collect();
        }
        if !self.notification_target {
            // The action opens only the Agent card shown now; without one it is irrelevant.
            actions.retain(|action| *action != MenuAction::OpenNotificationTarget);
        }
        if self.update_version.is_none() {
            // The switch exists only while a newer version is active.
            actions.retain(|action| *action != MenuAction::Update);
        }
        if !self.settings.editor.desktop_app_offered() {
            // Nobody is offered a desktop app this computer has or could not run.
            actions.retain(|action| *action != MenuAction::OpenHintPage(OneTimeHint::DesktopApp));
        }
        if !self.left_list_offered() {
            // The list exists only while terminals the moves left on older Hosts run.
            actions.retain(|action| *action != MenuAction::ShowLeftTerminals);
        }
        let answerable = match &target {
            Target::Agent { target } => self.agent_confirmation(&target.member).is_some(),
            Target::Global => self.confirmation_subject().is_some(),
            _ => false,
        };
        if !answerable {
            // The row exists only for an Agent the Server can answer for.
            actions.retain(|action| *action != MenuAction::AgentConfirmations);
        }
        // Of these two, only the one that changes what becomes of the focused terminal's Agent.
        let resumable = self
            .quota_resume_line()
            .map(|line| line.choice() == QuotaResumeChoice::Resume);
        actions.retain(|action| {
            !matches!(action, MenuAction::QuotaResume { resume } if resumable != Some(*resume))
        });
        for action in &mut actions {
            if let MenuAction::SidebarRowEnd { part, shown } = action {
                *shown = self.sidebar_row_end.shows(*part);
            }
        }
        let project_choices = if matches!(entry, MenuTarget::WorkspaceProjects(_)) {
            let Some(choices) = state.and_then(|state| sidebar::project_choices(state, &target))
            else {
                return false;
            };
            actions = choices.1;
            Some(choices.0)
        } else {
            None
        };
        // The list is the machines in the order it opens with, then Manage machines….
        let machine_choices = matches!(entry, MenuTarget::Machines(_)).then(|| {
            let choices = self.machine_choices(&target);
            actions = machines::actions(&choices);
            choices
        });
        if creation_only {
            actions.retain(|action| {
                matches!(
                    action,
                    MenuAction::NewWorkspace
                        | MenuAction::WorkspaceAtDirectory
                        | MenuAction::QuickWorkspace
                        | MenuAction::NewWorktree
                        | MenuAction::OpenWorktree
                )
            });
            if matches!(target, Target::Project { .. }) {
                // The exact-Project path also works for an empty Project.
                actions.sort_by_key(|action| *action != MenuAction::QuickWorkspace);
            }
        }
        if !live {
            actions.retain(|a| {
                matches!(
                    a,
                    MenuAction::Machines
                        | MenuAction::BrowseMachines
                        | MenuAction::Sidebar
                        | MenuAction::FocusSidebar
                        | MenuAction::SidebarRowEnd { .. }
                        | MenuAction::ReleasePointer
                        | MenuAction::Detach
                        | MenuAction::Key(_)
                )
            });
        }
        if tab_creation {
            let place = super::launch_profiles::NewTerminal::Tab;
            actions = vec![MenuAction::NewTab];
            actions.extend(
                self.creation_profiles(place)
                    .into_iter()
                    .map(|profile| MenuAction::NewTabWithProfile(Box::new(profile))),
            );
            // Every Agent follows, for the query this list leads with; another machine starts only
            // its System shell.
            if let Some(agents) = agents.clone().filter(|_| !self.starts_elsewhere(place)) {
                actions.extend(agents.all().map(MenuAction::StartAgentInTab));
            }
        }
        let profiles = &self.preferences.launch_profiles;
        if tab_profiles || child_profiles {
            let place = match &entry {
                MenuTarget::ChildProfiles(drawn) => {
                    super::launch_profiles::NewTerminal::Child(drawn)
                }
                _ => super::launch_profiles::NewTerminal::Tab,
            };
            // Both creation controls list saved profiles in the same order.
            let mut saved = self.creation_profiles(place);
            saved.sort_by_key(|profile| profile.id != profiles.default_profile_id);
            let agents = agents.filter(|_| !self.starts_elsewhere(place));
            actions = saved
                .into_iter()
                .map(|profile| {
                    let profile = Box::new(profile);
                    if child_profiles {
                        MenuAction::NewChildTerminal(Some(profile))
                    } else {
                        MenuAction::NewTabWithProfile(profile)
                    }
                })
                .collect();
            if child_profiles && actions.is_empty() {
                actions.push(MenuAction::NewChildTerminal(None));
            }
            if tab_profiles && actions.is_empty() {
                actions.push(MenuAction::NewTab);
            }
            if let Some(agents) = agents {
                // In the box of the global menu this list leads with a query, for which it holds
                // every Agent.
                actions.extend(if !child_profiles {
                    agent_rows(agents, MenuAction::StartAgentInTab)
                } else if self.menus.opens_in_box() {
                    agents.all().map(MenuAction::StartAgentInChild).collect()
                } else {
                    agent_rows(agents, MenuAction::StartAgentInChild)
                });
            }
        }
        let mut terminal_labels = Vec::new();
        if let MenuTarget::PanelTerminals(drawn) = &entry {
            let Some((_, panel)) = self.resolve_drawn_panel(drawn) else {
                return false;
            };
            let locale = self.authored_locale();
            let view = self.view();
            // The child terminals alone, as the GUI's bottom bar lists them; the main terminal is
            // what the Panel shows with none of them.
            actions = view
                .listed_members(panel)
                .into_iter()
                .filter(|member| !panel.is_main(member.presentation_id()))
                .map(|member| {
                    let presentation = member.presentation_id().clone();
                    terminal_labels.push((
                        presentation.clone(),
                        view.presentation_label(panel, member, locale).into_owned(),
                    ));
                    MenuAction::ShowPanelTerminal { presentation }
                })
                .collect();
            if self.drawn_terminal_focused(drawn) {
                actions.push(MenuAction::ChildTerminalCreation);
                actions.push(MenuAction::ChildTerminalChoices);
                if !panel.is_main(drawn.presentation()) {
                    actions.push(MenuAction::CloseChildTerminal);
                }
            }
        }
        let mut title = title;
        // The floating window's merge row names the Area it joins, and its close how much it
        // closes.
        let floating_rows = matches!(entry, MenuTarget::Global | MenuTarget::AreaMenu(_))
            .then(|| self.floating_rows())
            .flatten();
        let mut move_labels = Vec::new();
        let mut tab_move_labels = Vec::new();
        let mut merge_labels = Vec::new();
        let mut move_notes = Vec::new();
        // The Close row names the content it closes: the one a content menu opened on, else the
        // focused Panel's shown content.
        let mut close_label = None;
        if let Some(moves) = content_moves {
            actions = moves
                .rows
                .iter()
                .map(|(row, _)| MenuAction::MoveContent(row.clone()))
                .collect();
            title = moves.title;
            move_labels = moves.rows;
            move_notes = moves.notes;
        } else if let Some(moves) = tab_moves {
            actions = moves
                .rows
                .iter()
                .map(|(row, _)| MenuAction::MoveTab(row.clone()))
                .collect();
            title = moves.title;
            tab_move_labels = moves.rows;
            move_notes = moves.notes;
        } else if let Some(menu) = area_menu {
            actions = menu.rows.iter().map(|(action, _)| action.clone()).collect();
            title = menu.title;
            merge_labels = menu
                .rows
                .into_iter()
                .filter_map(|(action, label)| match action {
                    MenuAction::MergeArea(area) => Some((area, label)),
                    _ => None,
                })
                .collect();
        } else if let Some(merges) = area_merges {
            actions = merges
                .rows
                .iter()
                .map(|(area, _)| MenuAction::MergeArea(area.clone()))
                .collect();
            title = merges.title;
            merge_labels = merges.rows;
        } else if let Some(menu) = processes_row {
            actions = menu
                .acts
                .into_iter()
                .map(MenuAction::ProcessesAct)
                .collect();
            title = menu.title;
        } else if let Some(menu) = &usage_page {
            actions = menu
                .acts
                .iter()
                .copied()
                .map(MenuAction::UsageAct)
                .collect();
            title = self.authored_locale().usage_page_name().to_owned();
        } else if matches!(entry, MenuTarget::Global) {
            if self.focused_content_closes_alone() {
                close_label = self
                    .focused_content()
                    .and_then(|drawn| self.content_moves(&drawn))
                    .map(|moves| self.authored_locale().content_close_row(&moves.title));
            } else {
                actions.retain(|action| *action != MenuAction::CloseContent);
            }
        }
        let facts = self.row_facts(&entry, &target);
        // A list opened from a mark, as one from its level's menu, needs that menu's Change machine.
        if matches!(entry, MenuTarget::Machines(_))
            && action_availability(
                self.capabilities,
                state,
                &target,
                MenuAction::ChangeMachine,
                pointer_released,
                facts,
            )
            .is_hidden()
        {
            return false;
        }
        let folders = sidebar::creation_folders(&entry, state);
        actions = sidebar::actions(
            &entry,
            actions,
            self.menus.discovery(),
            &folders,
            |action| {
                !action_availability(
                    self.capabilities,
                    state,
                    &target,
                    action.clone(),
                    pointer_released,
                    facts,
                )
                .is_hidden()
            },
        );
        // Start Agent ▸ leads a Workspace's menu while an installed Agent can start there.
        if matches!(&entry, MenuTarget::Workspace(_))
            && live
            && self
                .menu_agents()
                .is_some_and(|agents| !agents.listed.is_empty())
        {
            actions.insert(0, MenuAction::WorkspaceAgents);
        }
        // A single profile without Agents is the button's own click, so it opens no menu.
        if tab_profiles && actions.len() < 2 {
            return false;
        }
        // Search lists no row that opens Search itself, nor the sidebar's key for it; the global
        // menu keeps both.
        if search.is_some() {
            actions.retain(|action| {
                !matches!(
                    action,
                    MenuAction::OpenSearch
                        | MenuAction::Key(crate::action_menu::KeyRow::Sidebar(
                            crate::machine_picker::SidebarCommand::Search
                        ))
                )
            });
        }
        let search_children = if matches!(&entry, MenuTarget::Global)
            && let Some(drawn) = self.view().tab_create_target()
        {
            let place = super::launch_profiles::NewTerminal::Tab;
            let child_actions = [MenuAction::NewTab]
                .into_iter()
                .chain(
                    self.creation_profiles(place)
                        .into_iter()
                        .map(|profile| MenuAction::NewTabWithProfile(Box::new(profile))),
                )
                .chain(
                    self.new_tab_menu_agents()
                        .filter(|_| !self.starts_elsewhere(place))
                        .into_iter()
                        .flat_map(MenuAgents::all)
                        .map(MenuAction::StartAgentInTab),
                )
                .filter(|action| {
                    !action_availability(
                        self.capabilities,
                        state,
                        &target,
                        action.clone(),
                        pointer_released,
                        facts,
                    )
                    .is_hidden()
                })
                .collect::<Vec<_>>();
            let labels = vec![None; child_actions.len()];
            vec![MenuSearchChild {
                parent: MenuAction::TabCreation,
                source: MenuTarget::TabCreate(drawn),
                actions: child_actions,
                labels,
            }]
        } else {
            Vec::new()
        };
        let intent = Intent::open(
            self.capabilities,
            entry,
            target,
            state,
            pointer_released,
            project_choices,
        );
        let intent = match machine_choices {
            Some(choices) => intent.with_machines(choices),
            None => intent,
        };
        if !self
            .menus
            .menu
            .open_for(intent.entry().clone(), title, actions, anchor)
        {
            return false;
        }
        self.menus.menu.set_search_children(search_children);
        if matches!(intent.entry(), MenuTarget::Global) {
            self.menus.menu.set_listing(self.authored_locale());
            if let Some(filter) = search {
                let entries = self.search_entries();
                self.menus.menu.set_search(filter, entries);
            }
        }
        // The product the "always" answer names, and the answer in force.
        let confirmation = match intent.entry() {
            MenuTarget::AgentConfirmations {
                presentation: Some(presentation),
                ..
            } => self.agent_confirmation(presentation).map(|view| {
                (
                    crate::agent_provider::product_name(&view.agent).to_owned(),
                    super::agent_confirmations::applied(view.choice),
                )
            }),
            _ => None,
        };
        let choices = sidebar::ChoiceLabels::new(
            self.menus.menu.view().map_or(&[][..], |menu| menu.actions),
            self.menus.discovery(),
        );
        let (level_machine, level_color) = self.level_machine(intent.target());
        self.menus.menu.set_labels(|action| match action {
            MenuAction::JoinWorkspaceProject(id) => intent
                .project_choices()?
                .iter()
                .find(|project| project.project_id == id)
                .map(|project| project.label.to_string()),
            action @ (MenuAction::OpenWorktreeAt(_) | MenuAction::WorkspaceInFolder(_)) => {
                choices.label(&action)
            }
            MenuAction::JoinGroup(index) => state
                .and_then(|state| state.cache().groups().get(usize::from(index)))
                .map(|group| group.label.clone()),
            MenuAction::ShowPanelTerminal { presentation, .. } => terminal_labels
                .iter()
                .find(|(id, _)| *id == presentation)
                .map(|(_, label)| label.clone()),
            MenuAction::MoveContent(row) => move_labels
                .iter()
                .find(|(listed, _)| *listed == row)
                .map(|(_, label)| label.clone()),
            MenuAction::MoveTab(row) => tab_move_labels
                .iter()
                .find(|(listed, _)| *listed == row)
                .map(|(_, label)| label.clone()),
            MenuAction::MergeArea(area) => merge_labels
                .iter()
                .find(|(listed, _)| *listed == area)
                .map(|(_, label)| label.clone()),
            MenuAction::CloseContent => close_label.clone(),
            MenuAction::MergeFloatingArea => floating_rows.as_ref().map(|(merge, _)| merge.clone()),
            MenuAction::CloseFloatingArea => floating_rows.as_ref().map(|(_, close)| close.clone()),
            MenuAction::ConfiguredCommand(id) => self
                .configured_commands
                .iter()
                .find(|(command, _)| *command == id)
                .and_then(|(_, name)| name.clone()),
            // The renderer turns the version into the row's tooltip sentence.
            MenuAction::Update => self.update_version.clone(),
            // The renderer names This computer, whose label is empty, in the interface language.
            MenuAction::MoveToMachine(index) => intent
                .machines()?
                .rows
                .get(usize::from(index))
                .map(machines::row_label),
            MenuAction::ChangeMachine => Some(level_machine.clone()),
            MenuAction::AgentConfirmation(crate::localization::ConfirmationAnswer::AgentType) => {
                confirmation.as_ref().map(|(agent, _)| agent.clone())
            }
            _ => None,
        });
        self.menus.menu.set_here_color(level_color);
        if !move_notes.is_empty() {
            self.menus.menu.set_notes(|action| match action {
                MenuAction::MoveContent(crate::client_actions::ContentMove::Area(area))
                | MenuAction::MoveTab(crate::client_actions::TabMove::Area(area)) => move_notes
                    .iter()
                    .find(|(listed, _)| listed == area)
                    .map(|(_, note)| *note),
                _ => None,
            });
        }
        if let Some(choices) = intent.machines() {
            self.menus.menu.set_machines(choices.rows.clone());
            // The machine the Workspace runs on carries the check.
            self.menus.menu.set_notes(|action| match action {
                MenuAction::MoveToMachine(index)
                    if choices
                        .rows
                        .get(usize::from(*index))
                        .is_some_and(|row| row.current) =>
                {
                    Some(crate::action_menu::MenuRowNote::Applied)
                }
                _ => None,
            });
        }
        if tab_profiles || child_profiles || matches!(intent.entry(), MenuTarget::PanelTerminals(_))
        {
            self.menus.menu.set_notes(|action| match action {
                MenuAction::ShowPanelTerminal { presentation, .. }
                    if matches!(intent.entry(), MenuTarget::PanelTerminals(drawn) if drawn.presentation() == presentation) =>
                {
                    Some(crate::action_menu::MenuRowNote::Applied)
                }
                MenuAction::NewTabWithProfile(profile) | MenuAction::NewChildTerminal(Some(profile))
                    if profile.id == profiles.default_profile_id =>
                {
                    Some(crate::action_menu::MenuRowNote::DefaultProfile)
                }
                _ => None,
            });
        }
        if let (Some(state), Target::Tab { tab, .. }) = (state, intent.target()) {
            let Some(scope) = super::tab_groups::menu_scope(state, tab, group_menu) else {
                self.menus.menu.cancel();
                return false;
            };
            self.menus.menu.set_tab_presentation(
                scope,
                tab.group().map(|group| group.color),
                |action| super::tab_groups::menu_row(state, tab, action),
            );
            if matches!(group_menu, Some(super::tab_groups::MenuPage::Colors))
                && let Some(group) = tab.group()
            {
                // The applied color holds the candidate however the palette was opened.
                self.menus
                    .menu
                    .select_action(MenuAction::GroupColor(group.color));
            } else if hidden {
                self.menus.menu.hide_candidate();
            }
        } else {
            if let (Some(state), MenuTarget::Global) = (state, intent.entry())
                && let Some(tab) = super::tab_groups::current_tab(state)
            {
                // The Tab section names the selected set that the current Tab belongs to.
                self.menus.menu.set_tab_presentation(
                    crate::action_menu::TabMenuScope::Addressed,
                    None,
                    |action| {
                        Some(
                            super::tab_groups::menu_row(state, tab, action)
                                .unwrap_or(crate::action_menu::TabMenuScope::Addressed),
                        )
                    },
                );
            }
            // The global menu is Search's box, whose first row is the candidate however it opened.
            if hidden && !matches!(intent.entry(), MenuTarget::Global) {
                self.menus.menu.hide_candidate();
            }
        }
        if let (Some((_, applied)), MenuTarget::AgentConfirmations { offer: false, .. }) =
            (&confirmation, intent.entry())
        {
            let applied = MenuAction::AgentConfirmation(*applied);
            self.menus.menu.set_notes(|action| {
                (*action == applied).then_some(crate::action_menu::MenuRowNote::Applied)
            });
            if !hidden {
                // The choice in force holds the candidate, as an applied color does.
                self.menus.menu.select_action(applied);
            }
        }
        if let Some(menu) = usage_page {
            let applied = MenuAction::UsageAct(Act::Divide(menu.divided));
            self.menus.menu.set_notes(|action| {
                (*action == applied).then_some(crate::action_menu::MenuRowNote::Applied)
            });
            if !hidden {
                self.menus.menu.select_action(applied);
            }
        }
        let facts = self.row_facts(intent.entry(), intent.target());
        let (menu, _, discovery) = self.menus.menu_with_facts();
        menu.refresh_availability(|action| {
            visible_unavailable(intent_availability(
                &intent, state, discovery, action, facts,
            ))
        });
        if !self.menus.menu.active() {
            return false;
        }
        // Move to… opens on the first place the content can go, as the GUI's list does.
        if !hidden && intent.entry().reasons_on_rows() {
            self.menus.menu.select_first_available();
        }
        self.menus.begin(intent);
        self.prepare_sidebar_worktrees();
        if let Some(state) = self.state.as_mut() {
            state.cancel_project_quick_entry();
        }
        true
    }

    /// Routes one key only if the central input owner captured this exact menu snapshot.
    ///
    /// A false result means that driving current state retired or revised the supplied snapshot.
    /// The central owner still consumes that stale key instead of falling through to another
    /// feature. A true result means this menu snapshot owned and consumed the key, even when its
    /// current phase deliberately admits no state change.
    pub(in crate::workbench_client) fn capture_action_menu_key_for(
        &mut self,
        expected: MenuInputContext,
        event: KeyEvent,
    ) -> bool {
        self.drive_action_menu();
        let Some(current) = self.action_menu_input_context() else {
            return false;
        };
        if current != expected {
            return false;
        }

        let is_press = event.kind != crate::client_view::KeyKind::Release
            && event.mods == crate::client_view::Modifiers::NONE;
        if is_press
            && (event.code == crate::client_view::KeyCode::Esc
                || (current.readiness() != MenuInputReadiness::Recovery
                    && event.code == crate::client_view::KeyCode::Left))
            && self.return_to_parent_action_menu(None)
        {
            return true;
        }

        // Escape is always a local exit, including while the retained surface is pending,
        // suspended, or transferring an already confirmed action.
        if is_press && event.code == crate::client_view::KeyCode::Esc {
            let _ = self.menus.menu.key(event);
            if !self.action_menu_active() {
                self.menus.end();
            }
            return true;
        }

        // Recovery retains ownership without an ordinary editing lease. Pending, suspended,
        // covered, reopened-parent and transfer states therefore swallow everything except Esc.
        if current.readiness() == MenuInputReadiness::Recovery
            || !matches!(self.menus.intent().map(Intent::stage), Some(Stage::Open))
        {
            return true;
        }

        if self.menus.menu.key(event) {
            self.confirm_action_menu();
        }
        if !self.action_menu_active() {
            self.menus.end();
        }
        true
    }

    /// Whether Search is open and takes keys, as it does until a chosen row or a recovery holds
    /// the menu.
    pub fn search_takes_keys(&self) -> bool {
        self.search_open()
            && self
                .action_menu_input_context()
                .is_some_and(|current| current.readiness() != MenuInputReadiness::Recovery)
            && matches!(self.menus.intent().map(Intent::stage), Some(Stage::Open))
    }

    /// A menu that opens again beneath or above its own submenu. The Session may have moved on
    /// since the strip's create control was painted, which makes that menu no other one.
    fn redrawn(&self, target: MenuTarget) -> MenuTarget {
        match target {
            MenuTarget::TabProfiles(drawn) => {
                MenuTarget::TabProfiles(self.view().tab_create_target().unwrap_or(drawn))
            }
            target => target,
        }
    }

    /// Leaves an open submenu for its parent. The row that opened the submenu becomes the
    /// candidate unless the pointer chose another parent row.
    fn return_to_parent_action_menu(&mut self, row: Option<usize>) -> bool {
        if !matches!(self.menus.intent().map(Intent::stage), Some(Stage::Open)) {
            return false;
        }
        let Some(ParentMenu {
            target,
            anchor,
            selected,
            query,
            search,
            retained,
        }) = self.menus.pop_parent()
        else {
            return false;
        };
        let selected = row
            .and_then(|row| retained.as_ref()?.row_action(row).cloned())
            .unwrap_or(selected);
        let released = self.menus.intent().is_some_and(Intent::pointer_released);
        self.menus.menu.cancel();
        self.menus.release_intent();
        let target = self.redrawn(target);
        if self.open_action_menu_hidden(target, anchor, released, false, search) {
            self.menus.menu.set_query(query.as_deref());
            self.menus.menu.select_action(selected);
        } else {
            self.menus.clear_parents();
        }
        true
    }

    #[cfg(test)]
    pub(in crate::workbench_client) fn capture_action_menu_key(&mut self, event: KeyEvent) {
        let Some(expected) = self.action_menu_input_context() else {
            return;
        };
        let _ = self.capture_action_menu_key_for(expected, event);
    }

    fn action_menu_source_matches(&self, source: &MenuTarget, token: MenuToken) -> bool {
        self.view()
            .action_menu()
            .is_some_and(|menu| menu.source == source && menu.token == token)
    }

    pub(in crate::workbench_client) fn activate_action_menu_control(
        &mut self,
        source: &MenuTarget,
        token: MenuToken,
        control: MenuControl,
    ) {
        self.drive_action_menu();
        if !self.action_menu_source_matches(source, token) {
            return;
        }
        match control {
            MenuControl::Back => {
                let Some(expected) = self.action_menu_input_context() else {
                    return;
                };
                let _ = self.capture_action_menu_key_for(
                    expected,
                    KeyEvent::press(
                        crate::client_view::KeyCode::Left,
                        crate::client_view::Modifiers::NONE,
                    ),
                );
            }
            MenuControl::ParentRow(row) => {
                // The same snapshot and readiness admission as Back's Left key.
                if self
                    .action_menu_input_context()
                    .is_some_and(|context| context.readiness() != MenuInputReadiness::Recovery)
                {
                    let _ = self.return_to_parent_action_menu(Some(row));
                }
            }
            MenuControl::OpenSubmenu(row) => {
                if self.menus.menu.click_open(token, row) {
                    self.confirm_action_menu();
                }
            }
            // A strip label shows its filter as Tab does; the query keeps its text.
            MenuControl::Filter(filter) => {
                if self
                    .action_menu_input_context()
                    .is_some_and(|context| context.readiness() != MenuInputReadiness::Recovery)
                {
                    self.menus.menu.set_search_filter(filter);
                }
            }
            MenuControl::Close => self.cancel_action_menu(),
        }
    }

    /// A pointer resting on a cascading submenu row opens the child as a click would. The global
    /// menu's new-Tab submenu replaces its page, so it still opens only on a click or key.
    pub(in crate::workbench_client) fn rest_action_menu_row(
        &mut self,
        source: &MenuTarget,
        token: MenuToken,
        row: usize,
    ) -> bool {
        self.drive_action_menu();
        if !self.action_menu_source_matches(source, token)
            || !self
                .menus
                .intent()
                .is_some_and(|intent| intent.entry().context_menu())
            || !matches!(self.menus.intent().map(Intent::stage), Some(Stage::Open))
            || !self.menus.menu.rest(token, row)
        {
            return false;
        }
        self.confirm_action_menu();
        true
    }

    pub(in crate::workbench_client) fn hover_action_menu_row(
        &mut self,
        source: &MenuTarget,
        token: MenuToken,
        row: usize,
    ) -> bool {
        self.drive_action_menu();
        self.action_menu_source_matches(source, token) && self.menus.menu.hover(token, row)
    }

    pub(in crate::workbench_client) fn activate_action_menu_row(
        &mut self,
        source: &MenuTarget,
        token: MenuToken,
        row: usize,
    ) {
        self.drive_action_menu();
        // The menu owner decides which token a click may still carry: the current one, or one an
        // availability refresh replaced while the press was held.
        if self
            .view()
            .action_menu()
            .is_some_and(|menu| menu.source == source)
            && self.menus.menu.click(token, row)
        {
            self.confirm_action_menu();
        }
    }

    pub(in crate::workbench_client) fn scroll_action_menu(
        &mut self,
        token: MenuToken,
        up: bool,
        lines: usize,
    ) -> Option<MenuToken> {
        self.drive_action_menu();
        self.menus.menu.scroll(token, up, lines)
    }

    fn confirm_action_menu(&mut self) {
        if !matches!(self.menus.intent().map(Intent::stage), Some(Stage::Open)) {
            return;
        }
        let Some(deadline) = self.clock.now().checked_add(Duration::from_secs(30)) else {
            self.fail_action_menu();
            return;
        };
        self.menus.confirm(deadline);
        self.drive_action_menu();
    }

    fn settle_blocked_action_menu_geometry(&mut self) {
        match self.menus.menu.geometry_blocked() {
            Some(GeometrySettlement::Refused) => {
                self.menus.end();
                self.note_action_menu_unavailable();
            }
            Some(GeometrySettlement::Suspended) | None => {}
        }
    }

    pub(super) fn after_action_menu_draw(&mut self, draw: Option<ModalPresentation<MenuDraw>>) {
        if !self.action_menu_capture_claim() {
            return;
        }
        match draw {
            Some(ModalPresentation::Presented(draw)) => {
                let _ = self.menus.menu.presented(draw);
            }
            Some(ModalPresentation::NotPresented) => self.settle_blocked_action_menu_geometry(),
            // No verdict means that another owner covered this surface. Revoke exact activation
            // proof without reclassifying the retained menu's geometry lifecycle.
            None => self.menus.menu.not_presented(),
        }
    }

    fn row_facts(&self, entry: &MenuTarget, target: &Target) -> RowFacts {
        let disconnected = self.state.as_ref().is_some_and(|state| {
            (state.phase_kind() == ClientPhaseKind::RetryableAttachUnavailable
                || self.focused_machine_stopped())
                && state.focus_pane_ref().is_some_and(|focused| match target {
                    Target::Global => true,
                    Target::Pane { pane, .. } => *pane == focused,
                    _ => false,
                })
        }) && !self.focused_launch_failed();
        RowFacts {
            copy: self.copy_readiness(target),
            // Only the global menu offers Last Panel.
            last_panel: matches!(target, Target::Global)
                .then(|| self.last_panel_available())
                .flatten(),
            disconnected,
            child_terminal_actions: self.child_terminal_actions(),
            child_choices: self.child_choices(target),
            machine_placement: self.machine_placement_offered(),
            reopen: matches!(target, Target::Global)
                .then(|| {
                    let panel = self.state.as_ref()?.focus_panel_id()?;
                    self.ended_hold_pending(panel)
                })
                .flatten(),
            find_ready: match target {
                Target::Global => self
                    .state
                    .as_ref()
                    .and_then(|state| state.focus_pane_ref())
                    .is_some_and(|key| self.find_pane_ready(&key)),
                Target::Pane { pane, .. } => self.find_pane_ready(pane),
                _ => false,
            },
            content_moves: matches!(target, Target::Global)
                && self.serves_area_commands()
                && self.focused_content().is_some(),
            areas: self.serves_area_commands(),
            processes: self.serves_processes(),
            processes_row: match entry {
                MenuTarget::ProcessesRow(drawn) => {
                    self.drawn_processes_row(drawn).map(|(_, row)| row.waits())
                }
                _ => None,
            },
            usage: self.serves_usage(),
            desktop: self.desktop_button(),
        }
    }

    /// Whether Start in new child terminal ▸ of the Panel `target` addresses lists more than New
    /// child terminal's own default: the saved profiles, the default when none is saved, and the
    /// Agents where the Server starts them in a child terminal. Another machine than this computer
    /// starts its System shell alone.
    fn child_choices(&self, target: &Target) -> bool {
        let Some(drawn) = self.child_creation_target(target, &MenuTarget::Global) else {
            return false;
        };
        let place = super::launch_profiles::NewTerminal::Child(&drawn);
        let agents = if self.child_terminal_actions() {
            self.new_tab_menu_agents()
                .map_or(0, |agents| agents.listed.len())
        } else {
            0
        };
        !self.starts_elsewhere(place) && self.creation_profiles(place).len().max(1) + agents > 1
    }

    /// Whether a menu that opens has the Server look for installed Agents again. A list of them
    /// does each time. A pane's or a Workspace's menu, which only leads to such a list and may open
    /// before any Agent is known, does once the last lookup is no longer recent. Where the list's
    /// terminals start on another machine it names no Agent, so nothing asks.
    fn menu_looks_for_agents(&self, entry: &MenuTarget, target: &Target) -> bool {
        use super::launch_profiles::NewTerminal;
        if self.menu_agent_board().is_none() {
            return false;
        }
        match entry {
            MenuTarget::TabCreate(_) | MenuTarget::TabProfiles(_) => {
                !self.starts_elsewhere(NewTerminal::Tab)
            }
            MenuTarget::ChildProfiles(_) | MenuTarget::Pane(_) => {
                let drawn = match entry {
                    MenuTarget::ChildProfiles(drawn) => Some(drawn.clone()),
                    _ => self.child_creation_target(target, entry),
                };
                self.child_terminal_actions()
                    && drawn.is_some_and(|drawn| !self.starts_elsewhere(NewTerminal::Child(&drawn)))
                    && !(matches!(entry, MenuTarget::Pane(_)) && self.looked_for_agents_recently())
            }
            MenuTarget::WorkspaceAgents(_) => !agents_elsewhere(self.state.as_ref(), target),
            MenuTarget::Workspace(_) => {
                !agents_elsewhere(self.state.as_ref(), target) && !self.looked_for_agents_recently()
            }
            _ => false,
        }
    }

    /// The copy readiness of a Pane target's selection; only the focused pane can copy.
    fn copy_readiness(&self, target: &Target) -> CopyReadiness {
        let Target::Pane { pane, .. } = target else {
            return CopyReadiness::Hidden;
        };
        let Some(index) = self.focused_frame_index(pane) else {
            return CopyReadiness::Hidden;
        };
        let Some(driver) = self.projections[index].selection.as_ref() else {
            return CopyReadiness::NoSelection;
        };
        if !driver.host_selection_active() {
            CopyReadiness::NoSelection
        } else if driver.host_export_idle() {
            CopyReadiness::Ready
        } else {
            CopyReadiness::Busy
        }
    }

    fn target_valid(&self, target: &Target) -> bool {
        let Some(state) = self.state.as_ref() else {
            return matches!(target, Target::Global);
        };
        if !matches!(target, Target::Global) && !self.menu_carrier_live() {
            return false;
        }
        match target {
            Target::Global => true,
            Target::Pane {
                pane,
                presentation,
                source,
            } => {
                state
                    .pane_by_panel(pane.pane().panel())
                    .is_some_and(|record| record.pane_ref() == *pane)
                    && selected_presentation(state, pane).as_ref() == Some(presentation)
                    && state
                        .cache()
                        .menu_context_source(state.cache().location())
                        .as_ref()
                        == Some(source)
            }
            Target::Tab {
                location,
                tab,
                source,
                resolver,
            } => {
                state.cache().location() == location
                    && state.cache().menu_context_source(location).as_ref() == Some(source)
                    && resolver.matches(state.cache().tabs())
                    && state
                        .cache()
                        .tab_index(tab.tab_id())
                        .and_then(|i| state.cache().tabs().get(i))
                        == Some(tab.as_ref())
            }
            Target::Workspace { location, source } => {
                state.cache().menu_context_source(location).as_ref() == Some(source)
            }
            Target::Project { project, context } => {
                state
                    .cache()
                    .projects()
                    .iter()
                    .find(|candidate| candidate.project_id == project.project_id)
                    == Some(project.as_ref())
                    && context.as_ref().is_none_or(|context| {
                        state
                            .cache()
                            .menu_context_source(&context.location)
                            .as_ref()
                            == Some(&context.source)
                    })
            }
            Target::Agent { target } => agent_member(state, target).is_some(),
            Target::MainTerminal { context, member } => {
                main_terminal_exists(state, context, member)
            }
        }
    }

    fn menu_target_selected(&self, target: &Target, action: MenuAction) -> bool {
        match target {
            Target::Global => true,
            // A level's Change machine and its list act on the level, which takes no focus.
            _ if machine_row(&action) => true,
            Target::Tab { .. }
                if matches!(action.client_action(), Some(ClientAction::TabMenu { .. })) =>
            {
                true
            }
            Target::Project { .. }
                if matches!(
                    action,
                    MenuAction::QuickWorkspace
                        | MenuAction::WorkspaceAtDirectory
                        | MenuAction::DeleteProject
                        | MenuAction::WorkspaceCreation
                        | MenuAction::WorkspaceWorktrees
                        | MenuAction::WorkspaceInFolder(_)
                        | MenuAction::NewWorktree
                        | MenuAction::OpenWorktreeAt(_)
                        | MenuAction::RenameProject
                        | MenuAction::CloseProjectWorkspaces
                ) =>
            {
                true
            }
            Target::Project { context, .. } => context.as_ref().is_some_and(|context| {
                self.state
                    .as_ref()
                    .is_some_and(|state| state.cache().location() == &context.location)
            }),
            Target::Workspace { .. }
                if matches!(
                    action,
                    MenuAction::CloseWorkspace
                        | MenuAction::WorkspaceProjects
                        | MenuAction::CreateWorkspaceProject
                        | MenuAction::LeaveWorkspaceProject
                        | MenuAction::JoinWorkspaceProject(_)
                        | MenuAction::DeleteWorkspace
                        | MenuAction::RemoveWorktree
                        | MenuAction::NewWorktree
                        | MenuAction::WorkspaceWorktrees
                        | MenuAction::OpenWorktreeAt(_)
                        | MenuAction::ChangeMachine
                        | MenuAction::MoveToMachine(_)
                        | MenuAction::ManageMachines
                        | MenuAction::WorkspaceAgents
                        | MenuAction::MoreAgents
                        | MenuAction::StartAgentInTab(_)
                        | MenuAction::OpenProcesses
                        | MenuAction::OpenUsage
                ) =>
            {
                true
            }
            Target::Workspace { location, .. } => self
                .state
                .as_ref()
                .is_some_and(|state| state.cache().location() == location),
            Target::Tab { location, tab, .. } => self.state.as_ref().is_some_and(|state| {
                state.cache().location() == location
                    && state
                        .desired()
                        .is_some_and(|key| key.anchor().tab_id() == tab.tab_id())
            }),
            Target::Pane { pane, .. } => self.state.as_ref().is_some_and(|state| {
                state.focus_pane_ref().as_ref() == Some(pane)
                    && state.desired() == Some(pane.pane())
            }),
            Target::MainTerminal { context, member } => self
                .state
                .as_ref()
                .is_some_and(|state| main_terminal_focused(state, context, member)),
            // The answers address the Agent's terminal, and what rows show is every row's: neither
            // needs its focus.
            Target::Agent { .. }
                if matches!(
                    action,
                    MenuAction::AgentConfirmations | MenuAction::SidebarRowEnd { .. }
                ) =>
            {
                true
            }
            Target::Agent { target } => self
                .state
                .as_ref()
                .is_some_and(|state| agent_focused(state, target)),
        }
    }

    pub(super) fn drive_action_menu(&mut self) -> bool {
        if self.action_menu_active()
            && (self.modal_owns_input()
                || self.copy_mode_active()
                || self.popup.captured()
                || self.board.is_open())
        {
            self.fail_action_menu();
            return true;
        }
        let Some(mut intent) = self.menus.take_intent() else {
            return false;
        };
        let current = Origin::capture(self.state.as_ref());
        let open = matches!(intent.stage(), Stage::Open | Stage::Confirmed(_));
        if intent
            .stage()
            .deadline()
            .is_some_and(|deadline| self.clock.now() >= deadline)
            || !self.target_valid(intent.target())
            || !self.sidebar_worktree_source_current()
            || intent.project_choices().is_some_and(|choices| {
                self.state
                    .as_ref()
                    .and_then(|state| sidebar::project_choices(state, intent.target()))
                    .is_none_or(|current| current.0.as_slice() != choices)
            })
            || (open && current != *intent.origin())
        {
            self.fail_action_menu();
            return true;
        }
        let facts = self.row_facts(intent.entry(), intent.target());
        let mut changed = false;
        if let MenuTarget::AgentConfirmations {
            presentation: Some(presentation),
            offer,
        } = intent.entry()
        {
            // The Agent ended, or its terminal was replaced, under its open answers.
            let Some(applied) = self
                .agent_confirmation(presentation)
                .map(|view| super::agent_confirmations::applied(view.choice))
            else {
                self.fail_action_menu();
                return true;
            };
            if !offer && matches!(intent.stage(), Stage::Open) {
                // Another Client, or Settings, can change the choice under the open menu.
                let applied = MenuAction::AgentConfirmation(applied);
                let before = self.menus.menu.view().map(|menu| menu.token);
                self.menus.menu.set_notes(|action| {
                    (*action == applied).then_some(crate::action_menu::MenuRowNote::Applied)
                });
                changed |= self.menus.menu.view().map(|menu| menu.token) != before;
            }
        }
        // What the menu was about ended under it.
        let gone = match intent.entry() {
            MenuTarget::ProcessesRow(drawn) => self.drawn_processes_row(drawn).is_none(),
            MenuTarget::UsagePage(drawn) => self.usage_page_menu(drawn).is_none(),
            _ => false,
        };
        if gone {
            self.fail_action_menu();
            return true;
        }
        match intent.stage() {
            Stage::Open => {
                if self.menus.menu.view().is_some_and(|menu| {
                    menu.actions.iter().any(|action| {
                        intent_availability(
                            &intent,
                            self.state.as_ref(),
                            self.menus.discovery(),
                            action.clone(),
                            facts,
                        )
                        .is_hidden()
                    })
                }) {
                    self.fail_action_menu();
                    return true;
                }
                let locale = self.authored_locale();
                changed |= self.menus.menu.set_listing_locale(locale);
                changed |= self.refresh_search_entries();
                let state = self.state.as_ref();
                let (menu, _, discovery) = self.menus.menu_with_facts();
                changed |= menu.refresh_availability(|action| {
                    visible_unavailable(intent_availability(
                        &intent, state, discovery, action, facts,
                    ))
                });
                // A `cd` can rename the Workspace under its open menu.
                if let (Target::Workspace { location, .. }, Some(state)) = (intent.target(), state)
                    && let Some(context) = state
                        .cache()
                        .navigation()
                        .iter()
                        .find(|context| &context.location == location)
                {
                    changed |= self.menus.set_workspace_title(&workspace_title(context));
                }
            }
            Stage::Confirmed(deadline) => {
                let deadline = *deadline;
                if self.menus.menu.confirmed().is_some_and(|action| {
                    !intent_availability(
                        &intent,
                        self.state.as_ref(),
                        self.menus.discovery(),
                        action,
                        facts,
                    )
                    .is_enabled()
                }) {
                    self.fail_action_menu();
                    return true;
                }
                let next = match intent.target() {
                    Target::Global => Some(Stage::Offered(current.clone(), deadline)),
                    // A level's Change machine and its list act on the level, which takes no
                    // focus.
                    _ if self
                        .menus
                        .menu
                        .confirmed()
                        .as_ref()
                        .is_some_and(machine_row) =>
                    {
                        Some(Stage::Offered(current.clone(), deadline))
                    }
                    Target::Project { .. } => self
                        .menus
                        .menu
                        .confirmed()
                        .filter(|action| self.menu_target_selected(intent.target(), action.clone()))
                        .is_some()
                        .then(|| Stage::Offered(current.clone(), deadline)),
                    Target::Workspace { location, .. }
                        if matches!(
                            self.menus.menu.confirmed(),
                            Some(
                                MenuAction::CloseWorkspace
                                    | MenuAction::WorkspaceProjects
                                    | MenuAction::CreateWorkspaceProject
                                    | MenuAction::LeaveWorkspaceProject
                                    | MenuAction::JoinWorkspaceProject(_)
                                    | MenuAction::DeleteWorkspace
                                    | MenuAction::RemoveWorktree
                                    | MenuAction::NewWorktree
                                    | MenuAction::WorkspaceWorktrees
                                    | MenuAction::OpenWorktreeAt(_)
                                    | MenuAction::ChangeMachine
                                    | MenuAction::MoveToMachine(_)
                                    | MenuAction::ManageMachines
                                    | MenuAction::WorkspaceAgents
                                    | MenuAction::MoreAgents
                                    | MenuAction::StartAgentInTab(_)
                                    | MenuAction::OpenProcesses
                                    | MenuAction::OpenUsage
                            )
                        ) || self
                            .state
                            .as_ref()
                            .is_some_and(|s| s.cache().location() == location) =>
                    {
                        Some(Stage::Offered(current.clone(), deadline))
                    }
                    Target::Workspace { location, .. } => {
                        let index = self
                            .state
                            .as_ref()
                            .and_then(|s| s.display_position(location));
                        index
                            .and_then(|i| self.select_context_at_generation(i))
                            .map(|generation| Stage::Context {
                                generation,
                                prepared: false,
                                deadline,
                            })
                    }
                    Target::Tab { .. }
                        if self.menus.menu.confirmed().is_some_and(|action| {
                            matches!(action.client_action(), Some(ClientAction::TabMenu { .. }))
                        }) =>
                    {
                        Some(Stage::Offered(current.clone(), deadline))
                    }
                    Target::Tab { tab, .. }
                        if self
                            .state
                            .as_ref()
                            .and_then(|s| s.desired())
                            .is_some_and(|d| d.anchor().tab_id() == tab.tab_id()) =>
                    {
                        Some(Stage::Offered(current.clone(), deadline))
                    }
                    Target::Tab { tab, .. } => {
                        let index = self
                            .state
                            .as_ref()
                            .and_then(|s| s.cache().tab_index(tab.tab_id()));
                        index
                            .and_then(|i| u8::try_from(i + 1).ok())
                            .and_then(|p| self.select_tab_generation(ClientAction::SelectTab(p)))
                            .map(|generation| Stage::Tab {
                                generation,
                                prepared: false,
                                deadline,
                            })
                    }
                    // The answers open beside the row and move no focus.
                    Target::Agent { .. }
                        if self.menus.menu.confirmed() == Some(MenuAction::AgentConfirmations) =>
                    {
                        Some(Stage::Offered(current.clone(), deadline))
                    }
                    // Rename and Close act on the focused Panel, so the Agent's Panel takes focus first.
                    Target::Agent { target } => match self.navigate_agent(target) {
                        crate::workbench_client::ContextNavigationAdmission::Current => {
                            Some(Stage::Offered(current.clone(), deadline))
                        }
                        crate::workbench_client::ContextNavigationAdmission::Admitted => {
                            Some(Stage::Reach(deadline))
                        }
                        crate::workbench_client::ContextNavigationAdmission::Busy
                        | crate::workbench_client::ContextNavigationAdmission::Unavailable => None,
                    },
                    Target::MainTerminal { context, member } => {
                        match self.navigate_main_terminal(context, member) {
                            crate::workbench_client::ContextNavigationAdmission::Current => Some(
                                Stage::Offered(Origin::capture(self.state.as_ref()), deadline),
                            ),
                            crate::workbench_client::ContextNavigationAdmission::Admitted => {
                                Some(Stage::Reach(deadline))
                            }
                            _ => None,
                        }
                    }
                    Target::Pane { pane, .. } => {
                        let exact = self.state.as_ref().and_then(|s| s.focus_pane_ref())
                            == Some(pane.clone());
                        (exact
                            || self
                                .move_panel_focus_admitted(pane.pane().panel())
                                .is_some())
                        .then(|| Stage::Offered(Origin::capture(self.state.as_ref()), deadline))
                    }
                };
                let Some(next) = next else {
                    self.fail_action_menu();
                    return true;
                };
                intent.advance(next);
                changed = true;
            }
            Stage::Wait(expected, deadline) => {
                let deadline = *deadline;
                if current != *expected {
                    self.fail_action_menu();
                    return true;
                }
                if self.state.as_ref().is_none_or(|s| {
                    matches!(
                        s.phase_kind(),
                        ClientPhaseKind::Empty
                            | ClientPhaseKind::Ready
                            | ClientPhaseKind::SelectedWithoutAttachment
                            | ClientPhaseKind::RetryableAttachUnavailable
                    )
                }) {
                    intent.advance(Stage::Offered(current.clone(), deadline));
                    changed = true;
                }
            }
            Stage::Reach(deadline) => {
                let deadline = *deadline;
                let reached = match intent.target() {
                    Target::Agent { target } => self
                        .state
                        .as_ref()
                        .is_some_and(|state| agent_reached(state, target)),
                    Target::MainTerminal { context, member } => self
                        .state
                        .as_ref()
                        .is_some_and(|state| main_terminal_focused(state, context, member)),
                    _ => false,
                };
                if reached {
                    intent.advance(Stage::Offered(current.clone(), deadline));
                    changed = true;
                }
            }
            Stage::Offered(expected, _) if current != *expected => {
                self.fail_action_menu();
                return true;
            }
            _ => {}
        }
        self.menus.restore_intent(intent);
        changed
    }

    pub fn take_action_menu_action(
        &mut self,
        pointer_released: bool,
    ) -> Option<crate::workbench_client::InputAction> {
        self.drive_action_menu();
        let intent = self.menus.intent()?;
        if !matches!(intent.stage(), Stage::Offered(_, _)) {
            return None;
        }
        let action = self.menus.menu.confirmed()?;
        if !self.target_valid(intent.target())
            || !self.menu_target_selected(intent.target(), action.clone())
            || sidebar::unavailable(intent.entry(), self.menus.discovery(), &action).is_some()
            || !action_availability(
                self.capabilities,
                self.state.as_ref(),
                intent.target(),
                action.clone(),
                pointer_released,
                self.row_facts(intent.entry(), intent.target()),
            )
            .is_enabled()
            || (action == MenuAction::Zoom
                && self
                    .state
                    .as_ref()
                    .is_some_and(WorkbenchClientState::zoom_active)
                    != intent.zoomed())
            || (action == MenuAction::ReleasePointer
                && (pointer_released || pointer_released != intent.pointer_released()))
        {
            self.fail_action_menu();
            return None;
        }
        // Reopen terminal starts the focused Panel's ended terminal again, as its placeholder's
        // Reopen does.
        if action == MenuAction::ReopenTerminal {
            let panel = self
                .state
                .as_ref()
                .and_then(WorkbenchClientState::focus_panel_id)?
                .clone();
            self.menus.menu.take()?;
            self.menus.end();
            let _disposition = self.reopen_held_terminal(&panel);
            return None;
        }
        // New child terminal starts one with the default launch profile, as the first row of
        // Start in new child terminal ▸ does.
        if action == MenuAction::ChildTerminalCreation {
            let drawn = self.child_creation_target(intent.target(), intent.entry())?;
            self.menus.menu.take()?;
            self.menus.end();
            self.create_child_from_menu(&drawn, MenuAction::NewChildTerminal(None));
            return None;
        }
        // A split row starts one with the default launch profile, as its submenu's first row
        // does, unless Right, its `▸` or a query chose it. New Tab without a default to start
        // opens its choices.
        if action.split()
            && !self.menus.menu.confirmed_opening()
            && action_availability(
                self.capabilities,
                self.state.as_ref(),
                intent.target(),
                MenuAction::NewTab,
                pointer_released,
                self.row_facts(intent.entry(), intent.target()),
            )
            .is_enabled()
        {
            self.view().tab_create_target()?;
            let run = MenuAction::NewTab.client_action()?;
            self.menus.menu.take()?;
            self.menus.end();
            return Some(run.into());
        }
        let child = match (intent.target(), &action) {
            (
                Target::Pane { .. } | Target::Global,
                MenuAction::ChildTerminalChoices | MenuAction::PanelTerminals,
            ) => {
                let drawn = self.child_creation_target(intent.target(), intent.entry())?;
                Some(if action == MenuAction::ChildTerminalChoices {
                    MenuTarget::ChildProfiles(drawn)
                } else {
                    MenuTarget::PanelTerminals(drawn)
                })
            }
            (_, MenuAction::TabCreation) => {
                Some(MenuTarget::TabCreate(self.view().tab_create_target()?))
            }
            (Target::Global, MenuAction::ContentMoves) => {
                Some(MenuTarget::ContentMoves(self.focused_content()?))
            }
            (Target::Tab { tab, .. }, MenuAction::TabMoves) => Some(MenuTarget::TabMoves(
                crate::client_actions::MovedTabs::Tab(tab.tab_id().clone()),
            )),
            (Target::Tab { tab, .. }, MenuAction::GroupMoves) => Some(MenuTarget::TabMoves(
                crate::client_actions::MovedTabs::Group(tab.group()?.group_id.clone()),
            )),
            (Target::Global, MenuAction::AreaMerges) => Some(MenuTarget::AreaMerges),
            (Target::Workspace { location, .. }, MenuAction::WorkspaceProjects) => {
                Some(MenuTarget::WorkspaceProjects(location.clone()))
            }
            (Target::Workspace { location, .. }, MenuAction::WorkspaceWorktrees) => {
                Some(MenuTarget::WorkspaceWorktrees(location.clone()))
            }
            // A Project's menu and its `+` read the repository of its first Workspace, the
            // sidebar's `+` the current Workspace's.
            (Target::Project { project, .. }, MenuAction::WorkspaceWorktrees) => Some(
                MenuTarget::CreationWorktrees(Some(project.project_id.clone())),
            ),
            (Target::Global, MenuAction::WorkspaceWorktrees)
                if matches!(intent.entry(), MenuTarget::Create(None)) =>
            {
                Some(MenuTarget::CreationWorktrees(None))
            }
            (Target::Workspace { location, .. }, MenuAction::ChangeMachine) => Some(
                MenuTarget::Machines(Box::new(MenuTarget::Workspace(location.clone()))),
            ),
            // The global row changes the Workspace in use.
            (Target::Global, MenuAction::ChangeMachine) => {
                Some(MenuTarget::Machines(Box::new(MenuTarget::Workspace(
                    Some(self.state.as_ref()?.cache().location().clone()).filter(|location| {
                        matches!(location, ClientContextLocation::Workspace { .. })
                    })?,
                ))))
            }
            // Every other level's list resolves as that level's own menu did.
            (
                Target::Tab { .. }
                | Target::Pane { .. }
                | Target::Agent { .. }
                | Target::MainTerminal { .. },
                MenuAction::ChangeMachine,
            ) => Some(MenuTarget::Machines(Box::new(intent.entry().clone()))),
            (Target::Workspace { location, .. }, MenuAction::WorkspaceAgents) => {
                Some(MenuTarget::WorkspaceAgents(location.clone()))
            }
            (_, MenuAction::MoreAgents) => Some(MenuTarget::MoreAgents {
                level: Box::new(self.redrawn(intent.entry().clone())),
                listed: self
                    .menus
                    .menu
                    .view()?
                    .actions
                    .iter()
                    .filter_map(|action| match action {
                        MenuAction::StartAgentInTab(agent)
                        | MenuAction::StartAgentInChild(agent) => Some(*agent),
                        _ => None,
                    })
                    .collect(),
            }),
            (Target::Project { project, .. }, MenuAction::WorkspaceCreation) => {
                Some(MenuTarget::WorkspaceCreation(project.project_id.clone()))
            }
            (Target::Tab { tab, .. }, MenuAction::ManageGroups) => {
                Some(MenuTarget::TabGroupChoices(tab.tab_id().clone()))
            }
            (Target::Tab { tab, .. }, MenuAction::ChooseGroupColor) => {
                Some(MenuTarget::TabGroups {
                    tab_id: tab.tab_id().clone(),
                    colors: true,
                })
            }
            (Target::Agent { target }, MenuAction::AgentConfirmations) => {
                Some(MenuTarget::AgentConfirmations {
                    presentation: Some(target.member.clone()),
                    offer: false,
                })
            }
            // The global row answers for the same Agent as its key.
            (Target::Global, MenuAction::AgentConfirmations) => {
                Some(MenuTarget::AgentConfirmations {
                    presentation: None,
                    offer: false,
                })
            }
            _ => None,
        };
        if let Some(child) = child {
            self.open_child_action_menu(child, action, pointer_released);
            return None;
        }
        // This Client changes the level's machine itself; choosing where the level runs changes
        // nothing.
        if let MenuAction::MoveToMachine(index) = action {
            if machines::unavailable(intent, &action).is_some() {
                self.fail_action_menu();
                return None;
            }
            let change = self.machine_choice(intent, index);
            self.menus.menu.take()?;
            self.menus.end();
            if let Some(change) = change {
                self.change_machine(change);
            }
            return None;
        }
        if action == MenuAction::ShowLeftTerminals {
            self.menus.menu.take()?;
            self.menus.end();
            self.show_left_terminals();
            return None;
        }
        if action == MenuAction::ManageMachines {
            self.menus.menu.take()?;
            self.menus.end();
            let _disposition = self.request_machine_settings();
            return None;
        }
        if let MenuAction::Search(row) = action {
            let matched = self.menus.menu.matched_query().map(str::to_owned);
            self.menus.menu.take()?;
            self.menus.end();
            self.go_to_search_row(row, matched.as_deref().unwrap_or_default());
            return None;
        }
        match &action {
            MenuAction::NewChildTerminal(_) | MenuAction::StartAgentInChild(_) => {
                let level = match intent.entry() {
                    MenuTarget::MoreAgents { level, .. } => level.as_ref(),
                    entry => entry,
                };
                let MenuTarget::ChildProfiles(drawn) = level else {
                    self.fail_action_menu();
                    return None;
                };
                let drawn = drawn.clone();
                self.menus.menu.take()?;
                self.menus.end();
                self.create_child_from_menu(&drawn, action);
                return None;
            }
            MenuAction::ShowPanelTerminal { presentation, .. } => {
                let MenuTarget::PanelTerminals(drawn) = intent.entry() else {
                    self.fail_action_menu();
                    return None;
                };
                // Choosing the shown child again collapses its drawer onto the main terminal.
                let destination = if drawn.presentation() == presentation {
                    let Some((_, panel)) = self.resolve_drawn_panel(drawn) else {
                        self.fail_action_menu();
                        return None;
                    };
                    let Some(main) = panel.main_of(presentation) else {
                        self.fail_action_menu();
                        return None;
                    };
                    drawn.showing(main.presentation_id())
                } else {
                    drawn.showing(presentation)
                };
                self.menus.menu.take()?;
                self.menus.end();
                let _disposition = self.activate_drawn_presentation(&destination);
                return None;
            }
            MenuAction::MoveContent(row) => {
                let MenuTarget::ContentMoves(drawn) = intent.entry() else {
                    self.fail_action_menu();
                    return None;
                };
                let (drawn, row) = (drawn.clone(), row.clone());
                self.menus.menu.take()?;
                self.menus.end();
                let _disposition = self.move_content(&drawn, &row);
                return None;
            }
            MenuAction::MoveTab(row) => {
                let MenuTarget::TabMoves(moved) = intent.entry() else {
                    self.fail_action_menu();
                    return None;
                };
                let (moved, row) = (moved.clone(), row.clone());
                self.menus.menu.take()?;
                self.menus.end();
                let _disposition = self.relocate_tab(&moved, &row);
                return None;
            }
            MenuAction::MergeArea(area) => {
                let area = area.clone();
                self.menus.menu.take()?;
                self.menus.end();
                let _disposition = self.merge_area(&area);
                return None;
            }
            MenuAction::FloatArea | MenuAction::PutBackArea | MenuAction::CloseArea => {
                let action = action.clone();
                self.menus.menu.take()?;
                self.menus.end();
                let _disposition = match action {
                    MenuAction::FloatArea => self.float_area(),
                    MenuAction::PutBackArea => self.put_back_area(),
                    _ => self.close_area(),
                };
                return None;
            }
            // The page opens in the Workspace it is of, wherever this window is.
            MenuAction::OpenProcesses | MenuAction::OpenUsage => {
                let usage = action == MenuAction::OpenUsage;
                let Some(workspace) = page_workspace(self.state.as_ref(), intent.target()) else {
                    self.fail_action_menu();
                    return None;
                };
                self.menus.menu.take()?;
                self.menus.end();
                if usage {
                    self.open_usage_page(workspace);
                } else {
                    self.open_processes_page(workspace);
                }
                return None;
            }
            MenuAction::UsageAct(act) => {
                let MenuTarget::UsagePage(drawn) = intent.entry() else {
                    self.fail_action_menu();
                    return None;
                };
                let (drawn, act) = (drawn.clone(), *act);
                self.menus.menu.take()?;
                self.menus.end();
                self.run_usage_page_menu(&drawn, act);
                return None;
            }
            MenuAction::ProcessesAct(act) => {
                let MenuTarget::ProcessesRow(drawn) = intent.entry() else {
                    self.fail_action_menu();
                    return None;
                };
                let (drawn, act) = (drawn.clone(), *act);
                self.menus.menu.take()?;
                self.menus.end();
                self.run_processes_row_menu(&drawn, act);
                return None;
            }
            // A Panel's menu floats its own Panel; the global menu the focused one.
            MenuAction::FloatPanel => {
                let panel = match intent.target() {
                    Target::Pane { pane, .. } => Some(pane.pane().panel().clone()),
                    Target::Global => self.focused_panel_id(),
                    _ => None,
                };
                let Some(panel) = panel else {
                    self.fail_action_menu();
                    return None;
                };
                self.menus.menu.take()?;
                self.menus.end();
                if self.area_operation(&panel, crate::workbench_state::AreaRequest::FloatPanel)
                    != crate::client_view::ClientActionDisposition::DismissNavigator
                {
                    self.note_action_menu_unavailable();
                }
                return None;
            }
            MenuAction::ShrinkFloatingArea
            | MenuAction::MergeFloatingArea
            | MenuAction::DockFloatingArea
            | MenuAction::CloseFloatingArea => {
                let action = action.clone();
                self.menus.menu.take()?;
                self.menus.end();
                let _disposition = match action {
                    MenuAction::ShrinkFloatingArea => self.shrink_floating_area(),
                    MenuAction::MergeFloatingArea => self.merge_floating_area(),
                    MenuAction::DockFloatingArea => self.dock_floating_area(),
                    _ => self.close_floating_area(),
                };
                return None;
            }
            // The global menu closes the focused Panel's shown content.
            MenuAction::CloseContent => {
                let drawn = match intent.entry() {
                    MenuTarget::Global => self.focused_content(),
                    _ => None,
                };
                let Some(drawn) = drawn else {
                    self.fail_action_menu();
                    return None;
                };
                self.menus.menu.take()?;
                self.menus.end();
                let _disposition = self.close_content(&drawn);
                return None;
            }
            MenuAction::CloseChildTerminal => {
                let child = match (intent.target(), intent.entry()) {
                    (Target::Agent { target }, _) => target.member.clone(),
                    // The menu's own terminal, still the one its focused Panel shows.
                    (Target::Pane { presentation, .. }, _) => presentation.clone(),
                    (_, MenuTarget::PanelTerminals(drawn))
                        if self.drawn_terminal_focused(drawn) =>
                    {
                        drawn.presentation().clone()
                    }
                    _ => return None,
                };
                self.menus.menu.take()?;
                self.menus.end();
                let _disposition = self.request_close_from_intent(
                    super::held_intent::CloseRequestIntent::CloseFocusedChild(child),
                );
                return None;
            }
            _ => {}
        }
        // The Agent rows run as the picker's new-Tab place does, without asking: in the current
        // Workspace, or in the Workspace whose Start Agent ▸ leads to them.
        if let MenuAction::StartAgentInTab(provider) = action {
            let workspace = match intent.target() {
                Target::Workspace { location, .. } => Some(location.clone()),
                _ => None,
            };
            self.menus.menu.take()?;
            self.menus.end();
            match workspace {
                Some(location) => self.start_in_workspace_new_tab(provider, location),
                None => self.start_in_new_tab(provider),
            }
            return None;
        }
        // The Server answers on a later turn; nothing here waits for it.
        if let MenuAction::AgentConfirmation(answer) = action {
            let MenuTarget::AgentConfirmations {
                presentation: Some(presentation),
                ..
            } = intent.entry().clone()
            else {
                self.fail_action_menu();
                return None;
            };
            self.menus.menu.take()?;
            self.menus.end();
            self.answer_agent_confirmation(&presentation, answer);
            return None;
        }
        // The read settles on its own, and the request captures what it installed.
        if setup_row(intent.target(), &action) && self.state.as_ref()?.background_refresh_only() {
            return None;
        }
        let worktree_row = match &action {
            MenuAction::NewWorktree | MenuAction::OpenWorktreeAt(_) => matches!(
                intent.entry(),
                MenuTarget::WorkspaceWorktrees(_) | MenuTarget::CreationWorktrees(_)
            ),
            // Close and Remove Worktree… stands under Close in the Workspace's own menu.
            MenuAction::RemoveWorktree => matches!(intent.entry(), MenuTarget::Workspace(_)),
            _ => false,
        };
        if worktree_row {
            // Its row may show the answer from before a `cd`. The action runs against the answer
            // about where the first terminal stands now, which later turns bring or expire.
            let discovery = self.menus.discovery()?.ready()?.clone();
            if !discovery.valid(self.state.as_ref()?.cache().canonical_snapshot()) {
                return None;
            }
            let checkout = match &action {
                MenuAction::OpenWorktreeAt(path) => Some(path.clone()),
                _ => None,
            };
            self.menus.menu.take()?;
            self.menus.end();
            let opened = if action == MenuAction::RemoveWorktree {
                self.remove_sidebar_worktree(discovery)
            } else {
                self.open_sidebar_worktree(discovery, checkout)
            };
            if !opened {
                self.note_action_menu_unavailable();
            }
            return None;
        }
        let action = match (intent.target(), action) {
            (
                Target::Workspace {
                    location: ClientContextLocation::Workspace { workspace_id, .. },
                    ..
                },
                MenuAction::DeleteWorkspace,
            ) if self
                .state
                .as_ref()?
                .can_confirm_guarded_workspace_close(workspace_id) =>
            {
                ClientAction::RequestWorkspaceCloseAt(workspace_id.clone()).into()
            }
            (
                Target::Workspace {
                    location: ClientContextLocation::Workspace { workspace_id, .. },
                    ..
                },
                MenuAction::DeleteWorkspace,
            ) => crate::workbench_client::InputAction::sidebar_workspace_delete(Box::new(
                crate::workbench_state::workspace_close::WorkspaceDeleteRequest::capture(
                    self.state.as_ref()?,
                    workspace_id,
                    intent.stage().deadline()?,
                )?,
            )),
            (
                Target::Workspace {
                    location: ClientContextLocation::Workspace { workspace_id, .. },
                    ..
                },
                choice @ (MenuAction::CreateWorkspaceProject
                | MenuAction::LeaveWorkspaceProject
                | MenuAction::JoinWorkspaceProject(_)),
            ) => {
                use crate::workbench_state::workspace_setup::OrganizationChoice;
                let choice = match choice {
                    MenuAction::CreateWorkspaceProject => OrganizationChoice::NewProject,
                    MenuAction::LeaveWorkspaceProject => OrganizationChoice::SetProject(None),
                    MenuAction::JoinWorkspaceProject(id) => {
                        OrganizationChoice::SetProject(Some(id))
                    }
                    _ => unreachable!(),
                };
                let request = crate::workbench_state::workspace_setup::WorkspaceOrganizationRequest::workspace(
                    self.state.as_ref()?,
                    workspace_id,
                    intent.stage().deadline()?,
                )?
                .with_choice(choice)?;
                crate::workbench_client::InputAction::workspace_organization(Box::new(request))
            }
            (Target::Project { project, .. }, MenuAction::DeleteProject) => {
                let request =
                    crate::workbench_state::workspace_setup::WorkspaceOrganizationRequest::project(
                        self.state.as_ref()?,
                        project,
                        intent.stage().deadline()?,
                    )?
                    .with_choice(
                        crate::workbench_state::workspace_setup::OrganizationChoice::Dissolve,
                    )?;
                crate::workbench_client::InputAction::workspace_organization(Box::new(request))
            }
            (
                Target::Workspace {
                    location: ClientContextLocation::Workspace { workspace_id, .. },
                    ..
                },
                MenuAction::CloseWorkspace,
            ) => ClientAction::RequestWorkspaceCloseAt(workspace_id.clone()).into(),
            (Target::Project { project, .. }, MenuAction::CloseProjectWorkspaces) => {
                ClientAction::RequestProjectCloseAll(Some(project.project_id.clone())).into()
            }
            (Target::Tab { tab, .. }, action)
                if matches!(action.client_action(), Some(ClientAction::TabMenu { .. })) =>
            {
                ClientAction::TabMenu {
                    action,
                    tab_id: Some(tab.tab_id().clone()),
                }
                .into()
            }
            (
                Target::Project { project, .. },
                action @ (MenuAction::QuickWorkspace
                | MenuAction::WorkspaceAtDirectory
                | MenuAction::WorkspaceInFolder(_)),
            ) => {
                let folder = match &action {
                    MenuAction::WorkspaceInFolder(folder) => Some(folder.clone()),
                    _ => None,
                };
                let request = crate::workbench_state::workspace_setup::quick::ProjectQuickWorkspaceRequest::capture(
                    self.state.as_ref()?,
                    project,
                    folder,
                    intent.stage().deadline()?,
                )?;
                if action == MenuAction::WorkspaceAtDirectory {
                    crate::workbench_client::InputAction::workspace_at_directory(Box::new(request))
                } else {
                    crate::workbench_client::InputAction::project_quick_workspace(Box::new(request))
                }
            }
            (Target::Project { project, .. }, MenuAction::RenameProject) => {
                let request =
                    crate::workbench_state::workspace_setup::ProjectRenameRequest::capture(
                        self.state.as_ref()?,
                        project,
                        intent.stage().deadline()?,
                    )?;
                crate::workbench_client::InputAction::targeted_project_rename(Box::new(request))
            }
            (_, action) => action.client_action()?.into(),
        };
        self.menus.menu.take()?;
        self.menus.end();
        Some(action)
    }

    /// The terminal a Panel menu row addresses: the Pane menu's own, the Child terminals list's,
    /// else the focused Panel's shown terminal.
    fn child_creation_target(
        &self,
        target: &Target,
        entry: &MenuTarget,
    ) -> Option<crate::tui_hit_map::DrawnPresentationTarget> {
        match (target, entry) {
            (
                Target::Pane {
                    pane, presentation, ..
                },
                _,
            ) => Some(crate::tui_hit_map::DrawnPresentationTarget::Attached {
                pane: pane.clone(),
                presentation: presentation.clone(),
            }),
            (Target::Global, MenuTarget::PanelTerminals(drawn)) => Some(drawn.clone()),
            (Target::Global, _) => {
                let view = self.view();
                let tab = view.tab(view.active_position()?.checked_sub(1)?)?;
                let panel = tab.panel(tab.active_panel()?)?;
                let selected = view.selected_presentation(panel)?;
                view.drawn_presentation_target(
                    panel,
                    panel.presentation_index(selected.presentation_id())?,
                )
            }
            _ => None,
        }
    }

    fn drawn_terminal_focused(&self, drawn: &crate::tui_hit_map::DrawnPresentationTarget) -> bool {
        self.resolve_drawn_panel(drawn).is_some_and(|(_, panel)| {
            self.state.as_ref().is_some_and(|state| {
                state
                    .desired()
                    .is_some_and(|key| key.panel() == panel.panel_id())
                    && state
                        .selected_presentation(panel)
                        .is_some_and(|shown| shown.presentation_id() == drawn.presentation())
            })
        })
    }

    fn create_child_from_menu(
        &mut self,
        drawn: &crate::tui_hit_map::DrawnPresentationTarget,
        choice: MenuAction,
    ) {
        if !self.drawn_terminal_focused(drawn) {
            self.note_action_menu_unavailable();
            return;
        }
        let place = super::launch_profiles::NewTerminal::Child(drawn);
        let (provider, launch) = match choice {
            // Another machine starts its own System shell, the one choice it offers.
            MenuAction::NewChildTerminal(Some(_)) if self.starts_elsewhere(place) => (None, None),
            MenuAction::NewChildTerminal(Some(profile)) => {
                let Some(launch) = self.saved_launch_profile(&profile) else {
                    self.note_action_menu_unavailable();
                    return;
                };
                (None, Some(launch))
            }
            MenuAction::NewChildTerminal(None) => (None, self.default_create_launch(place).0),
            MenuAction::StartAgentInChild(provider) if self.child_terminal_actions() => {
                (Some(provider), self.default_create_launch(place).0)
            }
            _ => return,
        };
        if self.panel_operation_starting(
            crate::workbench_state::PanelRequestKind::CreateChild {
                drawer: self.child_drawer_start,
            },
            provider,
            launch,
        ) != crate::client_view::ClientActionDisposition::DismissNavigator
        {
            self.note_action_menu_unavailable();
        }
    }

    /// Opens a submenu in place of its confirmed row. A context menu stays painted beside it;
    /// the global menu's page is replaced and keeps its query for the return.
    fn open_child_action_menu(
        &mut self,
        child: MenuTarget,
        selected: MenuAction,
        pointer_released: bool,
    ) {
        let Some(intent) = self.menus.intent() else {
            return;
        };
        let Some(menu) = self.menus.menu.view() else {
            return;
        };
        let cascade = intent.entry().context_menu();
        let in_box = self.menus.opens_in_box();
        // A list of machines filters by machine; what found its parent row is no machine's name.
        let inherits_query = !cascade && !matches!(child, MenuTarget::Machines(_));
        // A child of Search filters by the text Search matched, without a `>` that chose Actions.
        let matched = self.menus.menu.matched_query().map(str::to_owned);
        let parent = ParentMenu {
            target: intent.entry().clone(),
            anchor: menu.anchor,
            selected,
            query: self.menus.menu.query().map(str::to_owned),
            search: self.menus.menu.search_origin(),
            retained: if cascade {
                self.menus.menu.retain()
            } else {
                None
            },
        };
        // A click leaves the candidate to the pointer; a key starts on the first row.
        let hidden = self.menus.menu.confirmed_by_pointer();
        if self.menus.menu.take().is_none() {
            return;
        }
        self.menus.release_intent();
        let anchor = parent.anchor;
        self.menus.push_parent(parent);
        if self.open_action_menu_hidden(child, anchor, pointer_released, hidden, None) {
            // In the box a submenu leads with its query, as Search does.
            if in_box {
                self.menus.menu.add_query();
            }
            if inherits_query {
                self.menus.menu.set_query(matched.as_deref());
            }
        } else {
            self.menus.clear_parents();
        }
    }

    pub(super) fn menu_navigation_prepared(&mut self, navigation: NavigationKey, accepted: bool) {
        if !self
            .menus
            .intent()
            .is_some_and(|intent| intent.owns_navigation(navigation))
        {
            return;
        }
        if accepted {
            self.menus.mark_navigation_prepared();
        } else {
            self.fail_action_menu();
        }
    }

    pub(super) fn menu_navigation_installed(&mut self, navigation: NavigationKey) {
        let Some(intent) = self.menus.intent() else {
            return;
        };
        if !intent.navigation_prepared(navigation) {
            return;
        }
        let selected = self
            .state
            .as_ref()
            .is_some_and(|state| match intent.target() {
                Target::Workspace { location, .. } => state.cache().location() == location,
                Target::Tab { location, tab, .. } => {
                    state.cache().location() == location
                        && state
                            .desired()
                            .is_some_and(|d| d.anchor().tab_id() == tab.tab_id())
                }
                _ => false,
            });
        if !selected {
            self.fail_action_menu();
            return;
        }
        let expected = Origin::capture(self.state.as_ref());
        self.menus.await_origin(expected);
    }

    pub(super) fn fence_menu_context_candidate(
        &self,
        prepared: crate::workbench_state::PreparedRefresh,
        generation: u64,
        baseline_revision: orchbee_workbench_protocol::WorkbenchRevision,
    ) -> crate::workbench_state::PreparedRefresh {
        let Some(intent) = self.menus.intent() else {
            return prepared;
        };
        let (
            Target::Workspace { location, source },
            Stage::Context {
                generation: owned, ..
            },
        ) = (intent.target(), intent.stage())
        else {
            return prepared;
        };
        if *owned != generation {
            return prepared;
        }
        match &prepared {
            crate::workbench_state::PreparedRefresh::Membership {
                prepared: candidate,
                ..
            } if candidate.context_location() == location
                && candidate.menu_context_source().as_ref() == Some(source) =>
            {
                prepared
            }
            crate::workbench_state::PreparedRefresh::Membership { .. } => {
                crate::workbench_state::PreparedRefresh::DefiniteFailure {
                    generation,
                    baseline_revision,
                }
            }
            _ => prepared,
        }
    }

    pub(super) fn menu_switch_candidate_valid(
        &self,
        generation: u64,
        candidate: &crate::workbench_state::PreparedMembershipCandidate,
    ) -> bool {
        let Some(intent) = self.menus.intent() else {
            return true;
        };
        let (
            Target::Tab {
                location,
                tab,
                source,
                ..
            },
            Stage::Tab {
                generation: owned, ..
            },
        ) = (intent.target(), intent.stage())
        else {
            return true;
        };
        *owned != generation
            || (candidate.context_location() == location
                && candidate.menu_selected_tab_matches(tab)
                && candidate.menu_context_source().as_ref() == Some(source))
    }
}
