// The editor's rules are the evidence settings pages and scripts rely on: only the named keys
// change and all of them or none do, the rest of the person's text survives, a broken file is never
// written, a concurrent edit is not lost, and links and held files are treated truthfully.
use super::*;
use std::sync::atomic::{AtomicU64, Ordering};

struct Fixture(PathBuf);

impl Fixture {
    fn new() -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let path = crate::test_temporary_directory().join(format!(
            "orchbee-settings-editor-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&path).unwrap();
        Self(path)
    }

    fn root(&self) -> PathBuf {
        self.0.join("root")
    }

    fn file(&self) -> PathBuf {
        self.root().join("config.toml")
    }

    fn env(&self) -> impl Fn(&str) -> Option<OsString> + '_ {
        |name| (name == "ORCHBEE_HOME").then(|| self.root().into_os_string())
    }

    fn write(&self, text: &str) {
        fs::create_dir_all(self.root()).unwrap();
        fs::write(self.file(), text).unwrap();
    }

    fn text(&self) -> String {
        fs::read_to_string(self.file()).unwrap()
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        if let Ok(metadata) = fs::metadata(self.file()) {
            let mut permissions = metadata.permissions();
            #[allow(clippy::permissions_set_readonly_false)]
            permissions.set_readonly(false);
            let _ = fs::set_permissions(self.file(), permissions);
        }
        fs::remove_dir_all(&self.0).unwrap();
    }
}

fn string(value: &str) -> toml::Value {
    toml::Value::String(value.into())
}

fn key(path: &str) -> Vec<String> {
    path.split('.').map(str::to_owned).collect()
}

fn set(path: &str, value: toml::Value) -> SettingChange {
    SettingChange::Set {
        key: key(path),
        value,
    }
}

fn changes(changes: Vec<SettingChange>) -> SettingChanges {
    SettingChanges::new(changes).unwrap()
}

/// This platform's launch-profile keys and a profile array whose program path is absolute here.
fn profiles(id: &str) -> (String, String, toml::Value) {
    let platform = super::super::registry::current_platform();
    let executable = if cfg!(windows) {
        r"C:\\Program Files\\PowerShell\\7\\pwsh.exe"
    } else {
        "/usr/bin/pwsh"
    };
    let value = toml::from_str::<toml::Table>(&format!(
        "p = [{{ id = '{id}', kind = 'custom-executable', executable = \"{executable}\", arguments = ['-NoLogo'] }}]"
    ))
    .unwrap()["p"]
        .clone();
    (
        format!("terminal.profiles.{platform}"),
        format!("terminal.default_profile.{platform}"),
        value,
    )
}

#[test]
fn set_changes_only_its_key_and_keeps_comments_order_and_unknown_keys() {
    let fixture = Fixture::new();
    let original = "# my settings\n[terminal]\n# keep this\nrestore_after_restart = true # inline note\nnew_cwd = 'home'\n\n[mystery]\nanswer = 42\n";
    fixture.write(original);
    set_setting(
        &["terminal", "restore_after_restart"],
        &toml::Value::Boolean(false),
        fixture.env(),
    )
    .unwrap();
    assert_eq!(
        fixture.text(),
        original.replace(
            "restore_after_restart = true",
            "restore_after_restart = false"
        )
    );
    set_setting(&["appearance", "mode"], &string("dark"), fixture.env()).unwrap();
    let text = fixture.text();
    assert!(text.starts_with(&original.replace("= true", "= false")));
    assert!(text.ends_with("[appearance]\nmode = \"dark\"\n"), "{text}");
    let load = crate::read_user_settings(fixture.env()).unwrap();
    assert!(!load.values.restore_terminals);
    assert!(
        load.diagnostics
            .items()
            .iter()
            .any(|diagnostic| diagnostic.field == "mystery")
    );
    assert!(!fixture.root().join(PENDING_NAME).exists());

    // Several changes, a whole launch-profile array among them, land in one write and leave the
    // keys they do not name as they were.
    let (table, default, value) = profiles("pwsh");
    let edit = changes(vec![
        set("terminal.copy_on_select", toml::Value::Boolean(true)),
        SettingChange::Restore {
            key: key("appearance.mode"),
        },
        set(&table, value),
        set(&default, string("pwsh")),
    ]);
    assert_eq!(edit_settings(&edit, fixture.env()), Ok(true));
    let text = fixture.text();
    assert!(
        text.starts_with(
            "# my settings\n[terminal]\n# keep this\nrestore_after_restart = false # inline note\nnew_cwd = 'home'\n"
        ),
        "{text}"
    );
    assert!(text.contains("\n[mystery]\nanswer = 42\n"), "{text}");
    assert!(!text.contains("[appearance]"), "{text}");
    let load = crate::read_user_settings(fixture.env()).unwrap();
    assert!(load.values.copy_on_select);
    assert_eq!(load.values.launch_profiles.default_profile_id, "pwsh");
    assert_eq!(
        load.diagnostics
            .items()
            .iter()
            .map(|diagnostic| diagnostic.field.as_str())
            .collect::<Vec<_>>(),
        ["mystery"]
    );
    assert_eq!(edit_settings(&edit, fixture.env()), Ok(false));
    assert_eq!(fixture.text(), text);
    assert_eq!(
        SettingChanges::new(vec![
            set("terminal.padding", toml::Value::Integer(1)),
            set("terminal.padding", toml::Value::Integer(2)),
        ]),
        None
    );
    assert_eq!(SettingChanges::new(Vec::new()), None);
}

