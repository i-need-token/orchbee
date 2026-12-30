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

// Each Session keeps its settings apart while the device keys stay one per computer. `default`, and
// a Session `session create` did not make, take the settings an earlier release kept in
// `config.toml` without changing that file, so the earlier release still reads it; a Session
// `session create` makes has its own from the start.
#[test]
fn sessions_keep_their_own_settings_beside_the_device_file() {
    use crate::{DataRoot, SessionName, private_filesystem as permissions};
    use orchbee_workbench_protocol::{ApplicationAppearance, SettingsLocale};
    let fixture = Fixture::new();
    fs::create_dir(fixture.root()).unwrap();
    permissions::protect_new(&mut permissions::open_directory(&fixture.root(), true).unwrap())
        .unwrap();
    let earlier =
        "[general]\nlanguage = \"zh-CN\"\n\n[appearance]\n# dark at night\nmode = \"dark\"\n";
    fixture.write(earlier);
    let name = |session: &str| SessionName::parse(session).unwrap();
    let root = DataRoot::resolve(fixture.env()).unwrap();
    crate::session_catalog::details::create(&root, &name("work"), None).unwrap();
    let location = |session: &str| settings_location(fixture.env(), Some(&name(session))).unwrap();
    let (default, work, started) = (location("default"), location("work"), location("started"));
    let read = |location: &SettingsLocation| {
        super::super::read_user_settings_at(location, fixture.env()).unwrap()
    };
    let values = |location: &SettingsLocation| read(location).settings.values;

    // `default`, and a Session an earlier release started by name, read `config.toml` whole until
    // they keep their own file; a Session `session create` made takes only the device keys from it.
    let inherited = read(&default);
    assert_eq!(inherited.path.as_deref(), Some(fixture.file().as_path()));
    assert_eq!(
        inherited.values.application_theme,
        ApplicationAppearance::Dark
    );
    assert_eq!(
        values(&started).application_theme,
        ApplicationAppearance::Dark
    );
    assert_eq!(values(&work).locale, SettingsLocale::ZhCn);
    assert_eq!(
        values(&work).application_theme,
        ApplicationAppearance::System
    );
    let own = |location: &SettingsLocation| location.session.clone().unwrap();
    assert!(!own(&default).exists() && !own(&started).exists() && !own(&work).exists());

    // The first Session-key edit creates `default`'s file from the Session keys of `config.toml`,
    // comments included, and leaves `config.toml` as it was.
    let seed = [set("terminal.copy_on_select", toml::Value::Boolean(true))];
    assert_eq!(
        edit_settings_at(&changes(seed.to_vec()), &default, fixture.env()),
        Ok(true)
    );
    let text = fs::read_to_string(own(&default)).unwrap();
    assert!(text.contains("# dark at night") && text.contains("copy_on_select = true"));
    assert!(!text.contains("language"));
    assert_eq!(fixture.text(), earlier);
    fixture.write(&earlier.replace("dark\"", "light\""));
    let kept = values(&default);
    assert_eq!(kept.application_theme, ApplicationAppearance::Dark);
    assert!(kept.copy_on_select && kept.locale == SettingsLocale::ZhCn);

    // One edit naming both kinds writes each key to the file that holds it.
    let both = vec![
        set("general.language", string("en-US")),
        SettingChange::Restore {
            key: key("terminal.copy_on_select"),
        },
    ];
    assert_eq!(
        edit_settings_at(&changes(both), &default, fixture.env()),
        Ok(true)
    );
    assert!(fixture.text().contains("language = \"en-US\""));
    assert!(
        !fs::read_to_string(own(&default))
            .unwrap()
            .contains("copy_on_select")
    );
    assert_eq!(values(&work).locale, SettingsLocale::EnUs);

    // A device key in a Session's file is ignored there, and the device file's value stands.
    let other = own(&work);
    fs::write(&other, "[general]\nlanguage = \"zh-CN\"\n").unwrap();
    let load = read(&work);
    assert_eq!(load.values.locale, SettingsLocale::EnUs);
    assert!(load.diagnostics.items().iter().any(|diagnostic| {
        diagnostic.field == "general.language" && diagnostic.reason == "device-setting"
    }));

    // An explicit settings file holds every key for every Session.
    let explicit = |name: &str| match name {
        "ORCHBEE_CONFIG_FILE" => Some(fixture.file().into_os_string()),
        _ => fixture.env()(name),
    };
    let single = settings_location(explicit, Some(&SessionName::default_session())).unwrap();
    assert_eq!(single, SettingsLocation::single(Some(fixture.file()), true));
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

// The list of repositories was written only by hand until a page could edit it, so a person's
// comments, a commented-out setup command among them, are likely there. An edit gives the whole
// list, and may change only what it is about.
#[test]
fn an_edit_of_a_list_keeps_the_text_of_what_it_leaves_alone() {
    let key = "worktrees.repositories";
    let entry = |text: &str| -> toml::Value { toml::from_str::<toml::Table>(text).unwrap().into() };
    let list = |entries: &[&str]| -> toml::Value {
        toml::Value::Array(entries.iter().map(|text| entry(text)).collect())
    };
    let app = "root = '~/code/app'\nafter_create = ['pnpm install', 'pnpm build']";
    let api = "root = '~/code/api'\nbase = 'main'";
    let written = "\
[appearance]
mode = 'dark'
# light_theme = 'mine'

# the app
[[worktrees.repositories]]
root = '~/code/app' # main checkout
# base = 'develop'
after_create = [
  'pnpm install', # needs pnpm 10
  # 'pnpm test',
  'pnpm build',
]

# [[worktrees.repositories]]
# root = '~/code/old'

# the service
[[worktrees.repositories]]
root = '~/code/api'
base = 'main' # not master
# after_create = ['make']

[terminal]
padding = 4
";
    let edited = |change: SettingChange| {
        let fixture = Fixture::new();
        fixture.write(written);
        // The folders stand below a home, which is a full path on every platform.
        let home = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
        let env = |name: &str| match name == home {
            true => Some(fixture.0.clone().into_os_string()),
            false => fixture.env()(name),
        };
        assert_eq!(edit_settings(&changes(vec![change]), env), Ok(true));
        let load = crate::read_user_settings(env).unwrap();
        assert!(load.diagnostics.is_empty(), "{}", fixture.text());
        fixture.text()
    };
    let to = |entries: &[&str]| edited(set(key, list(entries)));

    // One field of one entry, then an entry that joins the list.
    assert_eq!(
        to(&[app, &api.replace("main", "develop")]),
        written.replace("base = 'main' #", "base = \"develop\" #")
    );
    let web = "root = '~/code/web'";
    let below = "# after_create = ['make']\n";
    assert_eq!(
        to(&[app, api, web]),
        written.replace(
            below,
            &format!("{below}\n[[worktrees.repositories]]\nroot = \"~/code/web\"\n")
        )
    );
    // A folder that moved keeps the rest of its entry.
    assert_eq!(
        to(&[app, &api.replace("~/code/api", "~/work/api")]),
        written.replace("'~/code/api'", "\"~/work/api\"")
    );
    // A command that changed, joined or left.
    assert_eq!(
        to(&[&app.replace("pnpm build", "make"), api]),
        written.replace("'pnpm build',", "\"make\",")
    );
    assert_eq!(
        to(&[&app.replace("'pnpm build'", "'pnpm build', 'make'"), api]),
        written.replace("'pnpm build',", "'pnpm build',\n  \"make\",")
    );
    assert_eq!(
        to(&[&app.replace("'pnpm install', ", ""), api]),
        written.replace("\n  'pnpm install', # needs", " # needs")
    );
    assert_eq!(
        to(&[&app.replace(", 'pnpm build'", ""), api]),
        written.replace("  'pnpm build',\n", "")
    );
    // What the edit clears leaves the comments beside it.
    assert_eq!(
        to(&["root = '~/code/app'", api]),
        written
            .replace("\n  'pnpm install', # needs", " # needs")
            .replace("  'pnpm build',\n", "")
    );
    assert_eq!(
        to(&[app, "root = '~/code/api'"]),
        written.replace("base = 'main' # not master\n", "")
    );
    // An entry takes its own comments with it and leaves the others.
    let without_api = to(&[app]);
    for kept in [
        "# base = 'develop'",
        "# root = '~/code/old'",
        "# after_create = ['make']",
    ] {
        assert!(without_api.contains(kept), "{kept}: {without_api}");
    }
    assert!(!without_api.contains("# the service"), "{without_api}");
    let without_app = to(&[api]);
    for kept in [
        "# light_theme = 'mine'",
        "# root = '~/code/old'",
        "# the service",
    ] {
        assert!(without_app.contains(kept), "{kept}: {without_app}");
    }
    assert!(!without_app.contains("# the app"), "{without_app}");
    let without_any = edited(SettingChange::Restore {
        key: self::key(key),
    });
    for kept in [
        "# light_theme = 'mine'",
        "# root = '~/code/old'",
        "padding = 4",
    ] {
        assert!(without_any.contains(kept), "{kept}: {without_any}");
    }
    // The order the edit gives counts, whatever stood where.
    let turned = to(&[api, app]);
    assert!(
        turned.find("~/code/api") < turned.find("~/code/app"),
        "{turned}"
    );
}

// A page sends every entry as the reader understands it, so an entry another edit leaves alone can
// arrive without a field that is written but empty, with a default the file leaves out, and without
// a key only a later release knows.
#[test]
fn an_edit_of_a_list_leaves_an_entry_that_means_the_same_as_written() {
    let edited = |written: &str, path: &str, list: &str| {
        let fixture = Fixture::new();
        fixture.write(written);
        let list = toml::from_str::<toml::Table>(list).unwrap()["list"].clone();
        assert_eq!(
            edit_settings(&changes(vec![set(path, list)]), fixture.env()),
            Ok(true)
        );
        fixture.text()
    };
    let repositories = "\
[[worktrees.repositories]]
root = '/a'
# until the lockfile is fixed
after_create = [
  # 'pnpm install',
]

[[worktrees.repositories]]
root = '/b'
# path = '~/{branch}'
base = 'main'
# after_create = ['old']
";
    assert_eq!(
        edited(
            repositories,
            "worktrees.repositories",
            "list = [{ root = '/a' }, { root = '/b', base = 'develop' }]"
        ),
        repositories.replace("'main'", "\"develop\"")
    );
    assert_eq!(
        edited(
            repositories,
            "worktrees.repositories",
            "list = [{ root = '/a' }, { root = '/b' }]"
        ),
        repositories.replace("base = 'main'\n", "")
    );
    // Comments that end the file right below the last entry stay with it.
    assert_eq!(
        edited(
            repositories,
            "worktrees.repositories",
            "list = [{ root = '/a' }, { root = '/b', base = 'main' }, { root = '/new' }]"
        ),
        format!("{repositories}\n[[worktrees.repositories]]\nroot = \"/new\"\n")
    );

    let platform = super::super::registry::current_platform();
    let shell = if platform == "windows" {
        "C:/bin/zsh"
    } else {
        "/bin/zsh"
    };
    let profiles = format!(
        "\
[[terminal.profiles.{platform}]]
id = 'zsh'
kind = 'custom-executable'
executable = '{shell}'
environment = ['A=1'] # a later release's

[[terminal.profiles.{platform}]]
id = 'login'
kind = 'system-shell'

[[terminal.profiles.{platform}]]
id = 'work'
name = 'Work'
kind = 'system-shell'
"
    );
    assert_eq!(
        edited(
            &profiles,
            &format!("terminal.profiles.{platform}"),
            &format!(
                "list = [\
                 {{ id = 'zsh', name = 'zsh', kind = 'custom-executable', executable = '{shell}', arguments = [] }}, \
                 {{ id = 'login', name = 'login', kind = 'system-shell', login = false }}, \
                 {{ id = 'work', name = 'Office', kind = 'system-shell', login = false }}]"
            )
        ),
        profiles.replace("'Work'", "\"Office\"")
    );
    // A profile that changes its kind keeps nothing of the old one, which the reader would refuse.
    let old = format!(
        "[[terminal.profiles.{platform}]]\nid = 'sh'\nkind = 'custom-executable'\n\
         executable = '{shell}'\narguments = [\n  # '-l',\n]\n"
    );
    assert_eq!(
        edited(
            &old,
            &format!("terminal.profiles.{platform}"),
            "list = [{ id = 'sh', name = 'sh', kind = 'system-shell', login = false }]"
        ),
        format!("[[terminal.profiles.{platform}]]\nid = 'sh'\nkind = \"system-shell\"\n")
    );
}
