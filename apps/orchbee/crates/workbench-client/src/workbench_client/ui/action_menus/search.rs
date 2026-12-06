//! Search: the global menu opened on a filter, listing the Agents, the Workspaces and the settings
//! beside the Actions. This module gathers what Search lists from each owner, words the sidebar's
//! places, and goes where a chosen row names; the menu episode keeps every other rule of the open
//! box.

use super::WorkbenchClientUi;
use crate::action_menu::{MenuAction, MenuTarget, SearchEntry, SearchRow};
use crate::client_actions::SearchGlyph;
use crate::localization::{Locale, SearchFilter};
use crate::machine_picker::{SearchPlaces, SidebarTarget};
use crate::workbench_projection::ClientContextLocation;
use orchbee_workbench_protocol::MetadataState;

/// The sidebar's places as composition last handed them over, the Workspace last noted as shown,
/// and the place a chosen row goes to until input takes it.
#[derive(Default)]
pub(in crate::workbench_client::ui) struct SearchSources {
    places: SearchPlaces,
    shown: Option<ClientContextLocation>,
    chosen: Option<SidebarTarget>,
}

impl WorkbenchClientUi {
    /// Opens Search on `filter`, where this Client offers it. While Search is open, its key shows
    /// `filter` and keeps the text, or closes Search if it already shows `filter`.
    pub(in crate::workbench_client) fn open_search(
        &mut self,
        filter: SearchFilter,
        pointer_released: bool,
    ) -> bool {
        if let Some(shown) = self.menus.menu.search_filter() {
            if shown == filter {
                self.cancel_action_menu();
            } else {
                self.menus.menu.set_search_filter(filter);
            }
            return true;
        }
        self.capabilities.offers_search()
            && self.open_action_menu_hidden(
                MenuTarget::Global,
                None,
                pointer_released,
                false,
                Some(filter),
            )
    }

    /// Whether Search is open.
    pub(in crate::workbench_client) fn search_open(&self) -> bool {
        self.menus.menu.search_filter().is_some()
    }

    /// Takes the sidebar's places, which composition reads on every tick. A Workspace the person
    /// went to by any way is the most recent one, which Search lists first after the current one
    /// once the person leaves it.
    pub(in crate::workbench_client) fn observe_search_places(&mut self, places: SearchPlaces) {
        let shown = places
            .workspaces
            .iter()
            .find(|workspace| workspace.current)
            .map(|workspace| workspace.target.location.clone());
        if let Some(shown) = shown
            && self.search.shown.as_ref() != Some(&shown)
        {
            self.menus
                .menu
                .note_recent(MenuAction::Search(SearchRow::Workspace(shown.clone())));
            self.search.shown = Some(shown);
        }
        self.search.places = places;
    }

    /// The sidebar row of the Agent or the Workspace a chosen Search row goes to, once.
    pub(in crate::workbench_client) fn take_search_place(&mut self) -> Option<SidebarTarget> {
        self.search.chosen.take()
    }

    /// What Search lists besides the Actions, in the interface language.
    pub(super) fn search_entries(&self) -> Vec<SearchEntry> {
        let locale = self.authored_locale();
        let mut entries = place_entries(&self.search.places, locale);
        entries.extend(self.settings.editor.search_settings(locale));
        entries
    }

    /// Follows what Search lists while it is open; returns whether the box changed.
    pub(super) fn refresh_search_entries(&mut self) -> bool {
        if self.menus.menu.search_filter().is_none() {
            return false;
        }
        let before = self.menus.menu.view().map(|menu| menu.token);
        let entries = self.search_entries();
        self.menus.menu.set_search_entries(entries);
        self.menus.menu.view().map(|menu| menu.token) != before
    }

