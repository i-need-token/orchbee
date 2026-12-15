//! The current Workspace's floating Areas as this window shows them: at most one expanded in place
//! of the layout, every other as picture-in-picture. Which one shows is this window's alone, so a
//! floating Area another window creates starts here as picture-in-picture and a restart shows the
//! layout; a Panel or content this window floats shows here once the layout it reads holds it.

use super::WorkbenchClientState;
use super::panel::PendingPanelCommit;
use crate::workbench_projection::{ClientContextLocation, ShownContent};
use orchbee_workbench_protocol::{
    WorkbenchPanelId, WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId,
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
}

/// The floating Area a Panel or content this window floated stands in, from the commit's revision.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Floated {
    terminal_context_id: WorkbenchTerminalContextId,
    revision: WorkbenchRevision,
}

impl WorkbenchClientState {
    /// The current Workspace's floating Areas this window does not show, oldest first.
    pub(crate) fn pictures_in_picture(&self) -> Vec<AreaSummary> {
        self.cache
            .area_locations()
            .into_iter()
            .skip(1)
            .filter(|location| location != self.cache.location())
            .filter_map(|location| self.area_summary(&location))
            .collect()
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
        let file = tab
            .panel(self.navigation_memory.panel_index(location, tab))
            .and_then(
                |panel| match self.navigation_memory.shown(location, panel)? {
                    ShownContent::File(file) => Some(
                        file.path()
                            .map_or_else(|| file.label(), |path| path.as_str())
                            .to_owned(),
                    ),
                    ShownContent::Terminal { .. } => None,
                },
            );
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

    /// Notes the floating Area a committed float of this window's left its Panel or content in.
    pub(super) fn note_floated(&mut self, pending: &PendingPanelCommit) {
        if let Some((terminal_context_id, revision)) = pending.floated_area() {
            self.floated = Some(Floated {
                terminal_context_id: terminal_context_id.clone(),
                revision,
            });
        }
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
