//! What the global menu lists, as Search's Actions filter does in every Client: before any text, the
//! Actions run in this run and then every Action that can run, under its category; with text, every
//! Action the words find, best first, with those that cannot run after the rest. The Actions about
//! branches are not listed at all where no repository is known.
//!
//! Search lists the Agents, the Workspaces and the settings beside the Actions, under its filter.
//! Before any text a filter offers what is likely wanted first; with text, results rank by how well
//! they match, then by an Agent waiting for the person, then by having been used in this run, then
//! by their kind, then by the shorter name, then by their own order. All shows the best result
//! first, then each kind in its fixed place, a few of each; a result that cannot run shows only
//! where the text matched it, after those that can.

use super::search::{SearchView, matched_text};
use super::{MenuAction, MenuHeading, MenuSearchChild, MenuTarget, MenuUnavailable, TabMenuScope};
use crate::action_projection::ActionCategory;
use crate::client_actions::SearchEntry;
use crate::client_actions::SearchRow;
use crate::localization::{Locale, SearchFilter, SearchKind};
use crate::search_match::{SearchItem, SearchMatch, match_search_item, search_terms};

/// How many Actions run in this run the unsearched menu lists first.
const RECENT_ACTIONS: usize = 3;

/// How many results chosen in this run All offers before anything is typed.
const RECENT_IN_ALL: usize = 5;

/// How many results of a kind All lists before a row that shows them all.
const KIND_CAP: usize = 4;

/// Where a result that waits for nobody stands among the Agents that wait.
const NOT_WAITING: u8 = 3;

/// What All suggests before anything is typed, in this order: what a new person needs most.
const SUGGESTED: [MenuAction; 3] = [
    MenuAction::StartAgent,
    MenuAction::NewWorkspace,
    MenuAction::Settings,
];

/// The order the unsearched menu groups its categories in, the GUI's first.
const CATEGORY_ORDER: [ActionCategory; 9] = [
    ActionCategory::Navigation,
    ActionCategory::Pane,
    ActionCategory::Tab,
    ActionCategory::Workspace,
    ActionCategory::Project,
    ActionCategory::Agent,
    ActionCategory::Input,
    ActionCategory::Application,
    ActionCategory::Client,
];

/// The rows a listing shows, each an index into the menu's actions.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct Listing {
    pub(crate) rows: Vec<Listed>,
    /// How many rows that can run the text found; none before any text.
    pub(crate) count: Option<usize>,
    /// How many results that can run Search's text found of each kind, in [`SearchKind::ALL`]'s
    /// order; none before any text.
    pub(crate) counts: Option<[usize; 4]>,
    /// The row the list starts on where that is not its first: the Workspace shown before the
    /// current one, so Enter goes back to where the person was.
    pub(crate) preferred: Option<usize>,
}

impl Listing {
    /// How many results that can run Search's text found of `kind`; none before any text.
    pub(crate) fn kind_count(&self, kind: SearchKind) -> Option<usize> {
        self.counts.map(|counts| counts[kind_place(kind)])
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct Listed {
    pub(crate) action: usize,
    /// The heading the row starts a group under.
    pub(crate) heading: Option<MenuHeading>,
    /// What of the row the text matched, which its name and description highlight.
    pub(crate) matched: SearchMatch,
    /// Whether the row names its category, which no heading above it does.
    pub(crate) described: bool,
    /// How many results a row that shows them all, or searches them all, stands for.
    pub(crate) count: Option<usize>,
}

impl Listed {
    const fn plain(action: usize, heading: Option<MenuHeading>, described: bool) -> Self {
        Self {
            action,
            heading,
            matched: SearchMatch {
                score: 0,
                name: Vec::new(),
                alternate: None,
                detail: Vec::new(),
            },
            described,
            count: None,
        }
    }
}

/// What a listing reads of the open menu.
pub(super) struct Rows<'a> {
    pub(super) actions: &'a [MenuAction],
    pub(super) labels: &'a [Option<String>],
    pub(super) scopes: Option<&'a [TabMenuScope]>,
    pub(super) unavailable: &'a [Option<MenuUnavailable>],
    pub(super) children: &'a [MenuSearchChild],
    pub(super) locale: Locale,
    /// What was chosen in this run, the latest first.
    pub(super) recent: &'a [MenuAction],
    /// Search's filter and the rows it adds; none for the global menu.
    pub(super) search: Option<SearchView<'a>>,
}

impl Rows<'_> {
    fn name(&self, locale: Locale, index: usize) -> String {
        super::action_name(
            locale,
            &MenuTarget::Global,
            &self.actions[index],
            self.labels[index].as_deref(),
            self.scopes.map(|scopes| scopes[index]),
            "·",
        )
    }

