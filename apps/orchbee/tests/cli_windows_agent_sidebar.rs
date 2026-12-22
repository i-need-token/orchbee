//! The sidebar's Agent list while its Agents work: the CLI, Server, Worker and Zig Host under test,
//! a TUI Client that runs in a terminal of a second Session, and two fake Codex processes that keep
//! printing while their window titles flip between working and idle, each in a Workspace of its own
//! inside a real Git repository. Once a row appears it must stay, whichever commits, output and Git
//! reads land meanwhile. Completion and input-driven display transitions have separate viewer witnesses.
//! Before the fix a row vanished about every two seconds.
//!
//! The list's other end: once a Panel's close is accepted, its Agent leaves the list and cannot be
//! addressed, although the Agent, a child of the Panel's shell, holds the console through the
//! close's grace. Before the fix it stayed listed and addressable until the close finished.
//!
//! The Agents themselves are callers too: a command Codex runs acts on the Panel that shows its
//! conversation, although its environment is that of another terminal. Before the fix it acted on
//! that terminal's Panel, and failed once that one was closed.
#![cfg(windows)]

#[allow(dead_code)]
#[path = "support/windows_tui_session.rs"]
mod session;

use session::Fixture;
use std::{
    fs,
    path::PathBuf,
    process::Command,
    time::{Duration, Instant},
};

const COLUMNS: u16 = 112;
const ROWS: u16 = 32;
/// The branch both repositories check out.
const BRANCH: &str = "agent-sidebar";
/// Bounds how long a started Agent takes to reach the list through the Server's process sampler.
const LISTED: Duration = Duration::from_secs(20);
/// Long enough for several state changes of each Agent.
const WATCH: Duration = Duration::from_secs(12);
/// Bracketed paste on first, then a title flip every 1.5 s and a line every 100 ms, as a working
/// Codex does: its idle title counts only once the program has taken the terminal over.
const FAKE_CODEX: &str = "$spin = [char]0x280B\r\n\
    [Console]::Write([char]27 + '[?2004h')\r\n\
    while ($true) {\r\n  \
      $Host.UI.RawUI.WindowTitle = \"$spin fake\"\r\n  \
      1..15 | ForEach-Object { Write-Host \"working $_\"; Start-Sleep -Milliseconds 100 }\r\n  \
      $Host.UI.RawUI.WindowTitle = 'fake'\r\n  \
      1..15 | ForEach-Object { Write-Host \"idle $_\"; Start-Sleep -Milliseconds 100 }\r\n\
    }\r\n";

#[test]
fn listed_agents_stay_listed_and_follow_their_terminals_while_they_work() {
    let fixture = Fixture::new("orchbee-agent-sidebar-", &["work/alpha", "work/beta"]);
    fs::write(fixture.path("work/codex.ps1"), FAKE_CODEX).unwrap();
    repository(&fixture, "work/alpha");
    repository(&fixture, "work/beta");
    let tui = fixture.start_tui(COLUMNS, ROWS);
    fixture.settle_ready(&tui.client);
    let mut sidebar = Sidebar {
        fixture: &fixture,
        terminal: &tui.terminal,
        listed: 0,
        samples: 0,
        failures: Vec::new(),
    };

    // The first row must also hold while the second Agent is being created.
    start_codex(&fixture, "alpha", "work/alpha");
    sidebar.until_listed(1);
    // One Agent must visibly change color before another row can supply a different state.
    // Compare chromatic families so a Working pulse cannot masquerade as a state change.
    let mut state_colors = std::collections::BTreeSet::new();
    let deadline = Instant::now() + LISTED;
    while !(state_colors.contains(&1) && (state_colors.contains(&0) || state_colors.contains(&2))) {
        sidebar.sample();
        if let Some(color) = fixture.state_color(&tui.terminal, "fake")
            && let Some(family) = chromatic_family(&color)
        {
            state_colors.insert(family);
        }
        assert!(
            Instant::now() < deadline,
            "the same Agent's state cell never followed Working and completion colors: {state_colors:?}"
        );
    }
    start_codex(&fixture, "beta", "work/beta");
    sidebar.until_listed(2);

    let started = Instant::now();
    while started.elapsed() < WATCH {
        sidebar.sample();
    }
    assert!(
        sidebar.failures.is_empty(),
        "{} of {} samples failed\n{}",
        sidebar.failures.len(),
        sidebar.samples,
        sidebar.failures.join("\n")
    );
    let screen = fixture.screen(&tui.terminal);
    assert!(
        screen.contains(BRANCH),
        "Git never reached the sidebar:\n{screen}"
    );
}

