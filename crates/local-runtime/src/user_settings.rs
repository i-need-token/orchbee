//! User settings, the computer's in `config.toml` and each Session's in a file of its own: fatal
//! source boundaries, field-local admission, and edits that change only the keys they name.
// The settings model lives in `orchbee-user-settings`; these imports keep its module paths.
pub use orchbee_user_settings::SettingsError;
use orchbee_user_settings::{
    diagnostics, keys, notifications, reference, registry, sidebar_tokens, space_sidebar,
    terminal_colors, values,
};

use diagnostics::{DiagnosticsCollector, unknown_field};
pub use diagnostics::{
    MAXIMUM_SETTINGS_DIAGNOSTICS, SettingsDiagnostic, SettingsDiagnosticDisposition,
    SettingsDiagnostics,
};
pub use notifications::{
    MAXIMUM_AGENT_SOUND_OVERRIDES, MAXIMUM_NOTIFICATION_DELAY_SECONDS,
    MAXIMUM_NOTIFICATION_PROFILE_BYTES, NotificationSettings,
};
pub use sidebar_tokens::SidebarTokenStyle;
pub use space_sidebar::{
    MAXIMUM_SPACE_SIDEBAR_PROFILE_BYTES, SpaceSidebarSettings, SpaceSidebarToken,
    SpaceSidebarTokenKind,
};
mod computer;
mod desktop;
mod document;
mod editor;
mod launch_profiles;
mod snapshot;
mod terminal_defaults;
mod window_title;
mod wire;
mod worktrees;
#[cfg(windows)]
use crate::user_path::normalize_user_path;
use crate::{DataRoot, SessionName, user_path::USER_PATH_LIMIT};
pub use desktop::{DesktopTerminalSettings, MacosOptionAsAlt};
pub use editor::{
    MAXIMUM_SETTING_CHANGES, SettingChange, SettingChanges, SettingsEditError,
    copy_session_settings, edit_settings, edit_settings_at, restore_setting_default, set_setting,
};
pub use keys::{
    CommandSize, CustomCommand, CustomCommandAction, CustomCommandEntry, KeyChord, KeyOverride,
    KeySettings, KeyTrigger, trigger_label,
};
use orchbee_workbench_protocol::{
    UserSettingsValues, WorkbenchDirectoryPath, WorktreePathPattern, WorktreeReference,
};
pub use reference::{
    DefaultActionBindings, default_user_settings_toml, default_user_settings_toml_with_actions,
};
pub(crate) use registry::recognized_path;
use registry::user_config_has_child;
pub use registry::{
    MAXIMUM_STRUCTURED_ENTRIES, MAXIMUM_STRUCTURED_VALUE_BYTES, SETTING_KEYS, SETTING_PLATFORMS,
    Scalar, SettingCategory, SettingClients, SettingDefault, SettingEffect, SettingGroup,
    SettingKey, SettingOwner, SettingScope, SettingValue, find_setting,
};
pub use snapshot::{configuration_diagnostics, settings_snapshot};
use std::{
    ffi::OsString,
    io::Read,
    path::{Path, PathBuf},
};
pub use terminal_colors::{UnusableTerminalDefaults, UserColorThemes, UserTerminalColors};
pub use terminal_defaults::UserTerminalLaunchIntent;
pub use values::{UserSettingsField, settings_values, snapshot_values, value_changes};
pub use window_title::{DEFAULT_WINDOW_TITLE, WindowTitleTemplate};
pub use wire::{setting_changes, settings_refusal};
pub use worktrees::WorktreeRepository;

/// The Agent sidebar profile the configuration snapshot and `config check` carry. An Agent row is
/// one fixed line with nothing to configure, so the profile is constant: the one an empty file
/// published while the file could still describe Agent rows.
pub const AGENT_SIDEBAR_PROFILE: &str = r#"{"rows":null,"rows_by_agent":{},"row_gap":0}"#;