    /// Goes where a chosen Search row names; `matched` is the text Search matched.
    pub(super) fn go_to_search_row(&mut self, row: SearchRow, matched: &str) {
        match row {
            // An Agent and a Workspace are reached as a press on their sidebar row reaches them,
            // which input starts once it takes the place.
            SearchRow::Agent(member) => {
                self.search.chosen = self
                    .search
                    .places
                    .agents
                    .iter()
                    .find(|agent| agent.target.member == member)
                    .map(crate::machine_picker::AgentPlace::sidebar_target);
            }
            SearchRow::Workspace(location) => {
                self.search.chosen = self
                    .search
                    .places
                    .workspaces
                    .iter()
                    .find(|workspace| workspace.target.location == location)
                    .map(crate::machine_picker::WorkspacePlace::sidebar_target);
            }
            // Search goes to the setting and changes nothing.
            SearchRow::Setting(place) => {
                let _disposition = self.request_setting(place);
            }
            SearchRow::FindInTerminal => {
                let _disposition = self.find_text_in_terminal(matched.trim());
            }
            // A row that shows another filter never closes the box.
            SearchRow::ShowAll(_) | SearchRow::SearchEverything => {}
        }
    }
}

/// The sidebar's places as Search lists them in `locale`: each Agent named by its title, else its
/// provider, with where it runs and its state; then each Workspace with its location line and
/// whether it is the current one. A place on a machine that is not connected says so instead.
fn place_entries(places: &SearchPlaces, locale: Locale) -> Vec<SearchEntry> {
    let workspace_name = |name: &str| {
        if name.trim().is_empty() {
            locale.unnamed_workspace().to_owned()
        } else {
            name.to_owned()
        }
    };
    let on_machine = |text: String, machine: Option<&str>| match machine {
        Some(machine) if text.is_empty() => format!("@{machine}"),
        Some(machine) => format!("{text} @{machine}"),
        None => text,
    };
    let agents = places.agents.iter().enumerate().map(|(order, agent)| {
        let place = on_machine(workspace_name(&agent.workspace), agent.runs_on.as_deref());
        let (name, detail, aliases) = match &agent.title {
            Some(title) => (
                title.clone(),
                format!("{} · {place}", agent.provider),
                vec![agent.provider.clone()],
            ),
            None => (agent.provider.clone(), place, Vec::new()),
        };
        // Stopped on a prompt first, then failed and done while unseen; an Agent on a machine
        // that is not connected waits for nobody.
        let waiting = match agent.state {
            _ if !agent.connected => None,
            MetadataState::Blocked => Some(0),
            MetadataState::Error if agent.unseen => Some(1),
            MetadataState::Done if agent.unseen => Some(2),
            _ => None,
        };
        let end = if agent.connected {
            agent
                .state_label
                .clone()
                .unwrap_or_else(|| locale.machine_picker_text(agent.state_key).to_owned())
        } else {
            locale.search_not_connected().to_owned()
        };
        SearchEntry {
            row: SearchRow::Agent(agent.target.member.clone()),
            name,
            alternate: None,
            aliases,
            detail,
            end: Some(end),
            group: None,
            waiting,
            current: agent.current,
            order,
            disconnected: !agent.connected,
            glyph: Some(SearchGlyph::Agent(if agent.connected {
                agent.state
            } else {
                MetadataState::Unknown
            })),
        }
    });
    let workspaces = places
        .workspaces
        .iter()
        .enumerate()
        .map(|(order, workspace)| {
            let end = if workspace.current {
                Some(locale.search_current())
            } else {
                (!workspace.connected).then(|| locale.search_not_connected())
            };
            SearchEntry {
                row: SearchRow::Workspace(workspace.target.location.clone()),
                name: workspace_name(&workspace.name),
                alternate: None,
                aliases: Vec::new(),
                detail: on_machine(
                    workspace.line.clone().unwrap_or_default(),
                    workspace.runs_on.as_deref(),
                ),
                end: end.map(str::to_owned),
                group: None,
                waiting: None,
                current: workspace.current,
                order,
                disconnected: !workspace.connected,
                glyph: Some(SearchGlyph::Workspace {
                    current: workspace.current,
                }),
            }
        });
    agents.chain(workspaces).collect()
}
