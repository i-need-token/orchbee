//! A run's release comes only from the one log that run made or shares with those started in the same
//! second, when it compacts from what that log says of its model, and its mode key only from bindings
//! it can have started with.
use super::{Known, read};
use crate::Version;
use std::{
    fs,
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

const PID: u32 = 4_120;

/// A home folder under the system temporary directory, removed on drop, and a run that started as
/// it was made.
struct Home {
    path: PathBuf,
    started: u64,
}

impl Home {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let path = std::env::temp_dir().join(format!(
            "orchbee-antigravity-run-{:032x}",
            u128::from_le_bytes(nonce)
        ));
        fs::create_dir_all(path.join(".gemini/antigravity-cli/log")).unwrap();
        let now = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .unwrap();
        Self {
            path,
            started: u64::try_from(now.as_millis()).unwrap(),
        }
    }

    fn write(&self, file: &str, text: &str) -> PathBuf {
        let path = self.path.join(".gemini/antigravity-cli").join(file);
        fs::write(&path, text).unwrap();
        path
    }

    /// Key bindings a person saved a minute before this home was made.
    fn bindings(&self, text: &str) {
        let file = fs::File::options()
            .write(true)
            .open(self.write("keybindings.json", text))
            .unwrap();
        file.set_modified(SystemTime::now() - Duration::from_secs(60))
            .unwrap();
    }

    /// A log as Antigravity starts one, of the process `pid`.
    fn log(&self, name: &str, pid: u32) {
        self.write(&format!("log/{name}"), &head(pid, "1.5.32"));
    }

    /// The files of the process `PID` started `later` milliseconds after this home was made.
    fn run(&self, later: i64) -> Option<Known> {
        let started = self.started.saturating_add_signed(later);
        read(&self.path, PID, started, |_| false)
    }

    /// The release of the process `PID`, which has the logs `open` open.
    fn holding(&self, open: &[&str]) -> Option<Version> {
        let holds = |log: &Path| open.iter().any(|name| log.ends_with(name));
        read(&self.path, PID, self.started, holds).map(|run| run.release)
    }
}

/// What Antigravity `release` writes first into its log, in the process `pid`.
fn head(pid: u32, release: &str) -> String {
    let line = |text: &str| format!("I1217 01:50:16.506986      27 server.go:3675] {text}\n");
    [
        line("Model resolved via default"),
        line(&format!("Starting language server process with pid {pid}")),
        line(&format!("Language server version: {release}")),
    ]
    .concat()
}

impl Drop for Home {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.path);
    }
}

#[test]
fn a_release_comes_only_from_the_one_log_its_run_made() {
    let home = Home::new();
    let release = |later| home.run(later).map(|run| run.release);
    home.log("cli-20261217_015015.log", PID + 1);
    assert!(release(0).is_none(), "another process's log");
    home.log("cli-20261217_015016.log", PID);
    assert!(release(0) == Version::parse("1.5.32"));
    assert!(release(60_000).is_none(), "a log older than the run");
    assert!(
        release(-120_000).is_none(),
        "a log made long after its start"
    );
    home.log("cli-20261217_015017.log", PID);
    assert!(release(0).is_none(), "two logs that name the process");
}

#[test]
fn runs_that_start_in_the_same_second_share_a_log() {
    let home = Home::new();
    let release = Version::parse("1.5.32");
    home.log("cli-20261217_015016.log", PID + 1);
    home.log("cli-20261217_015017.log", PID + 2);
    assert!(home.holding(&[]).is_none(), "logs of other processes");
    assert!(home.holding(&["cli-20261217_015016.log"]) == release);
    let both = ["cli-20261217_015016.log", "cli-20261217_015017.log"];
    assert!(home.holding(&both).is_none(), "no run has two logs");
    home.log("cli-20261217_015018.log", PID);
    assert!(home.holding(&both) == release, "its own log names it");
}

#[test]
fn a_log_may_name_each_of_the_runs_that_share_it() {
    let home = Home::new();
    let shared = |other: &str| {
        let heads = head(PID, "1.5.32") + &head(PID + 1, other);
        home.write("log/cli-20261217_015016.log", &heads);
        home.run(0).map(|run| run.release)
    };
    assert!(shared("1.5.32") == Version::parse("1.5.32"));
    assert!(shared("1.6.1").is_none(), "two releases");
}

