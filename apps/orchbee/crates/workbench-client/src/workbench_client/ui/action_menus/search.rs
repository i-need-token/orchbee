//! Search: the global menu opened on a filter, listing the settings beside the Actions. This
//! module gathers what Search lists from each owner and goes where a chosen row names; the menu
//! episode keeps every other rule of the open box.

use super::WorkbenchClientUi;
use crate::action_menu::{MenuTarget, SearchEntry, SearchRow};
use crate::localization::SearchFilter;

impl WorkbenchClientUi {
    /// Opens Search on `filter`, where this Client offers it.
    pub(in crate::workbench_client) fn open_search(
        &mut self,
        filter: SearchFilter,
        pointer_released: bool,
    ) -> bool {
        self.capabilities.offers_search()
            && self.open_action_menu_hidden(
                MenuTarget::Global,
                None,
                pointer_released,
                false,
                Some(filter),
            )
    }

    /// What Search lists besides the Actions, in the interface language.
    pub(super) fn search_entries(&self) -> Vec<SearchEntry> {
        self.settings.editor.search_settings(self.authored_locale())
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
            // Search goes to the setting and changes nothing.
            SearchRow::Setting(place) => {
                let _disposition = self.request_setting(place);
            }
            SearchRow::FindInTerminal => {
                let _disposition = self.find_text_in_terminal(matched.trim());
            }
            // An Agent or a Workspace is listed only once its owner gives Search its rows, and
            // a row that shows another filter never closes the box.
            SearchRow::Agent(_)
            | SearchRow::Workspace(_)
            | SearchRow::ShowAll(_)
            | SearchRow::SearchEverything => {}
        }
    }
}