#[test]
fn an_agent_leaves_the_list_once_its_panels_close_is_accepted() {
    let fixture = Fixture::new("orchbee-agent-close-", &[]);
    fs::write(fixture.path("work/codex.ps1"), FAKE_CODEX).unwrap();
    let panel = start_codex_under_shell(&fixture);
    let started = Instant::now();
    loop {
        let listed = fixture.run(&["agent", "list"]);
        if listed.code == Some(0)
            && items(&listed)
                .iter()
                .any(|item| item["placement"]["panelId"] == panel.as_str())
        {
            break;
        }
        assert!(
            started.elapsed() < LISTED,
            "the Agent was never listed: {listed}"
        );
    }

    let closed = fixture.run(&["panel", "close", &panel, "--confirm"]);
    assert_eq!(closed.code, Some(0), "{closed}");
    let listed = fixture.run(&["agent", "list"]);
    assert_eq!(listed.code, Some(0), "{listed}");
    assert!(
        items(&listed).is_empty(),
        "the Session's only Agent stayed listed after its Panel's close was accepted: {listed}"
    );
    let named = fixture.run(&["agent", "get", "--panel", &panel]);
    let unknown = fixture.run(&["agent", "get", "--panel", &"f".repeat(32)]);
    assert_ne!(unknown.code, Some(0), "{unknown}");
    assert_eq!(
        (named.code, &named.document["failure"]["kind"]),
        (unknown.code, &unknown.document["failure"]["kind"]),
        "a closing Panel must answer as an unknown one\nclosing: {named}\nunknown: {unknown}"
    );
}

#[test]
fn a_command_of_codex_acts_on_the_panel_of_its_conversation() {
    let fixture = Fixture::new("orchbee-agent-caller-", &["work/alpha", "work/beta"]);
    fs::write(fixture.path("work/codex.ps1"), FAKE_CODEX).unwrap();
    let conversations = [
        ("work/alpha", "019f3d80-0000-7000-8000-000000000001"),
        ("work/beta", "019f3d80-0000-7000-8000-000000000002"),
    ];
    let [alpha, beta] = conversations.map(|(directory, _)| start_codex(&fixture, "own", directory));
    let started = Instant::now();
    while items(&fixture.run(&["agent", "list"])).len() < conversations.len() {
        assert!(
            started.elapsed() < LISTED,
            "the Agents were never listed: {}",
            fixture.run(&["agent", "list"])
        );
    }
    // Each Codex has a conversation in its own folder, which it files as Codex does.
    let records = PathBuf::from(fixture.path("home/.codex/sessions/2026/12/22"));
    fs::create_dir_all(&records).unwrap();
    for (directory, conversation) in conversations {
        let line = serde_json::json!({"type": "session_meta", "payload": {
            "id": conversation, "cwd": fixture.path(directory), "thread_source": "user",
        }});
        fs::write(
            records.join(format!("rollout-2026-12-22T10-00-00-{conversation}.jsonl")),
            format!("{line}\n"),
        )
        .unwrap();
    }

    let listed = fixture.run(&["terminal", "list"]);
    let terminals = listed.document["result"]["terminals"].as_array().unwrap();
    let ids = |panel: &str| {
        let bound = |terminal: &&serde_json::Value| terminal["boundTo"]["panelId"] == panel;
        let terminal = terminals.iter().find(bound).unwrap();
        ["terminalId", "workerId"].map(|id| terminal[id].as_str().unwrap().to_owned())
    };
    let (of_alpha, of_beta) = (ids(&alpha), ids(&beta));
    // `panel current` of a command of `conversation` in the environment of the terminal `named`.
    let current = |conversation: &str, named: &[String; 2]| {
        let output = fixture
            .command(&["panel", "current", "--format=json"])
            .env("ORCHBEE_TERMINAL_ID", &named[0])
            .env("ORCHBEE_WORKER_ID", &named[1])
            .env("CODEX_SESSION_ID", conversation)
            .output()
            .unwrap();
        let document: serde_json::Value = serde_json::from_slice(&output.stdout).unwrap();
        let error = String::from_utf8(output.stderr).unwrap();
        (document, error)
    };
    let panel = |(document, error): (serde_json::Value, String)| {
        let panel = document["result"]["panel"]["panelId"].as_str();
        panel
            .unwrap_or_else(|| panic!("{document}\n{error}"))
            .to_owned()
    };
    let [of_a, of_b] = conversations.map(|(_, conversation)| conversation);
    assert_eq!(panel(current(of_a, &of_alpha)), alpha);
    assert_eq!(panel(current(of_b, &of_alpha)), beta);
    // A conversation no terminal shows is not that of the terminal the environment names.
    let (refused, error) = current("019f3d80-0000-7000-8000-000000000003", &of_beta);
    assert_eq!(refused["failure"]["kind"], "not-found", "{refused}");
    assert!(error.contains("this Codex conversation"), "{error}");

    let closed = fixture.run(&["panel", "close", &alpha, "--confirm"]);
    assert_eq!(closed.code, Some(0), "{closed}");
    assert_eq!(panel(current(of_b, &of_alpha)), beta);
}