/// A page that edits one entry of a list sends the whole list.
#[test]
fn an_edited_list_keeps_the_text_of_every_entry_that_stays() {
    let fixture = Fixture::new();
    let env = |name: &str| match name {
        "HOME" | "USERPROFILE" => Some(fixture.0.clone().into_os_string()),
        _ => fixture.env()(name),
    };
    let edit = |entries: &str| {
        let value = toml::from_str::<toml::Table>(&format!("list = [{entries}]")).unwrap();
        let change = set("worktrees.repositories", value["list"].clone());
        edit_settings(&changes(vec![change]), env).unwrap();
        fixture.text()
    };
    fixture.write(
        "\
# The ones I trust
[[worktrees.repositories]]
root = '~/code/first' # the big one
after_create = [
  'pnpm install', # needs the network
  # 'pnpm build',
  'pnpm types'
]

[[worktrees.repositories]]
root = '~/code/second'
base = 'main'

# still trying this
[[worktrees.repositories]]
root = '~/code/third'

[appearance]
mode = 'dark'
",
    );
    let text = edit(
        "{ root = '~/code/first', base = 'dev', after_create = ['pnpm install', 'pnpm types', 'pnpm lint'] },
         { root = '~/code/third' }, { root = '~/code/fourth' }",
    );
    assert_eq!(
        text,
        "\
# The ones I trust
[[worktrees.repositories]]
root = '~/code/first' # the big one
after_create = [
  'pnpm install', # needs the network
  # 'pnpm build',
  'pnpm types',
  \"pnpm lint\"
]
base = \"dev\"

# still trying this
[[worktrees.repositories]]
root = '~/code/third'

[[worktrees.repositories]]
root = \"~/code/fourth\"

[appearance]
mode = 'dark'
"
    );
    let text = edit("{ root = '~/code/third' }, { root = '~/code/first' }");
    let [third, first] = ["# still trying this", "# The ones I trust"].map(|note| text.find(note));
    assert!(third.is_some() && third < first, "{text}");
    assert!(text.ends_with("mode = 'dark'\n"), "{text}");
}

#[test]
fn restore_removes_the_key_and_only_tables_left_empty_without_comments() {
    let fixture = Fixture::new();
    fixture.write(
        "[appearance]\nmode = 'dark'\n\n# notification choices\n[notifications]\nsound = true\n\n[terminal]\ncopy_on_select = true\nrestore_after_restart = false\n",
    );
    restore_setting_default(&["appearance", "mode"], fixture.env()).unwrap();
    restore_setting_default(&["notifications", "sound"], fixture.env()).unwrap();
    restore_setting_default(&["terminal", "copy_on_select"], fixture.env()).unwrap();
    let text = fixture.text();
    let table: toml::Table = text.parse().unwrap();
    assert!(!table.contains_key("appearance"), "{text}");
    assert!(table["notifications"].as_table().unwrap().is_empty());
    assert!(text.contains("# notification choices\n[notifications]"));
    assert_eq!(
        table["terminal"]
            .as_table()
            .unwrap()
            .keys()
            .collect::<Vec<_>>(),
        ["restore_after_restart"]
    );
    let before = fixture.text();
    restore_setting_default(&["general", "language"], fixture.env()).unwrap();
    assert_eq!(fixture.text(), before);
}

