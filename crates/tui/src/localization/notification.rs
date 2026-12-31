//! Shared native-surface messages, without CLI grammar or result dependencies.
use super::Locale;
use crate::agent_provider::{name_key, names_agent};

/// Where a notification's Agent is, as far as this Client knows.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub(crate) struct NoticePlace<'a> {
    /// The label of its Session while two or more Sessions exist.
    pub(crate) session: Option<&'a str>,
    pub(crate) workspace: Option<&'a str>,
    /// The name a person gave its Tab.
    pub(crate) tab_name: Option<&'a str>,
    /// Whether a person gave another Tab of the Workspace that name too.
    pub(crate) tab_name_repeats: bool,
    /// The branch its Workspace's folder has checked out.
    pub(crate) branch: Option<&'a str>,
    /// The Tab's place among its Workspace's, from 1, counted on from one Area to the next; none for
    /// the only Tab there.
    pub(crate) tab_position: Option<usize>,
    /// The name a person gave its Panel.
    pub(crate) panel_name: Option<&'a str>,
    /// Whether a person gave another Panel of the Workspace that name too.
    pub(crate) panel_name_repeats: bool,
    /// The Panel's place among its Tab's, from 1; none for a Tab's only Panel.
    pub(crate) panel_position: Option<usize>,
    /// Which of its Panel's terminals runs it; none for a Panel's only terminal.
    pub(crate) terminal: Option<NoticeTerminal<'a>>,
}

/// One of a Panel's terminals.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum NoticeTerminal<'a> {
    Main,
    /// A child terminal, by the name a person gave it, else its place among the children, from 1.
    Child {
        name: Option<&'a str>,
        position: usize,
    },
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

    /// The body of a notification about `agent`, as the GUI words it: the Session, the Workspace,
    /// then what tells the Agent from another of its kind there. That is the name a person gave its
    /// Tab or its Panel, with its place where another has that name too, else the branch it works on
    /// and its Tab's place. Places count only among several, and a name that repeats the title or a
    /// name before it says nothing, so both stay out. An automatic name is never here: it may be a
    /// conversation's title.
    pub(crate) fn agent_notification_body(
        self,
        agent: &str,
        place: &NoticePlace<'_>,
    ) -> Option<String> {
        let mut said: Vec<String> = place.workspace.map(name_key).into_iter().collect();
        let mut telling = |name: Option<&str>| {
            let name = name?;
            let key = name_key(name);
            if said.contains(&key) || names_agent(agent, name) {
                return None;
            }
            said.push(key);
            Some(name.to_owned())
        };
        let tab = telling(place.tab_name);
        let panel = telling(place.panel_name);
        let branch = place.branch.filter(|_| tab.is_none() && panel.is_none());
        let panel_tells = panel.is_some() && !place.panel_name_repeats;
        let tab_tells = panel_tells || tab.is_some() && !place.tab_name_repeats;
        let tab_position = place.tab_position.filter(|_| !tab_tells);
        let panel_position = place.panel_position.filter(|_| !panel_tells);
        let parts: Vec<String> = [
            place.session.map(str::to_owned),
            place.workspace.map(str::to_owned),
            tab,
            telling(branch),
            tab_position.map(|position| self.automatic_tab_label(position)),
            panel,
            panel_position.map(|position| match self {
                Self::EnUs => format!("Panel {position}"),
                Self::ZhCn => format!("面板 {position}"),
            }),
            place.terminal.map(|terminal| match terminal {
                NoticeTerminal::Main => self.panel_terminal_label(0).into_owned(),
                NoticeTerminal::Child { name, position } => name.map_or_else(
                    || self.panel_terminal_label(position).into_owned(),
                    str::to_owned,
                ),
            }),
        ]
        .into_iter()
        .flatten()
        .filter(|part| !part.is_empty())
        .collect();
        (!parts.is_empty()).then(|| parts.join(" · "))
    }
}
