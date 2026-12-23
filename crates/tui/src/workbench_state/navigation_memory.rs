//! Retains bounded identity-based context, Tab, Panel, and presentation preferences and prunes
//! them against admitted membership. It chooses Client-local remembered selections without
//! changing canonical display order or creating a missing target.

use super::{
    ClientContextTabs, ClientPhase, ClientTab, ContentChoice, SelectedTab, WorkbenchClientState,
};
use crate::workbench_projection::{
    ClientContent, ClientContextLocation, ClientPanel, ShownContent,
};
use orchbee_workbench_protocol::{TerminalPresentationId, WorkbenchPanelId, WorkbenchTabId};
use std::collections::BTreeMap;

/// Volatile choices owned by one Client, which the Client that replaces it for the same window
/// takes on. Membership, bindings and Create permission remain with the canonical projection and
/// provenance owners.
#[derive(Clone, Debug, Default)]
pub(crate) struct NavigationMemory {
    contexts: Vec<ContextMemory>,
}

#[derive(Clone, Debug)]
struct ContextMemory {
    location: ClientContextLocation,
    last_tab: Option<WorkbenchTabId>,
    panels: BTreeMap<WorkbenchTabId, RememberedPanel>,
    presentations: BTreeMap<WorkbenchPanelId, TerminalPresentationId>,
    /// The content each Panel shows, where this Client chose one.
    contents: BTreeMap<WorkbenchPanelId, RememberedContent>,
}

impl ContextMemory {
    fn new(location: ClientContextLocation) -> Self {
        Self {
            location,
            last_tab: None,
            panels: BTreeMap::new(),
            presentations: BTreeMap::new(),
            contents: BTreeMap::new(),
        }
    }

    /// `panel` shows `id`, so it shows the terminal holding it.
    fn show_member(&mut self, panel: &ClientPanel, id: TerminalPresentationId) {
        if let Some(identity) = panel
            .terminal_holding(&id)
            .map(|terminal| terminal.presentation_id().as_str())
            && let Some(place) = panel.content_position(identity)
        {
            self.contents.insert(
                panel.panel_id().clone(),
                RememberedContent {
                    identity: identity.to_owned(),
                    place,
                },
            );
        }
        self.presentations.insert(panel.panel_id().clone(), id);
    }

    /// Shows the content `identity` names in `panel`, keeping the member each terminal showed.
    fn show_content(&mut self, panel: &ClientPanel, identity: &str) {
        if let Some(place) = panel.content_position(identity) {
            self.contents.insert(
                panel.panel_id().clone(),
                RememberedContent {
                    identity: identity.to_owned(),
                    place,
                },
            );
        }
    }

    /// Takes on what `older`, the memory of the Client this one replaces, holds for this location
    /// and this one does not. What this one remembers for `stand_in`, the Panel its start showed in
    /// place of a focus a start cannot name, only stood in, so that Panel shows what `older` says.
    fn inherit(&mut self, older: Self, stand_in: Option<&WorkbenchPanelId>) {
        if self.last_tab.is_none() {
            self.last_tab = older.last_tab;
        }
        for (tab, panel) in older.panels {
            self.panels.entry(tab).or_insert(panel);
        }
        if let Some(panel) = stand_in {
            self.presentations.remove(panel);
            self.contents.remove(panel);
        }
        for (panel, presentation) in older.presentations {
            self.presentations.entry(panel).or_insert(presentation);
        }
        for (panel, content) in older.contents {
            self.contents.entry(panel).or_insert(content);
        }
    }
}

/// The content a Panel shows in this Client: a terminal, named by its main Presentation, or a
/// file, named by its own identity.
#[derive(Clone, Debug)]
struct RememberedContent {
    identity: String,
    /// Its place among the Panel's contents when last seen; once it leaves the Panel, the content
    /// at that place, or the last one, stands in, as for a selected Panel that closes.
    place: usize,
}

impl RememberedContent {
    /// The content it names in `panel`, else the content at its place.
    fn index_in(&self, panel: &ClientPanel) -> usize {
        panel
            .content_position(&self.identity)
            .unwrap_or_else(|| self.place.min(panel.contents().len().saturating_sub(1)))
    }
}

/// The Panel a later switch to its Tab lands on.
#[derive(Clone, Debug)]
struct RememberedPanel {
    id: WorkbenchPanelId,
    /// Its place among the Tab's Panels when last seen; once it closes, the Panel at that place
    /// stands in, as for a selected Panel that closes. Unknown until the Tab is seen with it.
    place: Option<usize>,
}