#[test]
fn a_missing_file_is_created_with_only_the_key() {
    let fixture = Fixture::new();
    restore_setting_default(&["terminal", "padding"], fixture.env()).unwrap();
    assert!(!fixture.file().exists());
    set_setting(
        &["notifications", "sound_by_agent", "codex.cli"],
        &string("off"),
        fixture.env(),
    )
    .unwrap();
    assert_eq!(
        fixture.text(),
        "[notifications.sound_by_agent]\n\"codex.cli\" = \"off\"\n"
    );
}

#[test]
fn refusals_leave_the_file_untouched() {
    let fixture = Fixture::new();
    let broken = "[terminal]\nrestore_after_restart = true\nrestore_after_restart = false\n";
    fixture.write(broken);
    let refused = set_setting(&["appearance", "mode"], &string("dark"), fixture.env());
    assert!(matches!(
        refused,
        Err(SettingsEditError::Syntax(SettingsSyntaxError {
            reason: "invalid-toml",
            line: 3,
            ..
        }))
    ));
    assert_eq!(fixture.text(), broken);
    fixture.write("[appearance]\nmode = 'light'\n");
    for (key, value, reason) in [
        (&["appearance", "mode"][..], string("dim"), "invalid-mode"),
        (
            &["terminal", "font_size"][..],
            toml::Value::Integer(4),
            "invalid-value",
        ),
        (
            &["keys", "settings"][..],
            string("not a chord"),
            "invalid-binding",
        ),
    ] {
        let refused = set_setting(key, &value, fixture.env()).unwrap_err();
        assert_eq!(refused.reason(), reason, "{key:?}");
    }
    assert_eq!(
        set_setting(&["ui", "window_title"], &string("x"), fixture.env()),
        Err(SettingsEditError::UnknownKey {
            key: "ui.window_title".into()
        })
    );
    assert_eq!(
        set_setting(&["keys", "command"], &string("x"), fixture.env()).map(drop),
        Err(SettingsEditError::InvalidValue {
            key: "keys.command".into(),
            field: "keys.command".into(),
            reason: "wrong-type",
        })
    );
    // One refused change refuses the whole edit, and names the change it is charged to.
    let valid = || set("appearance.mode", string("dark"));
    for (refused, error) in [
        (
            set("terminal.font_size", toml::Value::Integer(4)),
            SettingsEditError::InvalidValue {
                key: "terminal.font_size".into(),
                field: "terminal.font_size".into(),
                reason: "invalid-value",
            },
        ),
        (
            set("ui.window_title", string("x")),
            SettingsEditError::UnknownKey {
                key: "ui.window_title".into(),
            },
        ),
    ] {
        assert_eq!(
            edit_settings(&changes(vec![valid(), refused]), fixture.env()),
            Err(error)
        );
    }
    let (table, default, value) = profiles("pwsh");
    let entries = toml::Value::Array(vec![value.as_array().unwrap()[0].clone(); 65]);
    assert_eq!(
        edit_settings(&changes(vec![set(&table, entries)]), fixture.env())
            .map_err(|error| error.reason()),
        Err("value-too-long")
    );
    // A profile this platform cannot start is refused at edit as the reader refuses it at read.
    let mut relative = value.clone();
    relative.as_array_mut().unwrap()[0]
        .as_table_mut()
        .unwrap()
        .insert("executable".into(), string("pwsh"));
    assert_eq!(
        edit_settings(&changes(vec![set(&table, relative)]), fixture.env()),
        Err(SettingsEditError::InvalidValue {
            key: table.clone(),
            field: table.clone(),
            reason: "invalid-value",
        })
    );
    assert_eq!(fixture.text(), "[appearance]\nmode = 'light'\n");
    // A change may not leave another key the reader then refuses, such as a default profile that
    // names a removed profile.
    edit_settings(
        &changes(vec![set(&table, value), set(&default, string("pwsh"))]),
        fixture.env(),
    )
    .unwrap();
    let with_profiles = fixture.text();
    assert_eq!(
        restore_setting_default(&table.split('.').collect::<Vec<_>>(), fixture.env()),
        Err(SettingsEditError::InvalidValue {
            key: table.clone(),
            field: default.clone(),
            reason: "unknown-profile",
        })
    );
    assert_eq!(fixture.text(), with_profiles);
    fixture.write("[appearance]\nmode = 'light'\n");
    let mut permissions = fs::metadata(fixture.file()).unwrap().permissions();
    permissions.set_readonly(true);
    fs::set_permissions(fixture.file(), permissions).unwrap();
    assert_eq!(
        set_setting(&["appearance", "mode"], &string("dark"), fixture.env()),
        Err(SettingsEditError::ReadOnly)
    );
    assert_eq!(fixture.text(), "[appearance]\nmode = 'light'\n");
}