    fn runnable(&self, index: usize) -> bool {
        self.unavailable[index].is_none() && !matches!(self.actions[index], MenuAction::Key(_))
    }

    fn recency(&self, index: usize) -> usize {
        self.recent
            .iter()
            .position(|action| *action == self.actions[index])
            .unwrap_or(self.recent.len())
    }

    fn entry(&self, index: usize) -> Option<&SearchEntry> {
        self.search?.entry(index)
    }

    /// What Search lists the row as; none for a row that only offers another place to look.
    fn kind(&self, index: usize) -> Option<SearchKind> {
        let search = self.search?;
        if search.action(index) {
            return Some(SearchKind::Actions);
        }
        search.entry(index).map(SearchEntry::kind)
    }

    fn waiting(&self, index: usize) -> u8 {
        self.entry(index)
            .and_then(|entry| entry.waiting)
            .unwrap_or(NOT_WAITING)
    }

    fn order(&self, index: usize) -> usize {
        self.entry(index).map_or(index, |entry| entry.order)
    }

    /// How an Action matches the text, and the length of its name; none for one that is not listed
    /// where the person stands.
    fn match_action(&self, index: usize, terms: &[Vec<char>]) -> Option<(SearchMatch, usize)> {
        if self.unavailable[index] == Some(MenuUnavailable::OutsideGit) {
            return None;
        }
        let action = &self.actions[index];
        let declaration = action.declaration();
        let other = self.locale.other();
        let name = self.name(self.locale, index);
        let alternate = self.name(other, index);
        let mut aliases: Vec<String> = declaration
            .action
            .search_aliases
            .iter()
            .flat_map(|words| [self.locale.words(*words), other.words(*words)])
            .map(str::to_owned)
            .collect();
        // A submenu row is found by what it lists, as a row of its own would be.
        for child in self.children.iter().filter(|child| child.parent == *action) {
            for (position, child_action) in child.actions.iter().enumerate() {
                let label = child.labels.get(position).and_then(Option::as_deref);
                for locale in [self.locale, other] {
                    aliases.push(super::action_name(
                        locale,
                        &child.source,
                        child_action,
                        label,
                        None,
                        "·",
                    ));
                }
            }
        }
        let aliases: Vec<&str> = aliases.iter().map(String::as_str).collect();
        let category = self.locale.words(declaration.action.category.words());
        let item = SearchItem {
            name: &name,
            alternate: (alternate != name).then_some(alternate.as_str()),
            aliases: &aliases,
            detail: Some(category),
        };
        match_search_item(&item, terms).map(|matched| (matched, name.chars().count()))
    }

    /// How a result matches the text, and the length of its name.
    fn match_result(&self, index: usize, terms: &[Vec<char>]) -> Option<(SearchMatch, usize)> {
        let Some(entry) = self.entry(index) else {
            return self.match_action(index, terms);
        };
        let aliases: Vec<&str> = entry.aliases.iter().map(String::as_str).collect();
        let item = SearchItem {
            name: &entry.name,
            alternate: entry.alternate.as_deref(),
            aliases: &aliases,
            detail: Some(&entry.detail),
        };
        match_search_item(&item, terms).map(|matched| (matched, entry.name.chars().count()))
    }
}

/// The global menu's rows for a query.
pub(super) fn list(rows: &Rows<'_>, query: &str) -> Listing {
    if let Some(search) = rows.search {
        return search_listing(rows, search.filter, matched_text(search.filter, query));
    }
    let terms = search_terms(query);
    if terms.is_empty() {
        return unsearched(rows, |_| true);
    }
    let mut found: Vec<(usize, SearchMatch, usize)> = (0..rows.actions.len())
        .filter_map(|index| {
            rows.match_action(index, &terms)
                .map(|(matched, length)| (index, matched, length))
        })
        .collect();
    found.sort_by_key(|(index, matched, length)| {
        (matched.score, rows.recency(*index), *length, *index)
    });
    let count = found
        .iter()
        .filter(|(index, ..)| rows.runnable(*index))
        .count();
    let (runnable, rest): (Vec<_>, Vec<_>) = found
        .into_iter()
        .partition(|(index, ..)| rows.runnable(*index));
    Listing {
        rows: runnable
            .into_iter()
            .chain(rest)
            .map(|(action, matched, _)| Listed {
                matched,
                ..Listed::plain(action, None, true)
            })
            .collect(),
        count: Some(count),
        ..Listing::default()
    }
}

