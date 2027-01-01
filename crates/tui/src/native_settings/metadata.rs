//! The facts a row declares about the common setting it edits.
//!
//! The settings registry in User Settings remains the key, default, and validation owner, and Local
//! Runtime persists the file. A row's declaration in `rows` carries only the TUI composition facts
//! that every native Settings consumer must share.

use orchbee_user_settings::values::UserSettingsField;

pub(crate) use crate::localization::SettingUnit;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SettingControl {
    FiniteChoice,
    Boolean,
    Color,
    SingleLine {
        maximum_bytes: usize,
    },
    BoundedInteger {
        minimum: u64,
        maximum: u64,
        small_step: u64,
        large_step: u64,
        unit: SettingUnit,
    },
    Catalog,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SettingAvailability {
    Always,
    TerminalDisplayThemeCustom,
    /// A truecolor host; fewer colors collapse a named theme's canvas tint and interaction mixes.
    NamedThemes,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SettingEffect {
    CurrentApplication,
    CurrentTerminalPresentation,
    SubsequentSelection,
    /// Applies to closes asked for from now on; a question already open still waits for its answer.
    SubsequentClose,
    FutureNotification,
    NewTerminal,
    NewDefaultLaunch,
    /// Applies when the Server next restarts from its checkpoint.
    NextRestart,
    /// Applies from the Server's next background update check.
    NextUpdateCheck,
    /// Applies to the confirmations Agents show from now on; turning it off also stops an
    /// answer already decided.
    AgentConfirmations,
    /// Applies to pending and future quota resumptions.
    AgentQuotaResume,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct SettingMetadata {
    /// Stable machine identity and localization descriptor identity.
    pub(crate) key: UserSettingsField,
    pub(crate) control: SettingControl,
    pub(crate) availability: SettingAvailability,
    pub(crate) effect: SettingEffect,
}
