//! Search: the global menu's box with a filter strip, listing the Agents, the Workspaces and the
//! settings beside the Actions. Each row that is no Action is a [`SearchRow`] the menu holds after
//! its Actions, and its owner supplies what the row shows as a [`SearchEntry`].

use crate::client_actions::{MenuAction, SearchEntry, SearchRow};
use crate::localization::{SearchFilter, SearchKind};

/// The text that chooses Actions from any filter, as VS Code's Quick Open turns into its command
/// palette; deleting it shows the filter it left again.
pub(crate) const PREFIX: &str = ">";

/// The rows Search holds after the Actions whatever it lists: one that shows every result of each
/// kind, one that searches every kind, and one that looks in the terminal. Its list offers each
/// only where it applies.
const FALLBACKS: [SearchRow; 6] = [
    SearchRow::ShowAll(SearchKind::Agents),
    SearchRow::ShowAll(SearchKind::Workspaces),
    SearchRow::ShowAll(SearchKind::Actions),
    SearchRow::ShowAll(SearchKind::Settings),
    SearchRow::SearchEverything,
    SearchRow::FindInTerminal,
];

/// The most Agents, Workspaces and settings one Search lists.
pub(crate) const MAXIMUM_ENTRIES: usize = 1024;

/// Search's own part of the open menu.
#[derive(Clone, Debug)]
pub(super) struct SearchState {
    pub(super) filter: SearchFilter,
    /// The filter a leading `>` left for Actions, which deleting the `>` shows again.
    pub(super) prefix_from: Option<SearchFilter>,
    /// How many of the menu's rows are Actions, before the rows Search adds.
    pub(super) base: usize,
    pub(super) entries: Vec<SearchEntry>,
}

impl SearchState {
    pub(super) const fn new(filter: SearchFilter, base: usize) -> Self {
        Self {
            filter,
            prefix_from: None,
            base,
            entries: Vec::new(),
        }
    }

    /// The rows Search adds after the menu's Actions, in the menu's order.
    pub(super) fn rows(&self) -> impl Iterator<Item = MenuAction> + '_ {
        FALLBACKS
            .iter()
            .cloned()
            .chain(self.entries.iter().map(|entry| entry.row.clone()))
            .map(MenuAction::Search)
    }

    pub(super) fn view(&self) -> SearchView<'_> {
        SearchView {
            filter: self.filter,
            base: self.base,
            entries: &self.entries,
        }
    }
}

/// What the renderer and the listing read of Search.
#[derive(Clone, Copy, Debug)]
pub(crate) struct SearchView<'a> {
    pub(crate) filter: SearchFilter,
    base: usize,
    entries: &'a [SearchEntry],
}

impl<'a> SearchView<'a> {
    /// The entry the menu's row at `index` shows; none for an Action or a fallback row.
    pub(crate) fn entry(self, index: usize) -> Option<&'a SearchEntry> {
        self.entries
            .get(index.checked_sub(self.base + FALLBACKS.len())?)
    }

    /// Whether the menu's row at `index` is an Action.
    pub(crate) const fn action(self, index: usize) -> bool {
        index < self.base
    }

    /// The entries, each with the menu's index of its row.
    pub(super) fn entries(self) -> impl Iterator<Item = (usize, &'a SearchEntry)> {
        let start = self.base + FALLBACKS.len();
        self.entries
            .iter()
            .enumerate()
            .map(move |(place, entry)| (start + place, entry))
    }

    /// The text the shown filter matches of `query`.
    pub(crate) fn matched(self, query: &str) -> &str {
        matched_text(self.filter, query)
    }

    /// The menu's index of a fallback row.
    pub(super) fn fallback(self, row: &SearchRow) -> Option<usize> {
        FALLBACKS
            .iter()
            .position(|fallback| fallback == row)
            .map(|place| self.base + place)
    }
}

/// The text a filter matches: in Actions, without the `>` that may have chosen it.
pub(super) fn matched_text(filter: SearchFilter, query: &str) -> &str {
    match filter {
        SearchFilter::Only(SearchKind::Actions) => query.strip_prefix(PREFIX).unwrap_or(query),
        _ => query,
    }
}