/// Before any text: the Actions run in this run, then every runnable Action under its category;
/// `admits` says which rows are Actions.
fn unsearched(rows: &Rows<'_>, admits: impl Fn(usize) -> bool) -> Listing {
    let mut listed: Vec<Listed> = Vec::new();
    let recent: Vec<usize> = rows
        .recent
        .iter()
        .filter_map(|action| rows.actions.iter().position(|each| each == action))
        .filter(|index| admits(*index) && rows.runnable(*index))
        .take(RECENT_ACTIONS)
        .collect();
    listed.extend(recent.iter().enumerate().map(|(place, action)| {
        Listed::plain(*action, (place == 0).then_some(MenuHeading::Recent), true)
    }));
    for category in CATEGORY_ORDER {
        let mut first = true;
        for index in (0..rows.actions.len()).filter(|index| {
            admits(*index)
                && rows.runnable(*index)
                && !recent.contains(index)
                && rows.actions[*index].declaration().action.category == category
        }) {
            listed.push(Listed::plain(
                index,
                first.then_some(MenuHeading::Category(category.words())),
                false,
            ));
            first = false;
        }
    }
    Listing {
        rows: listed,
        ..Listing::default()
    }
}

/// One result the text found.
struct Found {
    index: usize,
    matched: SearchMatch,
    /// The comparator's key: match score, waiting, recency, kind, name length, order, row.
    key: (u32, u8, usize, usize, usize, usize, usize),
    runnable: bool,
}

/// Search's rows for its filter and the text it matches.
fn search_listing(rows: &Rows<'_>, filter: SearchFilter, query: &str) -> Listing {
    let terms = search_terms(query);
    if terms.is_empty() {
        return search_unsearched(rows, filter);
    }
    let mut ranked: [Vec<Found>; 4] = Default::default();
    for index in 0..rows.actions.len() {
        let Some(kind) = rows.kind(index) else {
            continue;
        };
        let Some((matched, length)) = rows.match_result(index, &terms) else {
            continue;
        };
        let kind_order = kind_place(kind);
        ranked[kind_order].push(Found {
            key: (
                matched.score,
                rows.waiting(index),
                rows.recency(index),
                kind_order,
                length,
                rows.order(index),
                index,
            ),
            index,
            matched,
            runnable: rows.runnable(index),
        });
    }
    for found in &mut ranked {
        found.sort_by_key(|found| found.key);
        // Results that can run before those that cannot, each in their order.
        found.sort_by_key(|found| !found.runnable);
    }
    let counts = ranked
        .each_ref()
        .map(|found| found.iter().filter(|found| found.runnable).count());
    let total = counts.iter().sum();
    let search = rows.search.expect("Search lists its own rows");
    let result = |found: &Found| Listed {
        matched: found.matched.clone(),
        ..Listed::plain(found.index, None, true)
    };
    let mut listed = Vec::new();
    let count = match filter {
        SearchFilter::All => {
            // The best result that can run leads, then each kind in its place, a few of each.
            let top = ranked
                .iter()
                .filter_map(|found| found.first().filter(|found| found.runnable))
                .min_by_key(|found| found.key);
            if let Some(top) = top {
                listed.push(Listed {
                    heading: Some(MenuHeading::TopHit),
                    ..result(top)
                });
            }
            for (kind, found) in SearchKind::ALL.into_iter().zip(&ranked) {
                let rest: Vec<&Found> = found
                    .iter()
                    .filter(|found| top.is_none_or(|top| top.index != found.index))
                    .collect();
                if rest.is_empty() {
                    continue;
                }
                let shown = &rest[..rest.len().min(KIND_CAP)];
                for (place, found) in shown.iter().enumerate() {
                    listed.push(Listed {
                        heading: (place == 0).then_some(MenuHeading::Kind(kind)),
                        ..result(found)
                    });
                }
                let runnable = counts[kind_place(kind)];
                let shown_runnable = shown.iter().filter(|found| found.runnable).count()
                    + usize::from(top.is_some_and(|top| rows.kind(top.index) == Some(kind)));
                if runnable > shown_runnable
                    && let Some(index) = search.fallback(&SearchRow::ShowAll(kind))
                {
                    listed.push(Listed {
                        count: Some(runnable),
                        ..Listed::plain(index, None, false)
                    });
                }
            }
            // The terminal in focus is the one place left to look, where a terminal is in focus.
            if listed.is_empty()
                && let Some(index) = search.fallback(&SearchRow::FindInTerminal)
                && rows.unavailable[index].is_none()
            {
                listed.push(Listed::plain(
                    index,
                    Some(MenuHeading::NoMatch(SearchFilter::All)),
                    false,
                ));
            }
            total
        }
        SearchFilter::Only(kind) => {
            let found = &ranked[kind_place(kind)];
            listed.extend(found.iter().map(result));
            if found.is_empty()
                && let Some(index) = search.fallback(&SearchRow::SearchEverything)
            {
                listed.push(Listed {
                    count: Some(total),
                    ..Listed::plain(index, Some(MenuHeading::NoMatch(filter)), false)
                });
            }
            counts[kind_place(kind)]
        }
    };
    Listing {
        rows: listed,
        count: Some(count),
        counts: Some(counts),
        preferred: None,
    }
}