/// Largest `config.toml` the reader admits: room for every platform's launch profiles.
pub const MAXIMUM_USER_SETTINGS_BYTES: u64 = 2 * 1024 * 1024;
const LIMIT: u64 = MAXIMUM_USER_SETTINGS_BYTES;
mod channel;
pub use channel::set_update_channel;
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UserSettings {
    pub window_title: String,
    pub space_sidebar: SpaceSidebarSettings,
    pub notifications: NotificationSettings,
    pub keys: KeySettings,
    /// `config.toml`, which holds the computer's settings. A load that a file failed to read or
    /// parse names that file.
    pub path: Option<PathBuf>,
    pub exists: bool,
    /// Where the settings were read; every later read and edit of the same settings uses it.
    pub location: SettingsLocation,
    pub update_channel: UpdateChannel,
    pub update_channel_source: &'static str,
    pub cwd: Option<(DirectoryPolicy, Option<String>)>,
    /// Where new worktrees go: `worktrees.path` as written, else the pattern the earlier
    /// `worktrees.directory` stands for, else the default. A leading `~` stays, for display.
    pub worktree_path: WorktreePathPattern,
    /// [`Self::worktree_path`] with a leading `~` resolved to the home folder: the pattern a
    /// create without a path of its own follows.
    pub worktree_destination: WorktreePathPattern,
    /// Where a new branch starts when neither the create nor its repository names a base. A
    /// repository may lack it, so it never makes a create fail.
    pub worktree_base: Option<WorktreeReference>,
    pub worktree_repositories: Vec<WorktreeRepository>,
    /// Whether the Server may offer to answer an Agent's routine confirmations
    /// (`agents.auto_allow.offer`). No settings page shows it: a person's "no" to an offer turns
    /// it off, and the per-Agent setting stays theirs to turn on.
    pub auto_allow_offer: bool,
    /// The common values both Clients present, as the file gives them.
    pub values: UserSettingsValues,
    /// Settings only the desktop app applies.
    pub desktop: DesktopTerminalSettings,
    /// Each scalar key the file sets and the reader took as written, in the file's spelling.
    pub file_values: std::collections::BTreeMap<String, Scalar>,
    /// Every registered key the file sets.
    pub file_keys: std::collections::BTreeSet<String>,
}

#[derive(Clone, Debug, Default, Eq, PartialEq)]
/// One complete effective settings candidate and its bounded admission diagnostics.
pub struct UserSettingsLoad {
    /// Effective settings after field-local fallback.
    pub settings: UserSettings,
    /// Diagnostics describing every visible fallback, ignored field, or unsupported field.
    pub diagnostics: SettingsDiagnostics,
    /// Present when the file is not valid UTF-8 or TOML; `settings` then hold the defaults.
    pub syntax: Option<SettingsSyntaxError>,
    /// Why the file at the admitted location could not be read, such as `too-large`, when a
    /// Session start ([`read_startup_settings`]) took the defaults in its place.
    pub unreadable: Option<&'static str>,
}

/// Where `config.toml` stops being valid UTF-8 or TOML.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct SettingsSyntaxError {
    /// `invalid-utf8` or `invalid-toml`.
    pub reason: &'static str,
    /// One-based line of the first error.
    pub line: usize,
    /// One-based column, in characters, of the first error.
    pub column: usize,
}

impl SettingsSyntaxError {
    fn at(text: &str, offset: usize, reason: &'static str) -> Self {
        let offset = (0..=offset.min(text.len()))
            .rev()
            .find(|offset| text.is_char_boundary(*offset))
            .unwrap_or(0);
        let before = &text[..offset];
        let line_start = before.rfind('\n').map_or(0, |index| index + 1);
        Self {
            reason,
            line: before.matches('\n').count() + 1,
            column: before[line_start..].chars().count() + 1,
        }
    }
}

impl UserSettingsLoad {
    /// Refuse a file that does not parse, for callers that must not act on defaults in its place:
    /// `config check`, an explicit reload, and update operations.
    pub fn require_valid_syntax(self) -> Result<Self, SettingsError> {
        match self.syntax {
            Some(syntax) => Err(SettingsError::new("file", syntax.reason)),
            None => Ok(self),
        }
    }

    /// Keep `last_valid` in effect when the file no longer parses; the syntax error and its
    /// diagnostic stay visible.
    pub fn or_last_valid(mut self, last_valid: &UserSettings) -> Self {
        if self.syntax.is_some() {
            self.settings = UserSettings {
                path: self.settings.path,
                exists: self.settings.exists,
                location: self.settings.location,
                ..last_valid.clone()
            };
        }
        self
    }
}

impl std::ops::Deref for UserSettingsLoad {
    type Target = UserSettings;

    fn deref(&self) -> &Self::Target {
        &self.settings
    }
}

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum UpdateChannel {
    #[default]
    Stable,
    Preview,
}
impl UpdateChannel {
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Stable => "stable",
            Self::Preview => "preview",
        }
    }
}

