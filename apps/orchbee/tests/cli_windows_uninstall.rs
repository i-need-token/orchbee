//! Uninstall of an installed test package, in both modes, in a scratch profile: one Agent
//! integration enabled and one Session running beforehand; afterwards the program folder with the
//! installer's own uninstaller files in it, the user `Path` entry, the installer entries, the
//! integration and the removed data entries are gone, and the person's settings and Sessions stay
//! unless all data was deleted. With all data deleted, an item neither Orchbee nor its installer
//! wrote stays in each root, which then stays too and reports it, and a second run still finds
//! nothing to refuse. The Agent's own file returns byte for byte. The platform uninstaller's
//! removal empties a user `Path` that held only the store's entry and keeps its registry type. The
//! uninstaller that runs the removal from the store root and waits for it does not stop it, while
//! another program in the same place still does.
//!
//! It needs `ORCHBEE_TEST_UNINSTALL_CLIENT` naming the Client of a staged, packaged and test-signed
//! release directory (see the application's Windows CLI configuration). Every process gets its own
//! profile, store root, data root and `PATH` with no Agent program on it, and the registry entries
//! live below a scratch key under `HKCU\Software\ob-test-scratch` that the test deletes.
//! [`session_start`] starts Sessions against the same installed package in the same profile.
#![cfg(windows)]

mod session_start;

use serde_json::Value;
use std::fs;
use std::os::windows::fs::OpenOptionsExt;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const AGENT_FILE: &str = r#"{"user":{"enabled":false,"future":123456789012345678901234567890}}"#;
const OTHER_ENTRIES: [&str; 2] = [r"C:\Keep Me", r"D:\Other;"];

#[test]
#[ignore = "requires ORCHBEE_TEST_UNINSTALL_CLIENT naming a test-signed release directory's Client; run explicitly"]
fn uninstall_removes_the_installation_and_keeps_data_unless_asked() {
    let client = PathBuf::from(
        std::env::var_os("ORCHBEE_TEST_UNINSTALL_CLIENT")
            .expect("set ORCHBEE_TEST_UNINSTALL_CLIENT to a staged test package's Client"),
    );
    for delete_data in [false, true] {
        let profile = Profile::new(&client);
        let result = std::panic::catch_unwind(|| profile.uninstall_once(delete_data));
        profile.release();
        if let Err(panic) = result {
            std::panic::resume_unwind(panic);
        }
    }
}

/// Runs only as a child of `seed_earlier_version_integration`, under its scratch profile: the
/// writer's own enable writes what an earlier version wrote, with no removed verb.
#[test]
#[ignore = "runs only as a child of an uninstall scenario under its scratch profile"]
fn seed_earlier_version_antigravity_integration() {
    let bundle = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../crates/agent-integration-writer/agent-observation-adapters/bundle");
    let context = orchbee_agent_integration_writer::context(Some(&bundle), None)
        .expect("the scratch profile resolves");
    let report = orchbee_agent_integration_writer::mutate(
        &context,
        orchbee_agent_integration_writer::IntegrationId::AntigravityCli,
        orchbee_agent_integration_writer::Direction::Enable,
    );
    assert!(
        matches!(
            report.verdict,
            orchbee_agent_integration_writer::Verdict::Completed
        ),
        "the seed enable did not complete: {:?}",
        report.verdict
    );
}

/// On an account whose user `Path` was absent or empty, the PATH step leaves a value holding only
/// the store's entry, `REG_EXPAND_SZ` when it was absent. The platform uninstaller's removal then
/// succeeds and leaves the value empty with its registry type.
#[test]
#[ignore = "requires ORCHBEE_TEST_UNINSTALL_CLIENT naming a test-signed release directory's Client; run explicitly"]
fn installer_uninstall_empties_a_path_that_held_only_the_store_entry() {
    let client = PathBuf::from(
        std::env::var_os("ORCHBEE_TEST_UNINSTALL_CLIENT")
            .expect("set ORCHBEE_TEST_UNINSTALL_CLIENT to a staged test package's Client"),
    );
    for kind in ["REG_SZ", "REG_EXPAND_SZ"] {
        let profile = Profile::new(&client);
        let result = std::panic::catch_unwind(|| profile.remove_the_only_entry(kind));
        profile.release();
        if let Err(panic) = result {
            std::panic::resume_unwind(panic);
        }
    }
}

