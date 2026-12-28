//! The window part of `update` on a local signed feed: once the runtime part has installed the
//! offered runtime, a feed with `extensions.desktop` installs the offered window version into the
//! store's `desktop` folder from its own verified archive, under the store's rules for this
//! platform, moves the window pointer and reports the part in the document; a second run finds it
//! up to date without fetching anything. An automatic run brings a window that stayed behind its
//! runtime along the same way.
use super::super::{
    Context, Error, archive, engine,
    window::FOLDER,
    window_files::{NAME, Rules},
};
use super::install_fixture::{
    Fixture, copy_into, entry_for, in_process_completion, never_unpack, pointer, sha,
};
use super::offered_update::{Run, install, install_staged, offer, release, run, serve, update};
use serde_json::{Value, json};
use std::{
    fs,
    path::{Path, PathBuf},
};

/// The window archive's name beside the feed.
const WINDOW_ARCHIVE: &str = "window.zip";
/// The window archive format a feed of this platform names.
const WINDOW_FORMAT: &str = if cfg!(target_os = "linux") {
    "tar.gz"
} else {
    "zip"
};

/// The bytes the feed signs as the runtime archive and as the window archive.
const RUNTIME_BYTES: &[u8] = b"the runtime archive bytes";
const WINDOW_BYTES: &[u8] = b"the window archive bytes";

/// One file of a window directory: its list path, its bytes and whether the list marks it
/// executable.
type WindowSource = (&'static str, &'static [u8], bool);

/// A window directory of `version` under the fixture and its list: two files, on Linux one of them
/// executable, and on macOS a bundle path with spaces and parentheses, an executable file and an
/// in-bundle link.
fn window(fixture: &Fixture, version: &str) -> (PathBuf, Vec<u8>) {
    let directory = fixture.0.join(format!("window-{version}"));
    let (files, links): (&[WindowSource], Value) = match Rules::own() {
        Rules::Windows => (
            &[
                ("orchbee-desktop.exe", b"window".as_slice(), false),
                ("resources/app.asar", b"page".as_slice(), false),
            ],
            Value::Null,
        ),
        Rules::Linux => (
            &[
                ("orchbee-desktop", b"window".as_slice(), true),
                ("resources/app.asar", b"page".as_slice(), false),
            ],
            Value::Null,
        ),
        Rules::Macos => (
            &[
                (
                    "Orchbee Test.app/Contents/MacOS/Orchbee Test",
                    b"window".as_slice(),
                    true,
                ),
                (
                    "Orchbee Test.app/Contents/Frameworks/A (B).framework/Versions/A/A (B)",
                    b"page".as_slice(),
                    false,
                ),
            ],
            json!([{
                "path": "Orchbee Test.app/Contents/Frameworks/A (B).framework/Versions/Current",
                "target": "A",
            }]),
        ),
    };
    let mut listed = Vec::new();
    for (path, bytes, executable) in files {
        let file = directory.join(path);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(&file, bytes).unwrap();
        let mut entry = json!({"path": path, "size": bytes.len(), "sha256": sha(bytes)});
        if *executable {
            entry["executable"] = json!(true);
        }
        listed.push(entry);
    }
    let mut document = json!({"schemaVersion": 1, "version": version, "files": listed});
    if !links.is_null() {
        document["links"] = links;
    }
    let list = serde_json::to_vec(&document).unwrap();
    fs::write(directory.join(NAME), &list).unwrap();
    (directory, list)
}

/// The window store of the fixture's store, as a window's first start makes it: the folder alone.
fn window_store(fixture: &Fixture) -> PathBuf {
    let desktop = fixture.0.join("install").join(FOLDER);
    fs::create_dir(&desktop).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&desktop, fs::Permissions::from_mode(0o700)).unwrap();
    }
    desktop
}

/// Offers the runtime `manifest` and the window `list` describes, both of `version`, with their
/// archives beside the feed.
fn offer_both(fixture: &Fixture, version: &str, manifest: &[u8], list: &[u8]) {
    offer(fixture, version, manifest, RUNTIME_BYTES, |feed| {
        feed["extensions"] = json!({"desktop": {
            "version": version, "manifest": {"sha256": sha(list)},
            "archive": {"format": WINDOW_FORMAT, "url": WINDOW_ARCHIVE, "size": WINDOW_BYTES.len(),
                "sha256": sha(WINDOW_BYTES)},
        }});
    });
    serve(fixture, RUNTIME_BYTES);
    fs::write(fixture.0.join("feed").join(WINDOW_ARCHIVE), WINDOW_BYTES).unwrap();
}

/// An unpack step that tells the two verified archives apart by their bytes and copies the
/// directory each stands for.
fn unpacking<'a>(
    runtime: &'a Path,
    window: &'a Path,
) -> impl Fn(&Path, &mut Context) -> Result<(), Error> + 'a {
    move |unpacked, _context| {
        let fetched = fs::read(unpacked.parent().unwrap().join(archive::ARCHIVE)).unwrap();
        let tree = if fetched == WINDOW_BYTES {
            window
        } else {
            runtime
        };
        copy_into(tree, unpacked);
        Ok(())
    }
}

