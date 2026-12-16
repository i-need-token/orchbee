//! Moves of whole Tabs and Areas of Tabs from this window's menus: a Tab's Move Tab To… and a Tab
//! Group's Move group to…, the places they list and the `tab.relocate` a row sends; and floating,
//! putting back, merging and closing the Area of Tabs this window shows, through `area.relocate`,
//! `area.merge` and a Tab close set. Only a Session that serves the Area commands is offered them.

use super::WorkbenchClientUi;
use crate::action_menu::{MenuAction, MenuTarget};
use crate::client_actions::{MovedTabs, TabMove};
use crate::client_view::{ClientActionDisposition, PanelDirection};
use crate::localization::{ContentMoveLabel, Locale, MenuUnavailable, TabMoveLabel};
use crate::workbench_projection::DockedNode;
use crate::workbench_state::{AreaDestination, AreaRequest, TabDestination, WorkbenchClientState};
use orchbee_workbench_protocol::WorkbenchTerminalContextId;
use ratatui::layout::Rect;

/// The rows a list of places lists, with their labels, under the name of what moves.
pub(super) struct Places<T> {
    pub(super) title: String,
    pub(super) rows: Vec<(T, String)>,
    /// The floating windows among the Areas of Tabs it lists, whose rows say so.
    pub(super) floating: Vec<WorkbenchTerminalContextId>,
}

impl WorkbenchClientUi {
    /// What Move Tab To… lists for the Tab, or Move group to… for the Tab Group, `moved` names of
    /// the Area this window shows, in the GUI's order: a new Area right and below, a new floating
    /// window, the other Areas of Tabs of its Workspace, the layout's in its order and then each
    /// floating window, and the other Workspaces. Nothing while it is no longer there.
    pub(super) fn tab_moves(&self, moved: &MovedTabs) -> Option<Places<TabMove>> {
        let state = self.state.as_ref()?;
        let locale = self.authored_locale();
        let view = self.view();
        let title = match moved {
            MovedTabs::Tab(tab) => view
                .tab(state.cache().tab_index(tab)?)?
                .display_label(locale)
                .into_owned(),
            MovedTabs::Group(group) => {
                let group = state
                    .cache()
                    .groups()
                    .iter()
                    .find(|candidate| &candidate.group_id == group)?;
                if group.label.is_empty() {
                    locale.shell().unnamed_tab_group.to_owned()
                } else {
                    group.label.clone()
                }
            }
        };
        let label = |row| locale.tab_move_label(row).to_owned();
        let mut rows: Vec<_> = [PanelDirection::Right, PanelDirection::Down]
            .into_iter()
            .map(|direction| {
                (
                    TabMove::NewArea(direction),
                    label(TabMoveLabel::NewArea(direction)),
                )
            })
            .collect();
        rows.push((TabMove::Float, label(TabMoveLabel::Float)));
        let (areas, floating) = self.other_areas(state, locale);
        rows.extend(
            areas
                .into_iter()
                .map(|(area, name)| (TabMove::Area(area), name)),
        );
        rows.extend(
            other_workspaces(state)
                .into_iter()
                .map(|(area, name)| (TabMove::Workspace(area), name)),
        );
        Some(Places {
            title,
            rows,
            floating,
        })
    }

    /// What Merge into Area… lists for the Area of Tabs this window shows: each Area of the layout
    /// for a floating window, else the Areas that share an edge with it, named by the Tab each
    /// shows.
    pub(super) fn area_merges(&self) -> Option<Places<WorkbenchTerminalContextId>> {
        let state = self.state.as_ref()?;
        let here = state.cache().terminal_context_id()?;
        let tree = state.cache().docked_tree()?;
        let locale = self.authored_locale();
        let view = self.view();
        let targets = if state.cache().shows_floating_area() {
            tree.areas().into_iter().cloned().collect()
        } else {
            neighbours(&tree, here)
        };
        let name = |area: &WorkbenchTerminalContextId| {
            view.area_named(area, locale).map_or_else(
                || {
                    locale
                        .content_move_label(ContentMoveLabel::Layout)
                        .to_owned()
                },
                |summary| summary.name,
            )
        };
        Some(Places {
            title: name(here),
            rows: targets
                .into_iter()
                .map(|area| {
                    let row = locale.floating_merge_row(Some(&name(&area)));
                    (area, row)
                })
                .collect(),
            floating: Vec::new(),
        })
    }

