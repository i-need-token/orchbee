use super::*;
use crate::machines::{Draft, ProfileId};
use orchbee_local_runtime::PrivateCache;
use std::{fs, path::PathBuf, thread, time::Duration};

const RECORD: VersionedRecord = VersionedRecord::Machines;
const FILE: &str = RECORD.file_name();
struct Root(PathBuf);
impl Root {
    fn new(id: &ProfileId) -> Self {
        let path = std::env::temp_dir().join(format!("orchbee-machine-test-{}", id.as_str()));
        // A temporary folder others may enter is no private parent to create below, so the store
        // admits a folder of its own. On Unix the mode makes it private; on Windows it inherits
        // only inheritable entries of `%TEMP%`, omitting sandbox non-inheritable traverse entries.
        #[cfg(not(windows))]
        {
            use std::os::unix::fs::DirBuilderExt;
            fs::DirBuilder::new().mode(0o700).create(&path).unwrap();
        }
        #[cfg(windows)]
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}
impl Drop for Root {
    fn drop(&mut self) {
        if !self.0.exists() {
            return;
        }
        let path = self.0.canonicalize().unwrap();
        assert_eq!(
            path.parent(),
            Some(std::env::temp_dir().canonicalize().unwrap().as_path())
        );
        assert!(
            path.file_name()
                .unwrap()
                .to_str()
                .unwrap()
                .starts_with("orchbee-machine-test-")
        );
        fs::remove_dir_all(path).unwrap();
    }
}
#[test]
fn store_reloads_concurrent_changes_and_preserves_corruption_under_real_private_lock() {
    let id = ProfileId::generate().unwrap();
    let root = Root::new(&id);
    let store = Store::in_session(
        DataRoot::at(root.0.join("machines")),
        &orchbee_local_runtime::SessionName::default_session(),
    );
    assert_eq!(store.read().unwrap(), Catalog::default());
    assert!(!root.0.join("machines").exists());
    let draft = Draft::parse("First", "example.invalid", "work").unwrap();
    let first = Edit::Add {
        id: id.clone(),
        draft: draft.clone(),
        color: None,
    };
    let (catalog, _) = store.commit(&first).unwrap();
    assert_eq!(catalog.revision, 1);
    // A writer that keeps the lock refuses a commit `busy`; one that lets it go after its own
    // commit, as two commands that save at once do, only delays it.
    let lock = PrivateCache::acquire(store.record.folder(), RECORD.name()).unwrap();
    assert_eq!(
        store.commit(&Edit::Remove(id.clone())).unwrap_err(),
        Error::Busy
    );
    assert_eq!(store.read().unwrap().revision, 1);
    let released = thread::spawn(move || {
        thread::sleep(Duration::from_millis(100));
        drop(lock);
    });
    // A preparation reader becomes stale while a different invocation renames.
    let before = store.read().unwrap();
    let renamed = store.commit(&Edit::Rename {
        id: id.clone(),
        label: "Concurrent".into(),
    });
    released.join().unwrap();
    renamed.unwrap();
    let other = ProfileId::generate().unwrap();
    store
        .commit(&Edit::Add {
            id: other,
            draft,
            color: None,
        })
        .unwrap();
    let current = store.read().unwrap();
    assert_eq!(before.revision, 1);
    assert_eq!(current.revision, 3);
    assert_eq!(current.profiles[0].draft.label, "Concurrent");
    let mut lock = PrivateCache::acquire(store.record.folder(), RECORD.name()).unwrap();
    lock.replace(FILE, b"{").unwrap();
    drop(lock);
    assert_eq!(store.read().unwrap_err(), Error::InvalidCatalog);
    assert_eq!(
        store.commit(&Edit::Remove(id)).unwrap_err(),
        Error::InvalidCatalog
    );
    assert_eq!(fs::read(store.record.path()).unwrap(), b"{");
}
// This computer keeps a Machine's remembered answers while any Session's catalog saves it, as a
// copy made by `session create --copy` does with the same ID. `default` counts the shared copy in
// `internal/state/` only until it saves its own, and a catalog that cannot be read counts as saving
// the Machine.
#[test]
fn a_machine_stays_saved_while_any_session_saves_it() {
    let id = ProfileId::generate().unwrap();
    let root = Root::new(&id);
    let data = DataRoot::at(root.0.join("data"));
    let session = |name: &str| orchbee_local_runtime::SessionName::parse(name).unwrap();
    let saved = || Store::still_saved(&data, id.as_str());
    let private_folder = |folder: PathBuf| {
        if folder.exists() {
            return;
        }
        #[cfg(not(windows))]
        {
            use std::os::unix::fs::DirBuilderExt;
            fs::DirBuilder::new().mode(0o700).create(&folder).unwrap();
        }
        #[cfg(windows)]
        fs::create_dir(&folder).unwrap();
    };
    assert!(!saved());
    let work = Store::in_session(data.clone(), &session("work"));
    work.commit(&Edit::Add {
        id: id.clone(),
        draft: Draft::parse("First", "example.invalid", "work").unwrap(),
        color: None,
    })
    .unwrap();
    assert!(saved());
    // An earlier release saved the Machine in the shared copy, which `default` still reads.
    private_folder(data.internal());
    private_folder(data.state());
    fs::copy(
        data.sessions().join("work").join(FILE),
        data.state().join(FILE),
    )
    .unwrap();
    work.commit(&Edit::Remove(id.clone())).unwrap();
    assert!(saved());
    Store::in_session(data.clone(), &session("default"))
        .commit(&Edit::Remove(id.clone()))
        .unwrap();
    assert!(!saved());
    private_folder(data.sessions().join("other"));
    fs::write(data.sessions().join("other").join(FILE), b"{").unwrap();
    assert!(saved());
}
#[test]
fn extensions_survive_a_commit_and_a_newer_record_is_never_rewritten() {
    let id = ProfileId::generate().unwrap();
    let root = Root::new(&id);
    let store = Store::in_session(
        DataRoot::at(root.0.join("machines")),
        &orchbee_local_runtime::SessionName::default_session(),
    );
    let draft = Draft::parse("First", "example.invalid", "work").unwrap();
    let mut lock = PrivateCache::acquire(store.record.folder(), RECORD.name()).unwrap();
    lock.replace(
        FILE,
        br#"{"version":1,"revision":0,"profiles":[],"extensions":{"later":[1]}}"#,
    )
    .unwrap();
    drop(lock);
    store
        .commit(&Edit::Add {
            id: id.clone(),
            draft: draft.clone(),
            color: None,
        })
        .unwrap();
    let written: serde_json::Value =
        serde_json::from_slice(&fs::read(store.record.path()).unwrap()).unwrap();
    assert_eq!(written["extensions"], serde_json::json!({"later": [1]}));
    // A newer record reads as no saved machine; a change lasts only in this process.
    let newer = br#"{"version":2,"revision":9,"profiles":[],"later":{}}"#;
    let mut lock = PrivateCache::acquire(store.record.folder(), RECORD.name()).unwrap();
    lock.replace(FILE, newer).unwrap();
    drop(lock);
    assert!(store.read().unwrap().profiles.is_empty());
    store
        .commit(&Edit::Add {
            id,
            draft,
            color: None,
        })
        .unwrap();
    assert_eq!(store.read().unwrap().profiles.len(), 1);
    assert_eq!(fs::read(store.record.path()).unwrap(), newer);
}
/// Records follow the window: `tests/record-samples/` keeps a sample of every format of the record
/// a release shipped, named `machines-v<version>.json`, and each keeps opening through the reader,
/// as the local runtime's record samples describe.
#[test]
fn every_stored_sample_opens_through_the_reader() {
    let samples = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("src/machines/store/tests/record-samples");
    let mut current = false;
    for entry in fs::read_dir(samples).unwrap() {
        let path = entry.unwrap().path();
        let bytes = fs::read(&path).unwrap();
        let id = ProfileId::generate().unwrap();
        let root = Root::new(&id);
        let store = Store::in_session(
            DataRoot::at(root.0.join("machines")),
            &orchbee_local_runtime::SessionName::default_session(),
        );
        PrivateCache::acquire(store.record.folder(), RECORD.name())
            .unwrap()
            .replace(FILE, &bytes)
            .unwrap();
        assert!(!store.read().unwrap().profiles.is_empty(), "{path:?}");
        current |= serde_json::from_slice::<serde_json::Value>(&bytes).unwrap()["version"]
            == RECORD.current_version();
    }
    assert!(current, "a sample of the current version");
}