#[test]
fn a_set_to_the_registered_default_removes_the_key_and_any_other_value_is_written() {
    let platform = super::super::registry::current_platform();
    let profiles = format!("terminal.profiles.{platform}");
    let default_profile = format!("terminal.default_profile.{platform}");
    let original = "# my settings\n[terminal]\nrestore_after_restart = false\n# keep this\ncopy_on_select = true # inline note\nnew_cwd = 'home'\n\n[mystery]\nanswer = 42\n";
    // (key, value, whether the file changes, the key's value in the file afterwards)
    let cases = [
        // A scalar key set to its default is removed, or stays absent, as a restore leaves it.
        (
            "terminal.restore_after_restart",
            toml::Value::Boolean(true),
            true,
            None,
        ),
        ("appearance.mode", string("system"), false, None),
        (
            "terminal.scrollback_bytes",
            toml::Value::Integer(10_000_000),
            false,
            None,
        ),
        (
            default_profile.as_str(),
            string("system-default"),
            false,
            None,
        ),
        // Any other value is written.
        (
            "terminal.restore_after_restart",
            toml::Value::Boolean(false),
            false,
            Some(toml::Value::Boolean(false)),
        ),
        (
            "terminal.scrollback_bytes",
            toml::Value::Integer(5_000_000),
            true,
            Some(toml::Value::Integer(5_000_000)),
        ),
        (
            "appearance.mode",
            string("dark"),
            true,
            Some(string("dark")),
        ),
        // A structured value is written as given, even one that means what its absence does.
        (
            profiles.as_str(),
            toml::Value::Array(Vec::new()),
            true,
            Some(toml::Value::Array(Vec::new())),
        ),
    ];
    for (path, value, changed, after) in cases {
        let fixture = Fixture::new();
        fixture.write(original);
        assert_eq!(
            edit_settings(&changes(vec![set(path, value)]), fixture.env()),
            Ok(changed),
            "{path}"
        );
        let text = fixture.text();
        let root = toml::Value::Table(toml::from_str(&text).unwrap());
        let found = path
            .split('.')
            .try_fold(&root, |value, segment| value.get(segment));
        assert_eq!(found, after.as_ref(), "{path}: {text}");
        // Every other key and comment stays as written.
        for kept in [
            "# my settings\n[terminal]\n",
            "# keep this\ncopy_on_select = true # inline note\nnew_cwd = 'home'\n",
            "[mystery]\nanswer = 42\n",
        ] {
            assert!(text.contains(kept), "{path}: {text}");
        }
    }
}

#[test]
fn a_settings_path_that_names_a_folder_is_refused_as_unreadable_not_read_only() {
    let fixture = Fixture::new();
    fs::create_dir_all(fixture.file()).unwrap();
    assert_eq!(
        set_setting(&["appearance", "mode"], &string("dark"), fixture.env()),
        Err(SettingsEditError::Source(SettingsError::new(
            "file", "not-file"
        )))
    );
    assert!(fixture.file().is_dir());
}

