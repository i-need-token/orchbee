//! The current Workspace's floating Areas as this window shows them: each a window over the layout,
//! expanded over all of it, or shrunk to picture-in-picture. How each shows, where its box stands,
//! their stacking order and which Area holds the focus are this window's alone, kept per Workspace
//! while this window runs, so a switch away and back, or a reconnect to the same Session, finds
//! them as they were. A floating Area another window creates starts here as picture-in-picture, and
//! one a command opens for every window to show starts as a window; a restart starts over. A Panel or
//! content this window floats shows here once the layout it reads holds it.

use super::WorkbenchClientState;
use crate::read_only_view::target::ReadOnlyTarget;
use crate::workbench_projection::{ClientContextLocation, ClientPanel, ClientTab, ShownContent};
use orchbee_workbench_protocol::{
    Snapshot, WorkbenchPanelId, WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchWorkspaceId,
    Workspace, WorkspaceLayout,
};

/// An Area of Tabs of the current Workspace as this window would show it: a floating Area it shows
/// as picture-in-picture, or the Area of the layout beneath the floating Area it shows.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AreaSummary {
    pub(crate) terminal_context_id: WorkbenchTerminalContextId,
    /// The Tab showing it shows: the one this window showed last there, else the first.
    pub(crate) tab_id: WorkbenchTabId,
    /// That Tab's name, as the strip names it.
    pub(crate) name: String,
    /// The name of the content that Tab's Panel shows, as the content's tab names it.
    pub(crate) shown: String,
    /// The contents of all its Tabs and Panels.
    pub(crate) contents: usize,
    /// The path of the file, or the address of the page, that Tab's Panel shows, when it shows
    /// one.
    pub(crate) address: Option<String>,
    /// The terminal that Tab's Panel shows, when it shows a running one.
    pub(crate) terminal: Option<ReadOnlyTarget>,
}

/// What showing an Area of Tabs shows: the Tab this window showed last there, else its first, at
/// its place among the Area's Tabs from 1, and the Panel this window showed last in that Tab with
/// the content it shows there.
pub(crate) struct AreaShown<'a> {
    pub(crate) tab: &'a ClientTab,
    pub(crate) position: usize,
    pub(crate) panel: Option<&'a ClientPanel>,
    pub(crate) content: Option<ShownContent<'a>>,
}

/// How this window shows a floating window.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum FloatingMode {
    /// A box over the layout.
    Window,
    /// Over the whole layout.
    Expanded,
    /// Shrunk to picture-in-picture.
    Picture,
}

/// Where the person put a floating window's box, in cells from the layout's top-left cell.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct FloatingFrame {
    pub(crate) x: u16,
    pub(crate) y: u16,
    pub(crate) width: u16,
    pub(crate) height: u16,
}

#[derive(Clone, Debug)]
struct FloatingWindow {
    terminal_context_id: WorkbenchTerminalContextId,
    mode: FloatingMode,
    /// Where the person put its box; `None` leaves it in its default place.
    frame: Option<FloatingFrame>,
    /// Its place among the default places, which the windows of a Workspace take in turn.
    slot: u16,
}

/// A floating window of the current Workspace that this window shows as a box or expanded.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct FloatingBox {
    pub(crate) terminal_context_id: WorkbenchTerminalContextId,
    pub(crate) mode: FloatingMode,
    pub(crate) frame: Option<FloatingFrame>,
    pub(crate) slot: u16,
}

/// One Workspace's floating windows as this window shows them.
#[derive(Clone, Debug)]
struct WorkspaceWindows {
    workspace_id: WorkbenchWorkspaceId,
    /// The Area of Tabs this window focused there last: one its layout splits, or a floating one.
    focused: WorkbenchTerminalContextId,
    /// The Area of Tabs its layout splits that this window focused last in its place, which the
    /// layout keeps when the window is too small for every Area.
    layout_focus: Option<WorkbenchTerminalContextId>,
    /// The Area of Tabs its layout splits that this window maximized: it covers the layout until
    /// restored, or until this window focuses another Area the layout splits.
    maximized: Option<WorkbenchTerminalContextId>,
    /// Its floating windows, the bottom of the stack first.
    windows: Vec<FloatingWindow>,
    /// The default place the next window to join takes.
    next_slot: u16,
}