/// The installer's uninstaller lives in the store root and waits there while the removal it started
/// runs. That is not Orchbee running from the program folder; another program in the same folder,
/// which did not start the removal, stops it before anything changes.
#[test]
#[ignore = "requires ORCHBEE_TEST_UNINSTALL_CLIENT naming a test-signed release directory's Client; run explicitly"]
fn installer_uninstall_passes_the_uninstaller_waiting_for_it_and_stops_for_another_program() {
    let client = PathBuf::from(
        std::env::var_os("ORCHBEE_TEST_UNINSTALL_CLIENT")
            .expect("set ORCHBEE_TEST_UNINSTALL_CLIENT to a staged test package's Client"),
    );
    let profile = Profile::new(&client);
    let result = std::panic::catch_unwind(|| profile.remove_from_a_waiting_uninstaller());
    profile.release();
    if let Err(panic) = result {
        std::panic::resume_unwind(panic);
    }
}

/// An Agent whose state cannot be read stops the uninstall only when something shows this
/// environment enabled its integration. Here an integration was enabled once (the Capsule folder
/// exists), but neither Hermes's entry files nor the other Agent's file show this environment's
/// entry: Hermes's program never starts, the unreadable file is not checked, and the run finishes.
#[test]
fn an_agent_without_this_environments_entry_never_stops_the_uninstall() {
    let scratch = Scratch::new();
    let started = scratch.stub("hermes");
    // Antigravity's state is in its file; with its program on `PATH` an unreadable file is the
    // only thing that keeps it from being checked.
    scratch.stub("agy");
    let agent_file = scratch.root.join(r"home\.gemini\config\hooks.json");
    fs::create_dir_all(agent_file.parent().unwrap()).unwrap();
    fs::write(&agent_file, b"{not json").unwrap();
    let (output, document) = scratch.uninstall();
    assert_eq!(output.status.code(), Some(0), "{}", describe(&output));
    let schema: Value =
        serde_json::from_str(include_str!("../src/cli/schemas/orchbee.uninstall.json")).unwrap();
    assert!(
        jsonschema::validator_for(&schema)
            .unwrap()
            .is_valid(&document),
        "{document}"
    );
    let line = |provider: &str| integration(&document, provider);
    assert_eq!(line("hermes")["result"], "not-enabled", "{document}");
    assert_eq!(line("hermes")["listed"], false, "{document}");
    assert!(!started.exists(), "uninstall started Hermes");
    assert_eq!(line("antigravity")["result"], "not-checked", "{document}");
    assert_eq!(fs::read(&agent_file).unwrap(), b"{not json");
}

/// Where something does show this environment enabled an integration and its Agent cannot be
/// read, the uninstall still stops before anything changes, naming that Agent.
#[test]
fn an_agent_that_may_hold_this_environments_entry_still_stops_the_uninstall() {
    let scratch = Scratch::new();
    let started = scratch.stub("claude");
    let (output, document) = scratch.uninstall();
    assert_eq!(output.status.code(), Some(9), "{}", describe(&output));
    assert_eq!(document["result"]["error"], "integrations", "{document}");
    assert_eq!(
        integration(&document, "claude-code")["result"],
        "failed",
        "{document}"
    );
    assert!(
        started.exists(),
        "uninstall read Claude Code through its program"
    );
    let stderr = String::from_utf8_lossy(&output.stderr);
    assert!(
        stderr.contains("claude-code") && stderr.contains("Nothing was changed."),
        "{stderr}"
    );
    assert!(scratch.data().join(r"internal\integrations").is_dir());
}

/// A user's own `orchbee/SKILL.md` is an accessory this environment does not own: uninstall
/// neither stops on it nor touches it.
#[test]
fn foreign_skill_does_not_stop_uninstall_and_stays_untouched() {
    let scratch = Scratch::new();
    let skill = scratch
        .root
        .join(r"home\.gemini\config\skills\orchbee\SKILL.md");
    fs::create_dir_all(skill.parent().unwrap()).unwrap();
    let custom = b"# user-authored skill\n";
    fs::write(&skill, custom).unwrap();
    let (output, document) = scratch.uninstall();
    assert!(output.status.success(), "{}", describe(&output));
    assert_ne!(document["result"]["error"], "integrations", "{document}");
    assert_ne!(
        integration(&document, "antigravity")["result"],
        "failed",
        "{document}"
    );
    assert_eq!(fs::read(&skill).unwrap(), custom);
}