#[test]
fn update_installs_the_offered_window_after_the_runtime() {
    let fixture = Fixture::new();
    let root = fixture.0.join("install");
    let (older, _) = release(&fixture, "older", "0.1.0", "test");
    let (newer, newer_manifest) = release(&fixture, "newer", "0.2.0", "test");
    install(&fixture, &older, false);
    let desktop = window_store(&fixture);
    let (window_tree, list) = window(&fixture, "0.2.0");
    offer_both(&fixture, "0.2.0", &newer_manifest, &list);

    let updated = update(&fixture, None, &unpacking(&newer, &window_tree));
    assert_eq!(updated.code(), "complete", "{}", updated.rendered);
    // The runtime's transfer, then the window's.
    let sizes: Vec<u64> = updated.announced.iter().map(|(_, size)| *size).collect();
    assert_eq!(
        sizes,
        [RUNTIME_BYTES.len() as u64, WINDOW_BYTES.len() as u64]
    );
    assert_eq!(
        pointer(&root).unwrap().active,
        entry_for("0.2.0", &newer_manifest)
    );
    let part = &updated.rendered["result"]["desktop"];
    assert_eq!(
        (
            &part["activated"],
            &part["upToDate"],
            &part["phase"],
            &part["error"]
        ),
        (
            &json!(true),
            &json!(false),
            &json!("complete"),
            &Value::Null
        ),
        "{part}"
    );
    assert_eq!(pointer(&desktop).unwrap().active, entry_for("0.2.0", &list));
    let stored = desktop.join("versions").join("0.2.0");
    assert_eq!(fs::read(stored.join(NAME)).unwrap(), list);
    assert_eq!(part["releasePath"], json!(stored));
    #[cfg(target_os = "macos")]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = |path: &str| {
            fs::metadata(stored.join(path))
                .unwrap()
                .permissions()
                .mode()
                & 0o777
        };
        assert_eq!(mode("Orchbee Test.app/Contents/MacOS/Orchbee Test"), 0o700);
        let framework = "Orchbee Test.app/Contents/Frameworks/A (B).framework";
        assert_eq!(mode(&format!("{framework}/Versions/A/A (B)")), 0o600);
        assert_eq!(
            fs::read_link(stored.join(format!("{framework}/Versions/Current"))).unwrap(),
            Path::new("A")
        );
    }
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = |path: &str| {
            fs::metadata(stored.join(path))
                .unwrap()
                .permissions()
                .mode()
                & 0o777
        };
        assert_eq!(mode("orchbee-desktop"), 0o700);
        assert_eq!(mode("resources/app.asar"), 0o600);
    }

    // Both parts are now current: nothing is fetched, and the window part says so.
    fs::remove_file(fixture.0.join("feed").join(WINDOW_ARCHIVE)).unwrap();
    let again = update(&fixture, None, &never_unpack);
    assert_eq!(again.code(), "complete", "{}", again.rendered);
    assert!(again.announced.is_empty());
    assert_eq!(again.rendered["result"]["desktop"]["upToDate"], true);

    // A later release advances `desktop/versions/` while bounding disk: Windows and Linux keep
    // active + previous (`0.2.0`, `0.3.0`), and macOS keeps only active (`0.3.0`).
    let (newest, newest_manifest) = release(&fixture, "newest", "0.3.0", "test");
    let (newest_window_tree, newest_list) = window(&fixture, "0.3.0");
    offer_both(&fixture, "0.3.0", &newest_manifest, &newest_list);
    let upgraded = update(&fixture, None, &unpacking(&newest, &newest_window_tree));
    assert_eq!(upgraded.code(), "complete", "{}", upgraded.rendered);
    let mut stored_versions: Vec<String> = fs::read_dir(desktop.join("versions"))
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    stored_versions.sort();
    #[cfg(target_os = "macos")]
    assert_eq!(stored_versions, ["0.3.0"]);
    #[cfg(not(target_os = "macos"))]
    assert_eq!(stored_versions, ["0.2.0", "0.3.0"]);
}

