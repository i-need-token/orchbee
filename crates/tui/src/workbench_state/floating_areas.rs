//! The current Workspace's floating Areas as this window shows them: each a window over the layout,
//! expanded over all of it, or shrunk to picture-in-picture. How each shows, where its box stands,
//! their stacking order and which Area holds the focus are this window's alone, kept per Workspace
//! while this window runs, so a switch away and back finds them as they were. A floating Area
//! another window creates starts here as picture-in-picture and a restart starts over; a Panel or
//! content this window floats shows here once the layout it reads holds it.

use super::WorkbenchClientState;
use super::panel::PendingPanelCommit;
use crate::read_only_view::target::ReadOnlyTarget;
use crate::workbench_projection::{ClientContextLocation, ShownContent};
use orchbee_workbench_protocol::{
    Snapshot, WorkbenchPanelId, WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId,
    WorkbenchWorkspaceId, WorkspaceLayout,
};

/// An Area of Tabs of the current Workspace as this window would show it: a floating Area it shows
/// as picture-in-picture, or the first Area beneath the floating Area it shows.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct AreaSummary {
    pub(crate) terminal_context_id: WorkbenchTerminalContextId,
    /// The Tab showing it shows: the one this window showed last there, else the first.
    pub(crate) tab_id: WorkbenchTabId,
    /// That Tab's name, as the strip names it.
    pub(crate) name: String,
    /// The contents of all its Tabs and Panels.
    pub(crate) contents: usize,
    /// The path of the file that Tab's Panel shows, when it shows one.
    pub(crate) file: Option<String>,
    /// The terminal that Tab's Panel shows, when it shows a running one.
    pub(crate) terminal: Option<ReadOnlyTarget>,
}

/// The floating Area a Panel or content this window floated stands in, from the commit's revision.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Floated {
    terminal_context_id: WorkbenchTerminalContextId,
    revision: WorkbenchRevision,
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
    /// The Area of Tabs this window focused there last: its first Area, or a floating one.
    focused: WorkbenchTerminalContextId,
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
#[derive(Debug, Default)]
pub(super) struct FloatingWindows {
    workspaces: Vec<WorkspaceWindows>,
}

