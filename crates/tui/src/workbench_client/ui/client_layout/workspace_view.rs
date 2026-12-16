//! What this window shows of one Workspace, as a Client view read asks: the Tab each Area of Tabs
//! shows, where the keys are, how much of each Area a person sees and how its floating windows
//! stand. The TUI draws no File Bar and no Peek.

use super::WorkbenchClientUi;
use crate::client_context::ClientContextLocation;
use crate::client_view::SidebarSurface;
use crate::tui_layout;
use crate::workbench_projection::ShownContent;
use crate::workbench_state::{FloatingMode, WorkbenchClientState};
use orchbee_workbench_protocol::{
    ClientAreaView, ClientAreaVisibility, ClientFileBarPane, ClientFileBarView, ClientFloatingMode,
    ClientFloatingView, ClientPeekView, ClientShownTerminal, ClientViewControl,
    ClientViewControlReason as Reason, ClientViewIntent, ClientWindowBounds, ClientWindowSize,
    ClientWindowUnit, ClientWorkspaceFocus, ClientWorkspaceView, MAXIMUM_CLIENT_SHOWN_TERMINALS,
    Snapshot, WorkbenchTerminalContextId,
};
use ratatui::layout::Rect;

impl WorkbenchClientUi {
    pub(in crate::workbench_client) fn read_workspace_view(
        &self,
        command: &ClientViewControl,
        snapshot: &Snapshot,
        viewport: Rect,
        sidebar: SidebarSurface,
    ) -> Result<ClientWorkspaceView, Reason> {
        let ClientViewIntent::WorkspaceView { workspace_id } = &command.intent else {
            return Err(Reason::Unsupported);
        };
        let state = self.state.as_ref().ok_or(Reason::ProjectionUnavailable)?;
        if snapshot.session_id != *state.cache().session_id()
            || snapshot.revision < command.minimum_workbench_revision
        {
            return Err(Reason::ProjectionUnavailable);
        }
        if snapshot.navigation.workspace(workspace_id).is_none() {
            return Err(Reason::TargetUnavailable);
        }
        let shown = matches!(
            state.cache().location(),
            ClientContextLocation::Workspace { workspace_id: shown, .. } if shown == workspace_id
        );
        let mut result = ClientWorkspaceView {
            workspace_id: workspace_id.clone(),
            workbench_revision: snapshot.revision.max(state.cache().revision()),
            shown,
            window: Some(ClientWindowSize {
                width: u32::from(viewport.width),
                height: u32::from(viewport.height),
                unit: ClientWindowUnit::Cell,
            }),
            focus: ClientWorkspaceFocus::None {},
            areas: Vec::new(),
            file_bar: ClientFileBarView {
                visibility: ClientAreaVisibility::Hidden,
                view: ClientFileBarPane::Unknown,
                follows_presentation_id: None,
                floating: None,
            },
            peek: ClientPeekView::Unknown {},
        };
        if shown {
            let areas = tui_layout::project_shell_areas(viewport, sidebar);
            result.areas = self.area_views(state, &areas);
            if let Some(focused) = state.cache().terminal_context_id() {
                result.focus = ClientWorkspaceFocus::Area {
                    terminal_context_id: focused.clone(),
                };
            }
        }
        let (_, view) = self
            .control_observation(false)
            .ok_or(Reason::ProjectionUnavailable)?;
        if !result.answers(workspace_id, &view, command.minimum_workbench_revision) {
            return Err(Reason::ProjectionUnavailable);
        }
        Ok(result)
    }

