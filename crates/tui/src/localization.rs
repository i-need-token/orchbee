//! Owns locale selection and the localized presentation boundary for this executable.
//! Feature modules own human-facing copy; domain and protocol identifiers stay unchanged.

// module-layer: values
// Locale detection from the environment moves to `composition`.

mod action_menu;
pub use action_menu::MenuHeading;
pub(crate) use action_menu::MenuRowNote;
pub use action_menu::MenuUnavailable;
mod agent_confirmation;
pub(crate) use agent_confirmation::ConfirmationAnswer;
mod area_places;
pub(crate) use area_places::{AreaCell, AreaPlace};
mod parameters;
pub use parameters::Notice;
pub(crate) use parameters::{BackendAction, LaunchProfileName, PanelDirection};
mod content_drags;
pub use content_drags::{ContentDropHint, ContentDropLabel};
mod control_takeover;
mod data_versions;
pub(crate) use control_takeover::TakeoverStatus;
mod directory_startup;
mod environment;
mod floating_areas;
pub(crate) use floating_areas::TabMoveLabel;
mod machine_address;
mod machine_change;
mod machine_lent;
mod machine_login;
pub use machine_login::LoginLabel;
mod machine_manage;
mod machine_refusal;
pub(crate) use machine_manage::ManageNotice;
pub use machine_manage::ManageProblem;
pub use machine_manage::ManageText;
pub use machine_manage::MenuItem;
mod machine_remember;
mod machine_settings;
mod machine_status;
pub use machine_change::MachineColumn;
pub use machine_login::MachineQuestion;
pub use machine_remember::RememberText;
pub(crate) use machine_settings::MachineText;
mod machine_waiting;
pub use machine_waiting::WaitingLabel;
mod machines;
pub(crate) use machines::SidebarActionLabel;
pub(crate) use machines::SidebarPlacementLabel;
mod navigator;
mod notification;
mod one_time_hints;
pub(crate) use notification::{NoticeLevel, NoticePlace};
mod panel_contents;
pub(crate) use panel_contents::{
    ContentCardLabel, ContentMoveLabel, DesktopButton, DesktopUnavailable,
};
mod left_worktrees;
pub use left_worktrees::LeftWorktreesAnswer;
mod link_box;
pub(crate) use link_box::LinkBoxHint;
mod presentation;
mod processes_page;
pub(crate) use processes_page::{EndedWith, processes_act};
mod release_update;
mod tab_menu;
pub(crate) use presentation::RecoveryVerb;
pub(crate) use tab_menu::TabMenuScope;
mod capabilities;
mod plugins;
mod settings;
pub(crate) use settings::{
    SettingUnit, SettingsChoice, SettingsDetail, SettingsDetailKind, SettingsFieldRequirement,
    SettingsFileFact, SettingsHintLabel, SettingsNotice, SettingsProfileLabel,
    SettingsTextRequirement, SettingsValue,
};
mod status;
mod terminal_feedback;
mod words;
pub(crate) use status::PersistentStatus;
use std::ffi::{OsStr, OsString};
pub(crate) use terminal_feedback::{CompletionReminder, HeldRestoreAction, TerminalEnd};
pub(crate) use words::{Words, words};

