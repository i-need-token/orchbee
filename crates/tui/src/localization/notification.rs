//! Shared native-surface messages, without CLI grammar or result dependencies.
use super::Locale;
use crate::agent_provider::{name_key, names_agent};

/// A Tab, a Panel or a child terminal among its like.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct NoticeLevel<'a> {
    /// The name a person gave it; a name a program set is none, as it can be a conversation's.
    pub(crate) name: Option<&'a str>,
    /// Its place, from 1.
    pub(crate) position: usize,
}

/// Where a notification's Agent is, as far as this Client knows.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct NoticePlace<'a> {
    /// The label of its Session while two or more exist.
    pub(crate) session: Option<&'a str>,
    pub(crate) workspace: &'a str,
    /// The branch it works on.
    pub(crate) branch: Option<&'a str>,
    pub(crate) tab: NoticeLevel<'a>,
    pub(crate) panel: NoticeLevel<'a>,
    /// The child terminal that runs it; none for its Panel's main terminal.
    pub(crate) child: Option<NoticeLevel<'a>>,
}

impl Locale {
    pub(crate) fn agent_notification_title(self, agent: &str, request: bool) -> String {
        match (self, request) {
            (Self::EnUs, false) => format!("{agent} finished"),
            (Self::EnUs, true) => format!("{agent} needs attention"),
            (Self::ZhCn, false) => format!("{agent} 已完成"),
            (Self::ZhCn, true) => format!("{agent} 需要处理"),
        }
    }

    /// Where `agent` is, as a notification's body says it: its Workspace, then the names a person
    /// gave its Tab, Panel or terminal, or else the branch it works on. Most Tabs hold one Panel
    /// with one terminal, so a place counts only where the Agent is not in the first, and only
    /// below the last name. A name that says what the title or the Workspace has said is left out.
    pub(crate) fn agent_notification_place(self, agent: &str, place: &NoticePlace<'_>) -> String {
        let workspace = name_key(place.workspace);
        let telling = |name: &&str| {
            let key = name_key(name);
            // A name of symbols alone, such as an emoji, has no key to compare.
            key.is_empty() || (key != workspace && !names_agent(agent, name))
        };
        let tab = place.tab.name.filter(telling);
        let panel = place.panel.name.filter(telling);
        let child = place.child.and_then(|child| child.name).filter(telling);
        let unnamed = tab.or(panel).or(child).is_none();
        let tab_place = (unnamed && place.tab.position > 1)
            .then(|| self.automatic_tab_label(place.tab.position));
        let panel_place = (child.is_none() && place.panel.position > 1).then(|| match self {
            Self::EnUs => format!("Panel {}", place.panel.position),
            Self::ZhCn => format!("面板 {}", place.panel.position),
        });
        let child_place = place
            .child
            .map(|child| self.panel_terminal_label(child.position).into_owned());
        [
            place.session.map(str::to_owned),
            Some(place.workspace.to_owned()),
            place
                .branch
                .filter(|branch| unnamed && telling(branch))
                .map(str::to_owned),
            tab.map(str::to_owned).or(tab_place),
            panel.map(str::to_owned).or(panel_place),
            child.map(str::to_owned).or(child_place),
        ]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>()
        .join(" · ")
    }
}
