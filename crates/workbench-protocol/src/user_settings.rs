//! The typed view of the common settings both Clients present, and the value types its fields
//! use. `orchbee-local-runtime` builds it from `config.toml` keys or a settings snapshot; this
//! crate owns only the types and their bounds.
use crate::agent_start::{UserAgentLaunchSettings, parse_agent_arguments};
use serde::{Deserialize, Serialize};
mod launch;
pub use launch::{UserLaunchCommand, UserLaunchField, UserLaunchProfile, UserLaunchProfiles};

/// Locale selection remains local to this device; System follows the client's declared locale inputs.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub enum SettingsLocale {
    #[default]
    #[serde(rename = "system")]
    System,
    #[serde(rename = "en-US")]
    EnUs,
    #[serde(rename = "zh-CN")]
    ZhCn,
    #[serde(rename = "zh-TW")]
    ZhTw,
    #[serde(rename = "ja-JP")]
    JaJp,
    #[serde(rename = "ko-KR")]
    KoKr,
    #[serde(rename = "de-DE")]
    DeDe,
    #[serde(rename = "es-ES")]
    EsEs,
    #[serde(rename = "fr-FR")]
    FrFr,
    #[serde(rename = "pt-BR")]
    PtBr,
    #[serde(rename = "pt-PT")]
    PtPt,
}

impl SettingsLocale {
    /// The locale the TUI, the CLI and the Server write their own copy in. They ship English and
    /// Simplified Chinese; every other locale the Desktop and web Clients ship reads English there.
    #[must_use]
    pub const fn native_copy(self) -> NativeCopyLocale {
        match self {
            Self::System => NativeCopyLocale::System,
            Self::ZhCn => NativeCopyLocale::ZhCn,
            Self::EnUs
            | Self::ZhTw
            | Self::JaJp
            | Self::KoKr
            | Self::DeDe
            | Self::EsEs
            | Self::FrFr
            | Self::PtBr
            | Self::PtPt => NativeCopyLocale::EnUs,
        }
    }
}

/// [`SettingsLocale`] narrowed to the languages native copy ships.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum NativeCopyLocale {
    System,
    EnUs,
    ZhCn,
}

/// System follows host appearance without pretending the client can change its host.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ApplicationAppearance {
    System,
    Light,
    Dark,
}

/// These change default colors only; explicit application colors retain their terminal authority.
/// Theme takes the active theme's canvas colors, Host the host's own defaults where a Client has
/// a host to follow, and Custom the custom pair.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum TerminalDisplayAppearance {
    Theme,
    Host,
    Custom,
}

/// The longest admitted color-theme id, in bytes.
const MAXIMUM_COLOR_THEME_ID_BYTES: usize = 64;

/// The default prompt Orchbee submits after a supported Agent's quota resets.
pub const DEFAULT_QUOTA_RESUME_PROMPT: &str = "continue";
pub const MAXIMUM_QUOTA_RESUME_PROMPT_BYTES: usize = 1024;

/// A bounded line of prompt text. Codex treats leading / and ! as command prefixes.
pub fn valid_quota_resume_prompt(value: &str) -> bool {
    let text = value.trim();
    !text.is_empty()
        && !text.starts_with(['/', '!'])
        && value.len() <= MAXIMUM_QUOTA_RESUME_PROMPT_BYTES
        && !value
            .chars()
            .any(|character| character.is_control() || matches!(character, '\u{2028}' | '\u{2029}'))
}

/// Hidden means no attachment currently presents the Agent's terminal in a focused client.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum AgentReminderMode {
    Never,
    Hidden,
}

/// Completion reminders use the same duration threshold in both clients.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum CompletionReminderMode {
    Never,
    Unfocused,
    Always,
}