    /// Whether the Area of Tabs this window focuses has a menu: a floating window, or an Area of a
    /// layout that splits several, of a Session that serves the Area commands.
    pub(super) fn area_menu_shown(&self) -> bool {
        self.serves_area_commands()
            && self.state.as_ref().is_some_and(|state| {
                state.cache().shows_floating_area()
                    || state
                        .cache()
                        .docked_tree()
                        .is_some_and(|tree| tree.areas().len() > 1)
            })
    }

    /// The menu of the Area of Tabs this window focuses, as the GUI's has it: for an Area of the
    /// layout, Maximize / Restore Area, Float Area, a merge into each Area that shares an edge with
    /// it and shows a Tab, and Close Area; for a floating window, Put back in layout, a merge into
    /// each Area of the layout that shows a Tab and, while it holds one Tab with one Panel, Dock to
    /// current Tab, or only the merge that fills the layout's one Area while it holds none.
    pub(super) fn area_menu(&self) -> Option<Places<MenuAction>> {
        let state = self.state.as_ref()?;
        let merges = self.area_merges()?;
        let named = |rows: Vec<(WorkbenchTerminalContextId, String)>| {
            let view = self.view();
            let locale = self.authored_locale();
            rows.into_iter()
                .filter(|(area, _)| view.area_named(area, locale).is_some())
                .map(|(area, label)| (MenuAction::MergeArea(area), label))
                .collect::<Vec<_>>()
        };
        let rows = if state.cache().shows_floating_area() {
            if state.docked_area().is_none()
                && state
                    .cache()
                    .docked_tree()
                    .is_none_or(|tree| tree.areas().len() < 2)
            {
                vec![(MenuAction::MergeFloatingArea, String::new())]
            } else {
                let mut rows = vec![(MenuAction::PutBackArea, String::new())];
                rows.extend(named(merges.rows));
                if state.floating_dock().is_some() {
                    rows.push((MenuAction::DockFloatingArea, String::new()));
                }
                rows
            }
        } else {
            let mut rows = vec![
                (MenuAction::ToggleAreaZoom, String::new()),
                (MenuAction::FloatArea, String::new()),
            ];
            rows.extend(named(merges.rows));
            rows.push((MenuAction::CloseArea, String::new()));
            rows
        };
        Some(Places {
            title: merges.title,
            rows,
            floating: Vec::new(),
        })
    }

    /// The other Areas of Tabs of the current Workspace, the layout's in its order and then each
    /// floating window, named by the Tab each shows as its strip names that Tab, with the floating
    /// ones among them.
    pub(super) fn other_areas(
        &self,
        state: &WorkbenchClientState,
        locale: Locale,
    ) -> (
        Vec<(WorkbenchTerminalContextId, String)>,
        Vec<WorkbenchTerminalContextId>,
    ) {
        let view = self.view();
        let here = state.cache().terminal_context_id();
        let mut floating = Vec::new();
        let mut areas = Vec::new();
        for location in state.cache().area_locations() {
            let Some(area) = location
                .terminal_context_id()
                .filter(|area| Some(*area) != here)
            else {
                continue;
            };
            if state.cache().floats(area) {
                floating.push(area.clone());
            }
            let name = view.area_named(area, locale).map_or_else(
                || {
                    locale
                        .content_move_label(ContentMoveLabel::Layout)
                        .to_owned()
                },
                |summary| summary.name,
            );
            areas.push((area.clone(), name));
        }
        (areas, floating)
    }