impl WorkspaceWindows {
    fn join(&mut self, terminal_context_id: &WorkbenchTerminalContextId, mode: FloatingMode) {
        self.windows.push(FloatingWindow {
            terminal_context_id: terminal_context_id.clone(),
            mode,
            frame: None,
            slot: self.next_slot,
        });
        self.next_slot = self.next_slot.wrapping_add(1);
    }

    fn window_mut(
        &mut self,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) -> Option<&mut FloatingWindow> {
        self.windows
            .iter_mut()
            .find(|window| &window.terminal_context_id == terminal_context_id)
    }

    /// Puts the window `terminal_context_id` on top of the others.
    fn raise(&mut self, terminal_context_id: &WorkbenchTerminalContextId) {
        if let Some(index) = self
            .windows
            .iter()
            .position(|window| &window.terminal_context_id == terminal_context_id)
        {
            let window = self.windows.remove(index);
            self.windows.push(window);
        }
    }
}

/// How this window shows the floating windows of each Workspace it showed, bounded by the
/// Workspaces and floating Areas of the Session's layout.
#[derive(Clone, Debug, Default)]
pub(super) struct FloatingWindows {
    workspaces: Vec<WorkspaceWindows>,
    /// The floating Areas commands had opened for every window to show when this window first read
    /// the layout, which it finds as any other.
    found: Option<Vec<WorkbenchTerminalContextId>>,
}

/// How this window showed its floating windows, which the Client replacing this one for the same
/// window takes on.
#[derive(Clone, Debug, Default)]
pub(crate) struct FloatingMemory {
    windows: FloatingWindows,
    floated: Option<WorkbenchTerminalContextId>,
}

/// The floating Areas of `workspace` that commands opened for every window to show.
fn raised_areas(workspace: &Workspace) -> impl Iterator<Item = &WorkbenchTerminalContextId> {
    workspace
        .layout
        .iter()
        .flat_map(WorkspaceLayout::raised_terminal_contexts)
}

/// How the floating Area `terminal_context_id` of `workspace` first shows in a window that did not
/// float it: as a window when a command opened it for every window to show while this one runs, as
/// picture-in-picture otherwise.
fn first_mode(
    workspace: &Workspace,
    found: &[WorkbenchTerminalContextId],
    terminal_context_id: &WorkbenchTerminalContextId,
) -> FloatingMode {
    if raised_areas(workspace).any(|area| area == terminal_context_id)
        && !found.contains(terminal_context_id)
    {
        FloatingMode::Window
    } else {
        FloatingMode::Picture
    }
}

impl FloatingWindows {
    /// Follows the Session's layouts: a floating Area that left its Workspace leaves here too, and
    /// one this window has not seen joins on top as it first shows, or as a window when it is the
    /// one this window floated.
    fn reconcile(&mut self, snapshot: &Snapshot, floated: Option<&WorkbenchTerminalContextId>) {
        let Self { workspaces, found } = self;
        let found = found.get_or_insert_with(|| {
            snapshot
                .navigation
                .workspaces
                .iter()
                .flat_map(raised_areas)
                .cloned()
                .collect()
        });
        workspaces.retain_mut(|entry| {
            let Some(workspace) = snapshot.navigation.workspace(&entry.workspace_id) else {
                return false;
            };
            let floating: Vec<_> = workspace
                .layout
                .iter()
                .flat_map(WorkspaceLayout::floating_terminal_contexts)
                .collect();
            entry
                .windows
                .retain(|window| floating.contains(&&window.terminal_context_id));
            if entry.layout_focus.as_ref().is_some_and(|area| {
                floating.contains(&area) || !workspace.holds_terminal_context(area)
            }) {
                entry.layout_focus = None;
            }
            // Maximizing needs another Area of the layout to cover.
            let docked = workspace
                .layout
                .as_ref()
                .map(WorkspaceLayout::docked_terminal_contexts)
                .unwrap_or_default();
            if entry
                .maximized
                .as_ref()
                .is_some_and(|area| docked.len() < 2 || !docked.contains(&area))
            {
                entry.maximized = None;
            }
            for terminal_context_id in floating.iter().copied() {
                if entry.window_mut(terminal_context_id).is_none() {
                    entry.join(
                        terminal_context_id,
                        if floated == Some(terminal_context_id) {
                            FloatingMode::Window
                        } else {
                            first_mode(workspace, found, terminal_context_id)
                        },
                    );
                }
            }
            if !workspace.holds_terminal_context(&entry.focused) {
                entry.focused.clone_from(&workspace.terminal_context_id);
            }
            true
        });
    }

