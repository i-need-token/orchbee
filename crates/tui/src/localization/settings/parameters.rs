//! Copy inputs selected by the Settings page. No page state, token or persistence authority.
use orchbee_workbench_protocol::{
    AgentReminderMode, ApplicationAppearance, CompletionReminderMode, SettingsLocale,
    TerminalDisplayAppearance,
};

/// One already-selected canonical finite value, without its open list.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SettingsChoice {
    Locale(SettingsLocale),
    ApplicationTheme(ApplicationAppearance),
    /// A shipped theme id; names stay untranslated except the Orchbee pair.
    ColorTheme(&'static str),
    TerminalTheme(TerminalDisplayAppearance),
    AgentReminders(AgentReminderMode),
    CompletionReminders(CompletionReminderMode),
    /// An installed shell Add profile lists, or its Custom… entry.
    NewProfile(Option<&'static orchbee_user_settings::installed_shells::InstalledShell>),
    /// A saved machine's color.
    MachineColor(crate::machine_color::MachineColor),
    /// The color list's Custom… entry.
    MachineCustomColor,
    /// A saved machine's Updates value.
    MachineUpdates(crate::machine_updates::RemoteInstall),
    /// Where a clicked web address in a terminal opens.
    OpenLinks(crate::link_opening::LinkOpening),
}

/// A settings file the page cannot use, for its file line; the path is the Server's spelling.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SettingsFileFact<'a> {
    SyntaxError {
        path: Option<&'a str>,
        line: u32,
        column: u32,
    },
    Unreadable {
        path: Option<&'a str>,
    },
}

/// A selected row value; only the displayed value crosses the text boundary.
pub(crate) enum SettingsValue<'a> {
    Choice(SettingsChoice),
    Text(&'a str),
    Toggle(bool),
    Seconds(u64),
    ScrollbackMegabytes(String),
    ProfileName(crate::localization::LaunchProfileName),
    SystemShell,
    CustomExecutable,
    Required,
    Dash,
    Unavailable,
    ArgumentPosition { position: usize, total: usize },
    Default,
    Empty,
}

/// Selected profile name/fallback only; no launch configuration or profile identity is retained.
/// An unnamed profile is called by the kind of command it starts.
#[derive(Clone, Copy)]
pub(crate) enum SettingsProfileLabel<'a> {
    Text(&'a str),
    SystemShell,
    CustomExecutable,
}

/// The exact field rule selected by validation and current profile context.
#[derive(Clone, Copy)]
pub(crate) enum SettingsFieldRequirement {
    SystemName,
    Name,
    Executable,
    Argument,
}

/// A field rule or one page-selected explanation; text does not inspect the page.
#[derive(Clone, Copy)]
pub(crate) enum SettingsDetail<'a> {
    Field {
        name: SettingsProfileLabel<'a>,
        requirement: SettingsFieldRequirement,
    },
    Message(SettingsDetailKind),
}

/// The launch-profile editor's line, in confirmation, validation and availability order.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SettingsDetailKind {
    ConfirmDeleteProfile,
    InvalidValue,
    CustomColorsRequired,
    TruecolorRequired,
    LoginUnsupported,
    CustomExecutableRequired,
    MinimumProfile,
    MaximumProfiles,
    AlreadyDefault,
    Unavailable,
    LiteralArguments,
}

/// What a row editor's typed value must be, named when the page refuses one before sending it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum SettingsTextRequirement {
    Color,
    QuotaResumePrompt,
    WholeNumber { minimum: u64, maximum: u64 },
    Number { minimum: String, maximum: String },
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SettingUnit {
    Seconds,
    Bytes,
}

/// Semantic label paired with one group of keys the page answers.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SettingsHintLabel {
    Close,
    Back,
    Cancel,
    Confirm,
    Accept,
    Move,
    Switch,
    Open,
    Change,
    Toggle,
    Select,
    Search,
    GoTo,
    Restore,
    /// About's Check for updates.
    Check,
    /// About's Update control.
    Update,
    /// A page's address, where no browser opens from here.
    Copy,
}