    /// Sends the move a row of Move Tab To… or Move group to… names for what `moved` names. A new
    /// Area stands beside its own Area of the layout, or from a floating window beside the Area
    /// the layout takes the focus back on.
    pub(super) fn relocate_tab(
        &mut self,
        moved: &MovedTabs,
        row: &TabMove,
    ) -> ClientActionDisposition {
        let destination = match row {
            TabMove::NewArea(direction) => {
                let beside = self.state.as_ref().and_then(|state| {
                    if state.cache().shows_floating_area() {
                        state.layout_location().terminal_context_id().cloned()
                    } else {
                        state.cache().terminal_context_id().cloned()
                    }
                });
                let Some(beside) = beside else {
                    self.note_action_menu_unavailable();
                    return ClientActionDisposition::KeepNavigator;
                };
                TabDestination::NewArea {
                    beside,
                    direction: *direction,
                }
            }
            TabMove::Float => TabDestination::Float,
            TabMove::Area(area) | TabMove::Workspace(area) => TabDestination::Area {
                area: area.clone(),
                index: None,
            },
        };
        self.focused_area_operation(relocation(moved, destination))
    }

    /// Moves the Tab or the Tab Group `moved` a released drag carried off the Tab row `source` to
    /// `destination`, while the row is still as the drag found it.
    pub(super) fn drop_tab(
        &mut self,
        source: &crate::action_menu::DrawnTabCreate,
        moved: &MovedTabs,
        destination: &crate::workbench_client::input::TabDrop,
    ) -> ClientActionDisposition {
        use crate::workbench_client::input::TabDrop;
        if self
            .tab_drag_source()
            .as_ref()
            .map(|current| &current.drawn)
            != Some(source)
        {
            self.note_action_menu_unavailable();
            return ClientActionDisposition::KeepNavigator;
        }
        let destination = match destination {
            TabDrop::Area { area, index } => TabDestination::Area {
                area: area.clone(),
                index: *index,
            },
            TabDrop::NewArea { beside, direction } => TabDestination::NewArea {
                beside: beside.clone(),
                direction: *direction,
            },
            TabDrop::Float => TabDestination::Float,
        };
        self.focused_area_operation(relocation(moved, destination))
    }

    /// Floats the Area of Tabs this window focuses in its layout.
    pub(super) fn float_area(&mut self) -> ClientActionDisposition {
        self.focused_area_operation(AreaRequest::RelocateArea(AreaDestination::Float))
    }

    /// Puts the floating Area this window shows back into its Workspace's layout.
    pub(super) fn put_back_area(&mut self) -> ClientActionDisposition {
        self.focused_area_operation(AreaRequest::RelocateArea(AreaDestination::Layout))
    }

    /// Joins the Area of Tabs this window shows to the end of `target`.
    pub(super) fn merge_area(
        &mut self,
        target: &WorkbenchTerminalContextId,
    ) -> ClientActionDisposition {
        self.focused_area_operation(AreaRequest::MergeArea(target.clone()))
    }

    /// Gives the first side of the split `target` divides the share `ratio`, as a released drag of
    /// its separator left it.
    pub(super) fn resize_area_split(
        &mut self,
        target: &crate::tui_layout::AreaSeparator,
        ratio: orchbee_workbench_protocol::WorkbenchSplitRatio,
    ) -> ClientActionDisposition {
        self.focused_area_operation(AreaRequest::SetSplitRatio {
            split: target.split.clone(),
            previous: target.ratio,
            ratio,
        })
    }

    /// Closes the Area of Tabs this window focuses in its layout: all its Tabs, which the Tab close
    /// asks about as it asks about any set of Tabs.
    pub(super) fn close_area(&mut self) -> ClientActionDisposition {
        self.apply_tab_menu(MenuAction::CloseArea, None)
    }

