//! Search's own words: its filters, the headings of its lists, the rows that offer another place
//! to look, and the verb its footer gives Enter.

use super::Locale;

/// What Search lists, in the order every one of its lists groups them.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SearchKind {
    Agents,
    Workspaces,
    Actions,
    Settings,
}

impl SearchKind {
    pub(crate) const ALL: [Self; 4] = [
        Self::Agents,
        Self::Workspaces,
        Self::Actions,
        Self::Settings,
    ];
}

/// Search's filter: every kind, or one.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SearchFilter {
    All,
    Only(SearchKind),
}

impl SearchFilter {
    /// The filters in the strip's order, which Tab and Shift+Tab cycle through.
    pub(crate) const STRIP: [Self; 5] = [
        Self::All,
        Self::Only(SearchKind::Agents),
        Self::Only(SearchKind::Workspaces),
        Self::Only(SearchKind::Actions),
        Self::Only(SearchKind::Settings),
    ];

    /// The filter after this one in the strip, or before it, going round at either end.
    pub(crate) fn cycled(self, forward: bool) -> Self {
        let place = Self::STRIP
            .iter()
            .position(|filter| *filter == self)
            .unwrap_or(0);
        let count = Self::STRIP.len();
        Self::STRIP[if forward {
            (place + 1) % count
        } else {
            (place + count - 1) % count
        }]
    }
}

/// What Enter does to a row Search adds beside the Actions, which its footer names; an Action
/// runs.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SearchVerb {
    GoToAgent,
    SwitchWorkspace,
    OpenSetting,
    ShowAll,
    SearchEverything,
    Find,
}