impl RememberedPanel {
    const fn new(id: WorkbenchPanelId, place: Option<usize>) -> Self {
        Self { id, place }
    }

    /// Where it stands in `tab`: its own index, else the index of the Panel at its place.
    fn index_in(&self, tab: &ClientTab) -> Option<usize> {
        tab.panel_index(&self.id).or_else(|| {
            self.place
                .map(|place| super::leaf_at_place(tab, place))
                .filter(|index| tab.panel(*index).is_some())
        })
    }

    /// Follows the Tab as it now stands; false when neither the Panel nor its place remains.
    fn follow(&mut self, tab: &ClientTab) -> bool {
        let Some(index) = self.index_in(tab) else {
            return false;
        };
        let Some(panel) = tab.panel(index) else {
            return false;
        };
        self.id = panel.panel_id().clone();
        self.place = Some(index);
        true
    }
}

impl NavigationMemory {
    pub(super) fn remember(&mut self, cache: &ClientContextTabs, selected: &SelectedTab) {
        let Some(tab) = cache.tabs().get(selected.index()) else {
            return;
        };
        if tab.tab_id() != selected.key().anchor().tab_id()
            || tab
                .panel(selected.panel_index())
                .is_none_or(|panel| panel.panel_id() != selected.key().panel())
        {
            return;
        }
        let index = self
            .contexts
            .iter()
            .position(|entry| &entry.location == cache.location())
            .unwrap_or_else(|| {
                self.contexts
                    .push(ContextMemory::new(cache.location().clone()));
                self.contexts.len() - 1
            });
        let entry = self.contexts.remove(index);
        self.contexts.push(entry);
        let entry = self.contexts.last_mut().expect("remembered context");
        entry.last_tab = Some(tab.tab_id().clone());
        entry.panels.insert(
            tab.tab_id().clone(),
            RememberedPanel::new(selected.key().panel().clone(), Some(selected.panel_index())),
        );
    }

    /// Names `panel` as the Panel a later switch to `tab` lands on, and `tab` as the Tab a later
    /// landing in `location` selects, for a step back to a Panel focused before.
    fn prefer(
        &mut self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
    ) {
        let index = self
            .contexts
            .iter()
            .position(|entry| &entry.location == location)
            .unwrap_or_else(|| {
                // A preference is no visit, so it does not make the location recent.
                self.contexts
                    .insert(0, ContextMemory::new(location.clone()));
                0
            });
        let entry = &mut self.contexts[index];
        entry.last_tab = Some(tab.clone());
        entry
            .panels
            .insert(tab.clone(), RememberedPanel::new(panel.clone(), None));
    }

    /// Like [`Self::prefer`], keeping the Panel remembered for `tab`.
    fn prefer_tab(&mut self, location: &ClientContextLocation, tab: &WorkbenchTabId) {
        match self
            .contexts
            .iter_mut()
            .find(|entry| &entry.location == location)
        {
            Some(entry) => entry.last_tab = Some(tab.clone()),
            None => {
                let mut entry = ContextMemory::new(location.clone());
                entry.last_tab = Some(tab.clone());
                // A preference is no visit, so it does not make the location recent.
                self.contexts.insert(0, entry);
            }
        }
    }

    /// Takes on `older`, the memory of the Client this one replaces for the same window: a location
    /// it holds nothing for yet as less recent than its own, and in one it holds, what it lacks
    /// there. `stand_in` names the Panel this Client's start showed at its location in place of
    /// the focus `older` returns to.
    fn inherit_older(
        &mut self,
        older: Self,
        stand_in: Option<(&ClientContextLocation, &WorkbenchPanelId)>,
    ) {
        let mut contexts = Vec::new();
        for entry in older.contexts {
            match self
                .contexts
                .iter_mut()
                .find(|kept| kept.location == entry.location)
            {
                Some(kept) => {
                    let stand_in = stand_in
                        .filter(|(location, _)| **location == entry.location)
                        .map(|(_, panel)| panel);
                    kept.inherit(entry, stand_in);
                }
                None => contexts.push(entry),
            }
        }
        contexts.append(&mut self.contexts);
        self.contexts = contexts;
    }

    pub(super) fn recent_locations(&self) -> impl Iterator<Item = &ClientContextLocation> {
        self.contexts.iter().rev().map(|entry| &entry.location)
    }