/// What a filter offers before anything is typed.
fn search_unsearched(rows: &Rows<'_>, filter: SearchFilter) -> Listing {
    let search = rows.search.expect("Search lists its own rows");
    let entries = |kind: SearchKind| {
        search
            .entries()
            .filter(move |(index, entry)| entry.kind() == kind && rows.runnable(*index))
    };
    let mut listed = Vec::new();
    let mut preferred = None;
    match filter {
        SearchFilter::All => {
            // Agents that wait for the person first, the most urgent first, each in its order.
            let mut waiting: Vec<(usize, &SearchEntry)> = search
                .entries()
                .filter(|(index, entry)| entry.waiting.is_some() && rows.runnable(*index))
                .collect();
            waiting.sort_by_key(|(_, entry)| (entry.waiting, entry.order));
            titled(
                &mut listed,
                MenuHeading::Waiting,
                waiting.iter().map(|(index, _)| *index),
            );
            // What the person is in now, or what already waits above, is no place to go back to.
            let recent: Vec<usize> = rows
                .recent
                .iter()
                .filter_map(|action| rows.actions.iter().position(|each| each == action))
                .filter(|index| {
                    rows.kind(*index).is_some()
                        && rows.runnable(*index)
                        && rows
                            .entry(*index)
                            .is_none_or(|entry| !entry.current && entry.waiting.is_none())
                })
                .take(RECENT_IN_ALL)
                .collect();
            titled(&mut listed, MenuHeading::Recent, recent.iter().copied());
            let suggested = SUGGESTED.iter().filter_map(|action| {
                rows.actions
                    .iter()
                    .position(|each| each == action)
                    .filter(|index| {
                        search.action(*index) && rows.runnable(*index) && !recent.contains(index)
                    })
            });
            titled(&mut listed, MenuHeading::Suggested, suggested);
        }
        SearchFilter::Only(SearchKind::Actions) => {
            return unsearched(rows, |index| search.action(index));
        }
        SearchFilter::Only(SearchKind::Settings) => {
            // Under their categories, in the Settings window's order, each without its category.
            let mut settings: Vec<(usize, &SearchEntry)> = entries(SearchKind::Settings).collect();
            settings.sort_by_key(|(_, entry)| (entry.group.map(|(order, _)| order), entry.order));
            let mut group = None;
            for (index, entry) in settings {
                let heading = entry
                    .group
                    .filter(|(order, _)| group != Some(*order))
                    .map(|(_, words)| MenuHeading::Category(words));
                group = entry.group.map(|(order, _)| order);
                // A row names its detail unless the heading above already says it.
                let described = entry
                    .group
                    .is_none_or(|(_, words)| rows.locale.words(words) != entry.detail);
                listed.push(Listed::plain(index, heading, described));
            }
        }
        SearchFilter::Only(SearchKind::Agents) => {
            let mut agents: Vec<(usize, &SearchEntry)> = entries(SearchKind::Agents).collect();
            agents.sort_by_key(|(_, entry)| (entry.waiting.unwrap_or(NOT_WAITING), entry.order));
            listed.extend(
                agents
                    .into_iter()
                    .map(|(index, _)| Listed::plain(index, None, true)),
            );
        }
        SearchFilter::Only(SearchKind::Workspaces) => {
            // The current Workspace first, then those shown most recently, as Alt+Tab lists windows.
            let mut workspaces: Vec<(usize, &SearchEntry)> =
                entries(SearchKind::Workspaces).collect();
            workspaces
                .sort_by_key(|(index, entry)| (!entry.current, rows.recency(*index), entry.order));
            if workspaces.first().is_some_and(|(_, entry)| entry.current) && workspaces.len() > 1 {
                preferred = Some(1);
            }
            listed.extend(
                workspaces
                    .into_iter()
                    .map(|(index, _)| Listed::plain(index, None, true)),
            );
        }
    }
    Listing {
        rows: listed,
        preferred,
        ..Listing::default()
    }
}

/// Rows under one heading, which a group without rows leaves out.
fn titled(listed: &mut Vec<Listed>, heading: MenuHeading, rows: impl Iterator<Item = usize>) {
    for (place, index) in rows.enumerate() {
        listed.push(Listed::plain(index, (place == 0).then_some(heading), true));
    }
}

/// A kind's place in every list's order.
fn kind_place(kind: SearchKind) -> usize {
    SearchKind::ALL
        .iter()
        .position(|each| *each == kind)
        .unwrap_or(0)
}
