//! Bounded disk on macOS and Linux, on a scratch store: a completion keeps a version that is
//! neither active nor previous while a process runs a program from it, even one a shell would start
//! by its bare name through `PATH`, and the next completion removes it once that process ended.
use super::super::{Error, complete, install::Completion};
use super::install_fixture::{Fixture, entry_for, pointer};
use crate::release_store::ReleaseStore;
use orchbee_release_records::Pointer;
use std::{
    fs,
    path::Path,
    process::{Child, Command, Stdio},
    time::Duration,
};

/// Set in the stand-in's environment, where this test only waits.
const STAND_IN_ENV: &str = "ORCHBEE_TEST_RETENTION_STAND_IN";

/// This test as the test harness names it, which the stand-in runs.
const THIS_TEST: &str = concat!(
    "cli::update::tests::unix_retention::",
    "completion_keeps_a_version_a_program_runs_from_by_name_until_it_ends"
);

/// A stand-in process started from a version folder, stopped through its own handle on drop.
struct Running(Child);

impl Drop for Running {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// The names in `folder`, sorted.
fn names(folder: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(folder)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

fn activate(root: &Path, version: &str) {
    let completion = Completion {
        path: false,
        allow_downgrade: false,
    };
    let result = complete::activate(root, &entry_for(version, version.as_bytes()), completion);
    assert_eq!(result.err().map(Error::code), None);
}

#[test]
fn completion_keeps_a_version_a_program_runs_from_by_name_until_it_ends() {
    if std::env::var_os(STAND_IN_ENV).is_some() {
        // The stand-in runs from its version folder until the test stops it.
        std::thread::sleep(Duration::from_secs(60));
        return;
    }
    let fixture = Fixture::new();
    let root = fixture.0.join("install");
    let versions = root.join("versions");
    let mut store = ReleaseStore::acquire(&root).unwrap();
    for version in ["0.1.0", "0.2.0", "0.3.0", "0.4.0"] {
        fs::create_dir(versions.join(version)).unwrap();
    }
    let entry = |version: &str| entry_for(version, version.as_bytes());
    let before = Pointer::activate(
        Some(Pointer::activate(None, entry("0.2.0"))),
        entry("0.3.0"),
    );
    store.replace_pointer(&before.encode()).unwrap();
    drop(store);

    // 0.1.0 holds a copy of this test program, started by its bare name through a `PATH` that names
    // only the version folder, as a Session terminal's shell starts the cohort's Client. A copy of a
    // system program cannot stand in: macOS kills a copy of one of its own programs as it starts.
    let folder = versions.join("0.1.0");
    fs::copy(std::env::current_exe().unwrap(), folder.join("stand-in")).unwrap();
    let mut running = Running(
        Command::new("stand-in")
            .args(["--exact", THIS_TEST, "--test-threads=1"])
            .env_clear()
            .env("PATH", &folder)
            .env(STAND_IN_ENV, "1")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap(),
    );

    activate(&root, "0.4.0");
    assert_eq!(
        running.0.try_wait().unwrap(),
        None,
        "the stand-in ended early"
    );
    let after = pointer(&root).unwrap();
    assert_eq!(
        (after.active, after.previous),
        (entry("0.4.0"), Some(entry("0.3.0")))
    );
    assert_eq!(names(&versions), ["0.1.0", "0.3.0", "0.4.0"]);

    // Once reaped, the process is gone from every listing, so the next completion removes 0.1.0.
    drop(running);
    activate(&root, "0.4.0");
    assert_eq!(names(&versions), ["0.3.0", "0.4.0"]);
}
