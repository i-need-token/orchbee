//! The Restart Manager names the processes that hold a file open with their exact creation time,
//! and every read ends the session it started.
use super::holders;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

static SERIAL: AtomicU64 = AtomicU64::new(0);

/// A folder under the temporary directory, removed on drop.
struct Scratch(PathBuf);

impl Scratch {
    fn new() -> Self {
        let folder = crate::test_temporary_directory().join(format!(
            "orchbee-holders-test-{}-{}",
            std::process::id(),
            SERIAL.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&folder).unwrap();
        Self(folder)
    }

    /// An empty file in the folder that nothing holds open.
    fn file(&self, name: &str) -> PathBuf {
        let file = self.0.join(name);
        fs::write(&file, []).unwrap();
        file
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[test]
fn a_holder_is_named_with_its_exact_creation_time_only_while_it_holds_the_file() {
    let scratch = Scratch::new();
    let file = scratch.file("held.lock");
    let this = crate::process_observation::current_identity().unwrap();
    let this = (this.pid(), this.creation_time());
    let held = fs::File::open(&file).unwrap();
    assert!(holders(&file).unwrap().contains(&this));
    drop(held);
    assert!(!holders(&file).unwrap().contains(&this));
    assert_eq!(holders(&scratch.0.join("missing.lock")), Some(Vec::new()));
}

#[test]
fn every_read_ends_its_session() {
    // Windows keeps at most 64 sessions of one sign-in open at once, so these reads all succeed only
    // when each ends its own.
    let scratch = Scratch::new();
    let file = scratch.file("read.lock");
    for _ in 0..80 {
        assert!(holders(&file).is_some());
    }
}

#[test]
fn a_path_with_a_nul_is_refused_rather_than_cut_short() {
    let scratch = Scratch::new();
    let file = scratch.file("cut");
    let _held = fs::File::open(&file).unwrap();
    let mut longer = file.into_os_string();
    longer.push("\0.lock");
    assert_eq!(holders(Path::new(&longer)), None);
}