impl Locale {
    /// Search's frame title.
    pub(crate) const fn search_title(self) -> &'static str {
        match self {
            Self::EnUs => "Search",
            Self::ZhCn => "搜索",
        }
    }

    /// A filter's name in the strip.
    pub(crate) const fn search_filter(self, filter: SearchFilter) -> &'static str {
        match (self, filter) {
            (Self::EnUs, SearchFilter::All) => "All",
            (Self::ZhCn, SearchFilter::All) => "全部",
            (locale, SearchFilter::Only(kind)) => locale.search_kind(kind),
        }
    }

    /// A kind's name: its filter, and the heading of its rows in All.
    pub(crate) const fn search_kind(self, kind: SearchKind) -> &'static str {
        match (self, kind) {
            (Self::EnUs, SearchKind::Agents) => "Agents",
            (Self::ZhCn, SearchKind::Agents) => "Agent",
            (Self::EnUs, SearchKind::Workspaces) => "Workspaces",
            (Self::ZhCn, SearchKind::Workspaces) => "工作区",
            (Self::EnUs, SearchKind::Actions) => "Actions",
            (Self::ZhCn, SearchKind::Actions) => "操作",
            (Self::EnUs, SearchKind::Settings) => "Settings",
            (Self::ZhCn, SearchKind::Settings) => "设置",
        }
    }

    /// What the query row shows under a filter until something is typed.
    pub(crate) const fn search_placeholder(self, filter: SearchFilter) -> &'static str {
        match (self, filter) {
            (Self::EnUs, SearchFilter::All) => "Search agents, workspaces, actions, and settings…",
            (Self::ZhCn, SearchFilter::All) => "搜索 Agent、工作区、操作和设置…",
            (Self::EnUs, SearchFilter::Only(SearchKind::Agents)) => "Search agents…",
            (Self::ZhCn, SearchFilter::Only(SearchKind::Agents)) => "搜索 Agent…",
            (Self::EnUs, SearchFilter::Only(SearchKind::Workspaces)) => "Search workspaces…",
            (Self::ZhCn, SearchFilter::Only(SearchKind::Workspaces)) => "搜索工作区…",
            (Self::EnUs, SearchFilter::Only(SearchKind::Actions)) => "Search actions…",
            (Self::ZhCn, SearchFilter::Only(SearchKind::Actions)) => "搜索操作…",
            (Self::EnUs, SearchFilter::Only(SearchKind::Settings)) => "Search settings…",
            (Self::ZhCn, SearchFilter::Only(SearchKind::Settings)) => "搜索设置…",
        }
    }

    /// The line that says a text matched nothing under a filter; the text is shown as typed.
    pub(crate) fn search_no_match(self, filter: SearchFilter, query: &str) -> String {
        match (self, filter) {
            (Self::EnUs, SearchFilter::All) => format!("Nothing matches “{query}”"),
            (Self::ZhCn, SearchFilter::All) => format!("没有匹配“{query}”的结果"),
            (Self::EnUs, SearchFilter::Only(SearchKind::Agents)) => {
                format!("No agents match “{query}”")
            }
            (Self::ZhCn, SearchFilter::Only(SearchKind::Agents)) => {
                format!("没有匹配“{query}”的 Agent")
            }
            (Self::EnUs, SearchFilter::Only(SearchKind::Workspaces)) => {
                format!("No workspaces match “{query}”")
            }
            (Self::ZhCn, SearchFilter::Only(SearchKind::Workspaces)) => {
                format!("没有匹配“{query}”的工作区")
            }
            (Self::EnUs, SearchFilter::Only(SearchKind::Actions)) => {
                format!("No actions match “{query}”")
            }
            (Self::ZhCn, SearchFilter::Only(SearchKind::Actions)) => {
                format!("没有匹配“{query}”的操作")
            }
            (Self::EnUs, SearchFilter::Only(SearchKind::Settings)) => {
                format!("No settings match “{query}”")
            }
            (Self::ZhCn, SearchFilter::Only(SearchKind::Settings)) => {
                format!("没有匹配“{query}”的设置")
            }
        }
    }

    /// What a filter that lists nothing says before any text.
    pub(crate) const fn search_empty(self, filter: SearchFilter) -> &'static str {
        match (self, filter) {
            (Self::EnUs, SearchFilter::All) => "Nothing to show yet",
            (Self::ZhCn, SearchFilter::All) => "暂时没有可显示的内容",
            (Self::EnUs, SearchFilter::Only(SearchKind::Agents)) => "No agents",
            (Self::ZhCn, SearchFilter::Only(SearchKind::Agents)) => "没有 Agent",
            (Self::EnUs, SearchFilter::Only(SearchKind::Workspaces)) => "No workspaces",
            (Self::ZhCn, SearchFilter::Only(SearchKind::Workspaces)) => "没有工作区",
            (Self::EnUs, SearchFilter::Only(SearchKind::Actions)) => "No actions",
            (Self::ZhCn, SearchFilter::Only(SearchKind::Actions)) => "没有操作",
            (Self::EnUs, SearchFilter::Only(SearchKind::Settings)) => "No settings",
            (Self::ZhCn, SearchFilter::Only(SearchKind::Settings)) => "没有设置",
        }
    }

    /// The row that lists every result of a kind, as its filter does.
    pub(crate) fn search_show_all(self, kind: SearchKind, count: usize) -> String {
        match (self, kind) {
            (Self::EnUs, SearchKind::Agents) => format!("Show all {count} agents"),
            (Self::ZhCn, SearchKind::Agents) => format!("显示全部 {count} 个 Agent"),
            (Self::EnUs, SearchKind::Workspaces) => format!("Show all {count} workspaces"),
            (Self::ZhCn, SearchKind::Workspaces) => format!("显示全部 {count} 个工作区"),
            (Self::EnUs, SearchKind::Actions) => format!("Show all {count} actions"),
            (Self::ZhCn, SearchKind::Actions) => format!("显示全部 {count} 个操作"),
            (Self::EnUs, SearchKind::Settings) => format!("Show all {count} settings"),
            (Self::ZhCn, SearchKind::Settings) => format!("显示全部 {count} 个设置"),
        }
    }

    /// The row that searches every kind for a text one filter's kind did not match.
    pub(crate) fn search_everything(self, query: &str, count: usize) -> String {
        match (self, count) {
            (Self::EnUs, 0) => format!("Search everything for “{query}”"),
            (Self::ZhCn, 0) => format!("在全部中搜索“{query}”"),
            (Self::EnUs, 1) => format!("Search everything for “{query}” (1 result)"),
            (Self::EnUs, _) => format!("Search everything for “{query}” ({count} results)"),
            (Self::ZhCn, _) => format!("在全部中搜索“{query}”（{count} 个结果）"),
        }
    }

    /// The row that looks for a text that matched nothing in the terminal in focus.
    pub(crate) fn search_find_in_terminal(self, query: &str) -> String {
        match self {
            Self::EnUs => format!("Find “{query}” in the terminal"),
            Self::ZhCn => format!("在终端中查找“{query}”"),
        }
    }

    /// The end of the Workspace's row the person is in.
    pub(crate) const fn search_current(self) -> &'static str {
        match self {
            Self::EnUs => "Current",
            Self::ZhCn => "当前",
        }
    }

    /// A row's end while the machine it is on is not connected.
    pub(crate) const fn search_not_connected(self) -> &'static str {
        match self {
            Self::EnUs => "Not connected",
            Self::ZhCn => "未连接",
        }
    }

    /// The footer's word for Enter on Search's candidate.
    pub(crate) const fn search_verb(self, verb: SearchVerb) -> &'static str {
        match (self, verb) {
            (Self::EnUs, SearchVerb::GoToAgent) => "Go",
            (Self::ZhCn, SearchVerb::GoToAgent) => "跳转",
            (Self::EnUs, SearchVerb::SwitchWorkspace) => "Switch",
            (Self::ZhCn, SearchVerb::SwitchWorkspace) => "切换",
            (Self::EnUs, SearchVerb::OpenSetting) => "Open",
            (Self::ZhCn, SearchVerb::OpenSetting) => "打开设置",
            (Self::EnUs, SearchVerb::ShowAll) => "Show all",
            (Self::ZhCn, SearchVerb::ShowAll) => "显示全部",
            (Self::EnUs, SearchVerb::SearchEverything) => "Search",
            (Self::ZhCn, SearchVerb::SearchEverything) => "搜索",
            (Self::EnUs, SearchVerb::Find) => "Find",
            (Self::ZhCn, SearchVerb::Find) => "查找",
        }
    }

    /// The footer's word for Tab, which changes the filter.
    pub(crate) const fn search_filter_hint(self) -> &'static str {
        match self {
            Self::EnUs => "Filter",
            Self::ZhCn => "筛选",
        }
    }
}