impl Default for UserSettings {
    fn default() -> Self {
        Self {
            window_title: DEFAULT_WINDOW_TITLE.into(),
            space_sidebar: SpaceSidebarSettings::default(),
            notifications: NotificationSettings::default(),
            keys: KeySettings::default(),
            path: None,
            exists: false,
            location: SettingsLocation::default(),
            update_channel: UpdateChannel::Stable,
            update_channel_source: "default",
            cwd: None,
            worktree_path: WorktreePathPattern::default_pattern(),
            worktree_destination: WorktreePathPattern::default_pattern(),
            worktree_base: None,
            worktree_repositories: Vec::new(),
            auto_allow_offer: true,
            values: UserSettingsValues::default(),
            desktop: DesktopTerminalSettings::default(),
            file_values: std::collections::BTreeMap::new(),
            file_keys: std::collections::BTreeSet::new(),
        }
    }
}

/// Where the settings in effect for one Session live: `device`, `config.toml` at the data root,
/// holds the computer's keys, and the Session's own file the few that are its own. With no Session
/// file, `device` holds every key.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct SettingsLocation {
    /// `config.toml` at the data root, or the file `ORCHBEE_CONFIG_FILE` names; `None` when the
    /// environment names no home folder.
    pub device: Option<PathBuf>,
    /// Whether `ORCHBEE_CONFIG_FILE` named `device`.
    pub explicit: bool,
    /// The Session's own `sessions/<session>/config.toml`.
    pub session: Option<PathBuf>,
    /// Whether the Session reads its Session keys from `device` until `session` exists, as
    /// `default` and every Session that `session create` did not make do.
    pub inherits: bool,
}

impl SettingsLocation {
    /// One file that holds every key.
    pub fn single(path: Option<PathBuf>, explicit: bool) -> Self {
        Self {
            device: path,
            explicit,
            session: None,
            inherits: false,
        }
    }

    /// `session`'s settings beside `device`, the device file the environment names or an
    /// activating Client froze. An explicit file, no device file, or no Session gives one file that
    /// holds every key.
    pub fn with_session(
        device: Option<PathBuf>,
        explicit: bool,
        session: Option<&SessionName>,
        env: impl Fn(&str) -> Option<OsString>,
    ) -> Result<Self, SettingsError> {
        let Some(session) = session.filter(|_| device.is_some() && !explicit) else {
            return Ok(Self::single(device, explicit));
        };
        let root = DataRoot::resolve(&env)
            .map_err(|error| SettingsError::new(error.variable, error.reason))?;
        let file = root.session_config_file(session);
        if file
            .to_str()
            .is_none_or(|value| value.len() > USER_PATH_LIMIT)
        {
            return Err(SettingsError::new(DataRoot::variable(&env), "invalid-path"));
        }
        Ok(Self {
            device,
            explicit: false,
            session: Some(file),
            inherits: crate::record_migration::reads_shared_copies(&root, session),
        })
    }

    /// The file the Session's own keys are read from: its file, or `device` while the Session
    /// inherits and has none, or where one file holds every key.
    pub fn session_source(&self) -> Option<&Path> {
        self.session
            .as_deref()
            .filter(|file| !self.inherits || file.exists())
            .or(self.device.as_deref())
    }
}

/// Where `session`'s settings live, without opening a file: [`SettingsLocation::with_session`]
/// beside the device file the environment names. A home folder that is not set leaves no file.
pub fn settings_location(
    env: impl Fn(&str) -> Option<OsString>,
    session: Option<&SessionName>,
) -> Result<SettingsLocation, SettingsError> {
    match location(&env)? {
        Some((device, explicit)) => {
            SettingsLocation::with_session(Some(device), explicit, session, env)
        }
        None => Ok(SettingsLocation::default()),
    }
}

/// Resolve one complete effective configuration from the one file the environment names, which
/// holds every key, and its diagnostics. A file that is not valid UTF-8 or TOML yields the defaults
/// with [`UserSettingsLoad::syntax`] set; only an unreadable or oversized file, or an unusable
/// location, is an error.
pub fn read_user_settings(
    env: impl Fn(&str) -> Option<OsString>,
) -> Result<UserSettingsLoad, SettingsError> {
    let location = settings_location(&env, None)?;
    read_user_settings_at(&location, env)
}

/// The read that starts a Session, which must start whatever the file holds so the person has a
/// terminal to repair it: a file at an admitted location that is missing, unreadable or too large
/// gives the defaults there with [`UserSettingsLoad::unreadable`] set, as a file that does not
/// parse gives them with its syntax error. Only a location that cannot be admitted, such as a
/// relative `ORCHBEE_CONFIG_FILE`, is an error. It reads the one file the environment names.
pub fn read_startup_settings(
    env: impl Fn(&str) -> Option<OsString>,
) -> Result<UserSettingsLoad, SettingsError> {
    let location = settings_location(&env, None)?;
    read_startup_settings_at(&location, env)
}