    /// This window focuses the Area of Tabs `terminal_context_id` of the Workspace `workspace_id`:
    /// a floating window it focuses shows, on top of the others, and the layout taking the focus
    /// takes it from beneath an expanded window, so no key goes to a terminal out of sight.
    fn focus(
        &mut self,
        snapshot: &Snapshot,
        workspace_id: &WorkbenchWorkspaceId,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) {
        let Some(workspace) = snapshot.navigation.workspace(workspace_id) else {
            return;
        };
        let found = self.found.as_deref().unwrap_or_default();
        let index = self
            .workspaces
            .iter()
            .position(|entry| &entry.workspace_id == workspace_id)
            .unwrap_or_else(|| {
                let mut entry = WorkspaceWindows {
                    workspace_id: workspace_id.clone(),
                    focused: workspace.terminal_context_id.clone(),
                    layout_focus: None,
                    maximized: None,
                    windows: Vec::new(),
                    next_slot: 0,
                };
                for terminal_context_id in workspace
                    .layout
                    .iter()
                    .flat_map(WorkspaceLayout::floating_terminal_contexts)
                {
                    entry.join(
                        terminal_context_id,
                        first_mode(workspace, found, terminal_context_id),
                    );
                }
                self.workspaces.push(entry);
                self.workspaces.len() - 1
            });
        let entry = &mut self.workspaces[index];
        if &entry.focused == terminal_context_id {
            return;
        }
        terminal_context_id.clone_into(&mut entry.focused);
        // Focusing another Area of the layout restores it.
        if entry
            .maximized
            .as_ref()
            .is_some_and(|maximized| maximized != terminal_context_id)
            && workspace.layout.as_ref().is_some_and(|layout| {
                layout
                    .docked_terminal_contexts()
                    .contains(&terminal_context_id)
            })
        {
            entry.maximized = None;
        }
        // An expanded window keeps its size only while it holds the focus.
        for window in &mut entry.windows {
            if window.mode == FloatingMode::Expanded {
                window.mode = FloatingMode::Window;
            }
        }
        if let Some(window) = entry.window_mut(terminal_context_id) {
            if window.mode == FloatingMode::Picture {
                window.mode = FloatingMode::Window;
            }
            entry.raise(terminal_context_id);
        }
    }

    /// The floating window `terminal_context_id` of the Workspace `workspace_id`, when this window
    /// knows it.
    fn window_mut(
        &mut self,
        workspace_id: &WorkbenchWorkspaceId,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) -> Option<&mut FloatingWindow> {
        self.workspaces
            .iter_mut()
            .find(|entry| &entry.workspace_id == workspace_id)?
            .window_mut(terminal_context_id)
    }

    /// The windows of the Workspace `workspace_id`, the bottom of the stack first.
    fn windows(&self, workspace_id: &WorkbenchWorkspaceId) -> &[FloatingWindow] {
        self.workspaces
            .iter()
            .find(|entry| &entry.workspace_id == workspace_id)
            .map_or(&[], |entry| &entry.windows)
    }

    /// The Area of Tabs this window focused last in the Workspace `workspace_id`.
    fn focused(&self, workspace_id: &WorkbenchWorkspaceId) -> Option<&WorkbenchTerminalContextId> {
        self.workspaces
            .iter()
            .find(|entry| &entry.workspace_id == workspace_id)
            .map(|entry| &entry.focused)
    }