#[test]
fn an_external_edit_during_the_write_is_kept_and_the_edit_redone() {
    let fixture = Fixture::new();
    fixture.write("[terminal]\nrestore_after_restart = true\n");
    let file = fixture.file();
    let mut reads = 0;
    let mut read = |target: &Path| {
        reads += 1;
        if reads == 2 {
            fs::write(
                target,
                "[terminal]\nrestore_after_restart = true\ncopy_on_select = true\n",
            )
            .unwrap();
        }
        read_target(target)
    };
    assert_eq!(
        edit_locked(
            &[set("appearance.mode", string("dark"))],
            &file,
            &file,
            &fixture.env(),
            &mut read,
        ),
        Ok(true)
    );
    assert_eq!(
        fixture.text(),
        "[terminal]\nrestore_after_restart = true\ncopy_on_select = true\n\n[appearance]\nmode = \"dark\"\n"
    );
    let mut writes = 0;
    let mut always_changing = |target: &Path| {
        writes += 1;
        fs::write(target, format!("# edit {writes}\n")).unwrap();
        read_target(target)
    };
    assert_eq!(
        edit_locked(
            &[set("appearance.mode", string("light"))],
            &file,
            &file,
            &fixture.env(),
            &mut always_changing,
        ),
        Err(SettingsEditError::Changed)
    );
}

#[test]
fn a_symbolic_link_keeps_pointing_at_the_replaced_target() {
    let fixture = Fixture::new();
    let target = fixture.0.join("dotfiles").join("orchbee.toml");
    fs::create_dir_all(target.parent().unwrap()).unwrap();
    fs::write(&target, "# synced\n").unwrap();
    let link = fixture.0.join("link.toml");
    if let Err(error) = symlink_file(&target, &link) {
        // Creating symbolic links needs Developer Mode or elevation on Windows.
        eprintln!("symbolic link not created ({error}); the link rule is unverified here");
        return;
    }
    let env = |name: &str| match name {
        "ORCHBEE_HOME" => Some(fixture.root().into_os_string()),
        "ORCHBEE_CONFIG_FILE" => Some(link.clone().into_os_string()),
        _ => None,
    };
    set_setting(
        &["terminal", "copy_on_select"],
        &toml::Value::Boolean(true),
        env,
    )
    .unwrap();
    assert!(
        fs::symlink_metadata(&link)
            .unwrap()
            .file_type()
            .is_symlink()
    );
    assert_eq!(
        fs::read_to_string(&target).unwrap(),
        "# synced\n\n[terminal]\ncopy_on_select = true\n"
    );
}

#[cfg(windows)]
fn symlink_file(target: &Path, link: &Path) -> io::Result<()> {
    std::os::windows::fs::symlink_file(target, link)
}

#[cfg(unix)]
fn symlink_file(target: &Path, link: &Path) -> io::Result<()> {
    std::os::unix::fs::symlink(target, link)
}

/// A data root with the settings files an earlier release left: `config.toml` and the Sessions' own.
/// `default` and `started` are Sessions it started by name; `work` is one `session create` made.
struct Sessions(Fixture);

const SESSIONS: [&str; 3] = ["default", "started", "work"];

impl Sessions {
    fn new(config: &str) -> Self {
        use crate::private_filesystem as permissions;
        let fixture = Fixture::new();
        fs::create_dir(fixture.root()).unwrap();
        permissions::protect_new(&mut permissions::open_directory(&fixture.root(), true).unwrap())
            .unwrap();
        fixture.write(config);
        let sessions = Self(fixture);
        crate::session_catalog::details::create(&sessions.root(), &Self::name("work"), None)
            .unwrap();
        sessions
    }

    fn name(session: &str) -> SessionName {
        SessionName::parse(session).unwrap()
    }

    fn root(&self) -> DataRoot {
        DataRoot::resolve(self.0.env()).unwrap()
    }

    fn location(&self, session: &str) -> SettingsLocation {
        settings_location(self.0.env(), Some(&Self::name(session))).unwrap()
    }

    /// Writes `session`'s own file.
    fn keep(&self, session: &str, text: &str) {
        let file = self.location(session).session.unwrap();
        create_session_folder(&file).unwrap();
        fs::write(file, text).unwrap();
    }

    fn own(&self, session: &str) -> String {
        fs::read_to_string(self.location(session).session.unwrap()).unwrap()
    }

    fn read(&self, session: &str) -> crate::UserSettings {
        super::super::read_user_settings_at(&self.location(session), self.0.env())
            .unwrap()
            .settings
    }