impl FloatingWindows {
    /// Follows the Session's layouts: a floating Area that left its Workspace leaves here too, and
    /// one this window has not seen joins on top as picture-in-picture, or as a window when it is
    /// the one this window floated.
    fn reconcile(&mut self, snapshot: &Snapshot, floated: Option<&WorkbenchTerminalContextId>) {
        self.workspaces.retain_mut(|entry| {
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
            for terminal_context_id in floating.iter().copied() {
                if entry.window_mut(terminal_context_id).is_none() {
                    entry.join(
                        terminal_context_id,
                        if floated == Some(terminal_context_id) {
                            FloatingMode::Window
                        } else {
                            FloatingMode::Picture
                        },
                    );
                }
            }
            if !floating.contains(&&entry.focused) {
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
        let index = self
            .workspaces
            .iter()
            .position(|entry| &entry.workspace_id == workspace_id)
            .unwrap_or_else(|| {
                let mut entry = WorkspaceWindows {
                    workspace_id: workspace_id.clone(),
                    focused: workspace.terminal_context_id.clone(),
                    windows: Vec::new(),
                    next_slot: 0,
                };
                for terminal_context_id in workspace
                    .layout
                    .iter()
                    .flat_map(WorkspaceLayout::floating_terminal_contexts)
                {
                    entry.join(terminal_context_id, FloatingMode::Picture);
                }
                self.workspaces.push(entry);
                self.workspaces.len() - 1
            });
        let entry = &mut self.workspaces[index];
        if &entry.focused == terminal_context_id {
            return;
        }
        terminal_context_id.clone_into(&mut entry.focused);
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
}

impl WorkbenchClientState {
    /// The current Workspace's floating Areas this window shows as picture-in-picture, oldest
    /// first: each it does not show, unless it shows as a box.
    pub(crate) fn pictures_in_picture(&self) -> Vec<AreaSummary> {
        let boxes = self.floating_boxes();
        self.cache
            .area_locations()
            .into_iter()
            .skip(1)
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

    /// Where `Ctrl+b F` goes from the Area of Tabs this window shows: the current Workspace's next
    /// one, from its first Area through each floating Area and back, passing what it may not show.
    /// Reaching a picture-in-picture shows it, which restores it, so one is a key away even while
    /// the first Area holds no Tab.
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

    /// The current Workspace's first Area of Tabs while this window shows one of its floating
    /// Areas; `None` otherwise, and while that Area has no Tab.
    pub(crate) fn docked_area(&self) -> Option<AreaSummary> {
        self.cache
            .shows_floating_area()
            .then(|| self.area_summary(self.cache.docked_location()))
            .flatten()
    }

    fn area_summary(&self, location: &ClientContextLocation) -> Option<AreaSummary> {
        let terminal_context_id = location.terminal_context_id()?;
        let tabs = self.cache.area_tabs(terminal_context_id)?;
        let index = self
            .navigation_memory
            .tab(location)
            .and_then(|remembered| tabs.iter().position(|tab| tab.tab_id() == remembered))
            .unwrap_or(0);
        let tab = tabs.get(index)?;
        let shown = tab
            .panel(self.navigation_memory.panel_index(location, tab))
            .and_then(|panel| self.navigation_memory.shown(location, panel));
        let file = match shown {
            Some(ShownContent::File(file)) => Some(
                file.path()
                    .map_or_else(|| file.label(), |path| path.as_str())
                    .to_owned(),
            ),
            Some(ShownContent::Terminal { .. }) | None => None,
        };
        let terminal = match shown {
            Some(ShownContent::Terminal { member, .. }) => {
                member.binding().map(|binding| ReadOnlyTarget {
                    session: self.cache.session_id().clone(),
                    worker: binding.worker_id().clone(),
                    terminal: binding.terminal_id().clone(),
                })
            }
            Some(ShownContent::File(_)) | None => None,
        };
        Some(AreaSummary {
            terminal_context_id: terminal_context_id.clone(),
            tab_id: tab.tab_id().clone(),
            name: tab.display_label(index).into_owned(),
            contents: tabs
                .iter()
                .flat_map(|tab| (0..tab.panel_count()).filter_map(|panel| tab.panel(panel)))
                .map(|panel| panel.contents().len())
                .sum(),
            file,
            terminal,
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

    /// Notes the floating Area a committed float of this window's left its Panel or content in,
    /// which shows as a window even when the layout this window holds already has it.
    pub(super) fn note_floated(&mut self, pending: &PendingPanelCommit) {
        if let Some((terminal_context_id, revision)) = pending.floated_area() {
            if let ClientContextLocation::Workspace { workspace_id, .. } = self.cache.location()
                && let Some(window) = self
                    .floating_windows
                    .window_mut(workspace_id, terminal_context_id)
                && window.mode == FloatingMode::Picture
            {
                window.mode = FloatingMode::Window;
            }
            self.floated = Some(Floated {
                terminal_context_id: terminal_context_id.clone(),
                revision,
            });
        }
    }

    /// Follows the layout this window installed: its floating windows join and leave with the
    /// Session's floating Areas, and the Area of Tabs this window shows is the one it focuses.
    pub(super) fn observe_floating_windows(&mut self) {
        let floated = self
            .floated
            .as_ref()
            .map(|floated| &floated.terminal_context_id);
        let snapshot = self.cache.canonical_snapshot();
        self.floating_windows.reconcile(snapshot, floated);
        if let ClientContextLocation::Workspace {
            workspace_id,
            terminal_context_id,
        } = self.cache.location()
        {
            self.floating_windows
                .focus(snapshot, workspace_id, terminal_context_id);
        }
    }

    /// Where selecting the Workspace whose first Area of Tabs `docked` names lands: the Area this
    /// window focused there last, while it still floats there and may show; else `docked`.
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

    /// The person acted since: what this window floated stays where it is.
    pub(crate) fn forget_floated(&mut self) {
        self.floated = None;
    }

    /// Where this window shows the floating Area it floated a Panel or content into, once the
    /// layout it holds has the float and it may switch; `None` until then, and for good once that
    /// Area is gone.
    pub(crate) fn take_floated_area(&mut self) -> Option<ClientContextLocation> {
        let floated = self.floated.as_ref()?;
        if self.cache.revision() < floated.revision || !self.context_selection_available() {
            return None;
        }
        let floated = self.floated.take()?;
        self.cache
            .location_of(&floated.terminal_context_id)
            .filter(|location| self.selectable_location(location))
    }
}
