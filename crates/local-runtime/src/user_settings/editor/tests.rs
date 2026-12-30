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

/// A data root with Sessions: `default`, `work` as `session create` makes it, and `started`, which
/// an earlier release started by name.
struct Sessions(Fixture);

impl Sessions {
    fn new() -> Self {
        use crate::private_filesystem as permissions;
        let fixture = Fixture::new();
        fs::create_dir(fixture.root()).unwrap();
        permissions::protect_new(&mut permissions::open_directory(&fixture.root(), true).unwrap())
            .unwrap();
        let root = DataRoot::resolve(fixture.env()).unwrap();
        crate::session_catalog::details::create(&root, &Self::name("work"), None).unwrap();
        Self(fixture)
    }

    fn name(session: &str) -> SessionName {
        SessionName::parse(session).unwrap()
    }

    fn location(&self, session: &str) -> SettingsLocation {
        settings_location(self.0.env(), Some(&Self::name(session))).unwrap()
    }

    fn read(&self, session: &str) -> crate::UserSettingsLoad {
        super::super::read_user_settings_at(&self.location(session), self.0.env()).unwrap()
    }

    fn theme(&self, session: &str) -> String {
        self.read(session).settings.values.dark_theme
    }

    fn edit(&self, session: &str, edit: Vec<SettingChange>) -> Result<bool, SettingsEditError> {
        edit_settings_at(&changes(edit), &self.location(session), self.0.env())
    }

    fn own(&self, session: &str) -> PathBuf {
        self.location(session).session.unwrap()
    }

    /// Writes `session`'s own file, as an earlier release's edits left it.
    fn keeps(&self, session: &str, text: &str) {
        let file = self.own(session);
        create_session_folder(&file).unwrap();
        fs::write(file, text).unwrap();
    }

    fn own_text(&self, session: &str) -> String {
        fs::read_to_string(self.own(session)).unwrap()
    }

    fn record(&self) -> PathBuf {
        self.location("default").earlier.unwrap().record
    }

    /// Each diagnostic `session`'s read gives, as `<field>: <reason>`.
    fn reports(&self, session: &str) -> Vec<String> {
        self.read(session)
            .diagnostics
            .items()
            .iter()
            .map(|item| format!("{}: {}", item.field, item.reason))
            .collect()
    }

    /// The copies of `config.toml` an edit kept before it took the computer's settings over.
    fn kept(&self) -> Vec<String> {
        let backups = DataRoot::resolve(self.0.env()).unwrap().backups();
        let Ok(folders) = fs::read_dir(backups) else {
            return Vec::new();
        };
        let mut kept: Vec<_> = folders
            .map(|folder| folder.unwrap().path())
            .inspect(|folder| assert!(folder.to_str().unwrap().ends_with("-computer-settings")))
            .flat_map(|folder| fs::read_dir(folder).unwrap())
            .map(|copy| fs::read_to_string(copy.unwrap().path()).unwrap())
            .collect();
        kept.sort();
        kept
    }
}

const SESSIONS: [&str; 3] = ["default", "work", "started"];