    /// Starts `session`'s Server, which writes what a reader takes over in memory until then, and
    /// only once.
    fn start(&self, session: &str) {
        let before = self.read(session);
        let start = || {
            super::super::read_startup_settings_at(&self.location(session), self.0.env())
                .unwrap()
                .settings
        };
        assert_eq!(start(), before);
        let written = self.0.text();
        assert_eq!(start(), before);
        assert_eq!(self.0.text(), written);
    }

    fn edit(&self, session: &str, edit: SettingChange) -> Result<bool, SettingsEditError> {
        edit_settings_at(&changes(vec![edit]), &self.location(session), self.0.env())
    }

    /// The dark theme every Session shows.
    fn theme(&self) -> String {
        let [default, started, work] = SESSIONS.map(|session| self.read(session).values.dark_theme);
        assert!(default == started && default == work);
        default
    }
}

fn theme(value: &str) -> SettingChange {
    set("appearance.dark_theme", string(value))
}

fn resume() -> SettingChange {
    set("agents.quota_resume.enabled", toml::Value::Boolean(true))
}

// An update makes one setting of what each Session had for itself. Losing the one in effect, or
// bringing back an old one, is what a mistake would cost, and nobody could tell where it went.
#[test]
fn the_computer_takes_over_what_default_had_and_never_a_stale_copy() {
    let config = "# this computer\n[general]\nlanguage = \"zh-CN\"\n\n[appearance]\ndark_theme = \"stale\"\n\n[terminal]\ncopy_on_select = true\n\n[agents.quota_resume]\nenabled = true\n";
    let default = "# mine\n\n[appearance]\n# late at night\ndark_theme = \"chosen\" # best\n\n[terminal]\nnew_cwd = \"home\"\n";
    let work =
        "[appearance]\ndark_theme = \"works-own\"\n\n[agents.quota_resume]\nenabled = true\n";
    let sessions = Sessions::new(config);
    sessions.keep("default", default);
    sessions.keep("work", work);
    sessions.start("work");

    assert_eq!(sessions.theme(), "chosen");
    for (session, resumes) in [("default", false), ("started", true), ("work", true)] {
        let settings = sessions.read(session);
        assert!(!settings.values.copy_on_select, "{session}");
        assert_eq!(settings.values.quota_resume_enabled, resumes, "{session}");
        assert_eq!(settings.cwd.is_some(), session == "default", "{session}");
    }
    assert_eq!(
        sessions.0.text(),
        "# this computer\n[general]\nlanguage = \"zh-CN\"\n\n# mine\n\n[appearance]\n# late at night\ndark_theme = \"chosen\" # best\n\n[agents.quota_resume]\nenabled = true\n"
    );
    // The way back: an earlier release finds its files, and a person their own lines.
    assert_eq!(sessions.own("default"), default);
    assert_eq!(sessions.own("work"), work);
    let kept: Vec<_> = fs::read_dir(sessions.root().backups())
        .unwrap()
        .map(|folder| fs::read_to_string(folder.unwrap().path().join("config.toml")).unwrap())
        .collect();
    assert_eq!(kept, [config]);

    // From then on there is one setting, whichever Session or editor changes it.
    assert_eq!(sessions.edit("work", theme("since")), Ok(true));
    assert_eq!(sessions.theme(), "since");
    sessions
        .0
        .write(&sessions.0.text().replace("since", "by-hand"));
    sessions.start("default");
    assert_eq!(sessions.theme(), "by-hand");
}

// A person may write a table inline, dotted or with its header, and a list either way.
#[test]
fn every_way_to_write_a_setting_is_taken_over() {
    let forms = [
        "[appearance]\ndark_theme = \"chosen\"\n[appearance.sidebar.workspaces]\nrow_gap = 2\n[[keys.command]]\nkey = \"prefix+g\"\ncommand = \"lazygit\"\n",
        "appearance.dark_theme = \"chosen\"\nappearance.sidebar.workspaces.row_gap = 2\nkeys.command = [{ key = \"prefix+g\", command = \"lazygit\" }]\n",
        "appearance = { dark_theme = \"chosen\", sidebar = { workspaces = { row_gap = 2 } } }\nkeys = { command = [{ key = \"prefix+g\", command = \"lazygit\" }] }\n",
    ];
    for own in forms {
        let alone = parse_bytes(own.as_bytes(), Path::new("config.toml"), &|_| None);
        assert!(alone.diagnostics.is_empty() && alone.settings.keys.commands.len() == 1);
        for config in forms.iter().chain(&["", "# nothing set\n"]) {
            let config = config.replace("chosen", "stale").replace("lazygit", "htop");
            let sessions = Sessions::new(&config);
            sessions.keep("default", own);
            sessions.start("default");
            let taken = sessions.read("work");
            assert_eq!(taken.values, alone.values, "{own}{config}");
            assert_eq!(taken.space_sidebar, alone.space_sidebar, "{own}{config}");
            assert_eq!(taken.keys, alone.keys, "{own}{config}");
        }
    }
}