    /// The Area of Tabs the layout of the Workspace `workspace_id` splits that this window
    /// focused last in its place.
    fn layout_focus(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> Option<&WorkbenchTerminalContextId> {
        self.workspaces
            .iter()
            .find(|entry| &entry.workspace_id == workspace_id)?
            .layout_focus
            .as_ref()
    }

    /// Whether the floating Area `terminal_context_id` is one of the windows this window knows.
    fn holds(&self, terminal_context_id: &WorkbenchTerminalContextId) -> bool {
        self.workspaces.iter().any(|entry| {
            entry
                .windows
                .iter()
                .any(|window| &window.terminal_context_id == terminal_context_id)
        })
    }
}

impl WorkbenchClientState {
    /// The current Workspace's floating Areas this window shows as picture-in-picture, oldest
    /// first: each it does not show, unless it shows as a box.
    pub(crate) fn pictures_in_picture(&self) -> Vec<AreaSummary> {
        let boxes = self.floating_boxes();
        self.cache
            .area_locations()
            .into_iter()
            .filter(|location| {
                location.terminal_context_id().is_some_and(|area| {
                    self.cache.floats(area) && !self.area_leaves_with_close(area)
                })
            })
            .filter(|location| location != self.cache.location())
            .filter(|location| {
                location.terminal_context_id().is_none_or(|area| {
                    !boxes.iter().any(|shown| &shown.terminal_context_id == area)
                })
            })
            .filter_map(|location| self.area_summary(&location))
            .collect()
    }

    /// The current Workspace's floating windows this window shows as a box, or expanded, the
    /// bottom of the stack first. Among them is the floating Area this window shows, as a box
    /// while it shows it so.
    pub(crate) fn floating_boxes(&self) -> Vec<FloatingBox> {
        let ClientContextLocation::Workspace { workspace_id, .. } = self.cache.location() else {
            return Vec::new();
        };
        self.floating_windows
            .windows(workspace_id)
            .iter()
            .filter(|window| window.mode != FloatingMode::Picture)
            .filter(|window| {
                self.cache
                    .location_of(&window.terminal_context_id)
                    .is_some()
                    && !self.area_leaves_with_close(&window.terminal_context_id)
            })
            .map(|window| FloatingBox {
                terminal_context_id: window.terminal_context_id.clone(),
                mode: window.mode,
                frame: window.frame,
                slot: window.slot,
            })
            .collect()
    }

    /// The box of the floating Area this window shows, while it shows that Area as a box.
    pub(crate) fn shown_box(&self) -> Option<FloatingBox> {
        let shown = self.cache.terminal_context_id()?;
        self.cache.shows_floating_area().then_some(())?;
        self.floating_boxes()
            .into_iter()
            .find(|window| &window.terminal_context_id == shown)
            .filter(|window| window.mode == FloatingMode::Window)
    }

    /// Puts the current Workspace's floating window `terminal_context_id` at `frame`.
    pub(crate) fn set_floating_frame(
        &mut self,
        terminal_context_id: &WorkbenchTerminalContextId,
        frame: FloatingFrame,
    ) {
        if let ClientContextLocation::Workspace { workspace_id, .. } = self.cache.location()
            && let Some(window) = self
                .floating_windows
                .window_mut(workspace_id, terminal_context_id)
        {
            window.frame = Some(frame);
        }
    }

    /// The name and contents of the current Workspace's Area of Tabs `terminal_context_id`, as
    /// its strip shows them.
    pub(crate) fn area_named(
        &self,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) -> Option<AreaSummary> {
        self.area_summary(&self.cache.location_of(terminal_context_id)?)
    }

