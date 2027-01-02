//! The words a menu row names its action with, before the row adds its submenu mark.

use super::{KeyRow, MenuAction, MenuTarget, TabMenuScope};
use crate::localization::Locale;
use crate::terminal_text::{native_path, sanitize_terminal_text};
use std::borrow::Cow;

/// A row's name: its action's title in the menu's language, or what the owner labels it with.
pub(crate) fn action_name(
    locale: Locale,
    source: &MenuTarget,
    action: &MenuAction,
    label: Option<&str>,
    scope: Option<TabMenuScope>,
    separator: &str,
) -> String {
    // A choice row under its group shows only its own name, as does a Move to… row under its
    // content's name.
    let choice = matches!(
        action,
        MenuAction::JoinWorkspaceProject(_)
            | MenuAction::WorkspaceInFolder(_)
            | MenuAction::JoinGroup(_)
            | MenuAction::MoveContent(_)
            | MenuAction::MoveTab(_)
            | MenuAction::MergeArea(_)
    );
    // The Child terminals list names the list, not the child terminal its Close row acts on.
    let text = if source.context_menu() && !matches!(source, MenuTarget::PanelTerminals(_)) {
        action.object_title(locale, scope)
    } else {
        scope.map_or_else(
            || action.title(locale).to_owned(),
            |scope| action.scoped_title(locale, scope),
        )
    };
    if let MenuAction::Key(row) = action {
        return key_row_label(locale, *row, separator);
    }
    if let MenuAction::OpenBranch(branch) = action {
        return match &branch.branch {
            Some(name) => sanitize_terminal_text(name.as_str()),
            None => native_path(branch.name()),
        }
        .into_owned();
    }
    if let MenuAction::BranchesNote(note) = action {
        return locale.branches_note(*note).to_owned();
    }
    if let MenuAction::MoveToMachine(_) = action {
        return machine_name(label.unwrap_or_default(), locale).into_owned();
    }
    if matches!(action, MenuAction::ShowPanelTerminal { .. }) {
        return sanitize_terminal_text(label.unwrap_or_default()).into_owned();
    }
    let label = label.filter(|_| !matches!(action, MenuAction::ChangeMachine));
    if let MenuAction::StartAgentInTab(provider) | MenuAction::StartAgentInChild(provider) = action
    {
        // A row names only its Agent, as the picker does.
        return crate::agent_provider::product_name(provider).to_owned();
    }
    if let (
        MenuAction::AgentConfirmation(crate::localization::ConfirmationAnswer::AgentType),
        Some(agent),
    ) = (action, label)
    {
        return action.title_naming(locale, agent);
    }
    if let MenuAction::NewTabWithProfile(profile) | MenuAction::NewChildTerminal(Some(profile)) =
        action
    {
        let name =
            locale.launch_profile_label(&crate::localization::LaunchProfileName::from(&**profile));
        // The new-Tab button's own menu lists only the profile each row opens.
        return if matches!(
            source,
            MenuTarget::TabProfiles(_) | MenuTarget::ChildProfiles(_)
        ) {
            name
        } else {
            format!("{text} {separator} {name}")
        };
    }
    if let (MenuAction::Update, Some(version)) = (action, label) {
        // The row carries the control's tooltip sentence, naming the version it switches to.
        let sentence = locale.update_tooltip(&sanitize_terminal_text(version));
        return format!("{text} {separator} {sentence}");
    }
    let Some(label) = label else {
        return text;
    };
    let label = if matches!(action, MenuAction::JoinWorkspaceProject(_)) {
        crate::machine_overview::display_label(label)
    } else if label.is_empty() && matches!(action, MenuAction::JoinGroup(_)) {
        locale.shell().unnamed_tab_group.to_owned()
    } else {
        sanitize_terminal_text(label).into_owned()
    };
    if choice {
        label
    } else {
        format!("{text} {separator} {label}")
    }
}

/// A key row names the mode its key works in, then the key's own words: `Copy mode · Search …`.
fn key_row_label(locale: Locale, row: KeyRow, separator: &str) -> String {
    let describe = |desc| (locale.shell().prefix_desc)(desc).unwrap_or_default();
    match row {
        KeyRow::Prefix(desc) => describe(desc).to_owned(),
        KeyRow::Copy(desc) => format!(
            "{} {separator} {}",
            locale.menu_key_mode(false),
            describe(desc)
        ),
        KeyRow::Sidebar(command) => format!(
            "{} {separator} {}",
            locale.menu_key_mode(true),
            locale.sidebar_navigation_action(command)
        ),
    }
}

/// A saved machine's name as a person sees it; an empty one is this computer.
pub(crate) fn machine_name(label: &str, locale: Locale) -> Cow<'static, str> {
    if label.is_empty() {
        locale.machine_change_here().into()
    } else {
        sanitize_terminal_text(label).into_owned().into()
    }
}