// An earlier release may run on for `default` beside a Session that is already updated, and a
// person may go back to one. What it changes arrives; what it only kept, or dropped, is no change.
#[test]
fn what_an_earlier_release_changes_later_arrives() {
    let sessions = Sessions::new("");
    let default = "[appearance]\ndark_theme = \"chosen\"\nlight_theme = \"kept\"\n";
    sessions.keep("default", default);
    sessions.start("work");
    sessions
        .edit("work", set("appearance.light_theme", string("since")))
        .unwrap();
    sessions.keep("default", &default.replace("chosen", "changed-there"));
    sessions.start("work");
    assert_eq!(sessions.theme(), "changed-there");
    assert_eq!(sessions.read("work").values.light_theme, "since");

    sessions.edit("work", theme("changed-here")).unwrap();
    sessions.keep("default", "[agents.quota_resume]\nenabled = true\n");
    sessions.start("default");
    assert_eq!(sessions.theme(), "changed-here");
    assert_eq!(sessions.read("default").values.light_theme, "since");
}

// Without a file of `default`, `config.toml` is what every Session read or what nobody set yet. The
// file `default` starts later holds the computer's settings only for an earlier release.
#[test]
fn without_a_file_of_default_config_toml_counts() {
    let config = "[appearance]\n# mine\ndark_theme = \"chosen\"\n";
    let sessions = Sessions::new(config);
    sessions.keep("work", "[appearance]\ndark_theme = \"works-own\"\n");
    sessions.start("work");
    assert_eq!(sessions.0.text(), config);
    assert_eq!(sessions.theme(), "chosen");
    assert!(!sessions.root().backups().exists());

    sessions.edit("default", theme("since")).unwrap();
    sessions.edit("default", resume()).unwrap();
    assert!(
        sessions
            .own("default")
            .contains("# mine\ndark_theme = \"since\"\n")
    );
    sessions.0.write(&config.replace("chosen", "by-hand"));
    sessions.start("default");
    assert_eq!(sessions.theme(), "by-hand");
    assert!(sessions.read("default").values.quota_resume_enabled);
    assert!(!sessions.read("started").values.quota_resume_enabled);

    // A person who only ever set up another Session keeps what they chose there.
    let sessions = Sessions::new("[general]\nlanguage = \"zh-CN\"\n");
    sessions.keep("work", "[appearance]\ndark_theme = \"works-own\"\n");
    sessions.start("default");
    assert_eq!(sessions.theme(), "works-own");
}

// A file that cannot be read or written must cost nobody a setting: what it holds is taken over
// once it can be used.
#[test]
fn a_file_that_cannot_be_used_waits_for_its_repair() {
    let config = "[appearance]\ndark_theme = \"stale\"\n";
    let default = "[appearance]\ndark_theme = \"chosen\"\n";
    let sessions = Sessions::new(config);
    sessions.keep("default", &format!("{default}[terminal\n"));
    sessions.start("work");
    assert_eq!(sessions.0.text(), config);
    sessions.keep("default", default);
    assert_eq!(sessions.theme(), "chosen");

    let writable = |writable: bool| {
        let mut permissions = fs::metadata(sessions.0.file()).unwrap().permissions();
        permissions.set_readonly(!writable);
        fs::set_permissions(sessions.0.file(), permissions).unwrap();
    };
    writable(false);
    sessions.start("work");
    assert_eq!(sessions.0.text(), config);
    assert_eq!(sessions.theme(), "chosen");
    let refused = sessions.edit("work", theme("since"));
    assert_eq!(refused, Err(SettingsEditError::ReadOnly));
    assert_eq!(sessions.edit("work", resume()), Ok(true));
    writable(true);
    assert_eq!(sessions.edit("work", theme("since")), Ok(true));
    sessions.start("default");
    assert_eq!(sessions.theme(), "since");
}