    /// What `read` reads of what showing the current Workspace's Area of Tabs
    /// `terminal_context_id` shows.
    pub(crate) fn read_area_shown<R>(
        &self,
        terminal_context_id: &WorkbenchTerminalContextId,
        read: impl FnOnce(AreaShown<'_>) -> R,
    ) -> Option<R> {
        let location = self.cache.location_of(terminal_context_id)?;
        let tabs = self.cache.area_tabs(terminal_context_id)?;
        self.area_shown(&location, &tabs).map(read)
    }

    /// What showing the Area of Tabs at `location`, whose Tabs are `tabs`, shows.
    fn area_shown<'t>(
        &'t self,
        location: &ClientContextLocation,
        tabs: &'t [ClientTab],
    ) -> Option<AreaShown<'t>> {
        let index = self
            .navigation_memory
            .tab(location)
            .and_then(|remembered| tabs.iter().position(|tab| tab.tab_id() == remembered))
            .unwrap_or(0);
        let tab = tabs.get(index)?;
        let panel = tab.panel(self.navigation_memory.panel_index(location, tab));
        Some(AreaShown {
            tab,
            position: index + 1,
            panel,
            content: panel.and_then(|panel| self.navigation_memory.shown(location, panel)),
        })
    }

    /// Where `Ctrl+b F` goes from the Area of Tabs this window shows: the current Workspace's next
    /// one, from those its layout splits, in its order, through each floating Area and back,
    /// passing what it may not show. Reaching a picture-in-picture shows it, which restores it, so
    /// one is a key away even while an Area holds no Tab.
    pub(crate) fn next_area_location(&self) -> Option<ClientContextLocation> {
        let areas = self.cache.area_locations();
        let count = areas.len();
        let current = areas
            .iter()
            .position(|location| location == self.cache.location())?;
        areas
            .into_iter()
            .cycle()
            .skip(current + 1)
            .take(count - 1)
            .find(|location| self.selectable_location(location))
    }

    /// The current Workspace's Area of Tabs the layout takes the focus back on, while this
    /// window shows one of its floating Areas; `None` otherwise, and while that Area has no Tab.
    pub(crate) fn docked_area(&self) -> Option<AreaSummary> {
        self.cache
            .shows_floating_area()
            .then(|| self.area_summary(&self.layout_location()))
            .flatten()
    }

    /// Where Dock to current Tab puts the one Panel of the floating Area this window shows, while
    /// that Area holds one Tab with one Panel: into the Tab the layout's Area it takes the focus
    /// back on shows.
    pub(crate) fn floating_dock(&self) -> Option<AreaSummary> {
        let [tab] = self.cache.tabs() else {
            return None;
        };
        (tab.panel_count() == 1)
            .then(|| self.docked_area())
            .flatten()
    }

    /// The Area of Tabs at `location` by what a Client reads in its layout alone; the window's
    /// view names its Tab and content as their strips do.
    fn area_summary(&self, location: &ClientContextLocation) -> Option<AreaSummary> {
        let terminal_context_id = location.terminal_context_id()?;
        let tabs = self.cache.area_tabs(terminal_context_id)?;
        let AreaShown {
            tab,
            position,
            content: shown,
            ..
        } = self.area_shown(location, &tabs)?;
        let address = match shown {
            Some(ShownContent::File(file)) => Some(
                file.path()
                    .map_or_else(|| file.label(), |path| path.as_str())
                    .to_owned(),
            ),
            Some(ShownContent::Web(page)) => Some(page.address().to_owned()),
            Some(
                ShownContent::Terminal { .. } | ShownContent::Processes(_) | ShownContent::Usage(_),
            )
            | None => None,
        };
        let terminal = self.terminal_target(shown);
        Some(AreaSummary {
            terminal_context_id: terminal_context_id.clone(),
            tab_id: tab.tab_id().clone(),
            name: tab.display_label(position - 1).into_owned(),
            shown: match shown {
                Some(ShownContent::Terminal { terminal, .. }) => {
                    terminal.primary().display_label().to_owned()
                }
                Some(shown) => shown.label().unwrap_or_default().to_owned(),
                None => String::new(),
            },
            contents: tabs
                .iter()
                .flat_map(|tab| (0..tab.panel_count()).filter_map(|panel| tab.panel(panel)))
                .map(|panel| panel.contents().len())
                .sum(),
            address,
            terminal,
        })
    }

