//! Selects the facts the localized text needs from the page; the text sees no page state.
use super::rows::KeyControl;
use super::{Choice, FileState, Page, PageView, Row};
use crate::link_opening::LinkOpening;
use crate::localization::{
    SettingsChoice, SettingsDetail, SettingsDetailKind, SettingsFieldRequirement, SettingsFileFact,
    SettingsProfileLabel, SettingsValue,
};
use orchbee_workbench_protocol::{
    SettingScalar, UserLaunchCommand, UserLaunchField, UserSettingsValues,
};

impl From<Choice> for SettingsChoice {
    fn from(choice: Choice) -> Self {
        match choice {
            Choice::Locale(value) => Self::Locale(value),
            Choice::ApplicationTheme(value) => Self::ApplicationTheme(value),
            Choice::ColorTheme(choice) => Self::ColorTheme(choice.theme().id()),
            Choice::TerminalTheme(value) => Self::TerminalTheme(value),
            Choice::AgentReminders(value) => Self::AgentReminders(value),
            Choice::CompletionReminders(value) => Self::CompletionReminders(value),
            Choice::NewProfile(entry) => Self::NewProfile(entry.shell()),
            Choice::MachineColor(color) => Self::MachineColor(color),
            Choice::MachineCustomColor => Self::MachineCustomColor,
            Choice::MachineUpdates(value) => Self::MachineUpdates(value),
            Choice::OpenLinks(value) => Self::OpenLinks(value),
        }
    }
}

impl<'a> PageView<'a> {
    /// The settings file the page cannot use, which its file line names; `None` while it can.
    pub(crate) fn file_fact(self) -> Option<SettingsFileFact<'a>> {
        match self.file() {
            FileState::Usable => None,
            FileState::SyntaxError { path, line, column } => Some(SettingsFileFact::SyntaxError {
                path: path.as_deref(),
                line: *line,
                column: *column,
            }),
            FileState::Unreadable { path } => Some(SettingsFileFact::Unreadable {
                path: path.as_deref(),
            }),
        }
    }
}

fn detail_kind(page: PageView<'_>) -> SettingsDetailKind {
    if page.confirm_delete() {
        return SettingsDetailKind::ConfirmDeleteProfile;
    }
    if page.invalid() {
        return SettingsDetailKind::InvalidValue;
    }
    let selected = page.selected();
    if !page.enabled(selected) {
        return match selected {
            Row::Foreground | Row::Background => SettingsDetailKind::CustomColorsRequired,
            Row::ThemeOption(_) => SettingsDetailKind::TruecolorRequired,
            Row::Login if !page.login_shell_supported() => SettingsDetailKind::LoginUnsupported,
            Row::Executable
            | Row::Argument
            | Row::ArgumentValue
            | Row::AddArgument
            | Row::DeleteArgument => SettingsDetailKind::CustomExecutableRequired,
            Row::DeleteProfile => SettingsDetailKind::MinimumProfile,
            Row::AddProfile => SettingsDetailKind::MaximumProfiles,
            Row::SetDefault => SettingsDetailKind::AlreadyDefault,
            _ => SettingsDetailKind::Unavailable,
        };
    }
    SettingsDetailKind::LiteralArguments
}

/// The launch-profile editor's line for its focused row: a field's rule, a confirmation, or why
/// the row is unavailable.
impl<'a> From<PageView<'a>> for SettingsDetail<'a> {
    fn from(page: PageView<'a>) -> Self {
        if !page.confirm_delete() {
            let field = page.invalid_field().or_else(|| {
                if page.page() != Page::Profiles || !page.enabled(page.selected()) {
                    return None;
                }
                let field = match page.selected() {
                    Row::ProfileName => UserLaunchField::Name,
                    Row::Executable => UserLaunchField::Executable,
                    Row::ArgumentValue => UserLaunchField::Argument(page.argument()),
                    _ => return None,
                };
                Some((page.profile(), field))
            });
            if let Some((index, field)) = field
                && let Some(profile) = page.values().launch_profiles.profiles.get(index)
            {
                let name = match (profile.name.as_deref(), &profile.command) {
                    (Some(name), _) => SettingsProfileLabel::Text(name),
                    (None, _) if profile.id != "system-default" => {
                        SettingsProfileLabel::Text(&profile.id)
                    }
                    (None, UserLaunchCommand::SystemShell { .. }) => {
                        SettingsProfileLabel::SystemShell
                    }
                    (None, UserLaunchCommand::CustomExecutable { .. }) => {
                        SettingsProfileLabel::CustomExecutable
                    }
                };
                let requirement = match field {
                    UserLaunchField::Name if profile.id == "system-default" => {
                        SettingsFieldRequirement::SystemName
                    }
                    UserLaunchField::Name => SettingsFieldRequirement::Name,
                    UserLaunchField::Executable => SettingsFieldRequirement::Executable,
                    UserLaunchField::Argument(_) => SettingsFieldRequirement::Argument,
                };
                return Self::Field { name, requirement };
            }
        }
        Self::Message(detail_kind(page))
    }
}