/// [`read_startup_settings`] at a location an activating Client already admitted and froze. It
/// first writes what `config.toml` has to take over from the Sessions' files of an earlier release;
/// what cannot be written is in effect all the same, and a later start or edit writes it.
pub fn read_startup_settings_at(
    location: &SettingsLocation,
    env: impl Fn(&str) -> Option<OsString>,
) -> Result<UserSettingsLoad, SettingsError> {
    let _ = editor::take_over(location, &env);
    match read_at(location, &env) {
        Err(Unread { error, path }) if error.field == "file" => Ok(UserSettingsLoad {
            settings: UserSettings {
                exists: error.reason != "missing",
                path,
                location: location.clone(),
                ..UserSettings::default()
            },
            unreadable: Some(error.reason),
            ..UserSettingsLoad::default()
        }),
        read => read.map_err(|unread| unread.error),
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DirectoryPolicy {
    Follow,
    Home,
    Current,
    Workspace,
    Explicit,
}

/// `ORCHBEE_CONFIG_FILE` when set, otherwise `config.toml` in the data root. An explicit file
/// moves only the settings, and holds every key for every Session; every other record stays in the
/// data root. A home folder that is not set leaves no location, which activation reports with the
/// variable that should supply it.
fn location(
    env: &impl Fn(&str) -> Option<OsString>,
) -> Result<Option<(PathBuf, bool)>, SettingsError> {
    let (path, field, explicit) = if let Some(value) = env("ORCHBEE_CONFIG_FILE") {
        let field = "ORCHBEE_CONFIG_FILE";
        // The same absolute-path admission as `ORCHBEE_HOME`, in this host's path form.
        let path = crate::data_root::admit_absolute(&value, field)
            .map_err(|_| SettingsError::new(field, "invalid-path"))?;
        (path, field, true)
    } else {
        match DataRoot::resolve(env) {
            Ok(root) => (root.config_file(), DataRoot::variable(env), false),
            Err(error) if error.reason == "missing" => return Ok(None),
            Err(error) => return Err(SettingsError::new(error.variable, error.reason)),
        }
    };
    if path
        .to_str()
        .is_none_or(|value| value.len() > USER_PATH_LIMIT)
    {
        return Err(SettingsError::new(field, "invalid-path"));
    }
    Ok(Some((path, explicit)))
}

/// The shared settings location without opening the file or applying runtime settings; absence
/// remains explicit. Records other than settings derive from the data root, never from this path.
pub fn user_settings_path(
    env: impl Fn(&str) -> Option<OsString>,
) -> Result<Option<PathBuf>, SettingsError> {
    location(&env).map(|location| location.map(|(path, _)| path))
}

/// Explicit reload keeps the admitted startup location, including default-file absence semantics.
pub fn read_user_settings_at(
    location: &SettingsLocation,
    env: impl Fn(&str) -> Option<OsString>,
) -> Result<UserSettingsLoad, SettingsError> {
    read_at(location, &env).map_err(|unread| unread.error)
}

/// Why a read failed, and the file it failed on.
struct Unread {
    error: SettingsError,
    path: Option<PathBuf>,
}

/// The settings at `location`, `config.toml` with what it has to take over from an earlier release.
/// A Session without its own file reads `config.toml` whole when it inherits, and has the defaults
/// for its Session keys otherwise.
fn read_at(
    location: &SettingsLocation,
    env: &impl Fn(&str) -> Option<OsString>,
) -> Result<UserSettingsLoad, Unread> {
    let Some(device) = location.device.as_deref() else {
        if location.explicit {
            return Err(Unread {
                error: SettingsError::new("file", "invalid-path"),
                path: None,
            });
        }
        return Ok(UserSettingsLoad::default());
    };
    let failed = |path: &Path| {
        let path = path.to_owned();
        move |error| Unread {
            error,
            path: Some(path),
        }
    };
    let read_device = || read_bytes(device, location.explicit).map_err(failed(device));
    let device_bytes = match (&location.session, DataRoot::resolve(env)) {
        (Some(_), Ok(root)) => computer::read(&root, read_device)?.text,
        _ => read_device()?,
    };
    let mut load = match location.session.as_deref() {
        None => whole(device, device_bytes, env),
        Some(session) => match read_bytes(session, false).map_err(failed(session))? {
            None if location.inherits => whole(device, device_bytes, env),
            session_bytes => combine((device, device_bytes), (session, session_bytes), env),
        },
    };
    load.settings.location = location.clone();
    Ok(load)
}

/// The file's bytes, `None` when a file that is not explicit does not exist.
fn read_bytes(path: &Path, explicit: bool) -> Result<Option<Vec<u8>>, SettingsError> {
    let file = match std::fs::File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound && !explicit => {
            return Ok(None);
        }
        Err(error) => {
            return Err(SettingsError::new(
                "file",
                if error.kind() == std::io::ErrorKind::NotFound {
                    "missing"
                } else if std::fs::metadata(path).is_ok_and(|metadata| !metadata.is_file()) {
                    "not-file"
                } else {
                    "io-error"
                },
            ));
        }
    };
    let metadata = file
        .metadata()
        .map_err(|_| SettingsError::new("file", "io-error"))?;
    if !metadata.is_file() {
        return Err(SettingsError::new("file", "not-file"));
    }
    if metadata.len() > LIMIT {
        return Err(SettingsError::new("file", "too-large"));
    }
    let mut bytes = Vec::new();
    file.take(LIMIT + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| SettingsError::new("file", "io-error"))?;
    if bytes.len() as u64 > LIMIT {
        return Err(SettingsError::new("file", "too-large"));
    }
    Ok(Some(bytes))
}

/// One file that holds every key; a missing file gives the defaults.
fn whole(
    path: &Path,
    bytes: Option<Vec<u8>>,
    env: &impl Fn(&str) -> Option<OsString>,
) -> UserSettingsLoad {
    match bytes {
        Some(bytes) => parse_bytes(&bytes, path, env),
        None => UserSettingsLoad {
            settings: UserSettings {
                path: Some(path.to_owned()),
                ..UserSettings::default()
            },
            ..UserSettingsLoad::default()
        },
    }
}

/// A Session that keeps its own file: its own keys from there, or the defaults while the file is
/// missing, and every other key from `config.toml`. A computer's key in the Session's file is
/// reported as `device-setting` and ignored, in silence where an earlier release left it, and either
/// file failing to parse fails the load. A relative path resolves against the folder of
/// `config.toml`, so a key keeps its meaning in either file.
fn combine(
    (device, device_bytes): (&Path, Option<Vec<u8>>),
    (session, session_bytes): (&Path, Option<Vec<u8>>),
    env: &impl Fn(&str) -> Option<OsString>,
) -> UserSettingsLoad {
    let exists = device_bytes.is_some();
    let device_table = match table(&device_bytes.unwrap_or_default()) {
        Ok(table) => table,
        Err(syntax) => return unparsed(device, syntax),
    };
    let session_table = match table(&session_bytes.unwrap_or_default()) {
        Ok(table) => table,
        Err(syntax) => return unparsed(session, syntax),
    };
    let mut beside = DiagnosticsCollector::default();
    report_unknown(&device_table, "", &mut beside);
    report_unknown(&session_table, "", &mut beside);
    let mut merged = toml::Table::new();
    for key in placed(&device_table) {
        if key.setting.owner == SettingOwner::Device {
            place(&mut merged, &key.segments, key.value.clone());
        }
    }
    for key in placed(&session_table) {
        if key.setting.owner == SettingOwner::Session {
            place(&mut merged, &key.segments, key.value.clone());
        } else if !computer::moved(key.setting) {
            beside.push(
                key.setting.path,
                "device-setting",
                SettingsDiagnosticDisposition::Ignored,
            );
        }
    }
    let mut load = parse_table(&merged, device, env, beside);
    load.settings.exists = exists;
    load
}

/// A registered key that a settings file sets.
struct Placed<'a> {
    segments: Vec<&'a str>,
    setting: &'static SettingKey,
    value: &'a toml::Value,
}