/// An owned skill is removed when its provider program is gone: deleting a file needs no program,
/// so uninstall removes it and goes on rather than stopping on the missing program.
#[test]
fn owned_skill_is_removed_when_the_provider_program_is_missing() {
    use base64::Engine as _;
    let scratch = Scratch::new();
    let skill = scratch
        .root
        .join(r"home\.gemini\config\skills\orchbee\SKILL.md");
    fs::create_dir_all(skill.parent().unwrap()).unwrap();
    // The marker names this environment's Capsule root, which a fresh profile puts under the
    // bundled version, so the file is owned. No Agent program is on PATH.
    let capsule = scratch
        .data()
        .join(r"internal\integrations\agent-observation")
        .join(bundled_version());
    let marker = base64::engine::general_purpose::STANDARD.encode(capsule.to_str().unwrap());
    fs::write(
        &skill,
        format!("<!-- orchbee-agent-integration-skill:v1:{marker} -->\n# stale\n"),
    )
    .unwrap();
    let (output, document) = scratch.uninstall();
    assert!(output.status.success(), "{}", describe(&output));
    assert_ne!(document["result"]["error"], "integrations", "{document}");
    assert!(!skill.exists(), "{document}");
    assert!(!skill.parent().unwrap().exists(), "{document}");
}

/// The bundled Capsule version, which names the Capsule root of a fresh profile.
fn bundled_version() -> String {
    let manifest: Value = serde_json::from_str(include_str!(
        "../../../crates/agent-integration-writer/agent-observation-adapters/bundle/package.json"
    ))
    .unwrap();
    manifest["version"].as_str().unwrap().to_owned()
}

/// A plain test build's uninstall in a scratch profile: no store, a data root whose Capsule folder
/// shows an integration was enabled, and a `PATH` holding only the stub Agent programs and the
/// system folder.
struct Scratch {
    root: PathBuf,
    key: String,
}

impl Scratch {
    fn new() -> Self {
        let mut nonce = [0; 8];
        getrandom::fill(&mut nonce).unwrap();
        let nonce = format!("{:016x}", u64::from_le_bytes(nonce));
        let root = std::env::temp_dir().join(format!("ob-uninstall-agents-{nonce}"));
        for folder in ["home", "local", "roaming", "tmp", "bin"] {
            fs::create_dir_all(root.join(folder)).unwrap();
        }
        let scratch = Self {
            root,
            key: format!(r"Software\ob-test-scratch\uninstall-agents-{nonce}"),
        };
        fs::create_dir_all(
            scratch
                .data()
                .join(r"internal\integrations\agent-observation"),
        )
        .unwrap();
        fs::write(
            scratch.data().join(r"internal\version.json"),
            br#"{"layout":1}"#,
        )
        .unwrap();
        scratch
    }

    fn data(&self) -> PathBuf {
        self.root.join("data")
    }

    /// A stub Agent program that fails and leaves the returned marker whenever it starts.
    fn stub(&self, program: &str) -> PathBuf {
        let marker = self.root.join(format!("{program}-started"));
        fs::write(
            self.root.join(format!(r"bin\{program}.cmd")),
            format!("@echo.>\"{}\"\r\n@exit /b 1\r\n", marker.display()),
        )
        .unwrap();
        marker
    }

    fn uninstall(&self) -> (Output, Value) {
        self.run(&["uninstall", "--confirm", "--format", "json"])
    }

