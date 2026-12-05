//! What the global menu lists, as Search's Actions filter does in every Client: before any text, the
//! Actions run in this run and then every Action that can run, under its category; with text, every
//! Action the words find, best first, with those that cannot run after the rest.

use super::{MenuAction, MenuHeading, MenuSearchChild, MenuTarget, MenuUnavailable, TabMenuScope};
use crate::action_projection::ActionCategory;
use crate::localization::Locale;
use crate::search_match::{SearchItem, SearchMatch, match_search_item, search_terms};

/// How many Actions run in this run the unsearched menu lists first.
const RECENT_ACTIONS: usize = 3;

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
}

/// What a listing reads of the open menu.
pub(super) struct Rows<'a> {
    pub(super) actions: &'a [MenuAction],
    pub(super) labels: &'a [Option<String>],
    pub(super) scopes: Option<&'a [TabMenuScope]>,
    pub(super) unavailable: &'a [Option<MenuUnavailable>],
    pub(super) children: &'a [MenuSearchChild],
    pub(super) locale: Locale,
    /// The Actions run in this run, the latest first.
    pub(super) recent: &'a [MenuAction],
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
}

/// The global menu's rows for a query.
pub(super) fn list(rows: &Rows<'_>, query: &str) -> Listing {
    let terms = search_terms(query);
    if terms.is_empty() {
        return unsearched(rows);
    }
    let other = match rows.locale {
        Locale::EnUs => Locale::ZhCn,
        Locale::ZhCn => Locale::EnUs,
    };
    let mut found: Vec<(usize, SearchMatch, usize)> = (0..rows.actions.len())
        .filter_map(|index| {
            let action = &rows.actions[index];
            let declaration = action.declaration();
            let name = rows.name(rows.locale, index);
            let alternate = rows.name(other, index);
            let mut aliases: Vec<String> = declaration
                .action
                .search_aliases
                .iter()
                .flat_map(|words| [rows.locale.words(*words), other.words(*words)])
                .map(str::to_owned)
                .collect();
            // A submenu row is found by what it lists, as a row of its own would be.
            for child in rows.children.iter().filter(|child| child.parent == *action) {
                for (position, child_action) in child.actions.iter().enumerate() {
                    let label = child.labels.get(position).and_then(Option::as_deref);
                    for locale in [rows.locale, other] {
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
            let category = rows.locale.words(declaration.action.category.words());
            let item = SearchItem {
                name: &name,
                alternate: (alternate != name).then_some(alternate.as_str()),
                aliases: &aliases,
                detail: Some(category),
            };
            match_search_item(&item, &terms).map(|matched| {
                let length = name.chars().count();
                (index, matched, length)
            })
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
                action,
                heading: None,
                matched,
                described: true,
            })
            .collect(),
        count: Some(count),
    }
}

/// Before any text: the Actions run in this run, then every runnable Action under its category.
fn unsearched(rows: &Rows<'_>) -> Listing {
    let mut listed: Vec<Listed> = Vec::new();
    let recent: Vec<usize> = rows
        .recent
        .iter()
        .filter_map(|action| rows.actions.iter().position(|each| each == action))
        .filter(|index| rows.runnable(*index))
        .take(RECENT_ACTIONS)
        .collect();
    listed.extend(recent.iter().enumerate().map(|(place, action)| Listed {
        action: *action,
        heading: (place == 0).then_some(MenuHeading::Recent),
        matched: SearchMatch::default(),
        described: true,
    }));
    for category in CATEGORY_ORDER {
        let mut first = true;
        for index in (0..rows.actions.len()).filter(|index| {
            rows.runnable(*index)
                && !recent.contains(index)
                && rows.actions[*index].declaration().action.category == category
        }) {
            listed.push(Listed {
                action: index,
                heading: first.then_some(MenuHeading::Category(category.words())),
                matched: SearchMatch::default(),
                described: false,
            });
            first = false;
        }
    }
    Listing {
        rows: listed,
        count: None,
    }
}