    pub(super) fn remember_presentation(
        &mut self,
        cache: &ClientContextTabs,
        selected: &SelectedTab,
        id: TerminalPresentationId,
    ) {
        self.remember(cache, selected);
        let Some(panel) = cache
            .tabs()
            .get(selected.index())
            .and_then(|tab| tab.panel(selected.panel_index()))
        else {
            return;
        };
        if let Some(entry) = self
            .contexts
            .iter_mut()
            .find(|entry| &entry.location == cache.location())
        {
            entry.show_member(panel, id);
        }
    }

    /// Remembers that the selected Panel shows the content `identity` names, as a Switch to one of
    /// its files lands.
    pub(super) fn remember_content(
        &mut self,
        cache: &ClientContextTabs,
        selected: &SelectedTab,
        identity: &str,
    ) {
        self.remember(cache, selected);
        let Some(panel) = cache
            .tabs()
            .get(selected.index())
            .and_then(|tab| tab.panel(selected.panel_index()))
        else {
            return;
        };
        if let Some(entry) = self
            .contexts
            .iter_mut()
            .find(|entry| &entry.location == cache.location())
        {
            entry.show_content(panel, identity);
        }
    }

    /// What `panel` shows in `location`: the content this Client chose there, or the one at its
    /// place once it left, else the terminal holding the member it showed, else the first content.
    /// A terminal shows the member it showed, else its main terminal.
    pub(super) fn shown<'a>(
        &self,
        location: &ClientContextLocation,
        panel: &'a ClientPanel,
    ) -> Option<ShownContent<'a>> {
        let entry = self
            .contexts
            .iter()
            .find(|entry| &entry.location == location);
        let member = entry
            .and_then(|entry| entry.presentations.get(panel.panel_id()))
            .and_then(|id| panel.presentation(panel.presentation_index(id)?));
        let content = match entry.and_then(|entry| entry.contents.get(panel.panel_id())) {
            Some(remembered) => panel.contents().get(remembered.index_in(panel)),
            None => member
                .and_then(|member| panel.terminal_holding(member.presentation_id()))
                .and_then(|terminal| {
                    panel
                        .contents()
                        .get(panel.content_position(terminal.presentation_id().as_str())?)
                })
                .or_else(|| panel.contents().first()),
        }?;
        Some(match content {
            ClientContent::File(file) => ShownContent::File(file),
            ClientContent::Web(page) => ShownContent::Web(page),
            ClientContent::Processes(processes) => ShownContent::Processes(processes),
            ClientContent::Terminal(terminal) => ShownContent::Terminal {
                terminal,
                member: member
                    .filter(|member| {
                        terminal.presentations().any(|candidate| {
                            candidate.presentation_id() == member.presentation_id()
                        })
                    })
                    .unwrap_or_else(|| terminal.primary()),
            },
        })
    }

    /// What this memory last showed in the Area `tabs` holds: the Tab, by its index there, the
    /// Panel it focused in that Tab, by its index, and the content that Panel showed.
    fn focus(&self, tabs: &ClientContextTabs) -> Option<(usize, usize, ContentChoice)> {
        let entry = self
            .contexts
            .iter()
            .find(|entry| &entry.location == tabs.location())?;
        let tab_index = tabs.tab_index(entry.last_tab.as_ref()?)?;
        let tab = tabs.tabs().get(tab_index)?;
        let panel_index = entry.panels.get(tab.tab_id())?.index_in(tab)?;
        let shown = self.shown(tabs.location(), tab.panel(panel_index)?)?;
        Some((tab_index, panel_index, ContentChoice::shown(shown)))
    }

    /// Remembers that `panel` at `location` shows `shown`.
    fn remember_shown(
        &mut self,
        location: &ClientContextLocation,
        panel: &ClientPanel,
        shown: ShownContent<'_>,
    ) {
        let Some(entry) = self
            .contexts
            .iter_mut()
            .find(|entry| &entry.location == location)
        else {
            return;
        };
        match shown {
            ShownContent::Terminal { member, .. } => {
                entry.show_member(panel, member.presentation_id().clone());
            }
            ShownContent::File(_) | ShownContent::Web(_) | ShownContent::Processes(_) => {
                entry.show_content(panel, shown.identity());
            }
        }
    }

    pub(super) fn tab(&self, location: &ClientContextLocation) -> Option<&WorkbenchTabId> {
        self.contexts
            .iter()
            .find(|entry| &entry.location == location)?
            .last_tab
            .as_ref()
    }

    /// The Panel remembered for a Tab, in whichever context holds it.
    pub(super) fn panel(&self, tab: &WorkbenchTabId) -> Option<&WorkbenchPanelId> {
        self.contexts
            .iter()
            .find_map(|entry| entry.panels.get(tab))
            .map(|remembered| &remembered.id)
    }

    pub(super) fn overlay_focus(
        &self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
    ) -> Option<&WorkbenchPanelId> {
        self.contexts
            .iter()
            .find(|entry| &entry.location == location)?
            .panels
            .get(tab)
            .map(|remembered| &remembered.id)
    }

    pub(super) fn restore_overlay_focus(
        &mut self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        from: &WorkbenchPanelId,
        to: &orchbee_workbench_protocol::ClientOverlayMember,
    ) {
        if let Some(entry) = self
            .contexts
            .iter_mut()
            .find(|entry| &entry.location == location)
            && entry
                .panels
                .get(tab)
                .is_some_and(|remembered| &remembered.id == from || remembered.id == to.panel_id)
        {
            entry
                .panels
                .insert(tab.clone(), RememberedPanel::new(to.panel_id.clone(), None));
            // The terminal holding the restored member is what the Panel shows.
            entry.contents.remove(&to.panel_id);
            entry
                .presentations
                .insert(to.panel_id.clone(), to.presentation_id.clone());
        }
    }

    pub(super) fn panel_index(&self, location: &ClientContextLocation, tab: &ClientTab) -> usize {
        self.contexts
            .iter()
            .find(|entry| &entry.location == location)
            .and_then(|entry| entry.panels.get(tab.tab_id()))
            .and_then(|remembered| remembered.index_in(tab))
            .unwrap_or(0)
    }

    pub(super) fn prune(
        &mut self,
        cache: &ClientContextTabs,
        retained: &[super::context_selection::RetainedContext],
    ) {
        self.contexts.retain_mut(|entry| {
            if !cache.holds_location(&entry.location) {
                return false;
            }
            // Current membership is complete, including absence. Never revive
            // a removed member from an older retained copy of this location.
            let current;
            let tabs: &[ClientTab] = if &entry.location == cache.location() {
                cache.tabs()
            } else if let Some(context) = retained
                .iter()
                .find(|context| context.location() == &entry.location)
            {
                context.tabs()
            } else {
                // History with no retained copy here, as the Client this one replaced hands it
                // over, follows the Session's current membership.
                let Some(tabs) = entry
                    .location
                    .terminal_context_id()
                    .and_then(|area| cache.context_tabs(area))
                else {
                    return false;
                };
                current = tabs;
                &current
            };
            if entry
                .last_tab
                .as_ref()
                .is_some_and(|id| !tabs.iter().any(|tab| tab.tab_id() == id))
            {
                entry.last_tab = None;
            }
            entry.panels.retain(|tab_id, remembered| {
                tabs.iter()
                    .find(|tab| tab.tab_id() == tab_id)
                    .is_some_and(|tab| remembered.follow(tab))
            });
            entry.presentations.retain(|panel, presentation| {
                tabs.iter().any(|tab| {
                    tab.panel_index(panel)
                        .and_then(|index| tab.panel(index))
                        .is_some_and(|panel| panel.presentation_index(presentation).is_some())
                })
            });
            // A shown content that left its Panel gives way to the one at its place, which the
            // Panel shows from then on.
            entry.contents.retain(|panel, remembered| {
                let Some(panel) = tabs.iter().find_map(|tab| tab.panel_by_id(panel)) else {
                    return false;
                };
                let index = remembered.index_in(panel);
                let Some(content) = panel.contents().get(index) else {
                    return false;
                };
                content.identity().clone_into(&mut remembered.identity);
                remembered.place = index;
                true
            });
            entry.last_tab.is_some() || !entry.panels.is_empty()
        });
    }
}