/// Every registered key `table` sets.
fn placed(table: &toml::Table) -> Vec<Placed<'_>> {
    fn walk<'a>(table: &'a toml::Table, parent: &[&'a str], found: &mut Vec<Placed<'a>>) {
        for (key, value) in table {
            let segments = [parent, &[key.as_str()]].concat();
            if let Some(setting) = find_setting(&segments) {
                found.push(Placed {
                    segments,
                    setting,
                    value,
                });
            } else if let Some(child) = value.as_table() {
                walk(child, &segments, found);
            }
        }
    }
    let mut found = Vec::new();
    walk(table, &[], &mut found);
    found
}

/// The value at `segments`, absent when a table on the way is missing or is not a table.
fn lookup<'a>(table: &'a toml::Table, segments: &[&str]) -> Option<&'a toml::Value> {
    let (last, parents) = segments.split_last()?;
    let mut table = table;
    for segment in parents {
        table = table.get(*segment)?.as_table()?;
    }
    table.get(*last)
}

/// Places `value` at `segments`, unless a value on the way is not a table; that value keeps its
/// own diagnostic.
fn place(table: &mut toml::Table, segments: &[&str], value: toml::Value) {
    let Some((last, parents)) = segments.split_last() else {
        return;
    };
    let mut table = table;
    for segment in parents {
        let child = table
            .entry((*segment).to_owned())
            .or_insert_with(|| toml::Value::Table(toml::Table::new()));
        let Some(child) = child.as_table_mut() else {
            return;
        };
        table = child;
    }
    table.insert((*last).to_owned(), value);
}