// Each Session keeps its settings apart while the computer's stay one. `default`, and a Session
// `session create` did not make, take the Session settings an earlier release kept in `config.toml`
// without changing that file, so the earlier release still reads it; a Session `session create`
// makes has its own from the start.
#[test]
fn sessions_keep_their_own_settings_beside_the_device_file() {
    use orchbee_workbench_protocol::{ApplicationAppearance, SettingsLocale};
    let sessions = Sessions::new();
    let earlier = "[general]\nlanguage = \"zh-CN\"\n\n[appearance]\nmode = \"dark\"\n\n[agents.quota_resume]\n# after the reset\nenabled = true\n";
    sessions.0.write(earlier);
    let values = |session: &str| sessions.read(session).settings.values;

    for session in SESSIONS {
        let values = values(session);
        assert_eq!(values.locale, SettingsLocale::ZhCn, "{session}");
        assert_eq!(
            values.application_theme,
            ApplicationAppearance::Dark,
            "{session}"
        );
        assert_eq!(values.quota_resume_enabled, session != "work", "{session}");
        assert!(!sessions.own(session).exists());
    }

    // The first Session-key edit creates `started`'s file from the keys of `config.toml` that
    // Sessions kept, comments included, and leaves `config.toml` as it was. An earlier release reads
    // every one of them there, so it finds the theme too.
    let prompt = || set("agents.quota_resume.prompt", string("go on"));
    assert_eq!(sessions.edit("started", vec![prompt()]), Ok(true));
    let text = sessions.own_text("started");
    assert!(text.contains("# after the reset") && text.contains("prompt = \"go on\""));
    assert!(!text.contains("language") && text.contains("mode = \"dark\""));
    assert_eq!(sessions.0.text(), earlier);
    sessions
        .0
        .write(&earlier.replace("enabled = true", "enabled = false"));
    assert!(values("started").quota_resume_enabled && !values("default").quota_resume_enabled);

    // One edit naming both kinds writes each key to the file that holds it.
    let both = vec![
        set("general.language", string("en-US")),
        SettingChange::Restore {
            key: key("agents.quota_resume.prompt"),
        },
    ];
    assert_eq!(sessions.edit("started", both), Ok(true));
    assert!(sessions.0.text().contains("language = \"en-US\""));
    assert!(!sessions.own_text("started").contains("prompt"));
    assert_eq!(values("work").locale, SettingsLocale::EnUs);

    // A computer key in a Session's file is ignored there. Only one that no release wrote there is
    // reported.
    sessions.keeps(
        "work",
        "[general]\nlanguage = \"zh-CN\"\n\n[appearance]\nmode = \"light\"\n",
    );
    let load = sessions.read("work");
    assert_eq!(load.values.locale, SettingsLocale::EnUs);
    assert_eq!(load.values.application_theme, ApplicationAppearance::Dark);
    assert_eq!(
        sessions.reports("work"),
        ["general.language: device-setting"]
    );
    // The ignored line says nothing of the value the Clients show.
    assert_eq!(
        load.file_values.get("general.language"),
        Some(&crate::Scalar::Text("en-US".into()))
    );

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

// `config.toml` as an earlier release left it when `default` made its own file: its language is
// current, and its theme is one the person has since changed.
const STALE: &str = "# this computer\n[general]\nlanguage = \"en-US\"\n\n[appearance]\ndark_theme = \"stale\"\n# old note\nlight_theme = \"stale\"\n\n[agents.quota_resume]\nenabled = true\n";
const CURRENT: &str = "# mine\n[appearance]\n# late at night\ndark_theme = \"chosen\" # best\n\n[agents.quota_resume]\nenabled = false\n\n[terminal]\nnew_cwd = \"home\"\n\n[[terminal.profiles.linux]]\nid = \"fish\"\nkind = \"system-shell\"\n\n[notifications.sound_by_agent]\ncodex = \"off\"\n";

// Bringing back an old theme, or losing the one in effect, is what a mistake here would cost.
#[test]
fn the_computer_takes_over_what_default_has_and_never_a_stale_copy() {
    let sessions = Sessions::new();
    sessions.0.write(STALE);
    sessions.keeps("default", CURRENT);
    sessions.keeps("work", "[appearance]\ndark_theme = \"works-own\"\n");

    // Before any edit every Session shows what `default` has, and nothing is written.
    for session in SESSIONS {
        let load = sessions.read(session);
        assert_eq!(load.values.dark_theme, "chosen", "{session}");
        assert_eq!(load.values.light_theme, "orchbee-light", "{session}");
        assert!(
            load.file_keys
                .contains("notifications.sound_by_agent.codex")
        );
        // A line that does nothing says so, and hides nothing of what is in effect.
        assert_eq!(
            sessions.reports(session),
            [
                "appearance.dark_theme: not-in-effect",
                "appearance.light_theme: not-in-effect"
            ],
            "{session}"
        );
        assert_eq!(
            load.file_values.get("appearance.dark_theme"),
            Some(&crate::Scalar::Text("chosen".into()))
        );
        // The file a person would edit is the one in effect.
        assert_eq!(
            load.path.as_deref(),
            Some(sessions.own("default").as_path())
        );
        assert_eq!(load.values.quota_resume_enabled, session == "started");
    }
    let unchanged = vec![set("appearance.dark_theme", string("chosen"))];
    assert_eq!(sessions.edit("work", unchanged), Ok(false));
    // A key that was the computer's already moves nothing.
    let language = vec![set("general.language", string("de-DE"))];
    assert_eq!(sessions.edit("work", language), Ok(true));
    assert!(!sessions.record().exists() && sessions.kept().is_empty());
    let replaced = STALE.replace("en-US", "de-DE");
    assert_eq!(sessions.0.text(), replaced);

    // The first edit of a moved key, from any Session, brings them all.
    let size = vec![set("terminal.font_size", toml::Value::Integer(20))];
    assert_eq!(sessions.edit("work", size), Ok(true));
    // The person may have written those lines, so the file they were in is kept.
    assert_eq!(sessions.kept(), [replaced]);
    let text = sessions.0.text();
    assert!(
        !text.contains("stale") && !text.contains("old note"),
        "{text}"
    );
    for kept in [
        "# this computer\n[general]\nlanguage = \"de-DE\"\n",
        "# late at night\ndark_theme = \"chosen\" # best\n",
        "[agents.quota_resume]\nenabled = true\n",
        "[[terminal.profiles.linux]]\nid = \"fish\"\nkind = \"system-shell\"\n",
        "codex = \"off\"\n",
        "font_size = 20\n",
    ] {
        assert!(text.contains(kept), "{kept}: {text}");
    }
    assert!(!text.contains("new_cwd"), "{text}");
    assert_eq!(sessions.own_text("default"), CURRENT);
    for session in SESSIONS {
        let load = sessions.read(session);
        assert_eq!(load.values.dark_theme, "chosen", "{session}");
        assert_eq!(load.desktop.font_size, 20, "{session}");
        assert_eq!(load.path.as_deref(), Some(sessions.0.file().as_path()));
        assert!(load.diagnostics.is_empty(), "{session}");
    }

    // From then on `default`'s copies count no more, whatever happens to them.
    let restore = vec![SettingChange::Restore {
        key: key("appearance.dark_theme"),
    }];
    assert_eq!(sessions.edit("default", restore), Ok(true));
    sessions.keeps("default", &CURRENT.replace("chosen", "older-release"));
    for session in SESSIONS {
        assert_eq!(sessions.theme(session), "orchbee-dark", "{session}");
    }
}

// A person may write a table inline or as dotted keys, and either file may hold a value where a
// table belongs. No form may lose a value or stop the edit.
#[test]
fn every_way_to_write_a_table_carries_over() {
    let forms = [
        "[appearance]\ndark_theme = \"chosen\"\n[appearance.sidebar.workspaces]\nrow_gap = 2\n",
        "appearance.dark_theme = \"chosen\"\nappearance.sidebar.workspaces.row_gap = 2\n",
        "appearance = { dark_theme = \"chosen\", sidebar = { workspaces = { row_gap = 2 } } }\n",
    ];
    let commands = "[[keys.command]]\nkey = \"prefix+g\"\ncommand = \"lazygit\"\n[[keys.command]]\nkey = \"prefix+h\"\ncommand = \"htop\"\n";
    let device = forms.map(|form| form.replace("chosen", "stale").replace('2', "9"));
    let others = [
        "",
        "appearance = 5\n",
        "keys = { command = [], prefix = \"ctrl+a\" }\n",
    ];
    for own in forms {
        for config in device.iter().map(String::as_str).chain(others) {
            let sessions = Sessions::new();
            sessions.0.write(config);
            sessions.keeps("default", &format!("{own}{commands}"));
            let before = sessions.read("default").settings;
            let size = vec![set("terminal.font_size", toml::Value::Integer(20))];
            assert_eq!(sessions.edit("work", size), Ok(true), "{own}{config}");
            let after = sessions.read("work").settings;
            assert_eq!(after.values, before.values, "{own}{config}");
            assert_eq!(after.values.dark_theme, "chosen");
            assert_eq!(after.space_sidebar, before.space_sidebar);
            assert_eq!(after.keys, before.keys);
            assert_eq!(after.keys.commands.len(), 2);
        }
    }
}

// `default`'s first file holds the computer's settings only for an earlier release, which reads every
// key but the language there and would show the defaults without them. The record keeps this
// release off those copies.
#[test]
fn a_file_default_starts_later_leaves_the_computer_its_settings() {
    let sessions = Sessions::new();
    let config = "[general]\nlanguage = \"en-US\"\n\n[appearance]\ndark_theme = \"chosen\"\n";
    sessions.0.write(config);
    let resume = || {
        vec![set(
            "agents.quota_resume.enabled",
            toml::Value::Boolean(true),
        )]
    };
    assert_eq!(sessions.edit("work", resume()), Ok(true));
    assert!(!sessions.record().exists());
    assert_eq!(sessions.edit("default", resume()), Ok(true));
    let own = sessions.own_text("default");
    assert!(own.contains("dark_theme = \"chosen\"") && !own.contains("language"));
    assert_eq!(sessions.0.text(), config);
    sessions.0.write(&config.replace("chosen", "chosen-since"));
    for session in SESSIONS {
        assert_eq!(sessions.theme(session), "chosen-since", "{session}");
        assert!(sessions.reports(session).is_empty(), "{session}");
    }
}

// A person can write a setting into `config.toml` while `default`'s file is in effect. They must
// learn that it does nothing, and the edit that brings `default`'s settings may not destroy it.
#[test]
fn a_line_written_into_config_toml_before_the_take_over_is_reported_and_kept() {
    let sessions = Sessions::new();
    let written = "[keys]\nprefix = \"ctrl+a\"\n\n[terminal]\nfont_size = 18\ncopy_on_select = false\n\n[appearance]\ndark_theme = \"chosen\"\n\n[[worktrees.repositories]]\nroot = \"~/code\"\n";
    sessions.0.write(written);
    sessions.keeps("default", "[appearance]\ndark_theme = \"chosen\"\n");
    for session in SESSIONS {
        // What `config.toml` says as the computer has it needs no word.
        assert_eq!(
            sessions.reports(session),
            [
                "keys.prefix: not-in-effect",
                "terminal.font_size: not-in-effect",
                "worktrees.repositories: not-in-effect"
            ],
            "{session}"
        );
    }
    // Without a place for the copy the edit writes nothing.
    let backups = DataRoot::resolve(sessions.0.env()).unwrap().backups();
    crate::PrivateCache::prepare(backups.parent().unwrap()).unwrap();
    fs::write(&backups, "not a folder").unwrap();
    let light = || vec![set("appearance.light_theme", string("bright"))];
    assert!(sessions.edit("work", light()).is_err());
    assert_eq!(sessions.0.text(), written);
    assert!(!sessions.record().exists());
    fs::remove_file(&backups).unwrap();
    assert_eq!(sessions.edit("work", light()), Ok(true));
    assert_eq!(sessions.kept(), [written]);
    assert!(sessions.reports("work").is_empty());
}

// A write that stops before the record leaves `default`'s file in effect, never a mix, and the next
// edit starts over from it.
#[test]
fn an_edit_that_stops_before_the_record_changes_nothing_in_effect() {
    let sessions = Sessions::new();
    sessions.0.write(STALE);
    sessions.keeps("default", CURRENT);
    // A folder in the place of the record's staging file.
    let staging = sessions.record().with_extension("pending");
    crate::PrivateCache::prepare(&staging).unwrap();
    let light = |theme: &str| vec![set("appearance.light_theme", string(theme))];
    assert!(sessions.edit("work", light("first")).is_err());
    assert!(sessions.0.text().contains("\"first\"") && !sessions.record().exists());
    for session in SESSIONS {
        let values = sessions.read(session).settings.values;
        assert_eq!(values.dark_theme, "chosen", "{session}");
        assert_eq!(values.light_theme, "orchbee-light", "{session}");
    }
    fs::remove_dir(&staging).unwrap();
    sessions.keeps("default", &CURRENT.replace("chosen", "chosen-since"));
    let size = vec![set("terminal.font_size", toml::Value::Integer(20))];
    assert_eq!(sessions.edit("default", size), Ok(true));
    for session in SESSIONS {
        let values = sessions.read(session).settings.values;
        assert_eq!(values.dark_theme, "chosen-since", "{session}");
        assert_eq!(values.light_theme, "orchbee-light", "{session}");
    }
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