    /// The running terminal `shown` shows, as a read-only view reads it.
    pub(super) fn terminal_target(
        &self,
        shown: Option<ShownContent<'_>>,
    ) -> Option<ReadOnlyTarget> {
        let Some(ShownContent::Terminal { member, .. }) = shown else {
            return None;
        };
        let binding = member.binding()?;
        Some(ReadOnlyTarget {
            session: self.cache.session_id().clone(),
            worker: binding.worker_id().clone(),
            terminal: binding.terminal_id().clone(),
        })
    }

    /// Whether the Panel `panel` is all the floating Area this window shows holds: its only Tab's
    /// only Panel, holding only one content too while `content`.
    pub(crate) fn alone_in_floating_area(&self, panel: &WorkbenchPanelId, content: bool) -> bool {
        self.cache.shows_floating_area()
            && matches!(self.cache.tabs(), [tab] if tab.panel_count() == 1
            && tab.panel(0).is_some_and(|only| {
                only.panel_id() == panel && (!content || only.contents().len() == 1)
            }))
    }

    /// Shows the floating Area `terminal_context_id`, which a float of this window's left its Panel
    /// or content in, as a window, even when the layout this window holds already has it.
    pub(super) fn float_as_window(&mut self, terminal_context_id: &WorkbenchTerminalContextId) {
        if let ClientContextLocation::Workspace { workspace_id, .. } = self.cache.location()
            && let Some(window) = self
                .floating_windows
                .window_mut(workspace_id, terminal_context_id)
        {
            if window.mode == FloatingMode::Picture {
                window.mode = FloatingMode::Window;
            }
            return;
        }
        self.floated = Some(terminal_context_id.clone());
    }

    /// How this window shows its floating windows, for a Client that replaces this one.
    pub(crate) fn floating_memory(&self) -> FloatingMemory {
        FloatingMemory {
            windows: self.floating_windows.clone(),
            floated: self.floated.clone(),
        }
    }

    /// Shows the floating windows as the Client this one replaces showed them, for the Workspaces
    /// and floating Areas this Session still holds; a window this one floated already stays.
    pub(crate) fn inherit_floating_memory(&mut self, older: FloatingMemory) {
        let mut windows = older.windows;
        let newer = std::mem::take(&mut self.floating_windows);
        // A Workspace this Client already showed in a way the older one never did keeps its own.
        for entry in newer.workspaces {
            if !windows
                .workspaces
                .iter()
                .any(|kept| kept.workspace_id == entry.workspace_id)
            {
                windows.workspaces.push(entry);
            }
        }
        self.floating_windows = windows;
        if self.floated.is_none() {
            self.floated = older.floated;
        }
        self.observe_floating_windows();
    }

    /// Follows the layout this window installed: its floating windows join and leave with the
    /// Session's floating Areas, and the Area of Tabs this window shows is the one it focuses.
    pub(super) fn observe_floating_windows(&mut self) {
        let snapshot = self.cache.canonical_snapshot();
        self.floating_windows
            .reconcile(snapshot, self.floated.as_ref());
        if let ClientContextLocation::Workspace {
            workspace_id,
            terminal_context_id,
        } = self.cache.location()
        {
            self.floating_windows
                .focus(snapshot, workspace_id, terminal_context_id);
        }
        if self
            .floated
            .as_ref()
            .is_some_and(|floated| self.floating_windows.holds(floated))
        {
            self.floated = None;
        }
    }

    /// The Area of Tabs the current Workspace's layout splits that this window focused last in its
    /// place, which it comes back to from a floating one.
    pub(crate) fn layout_focus(&self) -> Option<&WorkbenchTerminalContextId> {
        let ClientContextLocation::Workspace { workspace_id, .. } = self.cache.location() else {
            return None;
        };
        self.floating_windows.layout_focus(workspace_id)
    }

    /// The Area of Tabs the current Workspace's layout splits that this window maximized over the
    /// others.
    pub(crate) fn maximized_area(&self) -> Option<&WorkbenchTerminalContextId> {
        let ClientContextLocation::Workspace { workspace_id, .. } = self.cache.location() else {
            return None;
        };
        self.floating_windows
            .workspaces
            .iter()
            .find(|entry| &entry.workspace_id == workspace_id)?
            .maximized
            .as_ref()
    }