/// The file's table, or where it stops being valid UTF-8 or TOML.
fn table(bytes: &[u8]) -> Result<toml::Table, SettingsSyntaxError> {
    let text = std::str::from_utf8(bytes).map_err(|error| {
        let valid = std::str::from_utf8(&bytes[..error.valid_up_to()]).unwrap_or_default();
        SettingsSyntaxError::at(valid, valid.len(), "invalid-utf8")
    })?;
    toml::from_str(text).map_err(|error: toml::de::Error| {
        let offset = error.span().map_or(0, |span| span.start);
        SettingsSyntaxError::at(text, offset, "invalid-toml")
    })
}

/// The settings `bytes` give for the file at `path`, whose folder relative paths resolve against.
fn parse_bytes(
    bytes: &[u8],
    path: &Path,
    env: &impl Fn(&str) -> Option<OsString>,
) -> UserSettingsLoad {
    match table(bytes) {
        Ok(table) => parse_table(&table, path, env, DiagnosticsCollector::default()),
        Err(syntax) => unparsed(path, syntax),
    }
}

/// The defaults in place of a file that does not parse, with one diagnostic naming the file.
fn unparsed(path: &Path, syntax: SettingsSyntaxError) -> UserSettingsLoad {
    let mut diagnostics = DiagnosticsCollector::default();
    diagnostics.push(
        "file",
        syntax.reason,
        SettingsDiagnosticDisposition::Defaulted,
    );
    UserSettingsLoad {
        settings: UserSettings {
            path: Some(path.to_owned()),
            exists: true,
            ..UserSettings::default()
        },
        diagnostics: diagnostics.finish(),
        syntax: Some(syntax),
        unreadable: None,
    }
}

#[cfg(test)]
fn parse(text: &str, path: &Path, env: &impl Fn(&str) -> Option<OsString>) -> UserSettingsLoad {
    parse_bytes(text.as_bytes(), path, env)
}

/// The settings `table` gives for the file at `path`, whose folder relative paths resolve against,
/// and their diagnostics with those the caller found `beside` them.
fn parse_table(
    table: &toml::Table,
    path: &Path,
    env: &impl Fn(&str) -> Option<OsString>,
    beside: DiagnosticsCollector,
) -> UserSettingsLoad {
    let mut diagnostics = DiagnosticsCollector::default();
    let mut settings = UserSettings {
        path: Some(path.to_owned()),
        exists: true,
        ..UserSettings::default()
    };
    report_unknown(table, "", &mut diagnostics);
    let mut fields = Fields {
        root: table,
        diagnostics: &mut diagnostics,
    };
    parse_appearance(&mut fields, &mut settings);
    parse_terminal(&mut fields, &mut settings, path, env);
    parse_worktree_path(&mut fields, &mut settings, path, env);
    settings.worktree_base = fields
        .text("worktrees.base")
        .and_then(|text| WorktreeReference::parse(&text).ok());
    if let Some(value) = fields.value("worktrees.repositories") {
        match worktrees::parse(value, path, env) {
            Ok(repositories) => settings.worktree_repositories = repositories,
            Err(reason) => fields.push("worktrees.repositories", reason),
        }
    }
    if let Some(value) = fields.value("update.channel") {
        match value.as_str() {
            Some("stable") => {
                settings.update_channel = UpdateChannel::Stable;
                settings.update_channel_source = "file";
            }
            Some("preview") => {
                settings.update_channel = UpdateChannel::Preview;
                settings.update_channel_source = "file";
            }
            Some(_) => fields.push("update.channel", "invalid-channel"),
            None => fields.push("update.channel", "wrong-type"),
        }
    }
    if let Some(offer) = fields.boolean("agents.auto_allow.offer") {
        settings.auto_allow_offer = offer;
    }
    let launch_profiles = launch_profiles::parse(&mut fields);
    let lookup = std::cell::RefCell::new(&mut fields);
    settings.values = settings_values(|path| lookup.borrow_mut().scalar(path), launch_profiles);
    settings.desktop = DesktopTerminalSettings::parse(&mut fields);
    if let Some(notifications) = table.get("notifications").and_then(toml::Value::as_table) {
        settings.notifications =
            NotificationSettings::parse_lenient(notifications, &mut diagnostics);
    }
    if let Some(keys) = table.get("keys") {
        settings.keys = KeySettings::parse_lenient(keys, &mut diagnostics);
    }
    (settings.file_values, settings.file_keys) = snapshot::file_keys(table, &mut diagnostics);
    diagnostics.absorb(beside);
    UserSettingsLoad {
        settings,
        diagnostics: diagnostics.finish(),
        syntax: None,
        unreadable: None,
    }
}

