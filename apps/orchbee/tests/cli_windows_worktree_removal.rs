//! Worktree removals through a real local Session: the CLI, Server, Worker and Zig Host under test,
//! a real Git repository, and a program that keeps a file or the folder of a checkout open. A
//! refused removal leaves the checkout and its Workspace as they were, so that the person can repeat
//! it or close the Workspace alone.
#![cfg(windows)]

#[path = "support/inherited_environment.rs"]
mod inherited_environment;
#[path = "support/windows_temporary_root.rs"]
mod windows_temporary_root;

use orchbee_local_runtime::CohortArtifact;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    fmt, fs,
    os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf},
    process::{Command, Output, Stdio},
    thread,
    time::{Duration, Instant},
};

/// Bounds a resume or close that must not wait for a program to let go of the checkout.
const PROMPT_MS: &str = "20000";

#[test]
fn a_removal_refused_for_something_in_use_can_be_repeated_or_given_up() {
    let fixture = Fixture::new();
    fixture.repository();
    let mut file = fixture.refused_removal("verify-file", Some("seed.txt"));
    let folder = fixture.refused_removal("verify-folder", None);
    // The request ID the removal printed alone finds the Worktree operation; an ID that no store
    // keeps is a miss.
    let found = fixture.run(&["operation", "status", &file.request]);
    assert!(
        found.document["schema"] == "orchbee.worktree.operation"
            && found.document["result"]["observation"]["reply"]["operationId"] == file.operation
            && operation_status(&found)["reason"]["kind"] == "file-in-use",
        "{found}"
    );
    let missing = fixture.run(&["operation", "status", "0123456789abcdef0123456789abcdef"]);
    let failure = &missing.document["failure"];
    assert!(
        missing.code == Some(3)
            && failure["kind"] == "not-found"
            && failure["details"]["stage"] == "operation-status"
            && failure["details"]["reason"] == "not-recorded",
        "{missing}"
    );

    file.attempt = refused(&fixture.resume(&file), Some("seed.txt"));
    file.hold = None;
    let removed = fixture.resume(&file);
    assert!(
        removed.code == Some(0) && operation_status(&removed)["kind"] == "removed",
        "{removed}"
    );
    assert!(!file.path.exists());
    assert!(fixture.has_branch("verify-file"));

    let closed = fixture.run(&[
        "workspace",
        "close",
        &folder.workspace,
        "--confirm",
        "--timeout",
        PROMPT_MS,
    ]);
    // Exit 0 reports that the Workspace disappeared within the wait; expiry exits 7.
    assert!(
        closed.code == Some(0) && closed.document["result"]["action"] == "workspace.close",
        "{closed}"
    );
    // Closing never runs Git: the checkout stays whole.
    assert!(folder.path.join(".git").is_file() && folder.path.join("seed.txt").is_file());
    let listed = fixture.run(&["workspace", "list"]);
    let remaining = listed.document["result"]["workspaces"]
        .as_array()
        .unwrap_or_else(|| panic!("{listed}"));
    for removal in [&file, &folder] {
        assert!(
            remaining
                .iter()
                .all(|workspace| workspace["workspaceId"] != removal.workspace.as_str()),
            "{listed}"
        );
    }
}

#[test]
fn what_a_removal_left_when_it_was_cut_off_is_removed_with_its_branch() {
    let fixture = Fixture::new();
    fixture.repository();
    let (workspace, path) = fixture.worktree("verify-leftover");
    fs::remove_file(path.join(".git")).unwrap();
    let removed = fixture.run(&[
        "worktree",
        "remove",
        "--workspace",
        &workspace,
        "--delete-branch",
        "--confirm",
        "--timeout",
        "60000",
    ]);
    let status = operation_status(&removed);
    assert!(
        removed.code == Some(0)
            && status["kind"] == "removed"
            && status["branch"]["kind"] == "deleted",
        "{removed}"
    );
    assert!(!path.exists());
    assert!(!fixture.has_branch("verify-leftover"));
}

/// The fixture root holding the private cohort, isolated profile, runtime base and repository.
struct Fixture(PathBuf);

/// A Worktree whose removal was refused for something a program keeps open in it.
struct Removal {
    operation: String,
    /// The request ID the removal printed.
    request: String,
    attempt: u64,
    workspace: String,
    path: PathBuf,
    hold: Option<fs::File>,
}

/// One CLI invocation's observed exit, duration and machine output.
struct Run {
    words: String,
    code: Option<i32>,
    elapsed: Duration,
    document: Value,
    stderr: String,
}