fn items(run: &session::Run) -> Vec<serde_json::Value> {
    run.document["result"]["items"]
        .as_array()
        .unwrap_or_else(|| panic!("{run}"))
        .clone()
}

/// Ignore brightness animation while distinguishing green Done from native or blue Working.
fn chromatic_family(color: &[u16]) -> Option<usize> {
    match color {
        [32 | 92] => Some(1),
        [34 | 94] => Some(2),
        [39 | 30 | 37 | 90 | 97] => Some(0),
        [31 | 91] => Some(3),
        [38, 5, 2 | 10] => Some(1),
        [38, 5, 4 | 12] => Some(2),
        [38, 5, 0 | 7 | 8 | 15] => Some(0),
        [38, 2, r, g, b] => {
            let channels = [*r, *g, *b];
            let maximum = *channels.iter().max()?;
            let minimum = *channels.iter().min()?;
            if maximum.saturating_sub(minimum) <= 16 {
                Some(0)
            } else {
                channels
                    .iter()
                    .position(|c| *c == maximum)
                    .map(|channel| if channel == 0 { 3 } else { channel })
            }
        }
        _ => None,
    }
}

/// Reads one TUI's screen and records every listed row that went missing.
struct Sidebar<'a> {
    fixture: &'a Fixture,
    terminal: &'a str,
    listed: usize,
    samples: usize,
    failures: Vec<String>,
}

impl Sidebar<'_> {
    fn sample(&mut self) -> String {
        let screen = self.fixture.screen(self.terminal);
        let rows = agent_rows(&screen).count();
        self.samples += 1;
        if rows < self.listed {
            self.failures.push(format!(
                "{rows} Agent rows after {} were listed:\n{screen}",
                self.listed
            ));
        }
        self.listed = self.listed.max(rows);
        screen
    }

    fn until_listed(&mut self, expected: usize) {
        let started = Instant::now();
        while self.listed < expected {
            let screen = self.sample();
            assert!(
                started.elapsed() < LISTED,
                "never listed {expected} Agents:\n{screen}"
            );
        }
    }
}

/// An Agent row names its provider by the product name, as in `fake · Codex`.
fn agent_rows(screen: &str) -> impl Iterator<Item = &str> {
    screen.lines().filter(|line| line.contains(" Codex"))
}

fn repository(fixture: &Fixture, directory: &str) {
    let path = fixture.path(directory);
    for words in [
        &["init", "--quiet", "--initial-branch=agent-sidebar"][..],
        &[
            "-c",
            "user.name=Orchbee Fixture",
            "-c",
            "user.email=fixture@example.invalid",
            "-c",
            "commit.gpgsign=false",
            "commit",
            "--quiet",
            "--allow-empty",
            "-m",
            "seed",
        ],
    ] {
        let output = Command::new("git")
            .args(words)
            .current_dir(&path)
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "git {words:?}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }
}

/// Starts the fake Codex in a Workspace of its own, leaving the TUI's Workspace selected; returns
/// the Panel.
fn start_codex(fixture: &Fixture, label: &str, directory: &str) -> String {
    let script = fixture.path("work/codex.ps1");
    let system = std::env::var("SystemRoot").unwrap();
    let powershell = format!("{system}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    let cwd = fixture.path(directory);
    let environment = fixture.terminal_environment();
    let mut words = vec![
        "workspace",
        "create",
        "--label",
        label,
        "--cwd",
        &cwd,
        "--no-focus",
        "--exec",
        &powershell,
        "--arg",
        "-NoProfile",
        "--arg",
        "-ExecutionPolicy",
        "--arg",
        "Bypass",
        "--arg",
        "-File",
        "--arg",
        &script,
    ];
    words.extend(environment.iter().map(String::as_str));
    created_panel(&fixture.run(&words))
}

/// Starts the fake Codex as a child of the Panel's shell, as a person starts an Agent, so ending
/// the shell leaves the Agent holding the console; returns the Panel.
fn start_codex_under_shell(fixture: &Fixture) -> String {
    let script = fixture.path("work/codex.ps1");
    let system = std::env::var("SystemRoot").unwrap();
    let powershell = format!("{system}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
    let child = format!("& '{powershell}' -NoProfile -ExecutionPolicy Bypass -File '{script}'");
    let cwd = fixture.path("work");
    let environment = fixture.terminal_environment();
    let mut words = vec![
        "workspace",
        "create",
        "--label",
        "closing",
        "--cwd",
        &cwd,
        "--no-focus",
        "--exec",
        &powershell,
        "--arg",
        "-NoProfile",
        "--arg",
        "-Command",
        "--arg",
        &child,
    ];
    words.extend(environment.iter().map(String::as_str));
    created_panel(&fixture.run(&words))
}

fn created_panel(created: &session::Run) -> String {
    assert_eq!(created.code, Some(0), "{created}");
    created.document["result"]["workspace"]["result"]["panelId"]
        .as_str()
        .unwrap_or_else(|| panic!("{created}"))
        .to_owned()
}