    /// Runs this environment's Orchbee binary with `arguments` in the scratch profile.
    fn run(&self, arguments: &[&str]) -> (Output, Value) {
        let mut command =
            crate::inherited_environment::orchbee_command(env!("CARGO_BIN_EXE_orchbee"));
        command
            .args(arguments)
            .env(
                "PATH",
                format!(
                    "{};{}",
                    self.root.join("bin").display(),
                    system_folder().display()
                ),
            )
            .env("USERPROFILE", self.root.join("home"))
            .env("HOME", self.root.join("home"))
            .env("APPDATA", self.root.join("roaming"))
            .env("LOCALAPPDATA", self.root.join("local"))
            .env("TEMP", self.root.join("tmp"))
            .env("TMP", self.root.join("tmp"))
            .env("ORCHBEE_HOME", self.data())
            .env("ORCHBEE_INSTALL_DIR", self.root.join("store"))
            .env("ORCHBEE_TEST_REGISTRY_KEY", &self.key)
            .env("LC_ALL", "en-US")
            .env_remove("HERMES_HOME")
            .env_remove("HERMES_DATA_DIR_SUFFIX")
            .current_dir(&self.root)
            .stdin(Stdio::null());
        let output = command.output().unwrap();
        let document = serde_json::from_slice(&output.stdout).unwrap_or(Value::Null);
        (output, document)
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = Command::new(system_folder().join("reg.exe"))
            .args(["delete", &format!(r"HKCU\{}", self.key), "/f"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
        let _ = fs::remove_dir_all(&self.root);
    }
}

fn integration<'a>(document: &'a Value, provider: &str) -> &'a Value {
    document["result"]["integrations"]
        .as_array()
        .unwrap()
        .iter()
        .find(|line| line["provider"] == provider)
        .unwrap()
}

struct Profile {
    root: PathBuf,
    client: PathBuf,
    stem: String,
    key: String,
}