impl Fixture {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        let root = windows_temporary_root::long_temporary_directory().join(format!(
            "orchbee-worktree-removal-{:032x}",
            u128::from_le_bytes(nonce)
        ));
        for path in ["cohort", "runtime", "home", "local", "roaming", "repo"] {
            fs::create_dir_all(root.join(path)).unwrap();
        }
        let fixture = Self(root);
        fixture.stage();
        let started = fixture.run(&["server", "start"]);
        assert_eq!(started.code, Some(0), "{started}");
        fixture
    }

    /// Stages the CLI, Server and Worker under test with the real Host as one private cohort.
    fn stage(&self) {
        let built = Path::new(env!("CARGO_BIN_EXE_orchbee")).parent().unwrap();
        let mut artifacts = serde_json::Map::new();
        for (name, artifact, source) in [
            ("orchbee", CohortArtifact::Client, built.join("orchbee.exe")),
            (
                "orchbee-server",
                CohortArtifact::Server,
                built.join("orchbee-server.exe"),
            ),
            (
                "orchbee-worker",
                CohortArtifact::Worker,
                built.join("orchbee-worker.exe"),
            ),
            (
                "orchbee-terminal-host",
                CohortArtifact::TerminalHost,
                Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../terminal-host/zig-out/bin/orchbee-terminal-host.exe"),
            ),
        ] {
            let bytes = fs::read(&source).unwrap_or_else(|error| {
                panic!(
                    "{}: {error}; build orchbee-server, orchbee-worker and \
                     `pnpm --filter @orchbee/terminal-host build` first",
                    source.display()
                )
            });
            // Native cohort admission requires private regular files with one link, and each
            // carries its environment name rather than Cargo's release name.
            fs::write(self.0.join("cohort").join(artifact.file_name()), &bytes).unwrap();
            artifacts.insert(name.to_owned(), json!(lower_hex(&Sha256::digest(&bytes))));
        }
        artifacts.insert(
            "agent-observation-adapters".to_owned(),
            json!(lower_hex(&Sha256::digest(b"unused adapters"))),
        );
        fs::write(
            self.0.join("cohort/cohort.json"),
            serde_json::to_vec(&json!({"schemaVersion": 1, "artifacts": artifacts})).unwrap(),
        )
        .unwrap();
    }

    /// Runs one CLI verb against this fixture's Session with machine output.
    fn run(&self, words: &[&str]) -> Run {
        let started = Instant::now();
        let output = inherited_environment::orchbee_command(
            self.0
                .join("cohort")
                .join(CohortArtifact::Client.file_name()),
        )
        .args(words)
        .arg("--format=json")
        .env("ORCHBEE_RUNTIME_BASE", self.0.join("runtime"))
        .env("USERPROFILE", self.0.join("home"))
        .env("HOME", self.0.join("home"))
        .env("APPDATA", self.0.join("roaming"))
        .env("LOCALAPPDATA", self.0.join("local"))
        .env("LC_ALL", "en-US")
        .current_dir(&self.0)
        .stdin(Stdio::null())
        .output()
        .unwrap();
        Run {
            words: words.join(" "),
            code: output.status.code(),
            elapsed: started.elapsed(),
            document: serde_json::from_slice(&output.stdout).unwrap_or(Value::Null),
            stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
        }
    }

    fn git(&self, words: &[&str]) {
        let output = self.git_output(words);
        assert!(
            output.status.success(),
            "git {words:?}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
    }

    fn git_output(&self, words: &[&str]) -> Output {
        Command::new("git")
            .arg("-C")
            .arg(self.0.join("repo"))
            .args(words)
            .env("HOME", self.0.join("home"))
            .env("USERPROFILE", self.0.join("home"))
            .stdin(Stdio::null())
            .output()
            .unwrap()
    }

    fn has_branch(&self, branch: &str) -> bool {
        let reference = format!("refs/heads/{branch}");
        self.git_output(&["show-ref", "--verify", "--quiet", &reference])
            .status
            .success()
    }

    fn repository(&self) {
        self.git(&["init", "--quiet", "--initial-branch=main"]);
        self.git(&["config", "user.name", "Orchbee Fixture"]);
        self.git(&["config", "user.email", "fixture@example.invalid"]);
        self.git(&["config", "commit.gpgsign", "false"]);
        fs::write(self.0.join("repo/seed.txt"), b"seed\n").unwrap();
        self.git(&["add", "seed.txt"]);
        self.git(&["commit", "--quiet", "-m", "seed"]);
    }

    /// Creates a Worktree with its first terminal, and returns its Workspace and folder.
    fn worktree(&self, branch: &str) -> (String, PathBuf) {
        let created = self.run(&[
            "worktree",
            "create",
            "--cwd",
            self.0.join("repo").to_str().unwrap(),
            "--branch",
            branch,
            "--timeout",
            "60000",
        ]);
        let status = operation_status(&created);
        assert!(
            created.code == Some(0)
                && status["kind"] == "opened"
                && status["terminalOutcome"]["kind"] == "started",
            "{created}"
        );
        (
            status["workspaceId"].as_str().unwrap().to_owned(),
            PathBuf::from(status["checkout"]["path"].as_str().unwrap()),
        )
    }

    /// Creates a Worktree, holds `entry` of it, or its folder, and asks to remove it.
    fn refused_removal(&self, branch: &str, entry: Option<&str>) -> Removal {
        let (workspace, path) = self.worktree(branch);
        let held = entry.map_or_else(|| path.clone(), |entry| path.join(entry));
        let hold = Some(hold(&held));
        let removed = self.run(&[
            "worktree",
            "remove",
            "--workspace",
            &workspace,
            "--confirm",
            "--timeout",
            "60000",
        ]);
        let attempt = refused(&removed, entry);
        assert!(path.join(".git").is_file() && path.join("seed.txt").is_file());
        let reply = &removed.document["result"]["observation"]["reply"];
        Removal {
            operation: reply["operationId"].as_str().unwrap().to_owned(),
            request: reply["requestId"].as_str().unwrap().to_owned(),
            attempt,
            workspace,
            path,
            hold,
        }
    }

    fn resume(&self, removal: &Removal) -> Run {
        self.run(&[
            "operation",
            "resume",
            &removal.operation,
            "--generation",
            &removal.attempt.to_string(),
            "--confirm",
            "--timeout",
            PROMPT_MS,
        ])
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        // Stopping the Session ends its terminals, Host, Worker and Server before cleanup.
        let stopped = self.run(&["server", "stop", "--confirm"]);
        if !thread::panicking() {
            assert_eq!(stopped.code, Some(0), "{stopped}");
        }
        let target = fs::canonicalize(&self.0).unwrap();
        assert!(target.starts_with(fs::canonicalize(std::env::temp_dir()).unwrap()));
        assert!(
            target
                .file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.starts_with("orchbee-worktree-removal-"))
        );
        let deadline = Instant::now() + Duration::from_secs(10);
        while let Err(error) = fs::remove_dir_all(&target) {
            if Instant::now() >= deadline {
                if !thread::panicking() {
                    panic!("remove {}: {error}", target.display());
                }
                return;
            }
            thread::sleep(Duration::from_millis(100));
        }
    }
}