    /// Plans `request` on the focused Panel of the Area this window shows, saying so when nothing
    /// is focused to plan it on.
    fn focused_area_operation(&mut self, request: AreaRequest) -> ClientActionDisposition {
        match self
            .state
            .as_ref()
            .and_then(WorkbenchClientState::focus_panel_id)
            .cloned()
        {
            Some(panel) => self.area_operation(&panel, request),
            None => {
                self.note_action_menu_unavailable();
                ClientActionDisposition::KeepNavigator
            }
        }
    }
}

/// The other Workspaces, by name, each with the first Area of Tabs a Tab or content moved there
/// ends.
pub(super) fn other_workspaces(
    state: &WorkbenchClientState,
) -> Vec<(WorkbenchTerminalContextId, String)> {
    let workspace_id = match state.cache().location() {
        crate::workbench_projection::ClientContextLocation::Workspace { workspace_id, .. } => {
            Some(workspace_id)
        }
        _ => None,
    };
    state
        .cache()
        .canonical_snapshot()
        .navigation
        .workspaces
        .iter()
        .filter(|workspace| Some(&workspace.workspace_id) != workspace_id)
        .map(|workspace| {
            (
                workspace.terminal_context_id.clone(),
                workspace.label.clone(),
            )
        })
        .collect()
}

/// The Areas of Tabs of `tree` that share an edge with `area`, in the layout's order.
fn neighbours(
    tree: &DockedNode,
    area: &WorkbenchTerminalContextId,
) -> Vec<WorkbenchTerminalContextId> {
    // Laid out large enough that no Area folds, neighbours stand one separator cell apart.
    let layout = crate::tui_layout::dock_areas(tree, Rect::new(0, 0, 4096, 4096), area, false);
    let Some(here) = layout.place(area) else {
        return Vec::new();
    };
    layout
        .places
        .iter()
        .filter(|(other, rect)| other != area && touches(here, *rect))
        .map(|(other, _)| other.clone())
        .collect()
}

/// Whether `a` and `b` face each other across one separator cell along a stretch of their edges.
fn touches(a: Rect, b: Rect) -> bool {
    let rows = a.y < b.bottom() && b.y < a.bottom();
    let columns = a.x < b.right() && b.x < a.right();
    (rows && (a.right() + 1 == b.x || b.right() + 1 == a.x))
        || (columns && (a.bottom() + 1 == b.y || b.bottom() + 1 == a.y))
}

/// The request that moves what `moved` names to `destination`.
fn relocation(moved: &MovedTabs, destination: TabDestination) -> AreaRequest {
    match moved {
        MovedTabs::Tab(tab) => AreaRequest::RelocateTab {
            tab: tab.clone(),
            destination,
        },
        MovedTabs::Group(group) => AreaRequest::RelocateGroup {
            group: group.clone(),
            destination,
        },
    }
}

/// Why a row of Move Tab To… or Move group to… is grey, as the GUI's list says: a new Area for a
/// Tab or a group alone in its Area of the layout, or a new floating window for one alone in a
/// floating window, would only move the Area.
pub(super) fn unavailable(
    entry: &MenuTarget,
    state: Option<&WorkbenchClientState>,
    action: &MenuAction,
) -> Option<MenuUnavailable> {
    let (MenuTarget::TabMoves(moved), MenuAction::MoveTab(row)) = (entry, action) else {
        return None;
    };
    let state = state?;
    let tabs = state.cache().tabs();
    // What moves is all its Area holds.
    let alone = match moved {
        MovedTabs::Tab(_) => tabs.len() < 2,
        MovedTabs::Group(group) => tabs
            .iter()
            .all(|tab| tab.group().is_some_and(|member| &member.group_id == group)),
    };
    let floating = state.cache().shows_floating_area();
    match row {
        TabMove::NewArea(_) => (alone && !floating).then_some(MenuUnavailable::AloneInArea),
        TabMove::Float => (alone && floating).then_some(MenuUnavailable::AloneInFloatingWindow),
        TabMove::Area(_) | TabMove::Workspace(_) => None,
    }
}