    /// `Ctrl+b Z`: maximizes the Area of Tabs this window focuses in its layout over the others,
    /// or restores the layout; false while the layout splits one Area or the focus is on a
    /// floating Area.
    pub(crate) fn toggle_area_maximize(&mut self) -> bool {
        let ClientContextLocation::Workspace {
            workspace_id,
            terminal_context_id,
        } = self.cache.location()
        else {
            return false;
        };
        let docked = self
            .cache
            .docked_tree()
            .map(|tree| tree.areas().len())
            .unwrap_or_default();
        if docked < 2 || self.cache.shows_floating_area() {
            return false;
        }
        let Some(entry) = self
            .floating_windows
            .workspaces
            .iter_mut()
            .find(|entry| &entry.workspace_id == workspace_id)
        else {
            return false;
        };
        entry.maximized = match entry.maximized.take() {
            Some(_) => None,
            None => Some(terminal_context_id.clone()),
        };
        true
    }

    /// Where the current Workspace's layout takes the focus back: the Area of Tabs this window
    /// focused last in its place there while the layout still splits it, else the first Area.
    pub(crate) fn layout_location(&self) -> ClientContextLocation {
        let docked = self.cache.docked_location().clone();
        let ClientContextLocation::Workspace { workspace_id, .. } = &docked else {
            return docked;
        };
        self.layout_focus()
            .filter(|area| {
                self.cache
                    .docked_tree()
                    .is_some_and(|tree| tree.areas().contains(area))
            })
            .map_or_else(
                || docked.clone(),
                |area| ClientContextLocation::Workspace {
                    workspace_id: workspace_id.clone(),
                    terminal_context_id: area.clone(),
                },
            )
    }

    /// The Area of Tabs this window focuses shows in its place in the layout: it is the one the
    /// window comes back to from now on.
    pub(crate) fn note_layout_focus(&mut self) {
        let ClientContextLocation::Workspace {
            workspace_id,
            terminal_context_id,
        } = self.cache.location()
        else {
            return;
        };
        if self.cache.shows_floating_area() {
            return;
        }
        if let Some(entry) = self
            .floating_windows
            .workspaces
            .iter_mut()
            .find(|entry| &entry.workspace_id == workspace_id)
        {
            entry.layout_focus = Some(terminal_context_id.clone());
        }
    }

    /// Where selecting the Workspace whose first Area of Tabs `docked` names lands: the Area this
    /// window focused there last, while it is still there and may show; else `docked`.
    pub(super) fn workspace_landing(&self, docked: ClientContextLocation) -> ClientContextLocation {
        let ClientContextLocation::Workspace { workspace_id, .. } = &docked else {
            return docked;
        };
        self.floating_windows
            .focused(workspace_id)
            .map(|terminal_context_id| ClientContextLocation::Workspace {
                workspace_id: workspace_id.clone(),
                terminal_context_id: terminal_context_id.clone(),
            })
            .filter(|landing| landing != &docked && self.selectable_location(landing))
            .unwrap_or(docked)
    }

    /// Shows the current Workspace's floating window `terminal_context_id` as `mode`; expanding it
    /// returns any other expanded window there to a box. False when no such window is known.
    pub(crate) fn set_floating_mode(
        &mut self,
        terminal_context_id: &WorkbenchTerminalContextId,
        mode: FloatingMode,
    ) -> bool {
        let ClientContextLocation::Workspace { workspace_id, .. } = self.cache.location() else {
            return false;
        };
        let Some(entry) = self
            .floating_windows
            .workspaces
            .iter_mut()
            .find(|entry| &entry.workspace_id == workspace_id)
        else {
            return false;
        };
        if entry.window_mut(terminal_context_id).is_none() {
            return false;
        }
        for window in &mut entry.windows {
            if &window.terminal_context_id == terminal_context_id {
                window.mode = mode;
            } else if mode == FloatingMode::Expanded && window.mode == FloatingMode::Expanded {
                window.mode = FloatingMode::Window;
            }
        }
        true
    }
}