mod copy_mode;
pub(crate) use copy_mode::{CopyHintLabel, CopyModeStatus};
mod agent_board;
mod panel_reports;
pub use agent_board::AgentStartRefusal;
pub(crate) use agent_board::AgentStartStatus;
mod location_labels;
pub(crate) use location_labels::{LocationLabelStatus, LocationLabelTarget};
mod panel_close;
mod prefix;
pub(crate) use prefix::PrefixDesc;
mod quota_resume;
pub(crate) use quota_resume::QuotaResumeLine;
mod search;
pub use search::SearchFilter;
pub(crate) use search::{SearchKind, SearchVerb};
mod session_status;
mod sessions;
pub(crate) use session_status::{
    ClientProjectionStatus, DisplayController, DisplayProvenance, DisplayRetirement,
    DuplicateProgress, DuplicateStop, FailedDirectory, FailedMachine, FailedMember, LaunchFailure,
    LaunchProfile, MachineUpdate, NoticeContext, RefreshStatus, WorkbenchClientNotice,
};
pub use session_status::{DisplayPhase, TerminalStatus};
mod shell;
mod startup;
mod tab_close;
pub(crate) use tab_close::{CloseImpact, CloseSetStatus, CloseStatusKind, CloseStatusText};
mod tab_rename;
mod terminal_history;
mod terminal_title;
pub use terminal_title::{conversation_name, display_name, program_name};
mod tooltip;
pub(crate) use tooltip::TooltipLabel;
mod usage_page;
pub(crate) use usage_page::{Change as UsageChange, Naming as UsageNaming, usage_act};
mod workspace_close;
pub(crate) use workspace_close::{WorkspaceCloseStatus, WorkspaceCloseText};
mod workspace_move;
pub(crate) use workspace_move::{MOVED_NAMES, StayedBehind, StayedReason};
mod workspace_setup;
pub(crate) use workspace_setup::{FieldError, SetupStage, SetupStatus, WorkspaceCreationPhase};
mod worktree_launch;
pub(crate) use shell::{
    CONFIRMATIONS_KEY_SLOT, MACHINES_KEY_SLOT, SESSIONS_KEY_SLOT, ShellBindings, ShellText,
};
pub use worktree_launch::WorktreeNotice;
pub(crate) use worktree_launch::{
    WorktreeAttempt, WorktreeDefaultBase, WorktreeDiscarded, WorktreeFieldError, WorktreeFiles,
    WorktreeFolderRefusal, WorktreeStage, WorktreeSubject, WorktreeSubmit, WorktreeWork,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Locale {
    EnUs,
    ZhCn,
}

/// The locale a process speaks when it reads no settings or its settings choose `system`: the
/// first non-empty `LC_ALL`, `LC_MESSAGES` or `LANG`, then the language tag
/// `windows_display_language` reads, which is `None` off Windows, then `en-US`.
pub fn select_locale(
    read_environment: impl FnMut(&str) -> Option<OsString>,
    windows_display_language: impl FnOnce() -> Option<String>,
) -> Locale {
    system_locale(read_environment, windows_display_language).0
}

/// Effective locale plus what selected it: the variable's name, `windows-display-language`, or
/// `default` when nothing names a language.
pub fn locale_source(
    read_environment: impl FnMut(&str) -> Option<OsString>,
    windows_display_language: impl FnOnce() -> Option<String>,
) -> (&'static str, &'static str) {
    let (locale, source) = system_locale(read_environment, windows_display_language);
    (locale_name(locale), source)
}

fn system_locale(
    mut read_environment: impl FnMut(&str) -> Option<OsString>,
    windows_display_language: impl FnOnce() -> Option<String>,
) -> (Locale, &'static str) {
    for name in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Some(value) = read_environment(name).filter(|value| !value.is_empty()) {
            return (locale_from_value(&value), name);
        }
    }
    windows_display_language().map_or((Locale::EnUs, "default"), |tag| {
        (
            locale_from_value(OsStr::new(&tag)),
            "windows-display-language",
        )
    })
}

pub(crate) const fn locale_name(locale: Locale) -> &'static str {
    match locale {
        Locale::EnUs => "en-US",
        Locale::ZhCn => "zh-CN",
    }
}

fn locale_from_value(value: &OsStr) -> Locale {
    let Some(value) = value.to_str() else {
        return Locale::EnUs;
    };
    let bytes = value.as_bytes();
    match (bytes.first(), bytes.get(1)) {
        (Some(first), Some(second))
            if first.eq_ignore_ascii_case(&b'z') && second.eq_ignore_ascii_case(&b'h') =>
        {
            Locale::ZhCn
        }
        _ => Locale::EnUs,
    }
}

/// Crate-internal `Locale` operations the application's tests drive.
#[cfg(any(test, feature = "test-support"))]
pub trait LocaleTestAccess {
    fn shell(self) -> ShellText<'static>;
}

#[cfg(any(test, feature = "test-support"))]
impl LocaleTestAccess for Locale {
    fn shell(self) -> ShellText<'static> {
        Locale::shell(self)
    }
}

/// Crate-internal `ShellText` copy the application's tests read.
#[cfg(any(test, feature = "test-support"))]
pub trait ShellTextTestAccess {
    fn too_small_notice(&self) -> &'static str;
}

#[cfg(any(test, feature = "test-support"))]
impl<'a> ShellTextTestAccess for ShellText<'a> {
    fn too_small_notice(&self) -> &'static str {
        self.too_small_notice
    }
}

#[cfg(test)]
mod tests;