#[test]
fn the_mode_key_counts_only_with_bindings_the_run_started_with() {
    let home = Home::new();
    home.log("cli-20261217_015016.log", PID);
    // The run started a second before this home was made, so the bindings written next are
    // plainly written since: a file system dates a write by a coarser clock, which can read a
    // little earlier than the clock read just before the write.
    let cycles = || home.run(-1_000).expect("the run's log").cycles_modes;
    assert!(cycles(), "Antigravity's own bindings");
    home.write("keybindings.json", r#"{"cli.cycle_mode": ["shift+tab"]}"#);
    assert!(!cycles(), "written since the run started");
    for (bindings, expected) in [
        (r#"{"cli.cycle_mode": ["shift+tab"]}"#, true),
        (r#"{"cli.cycle_mode": ["ctrl+y", "shift+tab"]}"#, true),
        (r#"{"prompt.submit_alternate": ["alt+m"]}"#, true),
        (r#"{"cli.cycle_mode": ["ctrl+y"]}"#, false),
        (r#"{"cli.cycle_mode": []}"#, false),
        (r#"{"navigation.tab": ["tab", "Shift+Tab"]}"#, false),
        (r#"{"cli.cycle_mode": "shift+tab"}"#, false),
        ("not bindings", false),
    ] {
        home.bindings(bindings);
        assert_eq!(cycles(), expected, "{bindings}");
    }
}

#[test]
fn the_key_that_leaves_the_agent_view_counts_until_it_is_known_to_do_something_else() {
    let home = Home::new();
    home.log("cli-20261217_015016.log", PID);
    let rebinds = || home.run(-1_000).expect("the run's log").rebinds_view;
    assert!(!rebinds(), "Antigravity's own bindings");
    home.write("keybindings.json", r#"{"cli.escape": ["alt+]"]}"#);
    assert!(!rebinds(), "written since the run started");
    for (bindings, expected) in [
        (r#"{"cli.cycle_mode": ["shift+tab"]}"#, false),
        (r#"{"agent_view.focus_right": ["ctrl+l", "alt+]"]}"#, false),
        (r#"{"agent_view.focus_right": ["ctrl+l"]}"#, true),
        (r#"{"cli.escape": ["esc", "Alt+]"]}"#, true),
    ] {
        home.bindings(bindings);
        assert_eq!(rebinds(), expected, "{bindings}");
    }
}

/// What Antigravity writes into its log as the thread `thread` picks a model a person added, of which
/// their settings say `limits`.
fn picked(thread: u32, model: &str, limits: &str) -> String {
    let line =
        |text: String| format!("I1227 04:58:16.809309  {thread:>6} server.go:3020] {text}\n");
    [
        line(format!("Resolving model {model}")),
        line(format!(
            "Custom model config override: model_id:MODEL_BYOM  {limits}model_features:{{supports_pdf:true  \
             supported_mime_types:{{key:\"image/png\"  value:true}}}}  model_name:\"example\""
        )),
    ]
    .concat()
}

#[test]
fn a_run_compacts_as_its_log_says_of_the_model() {
    let home = Home::new();
    let log = "log/cli-20261227_045816.log";
    // Each limit is where agy 1.6.4 was seen to compact with a model of these settings.
    let mut text = [
        head(PID, "1.6.4"),
        picked(1, "t/small", "max_tokens:128000  "),
        picked(1, "t/short", "max_tokens:256000  max_output_tokens:8192 "),
        picked(1, "t/large", "max_tokens:1048576  "),
        picked(1, "t/none", ""),
        picked(1, "t/answer", "max_tokens:60000  "),
    ]
    .concat();
    home.write(log, &text);
    let mut run = home.run(0).unwrap();
    let mut at = |model: &str| {
        let compacts = run.files().compaction.unwrap().at(model);
        compacts.map(std::num::NonZeroU32::get)
    };
    assert_eq!(at("t/small"), Some(62_464));
    assert_eq!(at("t/small · high"), Some(62_464));
    assert_eq!(at("t/short"), Some(216_000));
    assert_eq!(at("t/large"), Some(512_000));
    assert_eq!(at("t/none"), Some(512_000));
    assert_eq!(at("t/answer"), None, "no room beside its answer");
    assert_eq!(at("Gemini 3.5 Pro · high"), Some(512_000));
    assert_eq!(at("Claude Sonnet 5"), None, "nothing tells");

    // Two threads that pick at once: neither one's settings are taken for the other's model.
    let (later, other) = (
        picked(1, "t/later", "max_tokens:200000  "),
        picked(27, "t/other", "max_tokens:100000  "),
    );
    for lines in later.lines().zip(other.lines()) {
        text.push_str(&format!("{}\n{}\n", lines.0, lines.1));
    }
    home.write(log, &text);
    assert_eq!(at("t/other"), Some(34_464));
    assert_eq!(at("t/later"), None);

    // A line counts once it is whole.
    let (part, rest) = later.split_at(later.len() - 20);
    text.push_str(part);
    home.write(log, &text);
    assert_eq!(at("t/later"), None);
    text.push_str(rest);
    home.write(log, &text);
    assert_eq!(at("t/later"), Some(134_464));
}