/// Report every key the registry does not know, and every registered table holding a value that
/// is not a table. A registered key's own value is left to its admission.
fn report_unknown(table: &toml::Table, parent: &str, diagnostics: &mut DiagnosticsCollector) {
    for (key, value) in table {
        if !user_config_has_child(parent, key) {
            diagnostics.push(
                unknown_field(parent, key),
                "unknown-key",
                SettingsDiagnosticDisposition::Ignored,
            );
            continue;
        }
        let segments: Vec<&str> = parent
            .split('.')
            .filter(|segment| !segment.is_empty())
            .chain([key.as_str()])
            .collect();
        if registry::find_setting(&segments).is_some() {
            continue;
        }
        let path = segments.join(".");
        match value.as_table() {
            Some(child) => report_unknown(child, &path, diagnostics),
            None => diagnostics.push(path, "wrong-type", SettingsDiagnosticDisposition::Defaulted),
        }
    }
}

/// Registry-typed reads from one parsed file; every refused value leaves its default and a
/// diagnostic.
/// `worktrees.path`, else the pattern the earlier `worktrees.directory` stands for: that folder,
/// then the repository's folder name and the branch's. A malformed earlier key is still reported
/// while the newer one decides.
fn parse_worktree_path(
    fields: &mut Fields<'_>,
    settings: &mut UserSettings,
    base: &Path,
    env: &impl Fn(&str) -> Option<OsString>,
) {
    let directory = fields.value("worktrees.directory").and_then(|value| {
        let candidate = value
            .as_str()
            .ok_or(SettingsError::new("worktrees.directory", "wrong-type"))
            .and_then(|value| normalize(value, base, env, "worktrees.directory"))
            .and_then(|folder| {
                WorkbenchDirectoryPath::parse(&folder)
                    .ok()
                    .and_then(|folder| WorktreePathPattern::under(&folder).ok())
                    .ok_or(SettingsError::new("worktrees.directory", "invalid-path"))
            });
        candidate.map_err(|error| fields.push_error(&error)).ok()
    });
    let written = fields
        .text("worktrees.path")
        .and_then(|text| WorktreePathPattern::parse(&text).ok())
        .and_then(|pattern| {
            if !pattern.starts_at_home() {
                return Some((pattern.clone(), pattern));
            }
            // Only the home folder resolves here: a relative pattern starts in each repository.
            let resolved = normalize(pattern.as_str(), base, env, "worktrees.path")
                .ok()
                .and_then(|text| WorktreePathPattern::parse(&text).ok());
            if resolved.is_none() {
                fields.push("worktrees.path", "invalid-path");
            }
            resolved.map(|resolved| (pattern, resolved))
        });
    if let Some((pattern, resolved)) = written {
        settings.worktree_path = pattern;
        settings.worktree_destination = resolved;
    } else if let Some(pattern) = directory {
        settings.worktree_path = pattern.clone();
        settings.worktree_destination = pattern;
    }
}

struct Fields<'a> {
    root: &'a toml::Table,
    diagnostics: &'a mut DiagnosticsCollector,
}

impl<'a> Fields<'a> {
    /// The value at a dotted path whose segments are plain names; absent when any table on the
    /// way is missing or is not a table.
    fn value(&self, path: &str) -> Option<&'a toml::Value> {
        let mut segments = path.split('.');
        let mut value = self.root.get(segments.next()?)?;
        for segment in segments {
            value = value.as_table()?.get(segment)?;
        }
        Some(value)
    }

    fn push(&mut self, field: impl Into<String>, reason: &'static str) {
        self.diagnostics
            .push(field, reason, SettingsDiagnosticDisposition::Defaulted);
    }

    fn push_error(&mut self, error: &SettingsError) {
        self.diagnostics
            .push_error(error, SettingsDiagnosticDisposition::Defaulted);
    }

    /// The admitted value of one registered key, or `None` when it is absent or refused.
    fn scalar(&mut self, path: &str) -> Option<Scalar> {
        let segments: Vec<&str> = path.split('.').collect();
        let setting = registry::find_setting(&segments)?;
        let value = self.value(path)?;
        match setting.admit(value) {
            Ok(scalar) => Some(scalar),
            Err(reason) => {
                self.push(path.to_owned(), reason);
                None
            }
        }
    }

    fn boolean(&mut self, path: &str) -> Option<bool> {
        match self.scalar(path)? {
            Scalar::Boolean(value) => Some(value),
            Scalar::Integer(_) | Scalar::Text(_) => None,
        }
    }

    fn integer(&mut self, path: &str) -> Option<i64> {
        match self.scalar(path)? {
            Scalar::Integer(value) => Some(value),
            Scalar::Boolean(_) | Scalar::Text(_) => None,
        }
    }

    fn text(&mut self, path: &str) -> Option<String> {
        match self.scalar(path)? {
            Scalar::Text(value) => Some(value),
            Scalar::Boolean(_) | Scalar::Integer(_) => None,
        }
    }
}