/// What a category's row is set to, from the values alone, where `key` is the value of a row that
/// edits a key the values do not carry; none for a row of a child page, which its page decides.
pub(super) fn setting_value<'a>(
    values: &'a UserSettingsValues,
    row: Row,
    key: Option<&'a SettingScalar>,
) -> Option<SettingsValue<'a>> {
    if let Some(flag) = row.flag() {
        return Some(SettingsValue::Toggle((flag.read)(values)));
    }
    if let Some(KeyControl::Flag { default }) = row.key_control() {
        return Some(SettingsValue::Toggle(match key {
            Some(SettingScalar::Boolean(on)) => *on,
            _ => default,
        }));
    }
    let text = match key {
        Some(SettingScalar::Text(text)) => Some(text.as_str()),
        _ => None,
    };
    Some(match row {
        Row::Language => SettingsValue::Choice(SettingsChoice::Locale(values.locale)),
        Row::Theme => {
            SettingsValue::Choice(SettingsChoice::ApplicationTheme(values.application_theme))
        }
        Row::LightTheme | Row::DarkTheme => match Choice::from_values(row, values) {
            Some(choice) => SettingsValue::Choice(choice.into()),
            None => SettingsValue::Empty,
        },
        Row::ThemeOption(theme) => SettingsValue::Choice(Choice::ColorTheme(theme).into()),
        Row::TerminalTheme => {
            SettingsValue::Choice(SettingsChoice::TerminalTheme(values.terminal_display_theme))
        }
        Row::Foreground => SettingsValue::Text(&values.custom_foreground),
        Row::Background => SettingsValue::Text(&values.custom_background),
        Row::QuotaResumePrompt => SettingsValue::Text(&values.quota_resume_prompt),
        Row::Reminders => SettingsValue::Choice(SettingsChoice::AgentReminders(
            values.agent_notification_mode,
        )),
        Row::CompletionReminders => SettingsValue::Choice(SettingsChoice::CompletionReminders(
            values.completion_reminder_mode,
        )),
        Row::CompletionThreshold => {
            SettingsValue::Seconds(u64::from(values.completion_reminder_minimum_seconds))
        }
        Row::Scrollback => {
            SettingsValue::ScrollbackMegabytes(super::scrollback_megabytes(values.scrollback_bytes))
        }
        Row::PrefixKey | Row::WorktreePath => {
            text.map_or(SettingsValue::Default, SettingsValue::Text)
        }
        Row::OpenLinks => {
            SettingsValue::Choice(SettingsChoice::OpenLinks(LinkOpening::spelled(text)))
        }
        Row::WorktreeBase => SettingsValue::Text(text.unwrap_or("HEAD")),
        Row::LaunchProfiles => match values
            .launch_profiles
            .profiles
            .iter()
            .find(|profile| profile.id == values.launch_profiles.default_profile_id)
        {
            Some(profile) => SettingsValue::ProfileName(profile.into()),
            None => SettingsValue::Empty,
        },
        Row::Version => SettingsValue::Text(crate::client_version::CLIENT_VERSION),
        _ => return None,
    })
}

impl<'a> From<(PageView<'a>, Row)> for SettingsValue<'a> {
    fn from((page, row): (PageView<'a>, Row)) -> Self {
        let values = page.values();
        if let Some(value) = setting_value(values, row, page.key_value(row)) {
            return value;
        }
        let profiles = &values.launch_profiles.profiles;
        let profile = &profiles[page.profile().min(profiles.len() - 1)];
        match row {
            Row::Profile | Row::ProfileName => Self::ProfileName(profile.into()),
            Row::CommandType => match &profile.command {
                UserLaunchCommand::SystemShell { .. } => Self::SystemShell,
                UserLaunchCommand::CustomExecutable { .. } => Self::CustomExecutable,
            },
            Row::Executable => match &profile.command {
                UserLaunchCommand::CustomExecutable { executable, .. } if executable.is_empty() => {
                    Self::Required
                }
                UserLaunchCommand::CustomExecutable { executable, .. } => Self::Text(executable),
                UserLaunchCommand::SystemShell { .. } => Self::Dash,
            },
            Row::Login => match &profile.command {
                UserLaunchCommand::SystemShell { login } if page.login_shell_supported() => {
                    Self::Toggle(*login)
                }
                UserLaunchCommand::SystemShell { .. }
                | UserLaunchCommand::CustomExecutable { .. } => Self::Unavailable,
            },
            Row::Argument => match &profile.command {
                UserLaunchCommand::CustomExecutable { arguments, .. } if !arguments.is_empty() => {
                    Self::ArgumentPosition {
                        position: page.argument() + 1,
                        total: arguments.len(),
                    }
                }
                UserLaunchCommand::SystemShell { .. }
                | UserLaunchCommand::CustomExecutable { .. } => Self::Dash,
            },
            Row::ArgumentValue => match &profile.command {
                UserLaunchCommand::CustomExecutable { arguments, .. } => arguments
                    .get(page.argument())
                    .map_or(Self::Dash, |value| Self::Text(value)),
                UserLaunchCommand::SystemShell { .. } => Self::Dash,
            },
            Row::SetDefault if profile.id == values.launch_profiles.default_profile_id => {
                Self::Default
            }
            _ => Self::Empty,
        }
    }
}