// What belongs to one Session stays apart. `default`, and a Session an earlier release started, read
// `config.toml` for it until they have a file of their own; a Session `session create` made has its
// own from the start.
#[test]
fn what_a_session_has_of_its_own_stays_apart() {
    use orchbee_workbench_protocol::SettingsLocale;
    let config = "[general]\nlanguage = \"zh-CN\"\n\n[agents.quota_resume]\n# after the reset\nenabled = true\n";
    let sessions = Sessions::new(config);
    let resumes = || SESSIONS.map(|session| sessions.read(session).values.quota_resume_enabled);
    assert_eq!(resumes(), [true, true, false]);

    // The first edit of a Session's own key creates its file, comments included.
    let prompt = set("agents.quota_resume.prompt", string("go on"));
    assert_eq!(sessions.edit("default", prompt), Ok(true));
    let own = sessions.own("default");
    assert!(own.contains("# after the reset") && own.contains("prompt = \"go on\""));
    assert!(!own.contains("language"));
    assert_eq!(sessions.0.text(), config);
    sessions.0.write(&config.replace("true", "false"));
    assert_eq!(resumes(), [true, false, false]);

    // One edit naming both kinds writes each key to the file that holds it.
    let both = changes(vec![
        set("general.language", string("en-US")),
        SettingChange::Restore {
            key: key("agents.quota_resume.prompt"),
        },
    ]);
    let at = sessions.location("default");
    assert_eq!(edit_settings_at(&both, &at, sessions.0.env()), Ok(true));
    assert!(sessions.0.text().contains("language = \"en-US\""));
    assert!(!sessions.own("default").contains("prompt"));
    assert_eq!(sessions.read("work").values.locale, SettingsLocale::EnUs);

    // A computer's key in a Session's file does nothing there, and the value in effect stays known.
    // Only one that no release wrote there is reported.
    sessions.keep(
        "work",
        "[general]\nlanguage = \"zh-CN\"\n\n[appearance]\ndark_theme = \"left\"\n",
    );
    let load =
        super::super::read_user_settings_at(&sessions.location("work"), sessions.0.env()).unwrap();
    assert_eq!(load.values.locale, SettingsLocale::EnUs);
    assert!(load.file_values.contains_key("general.language"));
    let reported: Vec<_> = load
        .diagnostics
        .items()
        .iter()
        .map(|item| (item.field.as_str(), item.reason))
        .collect();
    assert_eq!(reported, [("general.language", "device-setting")]);

    // An explicit settings file holds every key for every Session.
    let explicit = |name: &str| match name {
        "ORCHBEE_CONFIG_FILE" => Some(sessions.0.file().into_os_string()),
        _ => sessions.0.env()(name),
    };
    let single = settings_location(explicit, Some(&SessionName::default_session())).unwrap();
    assert_eq!(
        single,
        SettingsLocation::single(Some(sessions.0.file()), true)
    );
}

// Only Windows refuses to replace a file another program holds open.
#[cfg(windows)]
#[test]
fn a_file_held_open_is_retried_then_reported() {
    use std::{os::windows::fs::OpenOptionsExt, thread};
    let fixture = Fixture::new();
    fixture.write("[terminal]\nrestore_after_restart = true\n");
    let hold = || {
        OpenOptions::new()
            .read(true)
            .share_mode(1) // FILE_SHARE_READ: renaming over the file is refused while open.
            .open(fixture.file())
            .unwrap()
    };
    let held = hold();
    let released = thread::spawn(move || {
        thread::sleep(Duration::from_millis(300));
        drop(held);
    });
    set_setting(&["appearance", "mode"], &string("dark"), fixture.env()).unwrap();
    released.join().unwrap();
    assert!(fixture.text().contains("mode = \"dark\""));
    let _held = hold();
    assert_eq!(
        set_setting(&["appearance", "mode"], &string("light"), fixture.env()),
        Err(SettingsEditError::InUse)
    );
}
