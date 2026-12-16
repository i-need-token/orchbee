//! Shared semantic metadata for native action discovery.
//!
//! Execution owners keep the typed `ClientAction` / `MenuAction` input and exact target. This
//! module declares what menus and bindings must agree on for each action: its title, its stable
//! identity and its discovery metadata. Availability is supplied by the owning UI snapshot; it is
//! never inferred here.

// module-layer: values

use crate::localization::Words;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ActionIdentity<'a> {
    BuiltIn(&'a str),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ActionCategory {
    Application,
    Client,
    Workspace,
    Project,
    Tab,
    Pane,
    Navigation,
    Agent,
    Input,
}

impl ActionCategory {
    /// The category's name, which heads its Actions and describes each of them in a search, in the
    /// GUI's words where it has the same category.
    pub(crate) const fn words(self) -> Words {
        match self {
            Self::Application => crate::localization::words("Application", "应用"),
            Self::Client => crate::localization::words("Window", "窗口"),
            Self::Workspace => crate::localization::words("Workspaces", "工作区"),
            Self::Project => crate::localization::words("Projects", "项目"),
            Self::Tab => crate::localization::words("Tabs", "标签页"),
            Self::Pane => crate::localization::words("Panels", "面板"),
            Self::Navigation => crate::localization::words("Navigation", "导航"),
            Self::Agent => crate::localization::words("Agents", "Agent"),
            Self::Input => crate::localization::words("Input", "输入"),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct ActionMetadata<'a> {
    pub(crate) identity: ActionIdentity<'a>,
    pub(crate) category: ActionCategory,
    pub(crate) search_aliases: &'static [Words],
}

/// Intent tone is independent of reading hierarchy, availability and pointer state.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ActionTone {
    Ordinary,
    Destructive,
}

impl ActionTone {
    pub(crate) const fn content_role(
        self,
        ordinary: crate::tui_theme::Role,
    ) -> crate::tui_theme::Role {
        match self {
            Self::Ordinary => ordinary,
            Self::Destructive => crate::tui_theme::Role::AccentDestructive,
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum ActionAvailability<R> {
    Enabled,
    Disabled(R),
    Hidden,
}

impl<R> ActionAvailability<R> {
    pub(crate) fn from_disabled_reason(reason: Option<R>) -> Self {
        reason.map_or(Self::Enabled, Self::Disabled)
    }

    pub(crate) const fn is_enabled(&self) -> bool {
        matches!(self, Self::Enabled)
    }

    pub(crate) const fn is_hidden(&self) -> bool {
        matches!(self, Self::Hidden)
    }
}

mod menu;
mod scoped;

#[cfg(test)]
mod tests;