/// One complete set of common setting values. Every field admits only values within its bounds,
/// so a value built from untrusted input passes [`Self::is_valid`] before anything uses it.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct UserSettingsValues {
    pub locale: SettingsLocale,
    pub application_theme: ApplicationAppearance,
    /// The color-theme id of the light slot. Any well-formed id is admitted; a Client or Worker
    /// resolves one this build does not ship to the Orchbee theme of the slot's polarity.
    #[serde(default = "default_light_theme", deserialize_with = "color_theme_id")]
    pub light_theme: String,
    /// The color-theme id of the dark slot, admitted and resolved like `light_theme`.
    #[serde(default = "default_dark_theme", deserialize_with = "color_theme_id")]
    pub dark_theme: String,
    pub terminal_display_theme: TerminalDisplayAppearance,
    #[serde(deserialize_with = "color_value")]
    pub custom_foreground: String,
    #[serde(deserialize_with = "color_value")]
    pub custom_background: String,
    pub copy_on_select: bool,
    /// Whether closing a Tab, a set of Tabs, a Panel or a child terminal asks before it ends what
    /// may still run there.
    #[serde(default = "default_confirm_close")]
    pub confirm_close: bool,
    /// Whether a restart brings terminals back as they were: the Server records supported Agent
    /// sessions in its checkpoint and resumes them in their Panels, and keeps every other
    /// terminal's recent output beside the checkpoint and shows it again.
    #[serde(default = "default_restore_terminals")]
    pub restore_terminals: bool,
    pub agent_notification_mode: AgentReminderMode,
    pub completion_reminder_mode: CompletionReminderMode,
    #[serde(deserialize_with = "minimum_seconds")]
    pub completion_reminder_minimum_seconds: u16,
    pub sound_enabled: bool,
    #[serde(deserialize_with = "scrollback_bytes")]
    pub scrollback_bytes: u32,
    /// Whether the Server downloads new versions in the background. A version already downloaded
    /// still offers Update when this is off.
    #[serde(default = "default_automatic_updates")]
    pub automatic_updates: bool,
    /// Whether the Server answers Claude Code's routine confirmations for the person.
    #[serde(default)]
    pub auto_allow_claude: bool,
    /// Whether the Server answers Codex's routine confirmations for the person.
    #[serde(default)]
    pub auto_allow_codex: bool,
    /// Whether the Server answers Gemini CLI's routine confirmations for the person.
    #[serde(default)]
    pub auto_allow_gemini: bool,
    /// Whether the Server answers OpenCode's routine confirmations for the person.
    #[serde(default)]
    pub auto_allow_opencode: bool,
    /// Whether Orchbee submits a prompt when a supported Agent's quota resets.
    #[serde(default)]
    pub quota_resume_enabled: bool,
    #[serde(default = "default_quota_resume_prompt")]
    pub quota_resume_prompt: String,
    /// Per-provider preferences for new Agent starts made through Orchbee.
    #[serde(default)]
    pub agent_launch: UserAgentLaunchSettings,
    pub launch_profiles: UserLaunchProfiles,
}
impl Default for UserSettingsValues {
    fn default() -> Self {
        Self {
            locale: SettingsLocale::System,
            application_theme: ApplicationAppearance::System,
            light_theme: default_light_theme(),
            dark_theme: default_dark_theme(),
            terminal_display_theme: TerminalDisplayAppearance::Theme,
            custom_foreground: "#141414".into(),
            custom_background: "#fcfcfc".into(),
            copy_on_select: false,
            confirm_close: true,
            restore_terminals: true,
            agent_notification_mode: AgentReminderMode::Never,
            completion_reminder_mode: CompletionReminderMode::Never,
            completion_reminder_minimum_seconds: 5,
            sound_enabled: false,
            scrollback_bytes: 10_000_000,
            automatic_updates: true,
            auto_allow_claude: false,
            auto_allow_codex: false,
            auto_allow_gemini: false,
            auto_allow_opencode: false,
            quota_resume_enabled: false,
            quota_resume_prompt: default_quota_resume_prompt(),
            agent_launch: UserAgentLaunchSettings::new(),
            launch_profiles: UserLaunchProfiles::default(),
        }
    }
}
impl UserSettingsValues {
    /// Whether every value is within its bounds; checked wherever values cross a trust boundary.
    pub fn is_valid(&self) -> bool {
        valid_color(&self.custom_foreground)
            && valid_color(&self.custom_background)
            && valid_color_theme_id(&self.light_theme)
            && valid_color_theme_id(&self.dark_theme)
            && (1..=3600).contains(&self.completion_reminder_minimum_seconds)
            && self.scrollback_bytes <= 1_000_000_000
            && valid_quota_resume_prompt(&self.quota_resume_prompt)
            && self.agent_launch.iter().all(|(provider, launch)| {
                (!launch.yolo || provider.yolo_flag().is_some())
                    && parse_agent_arguments(&launch.arguments).is_ok()
            })
            && self.launch_profiles.is_valid()
    }
}

fn default_quota_resume_prompt() -> String {
    DEFAULT_QUOTA_RESUME_PROMPT.into()
}

fn color_value<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if valid_color(&value) {
        Ok(value)
    } else {
        Err(serde::de::Error::custom("invalid color"))
    }
}
fn valid_color(value: &str) -> bool {
    value.len() == 7
        && value.starts_with('#')
        && value.as_bytes()[1..]
            .iter()
            .all(|byte| byte.is_ascii_digit() || matches!(byte, b'a'..=b'f'))
}
fn default_light_theme() -> String {
    "orchbee-light".into()
}
fn default_dark_theme() -> String {
    "orchbee-dark".into()
}
fn default_confirm_close() -> bool {
    true
}
fn default_restore_terminals() -> bool {
    true
}
fn default_automatic_updates() -> bool {
    true
}
fn color_theme_id<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<String, D::Error> {
    let value = String::deserialize(deserializer)?;
    if valid_color_theme_id(&value) {
        Ok(value)
    } else {
        Err(serde::de::Error::custom("invalid color theme id"))
    }
}
/// Lowercase kebab-case, as theme files spell their ids, within the byte bound.
fn valid_color_theme_id(value: &str) -> bool {
    value.len() <= MAXIMUM_COLOR_THEME_ID_BYTES
        && !value.is_empty()
        && value.split('-').all(|part| {
            !part.is_empty()
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit())
        })
}
fn minimum_seconds<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<u16, D::Error> {
    let value = u16::deserialize(deserializer)?;
    if (1..=3600).contains(&value) {
        Ok(value)
    } else {
        Err(serde::de::Error::custom("invalid reminder duration"))
    }
}
fn scrollback_bytes<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<u32, D::Error> {
    let value = u32::deserialize(deserializer)?;
    if value <= 1_000_000_000 {
        Ok(value)
    } else {
        Err(serde::de::Error::custom("invalid scrollback budget"))
    }
}