    /// Each Area of Tabs of the Workspace this window shows, in layout order.
    fn area_views(
        &self,
        state: &WorkbenchClientState,
        areas: &tui_layout::ShellAreas,
    ) -> Vec<ClientAreaView> {
        let view = self.view();
        let cache = state.cache();
        let focused = cache.terminal_context_id();
        let floats = view.floats_shown(areas.tier, false);
        let docked = view
            .docked_places(areas)
            .into_iter()
            .map(|(area, ..)| area)
            .collect::<Vec<_>>();
        let folded = view
            .docked_layout(areas)
            .map(|layout| layout.folded)
            .unwrap_or_default();
        let boxes = if floats {
            state.floating_boxes()
        } else {
            Vec::new()
        };
        let pictures = if floats {
            state.pictures_in_picture()
        } else {
            Vec::new()
        };
        // A floating Area expanded over the layout, or a folded Area shown over it, covers the
        // rest. Only the floating window with the focus expands.
        let over = focused.is_some_and(|focused| {
            if cache.floats(focused) {
                view.shown_box_area(areas).is_none()
            } else {
                !docked.contains(focused)
            }
        });
        cache
            .area_locations()
            .into_iter()
            .filter_map(|location| {
                let area = location.terminal_context_id()?.clone();
                let is_focused = focused == Some(&area);
                let floating = cache.floats(&area);
                let place = boxes
                    .iter()
                    .position(|shown| shown.terminal_context_id == area);
                // Picture-in-picture stands over everything else while floating windows show.
                let pictured = pictures
                    .iter()
                    .any(|summary| summary.terminal_context_id == area);
                let drawn = docked.contains(&area) || place.is_some();
                let visibility = if is_focused || pictured || (drawn && !over) {
                    ClientAreaVisibility::Visible
                } else if drawn {
                    ClientAreaVisibility::Covered
                } else if folded.contains(&area) {
                    ClientAreaVisibility::Folded
                } else {
                    ClientAreaVisibility::Hidden
                };
                let floating = floating.then(|| {
                    let shown = place.and_then(|index| boxes.get(index));
                    ClientFloatingView {
                        mode: match shown.map(|shown| shown.mode) {
                            Some(FloatingMode::Window) => ClientFloatingMode::Normal,
                            Some(FloatingMode::Expanded) => ClientFloatingMode::Expanded,
                            Some(FloatingMode::Picture) => ClientFloatingMode::PictureInPicture,
                            None if pictured => ClientFloatingMode::PictureInPicture,
                            None if is_focused => ClientFloatingMode::Expanded,
                            None => ClientFloatingMode::Unknown,
                        },
                        // Boxes show at Full alone; an expanded one takes the layout's rows.
                        bounds: shown.map(|shown| {
                            bounds(if shown.mode == FloatingMode::Expanded {
                                areas.tabs.union(areas.panel)
                            } else {
                                tui_layout::floating_box(areas.panel, shown.frame, shown.slot)
                            })
                        }),
                        stack: place.and_then(|index| u16::try_from(index).ok()),
                    }
                });
                Some(self.area_view(state, &location, area, is_focused, visibility, floating))
            })
            .collect()
    }

    fn area_view(
        &self,
        state: &WorkbenchClientState,
        location: &ClientContextLocation,
        area: WorkbenchTerminalContextId,
        focused: bool,
        visibility: ClientAreaVisibility,
        floating: Option<ClientFloatingView>,
    ) -> ClientAreaView {
        let cache = state.cache();
        let maximized = Some(floating.is_none() && state.maximized_area() == Some(&area));
        // Another Area's Tabs come from the cache by value, and its shown Tab from this window's
        // memory of it.
        let others;
        let tab = if focused {
            state
                .active()
                .and_then(|active| cache.tabs().get(active.index()))
        } else {
            others = cache.area_tabs(&area);
            state
                .read_area_shown(&area, |shown| shown.tab.tab_id().clone())
                .zip(others.as_deref())
                .and_then(|(shown, tabs)| tabs.iter().find(|tab| tab.tab_id() == &shown))
        };
        let Some(tab) = tab else {
            return ClientAreaView {
                terminal_context_id: area,
                shown_tab_id: None,
                visibility,
                maximized,
                focused_panel_id: None,
                maximized_panel_id: None,
                terminals: Vec::new(),
                floating,
            };
        };
        let focused_panel_id = if focused {
            state.focus_panel_id().cloned()
        } else {
            state.layout_focus_panel_id(location, tab)
        };
        let zoomed = if focused {
            state.zoom_active()
        } else {
            state.layout_zoomed(tab)
        };
        let terminals = (0..tab.panel_count())
            .filter_map(|index| tab.panel(index))
            .filter_map(|panel| {
                let shown = if focused {
                    state.shown_content(panel)
                } else {
                    state.companion_content(location, panel)
                };
                let member = shown.and_then(ShownContent::member)?;
                Some(ClientShownTerminal {
                    panel_id: panel.panel_id().clone(),
                    presentation_id: member.presentation_id().clone(),
                    holds_input: state.holds_control(location, tab.tab_id(), panel.panel_id()),
                })
            })
            .take(MAXIMUM_CLIENT_SHOWN_TERMINALS)
            .collect();
        ClientAreaView {
            terminal_context_id: area,
            shown_tab_id: Some(tab.tab_id().clone()),
            visibility,
            maximized,
            maximized_panel_id: zoomed.then(|| focused_panel_id.clone()).flatten(),
            focused_panel_id,
            terminals,
            floating,
        }
    }
}

fn bounds(rect: Rect) -> ClientWindowBounds {
    ClientWindowBounds {
        x: i32::from(rect.x),
        y: i32::from(rect.y),
        width: u32::from(rect.width),
        height: u32::from(rect.height),
    }
}
