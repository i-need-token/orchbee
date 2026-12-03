//! Shared native-surface messages, without CLI grammar or result dependencies.
use super::Locale;
impl Locale {
    pub(crate) fn agent_notification_title(self, agent: &str, request: bool) -> String {
        match (self, request) {
            (Self::EnUs, false) => format!("{agent} finished"),
            (Self::EnUs, true) => format!("{agent} needs attention"),
            (Self::ZhCn, false) => format!("{agent} 已完成"),
            (Self::ZhCn, true) => format!("{agent} 需要处理"),
        }
    }

    /// A notification body led by its Session's label, as bodies read while two or more Sessions
    /// exist.
    pub(crate) fn agent_notification_in_session(session: &str, context: Option<&str>) -> String {
        context.map_or_else(
            || session.to_owned(),
            |context| format!("{session} · {context}"),
        )
    }

    pub(crate) fn agent_notification_context(
        self,
        workspace: Option<&str>,
        project: Option<&str>,
        tab: Option<&str>,
        terminal: NotificationTerminal<'_>,
    ) -> String {
        let location = workspace.or(project);
        let (workspace_word, tab_word, pane_word, child_word) = match self {
            Self::EnUs => ("Workspace", "Tab", "Panel", "Child terminal"),
            Self::ZhCn => ("工作区", "标签页", "面板", "子终端"),
        };
        let panel = |panel: &str| format!("{pane_word} {panel}");
        let terminal = match terminal {
            NotificationTerminal::Main { panel: Some(name) } => panel(name),
            NotificationTerminal::Main { panel: None } => self.panel_terminal_label(0).into_owned(),
            NotificationTerminal::Child { panel: owner, name } => owner
                .map(panel)
                .into_iter()
                .chain(std::iter::once(name.map_or_else(
                    || child_word.to_owned(),
                    |name| format!("{child_word} {name}"),
                )))
                .collect::<Vec<_>>()
                .join(" · "),
            NotificationTerminal::Place {
                panel: position,
                child,
            } => std::iter::once(panel(&position.to_string()))
                .chain(child.map(|child| {
                    self.panel_terminal_label(usize::try_from(child).unwrap_or(usize::MAX))
                        .into_owned()
                }))
                .collect::<Vec<_>>()
                .join(" · "),
        };
        // A Workspace's only Tab whose label was never set goes unnamed, as the sidebar leaves it.
        location
            .map(|location| format!("{workspace_word} {location}"))
            .into_iter()
            .chain(tab.map(|tab| format!("{tab_word} {tab}")))
            .chain(std::iter::once(terminal))
            .collect::<Vec<_>>()
            .join(" · ")
    }
}

/// How a notification names the terminal its Agent runs in: by the names the Client shows, a child
/// terminal by its own name as its bottom bar shows it, else by place as the GUI locates a terminal;
/// never by the label the Server gave the terminal at creation.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum NotificationTerminal<'a> {
    /// A Panel's main terminal, by the Panel's name when the Client knows it.
    Main { panel: Option<&'a str> },
    /// A child terminal by its name, after its Panel's name when the Client knows them.
    Child {
        panel: Option<&'a str>,
        name: Option<&'a str>,
    },
    /// A terminal by its Panel's place among its Tab's Panels, from 1, and for a child terminal its
    /// place among the Panel's child terminals, from 1.
    Place { panel: u32, child: Option<u32> },
}