impl Profile {
    fn new(client: &Path) -> Self {
        let nonce = format!(
            "{:x}-{:x}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        let root = std::env::temp_dir().join(format!("ob-uninstall-{nonce}"));
        for folder in ["home", "local", "roaming", "tmp", "bin"] {
            fs::create_dir_all(root.join(folder)).unwrap();
        }
        let stem = client.file_stem().unwrap().to_str().unwrap().to_owned();
        assert!(stem.starts_with("ob-test-"), "a test package, not {stem}");
        Self {
            root,
            client: client.to_owned(),
            stem,
            key: format!(r"Software\ob-test-scratch\uninstall-{nonce}"),
        }
    }

    fn store(&self) -> PathBuf {
        self.root.join("local").join("Programs").join(&self.stem)
    }

    fn data(&self) -> PathBuf {
        self.root.join("home").join(format!(".{}", self.stem))
    }

    fn agent_file(&self) -> PathBuf {
        self.root.join(r"home\.gemini\config\hooks.json")
    }

    fn agent_skill(&self) -> PathBuf {
        self.root
            .join(r"home\.gemini\config\skills\orchbee\SKILL.md")
    }

    fn shortcut(&self) -> PathBuf {
        self.root.join(format!(
            r"roaming\Microsoft\Windows\Start Menu\Programs\{}.lnk",
            self.stem
        ))
    }

    /// `program` in this profile only: no inherited Orchbee variable, no Agent program on `PATH`.
    fn command(&self, program: &Path) -> Command {
        let system = system_folder();
        let mut command = crate::inherited_environment::orchbee_command(program);
        command
            .env(
                "PATH",
                format!("{};{}", self.root.join("bin").display(), system.display()),
            )
            .env("USERPROFILE", self.root.join("home"))
            .env("HOME", self.root.join("home"))
            .env("APPDATA", self.root.join("roaming"))
            .env("LOCALAPPDATA", self.root.join("local"))
            .env("TEMP", self.root.join("tmp"))
            .env("TMP", self.root.join("tmp"))
            .env("ORCHBEE_HOME", self.data())
            .env("ORCHBEE_INSTALL_DIR", self.store())
            .env("ORCHBEE_TEST_REGISTRY_KEY", &self.key)
            .env("LC_ALL", "en-US")
            .current_dir(&self.root)
            .stdin(Stdio::null());
        command
    }

    fn run(&self, program: &Path, arguments: &[&str]) -> (Output, Value) {
        let output = self.command(program).args(arguments).output().unwrap();
        let document = serde_json::from_slice(&output.stdout).unwrap_or(Value::Null);
        (output, document)
    }

    /// Seeds the Antigravity integration an earlier version enabled: the writer's own enable,
    /// run in a child of this test binary under the scratch profile.
    fn seed_earlier_version_integration(&self) {
        let output = self
            .command(&std::env::current_exe().unwrap())
            .args([
                "--ignored",
                "--nocapture",
                "seed_earlier_version_antigravity_integration",
            ])
            .output()
            .unwrap();
        assert!(output.status.success(), "{}", describe(&output));
        assert!(
            String::from_utf8_lossy(&output.stdout).contains("1 passed; 0 failed"),
            "{}",
            describe(&output)
        );
    }

    fn reg(&self, arguments: &[&str]) -> Output {
        Command::new(system_folder().join("reg.exe"))
            .args(arguments)
            .stdin(Stdio::null())
            .output()
            .unwrap()
    }

    /// The scratch `Path` value's registry type and text; `None` when the value is absent.
    fn path_value(&self) -> Option<(String, String)> {
        let output = self.reg(&[
            "query",
            &format!(r"HKCU\{}\Environment", self.key),
            "/v",
            "Path",
        ]);
        let text = String::from_utf8_lossy(&output.stdout).into_owned();
        if !output.status.success() {
            return None;
        }
        text.lines().find_map(|line| {
            let rest = line.trim_start().strip_prefix("Path")?.trim_start();
            let (kind, value) = rest.split_once(char::is_whitespace).unwrap_or((rest, ""));
            kind.starts_with("REG_")
                .then(|| (kind.to_owned(), value.trim().to_owned()))
        })
    }

    fn set_path(&self, kind: &str, value: &str) {
        let environment = format!(r"HKCU\{}\Environment", self.key);
        let arguments = [
            "add",
            environment.as_str(),
            "/v",
            "Path",
            "/t",
            kind,
            "/d",
            value,
            "/f",
        ];
        assert!(self.reg(&arguments).status.success());
    }

    fn registered(&self) -> bool {
        self.reg(&[
            "query",
            &format!(r"HKCU\{}\Uninstall\com.{}.desktop_is1", self.key, self.stem),
        ])
        .status
        .success()
    }

    /// Installs the package and stands in for the PATH step's launcher in `bin`, which it returns.
    fn install(&self) -> PathBuf {
        let (output, install) =
            self.run(&self.client, &["install", "--no-path", "--format", "json"]);
        assert_eq!(output.status.code(), Some(0), "{}", describe(&output));
        assert_eq!(install["result"]["activated"], true);
        let release = PathBuf::from(install["result"]["releasePath"].as_str().unwrap());
        let launcher = self.store().join("bin").join(format!("{}.exe", self.stem));
        fs::create_dir_all(launcher.parent().unwrap()).unwrap();
        fs::copy(
            release.join(format!("{}-launcher.exe", self.stem)),
            &launcher,
        )
        .unwrap();
        launcher
    }

    /// Installs the package, then stands in for the installer and the PATH step: the launcher in
    /// `bin`, the `Path` entry, the registration, the shortcut, a `desktop` folder and the
    /// installer's own uninstaller files in the store root. Seeds one Agent integration as an
    /// earlier version wrote it, and starts the Session.
    fn prepare(&self) -> PathBuf {
        let launcher = self.install();
        fs::create_dir_all(self.store().join("desktop")).unwrap();
        fs::write(self.store().join(r"desktop\placeholder.txt"), b"desktop").unwrap();
        for name in ["unins000.exe", "unins000.dat"] {
            fs::write(self.store().join(name), b"the installer's").unwrap();
        }
        let path = format!(
            "{};{};{}",
            OTHER_ENTRIES[0],
            self.store().join("bin").display(),
            OTHER_ENTRIES[1]
        );
        self.set_path("REG_EXPAND_SZ", &path);
        let registration = format!(r"HKCU\{}\Uninstall\com.{}.desktop_is1", self.key, self.stem);
        assert!(
            self.reg(&[
                "add",
                registration.as_str(),
                "/v",
                "DisplayName",
                "/d",
                "scratch",
                "/f",
            ])
            .status
            .success()
        );
        fs::create_dir_all(self.shortcut().parent().unwrap()).unwrap();
        fs::write(self.shortcut(), b"shortcut").unwrap();
        // The Agent's own file exists before the enable; its program is a stub on this PATH.
        fs::write(self.root.join(r"bin\agy.cmd"), b"@exit /b 99\r\n").unwrap();
        fs::create_dir_all(self.agent_file().parent().unwrap()).unwrap();
        fs::write(self.agent_file(), AGENT_FILE).unwrap();
        self.seed_earlier_version_integration();
        assert_ne!(fs::read_to_string(self.agent_file()).unwrap(), AGENT_FILE);
        assert!(self.agent_skill().is_file());
        let (output, _) = self.run(&launcher, &["server", "start", "--format", "json"]);
        assert_eq!(output.status.code(), Some(0), "{}", describe(&output));
        fs::write(self.data().join("config.toml"), b"# kept\n").unwrap();
        launcher
    }

    fn uninstall_once(&self, delete_data: bool) {
        let launcher = self.prepare();
        // With all data deleted, an item neither Orchbee nor its installer wrote stays in each root.
        let other: &[&str] = if delete_data { &["notes.txt"] } else { &[] };
        for root in [self.store(), self.data()] {
            for name in other {
                fs::write(root.join(name), b"not Orchbee's").unwrap();
            }
        }
        // The program that starts an Agent may still run, which Windows removes no file of.
        let in_use = self.data().join(r"internal\limits\ob-test-agy.exe");
        fs::create_dir_all(in_use.parent().unwrap()).unwrap();
        let running = fs::File::options()
            .create(true)
            .truncate(true)
            .write(true)
            .share_mode(0)
            .open(&in_use)
            .unwrap();
        let mut arguments = vec!["uninstall", "--confirm", "--format", "json"];
        if delete_data {
            arguments.push("--delete-data");
        }
        let started = Instant::now();
        let (output, document) = self.run(&launcher, &arguments);
        drop(running);
        assert_eq!(output.status.code(), Some(0), "{}", describe(&output));
        let schema: Value =
            serde_json::from_str(include_str!("../src/cli/schemas/orchbee.uninstall.json"))
                .unwrap();
        assert!(
            jsonschema::validator_for(&schema)
                .unwrap()
                .is_valid(&document),
            "{document}"
        );
        let result = &document["result"];
        assert_eq!(result["storeRoot"], self.store().display().to_string());
        assert_eq!(result["dataRoot"], self.data().display().to_string());
        assert_eq!(result["error"], Value::Null, "{document}");
        assert_eq!(
            result["remaining"][0],
            in_use.display().to_string(),
            "{document}"
        );
        assert_eq!(result["store"], "scheduled", "{document}");
        let sessions = result["sessions"].as_array().unwrap();
        assert!(
            !sessions.is_empty()
                && sessions
                    .iter()
                    .all(|session| session["result"] == "stopped")
        );
        let antigravity = result["integrations"]
            .as_array()
            .unwrap()
            .iter()
            .find(|line| line["provider"] == "antigravity")
            .unwrap();
        assert_eq!(antigravity["result"], "disabled", "{document}");
        assert_eq!(result["pathEntry"]["result"], "removed");
        assert!(
            result["installerEntries"]
                .as_array()
                .unwrap()
                .iter()
                .all(|entry| entry["result"] == "removed")
        );
        let kept: Vec<Value> = if delete_data {
            [self.store(), self.data()]
                .iter()
                .map(|root| serde_json::json!({"path": root.display().to_string(), "items": 1}))
                .collect()
        } else {
            Vec::new()
        };
        assert_eq!(result["kept"], Value::Array(kept), "{document}");
        // Orchbee's program files go once the Client and the launcher have exited, and nothing of the
        // installer stays; the folder goes with them unless it keeps another item.
        let expected = (!other.is_empty()).then(|| names(other));
        while entries(&self.store()) != expected {
            assert!(
                started.elapsed() < Duration::from_secs(30),
                "the program folder holds {:?}",
                entries(&self.store())
            );
            std::thread::sleep(Duration::from_millis(100));
        }
        assert_eq!(fs::read_to_string(self.agent_file()).unwrap(), AGENT_FILE);
        assert!(!self.agent_skill().parent().unwrap().exists());
        assert_eq!(
            self.path_value(),
            Some(("REG_EXPAND_SZ".to_owned(), OTHER_ENTRIES.join(";")))
        );
        assert!(!self.registered());
        assert!(!self.shortcut().exists());
        // A second run finds nothing left of the program, and removes what is no longer in use.
        let (output, again) = self.run(&self.client, &arguments);
        assert_eq!(output.status.code(), Some(0), "{}", describe(&output));
        assert_eq!(again["result"]["store"], "absent", "{again}");
        assert_eq!(again["result"]["pathEntry"]["result"], "absent", "{again}");
        if delete_data {
            assert_eq!(entries(&self.data()), Some(names(other)));
        } else {
            for removed in [
                "logs",
                r"internal\integrations",
                r"internal\limits",
                r"internal\cache",
                r"internal\runtime",
                r"internal\tmp",
            ] {
                assert!(!self.data().join(removed).exists(), "{removed}");
            }
            assert!(self.data().join("config.toml").is_file());
            assert!(self.data().join("sessions").is_dir());
        }
    }

    fn remove_the_only_entry(&self, kind: &str) {
        let launcher = self.install();
        self.set_path(kind, &self.store().join("bin").display().to_string());
        let started = Instant::now();
        let output = self
            .command(&launcher)
            .arg("--installer-uninstall")
            .output()
            .unwrap();
        assert_eq!(
            output.status.code(),
            Some(0),
            "{kind}: {}",
            describe(&output)
        );
        assert_eq!(
            self.path_value(),
            Some((kind.to_owned(), String::new())),
            "{kind}"
        );
        while entries(&self.store()).is_some() {
            assert!(
                started.elapsed() < Duration::from_secs(30),
                "the program folder holds {:?}",
                entries(&self.store())
            );
            std::thread::sleep(Duration::from_millis(100));
        }
    }

    fn remove_from_a_waiting_uninstaller(&self) {
        let launcher = self.install();
        let entry = self.store().join("bin").display().to_string();
        self.set_path("REG_EXPAND_SZ", &format!("{};{entry}", OTHER_ENTRIES[0]));
        // Copies of the command processor stand in for the uninstaller, which starts the helper and
        // waits for it, and for another program, both in the store root beside Orchbee's entries.
        let shell = system_folder().join("cmd.exe");
        let uninstaller = self.store().join("unins000.exe");
        let other = self.store().join("unins001.exe");
        fs::copy(&shell, &uninstaller).unwrap();
        fs::copy(&shell, &other).unwrap();
        let helper = format!(
            r#"/d /s /c ""{}" --installer-uninstall""#,
            launcher.display()
        );
        // The other program waits on its open, empty input and ends once that closes.
        let mut running = self
            .command(&other)
            .args(["/d", "/q", "/k"])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let blocked = self
            .command(&uninstaller)
            .raw_arg(&helper)
            .output()
            .unwrap();
        drop(running.stdin.take());
        running.wait().unwrap();
        assert_eq!(blocked.status.code(), Some(3), "{}", describe(&blocked));
        assert!(
            String::from_utf8_lossy(&blocked.stderr).contains("unins001.exe"),
            "{}",
            describe(&blocked)
        );
        assert!(launcher.is_file() && self.store().join("active.json").is_file());
        assert_eq!(
            self.path_value(),
            Some((
                "REG_EXPAND_SZ".to_owned(),
                format!("{};{entry}", OTHER_ENTRIES[0])
            ))
        );
        let started = Instant::now();
        let removed = self
            .command(&uninstaller)
            .raw_arg(&helper)
            .output()
            .unwrap();
        assert_eq!(removed.status.code(), Some(0), "{}", describe(&removed));
        assert_eq!(
            self.path_value(),
            Some(("REG_EXPAND_SZ".to_owned(), OTHER_ENTRIES[0].to_owned()))
        );
        // Orchbee's files go once the helper and the launcher have exited; the uninstaller's own
        // files stay for it to remove.
        let expected = Some(names(&["unins000.exe", "unins001.exe"]));
        while entries(&self.store()) != expected {
            assert!(
                started.elapsed() < Duration::from_secs(30),
                "the program folder holds {:?}",
                entries(&self.store())
            );
            std::thread::sleep(Duration::from_millis(100));
        }
    }

    /// Stops a Session a failed run left, then deletes the scratch key and the profile.
    fn release(&self) {
        let _ = self.run(
            &self.client,
            &["server", "stop", "--confirm", "--format", "json"],
        );
        let _ = self.reg(&["delete", &format!(r"HKCU\{}", self.key), "/f"]);
        let _ = fs::remove_dir_all(&self.root);
    }
}

/// The names in `folder`, sorted; `None` when it is gone.
fn entries(folder: &Path) -> Option<Vec<String>> {
    let mut names: Vec<String> = fs::read_dir(folder)
        .ok()?
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    Some(names)
}

fn names(list: &[&str]) -> Vec<String> {
    let mut names: Vec<String> = list.iter().map(|name| (*name).to_owned()).collect();
    names.sort();
    names
}

fn system_folder() -> PathBuf {
    PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32")
}

fn describe(output: &Output) -> String {
    format!(
        "stdout={} stderr={}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    )
}