impl WorkbenchClientState {
    /// The same stable-identity preference used by normal context reentry, without a visit.
    pub(crate) fn query_active_tab_id(
        &self,
        candidate: &ClientContextTabs,
    ) -> Result<Option<WorkbenchTabId>, ()> {
        if candidate.location() == self.cache.location() {
            let selected = self.active().map(|active| active.key().anchor().tab_id());
            if selected.is_some_and(|id| candidate.tab_index(id).is_none())
                || (selected.is_none() && !candidate.tabs().is_empty())
            {
                return Err(());
            }
            return Ok(selected.cloned());
        }
        Ok(self
            .navigation_memory
            .tab(candidate.location())
            .filter(|id| candidate.tab_index(id).is_some())
            .cloned()
            .or_else(|| candidate.tabs().first().map(|tab| tab.tab_id().clone())))
    }

    /// Resolve a queried inactive Tab without recording a visit or changing selection.
    pub(crate) fn layout_focus_panel_id(
        &self,
        location: &ClientContextLocation,
        tab: &ClientTab,
    ) -> Option<WorkbenchPanelId> {
        tab.panel(self.navigation_memory.panel_index(location, tab))
            .map(|panel| panel.panel_id().clone())
    }

    /// Called after navigation or creation admission, before a pending phase
    /// is published. An unsuccessful later result remembers only the departure.
    pub(super) fn remember_current_navigation(&mut self) {
        let selected = match &self.phase {
            ClientPhase::Ready(ready) => ready.selected(),
            ClientPhase::SelectedWithoutAttachment(selected)
            | ClientPhase::RetryableAttachUnavailable(selected) => selected,
            _ => return,
        };
        self.navigation_memory.remember(&self.cache, selected);
        if let Some(entry) = self
            .navigation_memory
            .contexts
            .iter_mut()
            .find(|entry| &entry.location == self.cache.location())
        {
            let tab = &self.cache.tabs()[selected.index()];
            for record in &self.panes {
                if record.key().anchor() != selected.key().anchor() || record.departing {
                    continue;
                }
                if let Some(panel) = tab
                    .panel_index(record.key().panel())
                    .and_then(|index| tab.panel(index))
                    && let Some(member) = panel.bound_presentation(record.binding())
                {
                    entry.show_member(panel, member.presentation_id().clone());
                }
            }
        }
    }