/// A computer whose runtime is always updated by a way that brings no window, such as another
/// computer that connects to it, kept its window for good: every automatic run found the offered
/// runtime active and answered up to date, and the window never heard of a newer one.
#[test]
fn an_automatic_run_brings_along_a_window_that_stayed_behind_its_runtime() {
    let automatic = |fixture: &Fixture, runtime: &Path, window: &Path| -> Run {
        let run = run(
            fixture,
            engine::RunMode::Stage,
            None,
            &unpacking(runtime, window),
        );
        assert_eq!(run.code(), "complete", "{}", run.rendered);
        run
    };
    // Whether the store's window store ever installed a window, or the window came from a disk
    // image or an AppImage, which the store holds no version of.
    for stored in [true, false] {
        let fixture = Fixture::new();
        let (older, older_manifest) = release(&fixture, "older", "0.1.0", "test");
        let (newer, newer_manifest) = release(&fixture, "newer", "0.2.0", "test");
        let (older_window, older_list) = window(&fixture, "0.1.0");
        let (newer_window, newer_list) = window(&fixture, "0.2.0");
        install(&fixture, &older, false);
        let desktop = window_store(&fixture);
        offer_both(&fixture, "0.1.0", &older_manifest, &older_list);
        if stored {
            let first = update(&fixture, None, &unpacking(&older, &older_window));
            assert_eq!(first.code(), "complete", "{}", first.rendered);
        }
        // The runtime the window came with is current, and so is the window.
        let current = automatic(&fixture, &older, &older_window);
        assert!(current.announced.is_empty(), "{stored}");
        assert_eq!(
            pointer(&desktop).map(|pointer| pointer.active),
            stored.then(|| entry_for("0.1.0", &older_list))
        );

        install(&fixture, &newer, false);
        offer_both(&fixture, "0.2.0", &newer_manifest, &newer_list);
        // With automatic downloads off, the person hears of the window instead.
        let checked = run(&fixture, engine::RunMode::Check, None, &never_unpack);
        assert_eq!(
            checked.rendered["result"]["available"], "0.2.0",
            "{}",
            checked.rendered
        );
        let followed = automatic(&fixture, &newer, &newer_window);
        assert_eq!(
            followed.announced,
            [("0.2.0".to_owned(), WINDOW_BYTES.len() as u64)],
            "{stored}"
        );
        assert_eq!(
            pointer(&desktop).unwrap().active,
            entry_for("0.2.0", &newer_list),
            "{stored}"
        );
        assert_eq!(followed.rendered["result"]["ready"], Value::Null);
        assert_eq!(followed.rendered["result"]["desktop"]["upToDate"], false);
        let checked = run(&fixture, engine::RunMode::Check, None, &never_unpack);
        assert_eq!(checked.rendered["result"]["available"], Value::Null);
        assert!(
            automatic(&fixture, &newer, &newer_window)
                .announced
                .is_empty(),
            "{stored}"
        );
    }
}

/// A staged version that lost a file, or had one changed, could never be installed: a press on
/// Update met the same damage every time, after it had activated the runtime where only the window
/// was damaged, and no automatic run looked at the files again.
#[test]
fn a_damaged_staged_version_activates_nothing_and_is_fetched_again() {
    for window_part in [false, true] {
        // A press on Update meets the damage, or `orchbee update` does.
        for pressed in [true, false] {
            let label = format!("window {window_part}, pressed {pressed}");
            let fixture = Fixture::new();
            let root = fixture.0.join("install");
            let (older, older_manifest) = release(&fixture, "older", "0.1.0", "test");
            let (newer, newer_manifest) = release(&fixture, "newer", "0.2.0", "test");
            let (window_tree, list) = window(&fixture, "0.2.0");
            install(&fixture, &older, false);
            let desktop = window_store(&fixture);
            offer_both(&fixture, "0.2.0", &newer_manifest, &list);
            let unpack = unpacking(&newer, &window_tree);
            let stage = || run(&fixture, engine::RunMode::Stage, None, &unpack);
            assert_eq!(stage().rendered["result"]["ready"], "0.2.0", "{label}");

            let (store, document, size) = if window_part {
                (&desktop, &list, WINDOW_BYTES.len() as u64)
            } else {
                (&root, &newer_manifest, RUNTIME_BYTES.len() as u64)
            };
            let listed: Value = serde_json::from_slice(document).unwrap();
            let file = listed["files"][0]["path"].as_str().unwrap();
            fs::write(store.join("versions").join("0.2.0").join(file), b"damaged").unwrap();

            // Only the damaged part is fetched again.
            let fetched = [("0.2.0".to_owned(), size)];
            if pressed {
                let refused = install_staged(&fixture, "0.2.0", in_process_completion);
                assert_eq!(refused.err().map(Error::code), Some("checksum"), "{label}");
                assert_eq!(
                    pointer(&root).unwrap().active,
                    entry_for("0.1.0", &older_manifest),
                    "{label}"
                );
                assert!(pointer(&desktop).is_none(), "{label}");
                let again = stage();
                assert_eq!(again.announced, fetched, "{label}");
                assert_eq!(again.rendered["result"]["ready"], "0.2.0", "{label}");
                let installed = install_staged(&fixture, "0.2.0", in_process_completion);
                assert_eq!(installed.err().map(Error::code), None, "{label}");
            } else {
                let updated = update(&fixture, None, &unpack);
                assert_eq!(updated.code(), "complete", "{label}: {}", updated.rendered);
                assert_eq!(updated.announced, fetched, "{label}");
            }
            assert_eq!(
                pointer(&root).unwrap().active,
                entry_for("0.2.0", &newer_manifest),
                "{label}"
            );
            assert_eq!(
                pointer(&desktop).unwrap().active,
                entry_for("0.2.0", &list),
                "{label}"
            );
        }
    }
}