impl fmt::Display for Run {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            formatter,
            "`orchbee {}` exited {:?} after {:?}: {}\n{}",
            self.words, self.code, self.elapsed, self.document, self.stderr
        )
    }
}

fn operation_status(run: &Run) -> &Value {
    &run.document["result"]["observation"]["reply"]["outcome"]["status"]
}

/// Checks that a removal deleted nothing because this program keeps `entry` open, or the checkout's
/// folder, and that its Workspace is open again. Returns the attempt a resume names.
fn refused(run: &Run, entry: Option<&str>) -> u64 {
    let status = operation_status(run);
    let program = std::env::current_exe().unwrap();
    // Windows names the programs that keep a file open, but not those that keep a folder open.
    let program = entry.and(program.file_name().unwrap().to_str());
    assert!(
        run.code == Some(3)
            && status["kind"] == "failed"
            && status["reason"]
                == json!({"kind": "file-in-use", "path": entry, "program": program})
            && status["resumable"] == true
            && status["progress"]["gitEffect"] == "none"
            && status["progress"]["workspace"]["kind"] == "open",
        "{run}"
    );
    run.document["result"]["observation"]["reply"]["outcome"]["attempt"]
        .as_u64()
        .unwrap()
}

/// Opens a file or folder without delete sharing, as a program's working directory is opened.
fn hold(path: &Path) -> fs::File {
    const FILE_SHARE_READ: u32 = 0x1;
    const FILE_SHARE_WRITE: u32 = 0x2;
    const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
    fs::OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
        .open(path)
        .unwrap()
}

fn lower_hex(digest: &[u8]) -> String {
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}