fn parse_appearance(fields: &mut Fields<'_>, settings: &mut UserSettings) {
    if let Some(value) = fields.text("appearance.window_title") {
        match WindowTitleTemplate::parse(&value) {
            Ok(_) => settings.window_title = value,
            Err(reason) => fields.push("appearance.window_title", reason),
        }
    }
    if let Some(value) = fields.value("appearance.sidebar.workspaces") {
        match SpaceSidebarSettings::parse(&registered_only(value, "appearance.sidebar.workspaces"))
        {
            Ok(profile) => settings.space_sidebar = profile,
            Err(error) => fields.push_error(&error),
        }
    }
}

/// A table without the keys the registry does not know; those are reported as unknown already.
fn registered_only(value: &toml::Value, table_path: &str) -> toml::Value {
    let Some(table) = value.as_table() else {
        return value.clone();
    };
    let mut admitted = table.clone();
    admitted.retain(|key, _| user_config_has_child(table_path, key));
    toml::Value::Table(admitted)
}

fn parse_terminal(
    fields: &mut Fields<'_>,
    settings: &mut UserSettings,
    path: &Path,
    env: &impl Fn(&str) -> Option<OsString>,
) {
    let Some(value) = fields.value("terminal.new_cwd") else {
        return;
    };
    let Some(value) = value.as_str() else {
        fields.push("terminal.new_cwd", "wrong-type");
        return;
    };
    let candidate = match value.trim() {
        "" | "follow" => Ok((DirectoryPolicy::Follow, None)),
        "home" => Ok((DirectoryPolicy::Home, None)),
        "current" => Ok((DirectoryPolicy::Current, None)),
        "workspace" => Ok((DirectoryPolicy::Workspace, None)),
        _ => normalize(value, path, env, "terminal.new_cwd")
            .map(|value| (DirectoryPolicy::Explicit, Some(value))),
    };
    match candidate {
        Ok(candidate) => settings.cwd = Some(candidate),
        Err(error) => fields.push_error(&error),
    }
}

fn normalize(
    value: &str,
    file: &Path,
    env: &impl Fn(&str) -> Option<OsString>,
    field: &'static str,
) -> Result<String, SettingsError> {
    if value.trim().is_empty() {
        return Err(SettingsError::new(field, "invalid-path"));
    }
    host_path(value, file, env)
        // The Session publishes only paths every creation consumer admits.
        .filter(|value| orchbee_workbench_protocol::WorkbenchDirectoryPath::parse(value).is_ok())
        .ok_or(SettingsError::new(field, "invalid-path"))
}

/// Windows takes its own path grammar: a drive-absolute path, `~` under the user's profile, or a
/// path relative to the settings file's folder.
#[cfg(windows)]
fn host_path(value: &str, file: &Path, env: &impl Fn(&str) -> Option<OsString>) -> Option<String> {
    normalize_user_path(value, env, || {
        let file = file.to_str().ok_or(std::io::ErrorKind::InvalidData)?;
        let end = file
            .rfind(['/', '\\'])
            .ok_or(std::io::ErrorKind::NotFound)?;
        let parent = if end > 0 && file.as_bytes().get(end - 1) == Some(&b':') {
            &file[..=end]
        } else {
            &file[..end]
        };
        Ok(PathBuf::from(parent))
    })
    .ok()
}

/// macOS and Linux take their own path grammar: an absolute path as written, `~` or `~/...` under
/// `HOME`, or a path relative to the settings file's folder, resolved lexically. A Windows drive
/// or share path is not one of them.
#[cfg(not(windows))]
fn host_path(value: &str, file: &Path, env: &impl Fn(&str) -> Option<OsString>) -> Option<String> {
    crate::normalize_posix_user_path(value, env, || {
        file.parent()
            .map(Path::to_path_buf)
            .ok_or(std::io::ErrorKind::NotFound.into())
    })
    .ok()
}

#[cfg(test)]
mod tests;