    /// Last Panel's target: the next switch to `tab`, or landing in `location`, selects `panel`.
    /// Pruning still drops it once the Panel is gone.
    pub(crate) fn prefer_panel(
        &mut self,
        location: &ClientContextLocation,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
    ) {
        self.navigation_memory.prefer(location, tab, panel);
    }

    /// The Tab `tab` is the one this window shows at `location` from now on, with the Panel it
    /// focused there last.
    pub(crate) fn prefer_tab(&mut self, location: &ClientContextLocation, tab: &WorkbenchTabId) {
        self.navigation_memory.prefer_tab(location, tab);
    }

    pub(super) fn prune_navigation_memory(&mut self) {
        self.navigation_memory
            .prune(&self.cache, &self.retained_contexts);
    }

    /// This Client's selection memory, which the Client that replaces it for this window takes on,
    /// with the Tab, Panel and content it shows now as the last it showed in its Area of Tabs.
    pub(crate) fn navigation_memory(&self) -> NavigationMemory {
        let mut memory = self.navigation_memory.clone();
        if let Some(selected) = self.active() {
            memory.remember(&self.cache, selected);
            if let Some(panel) = self
                .cache
                .tabs()
                .get(selected.index())
                .and_then(|tab| tab.panel(selected.panel_index()))
                && let Some(shown) = self.shown_content(panel)
            {
                memory.remember_shown(self.cache.location(), panel, shown);
            }
        }
        memory
    }

    /// Takes on the selection memory of the Client this one replaces for the same window, as the
    /// Session holds its locations now. A start names a terminal alone, so where that Client
    /// showed another Tab, Panel or content in this Client's Area of Tabs, the Tab's index, the
    /// Panel and that content return, for the window to show again; the Panel this Client's start
    /// showed in their place then shows what that Client showed there.
    pub(crate) fn inherit_navigation_memory(
        &mut self,
        older: NavigationMemory,
    ) -> Option<(usize, WorkbenchPanelId, ContentChoice)> {
        let focus = self.active().and_then(|active| {
            let (tab_index, panel_index, choice) = older.focus(&self.cache)?;
            let panel = self.cache.tabs().get(tab_index)?.panel(panel_index)?;
            let shown = (tab_index == active.index() && panel_index == active.panel_index())
                .then(|| self.shown_content(panel))
                .flatten();
            if shown.is_some_and(|shown| choice.is(shown)) {
                return None;
            }
            Some((tab_index, panel.panel_id().clone(), choice))
        });
        let stand_in = focus
            .as_ref()
            .and(self.active())
            .map(|active| active.key().panel().clone());
        let location = self.cache.location().clone();
        self.navigation_memory
            .inherit_older(older, stand_in.as_ref().map(|panel| (&location, panel)));
        self.prune_navigation_memory();
        focus
    }
}
