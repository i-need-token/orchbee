//! What every run that finds the window store does after its window step (AU § Installing a window
//! version, § Moving a flat layout, § Window cleanup), under the store root's `install.lock` and then
//! `desktop/install.lock`, whatever that step did.
//!
//! On Windows and Linux it places the window entry, the program the person starts, as a copy of
//! the active window version's window launcher: `desktop\<stem>-desktop.exe`, the path the Start
//! menu shortcut, the taskbar and the uninstall registration name, from
//! `resources\cohort\<stem>-desktop-launcher.exe`, and `desktop/<stem>-desktop` from
//! `resources/cohort/<stem>-desktop-launcher`. On Windows a running window launcher is renamed
//! aside as `desktop\.remove-flat-<process>-<number>.exe` so the new launcher takes its path at
//! once; a running flat Electron entry, which has `resources\app.asar` beside it, never moves, and
//! its placement waits until that window quits. Once the entry is placed, Windows removes what a
//! flat layout, which a window before the window self-update release kept directly in `desktop\`,
//! left there once no process runs from it, and a `desktop.previous` that an earlier Setup left;
//! Linux writes the person's menu entry and icons (see `menu_entry`). Both then remove window
//! versions as runtime versions go: neither active nor previous, and no process runs from them.
//!
//! On macOS the application bundle the person opens is the entry, which the window launcher backs
//! up and replaces with a copy of `pointer.active`, so cleanup keeps only `pointer.active` plus any
//! stored version a process still runs from. Everywhere cleanup also keeps the window version the
//! store root's ready record offers, which an automatic run staged and `install <version>` makes
//! active. Each step is best effort: whatever runs, cannot be
//! told, or is refused stays for the next run, and a lock another update holds skips the whole
//! step.
//!
//! A Client older than the store's active window version runs only the version retention and
//! arranges nothing under `desktop`: a newer window version adds names there that an older Client
//! does not know, so it must neither move nor remove them as flat-layout leftovers.
//!
//! First, what follows the runtime pointer catches up with it, as a fallback moves it, for a
//! fallback an earlier build committed without them: on macOS and Linux the store's links name the
//! active runtime version, and a window version the runtime pointer holds gives way to the window
//! store's previous version when that one is not above the active runtime version.
use super::super::retention;
use crate::release_store::ReleaseStore;
use orchbee_release_records::Pointer;
use std::{fs, path::Path};

/// Places the entry, moves a flat layout on and removes unused window versions of the window store
/// below the store root `root`. Without a real `desktop` folder there is no window store, and one is
/// never created here; without a window pointer there is no active window version yet, so nothing is
/// placed or removed. A Client older than the active window version only removes unused versions
/// (see the module documentation). Changing this (the install and handover step) needs a manual
/// real-window self-test before merging; its steps are in `apps/desktop/README.md`, Window Update,
/// Manual self-test.
pub(in crate::cli::update) fn tend(root: &Path) {
    let desktop = root.join(super::FOLDER);
    if !fs::symlink_metadata(&desktop).is_ok_and(|metadata| metadata.is_dir()) {
        return;
    }
    // The store root's lock first, as every writer takes it; a held one is another update.
    let Ok(root_store) = ReleaseStore::acquire(root) else {
        return;
    };
    let Ok(mut store) = ReleaseStore::acquire(&desktop) else {
        return;
    };
    let Some(mut pointer) = store
        .pointer()
        .ok()
        .flatten()
        .and_then(|bytes| Pointer::parse(&bytes))
    else {
        return;
    };
    if let Some(runtime) = root_store
        .pointer()
        .ok()
        .flatten()
        .and_then(|bytes| Pointer::parse(&bytes))
    {
        #[cfg(unix)]
        orchbee_local_runtime::follow_pointer(root, &runtime);
        let present = |product: &str| {
            fs::symlink_metadata(desktop.join("versions").join(product))
                .is_ok_and(|metadata| metadata.is_dir())
        };
        let held = orchbee_local_runtime::held_versions(&runtime);
        if let Some(moved) =
            orchbee_local_runtime::window_after_fallback(&pointer, &runtime, &held, present)
            && store.replace_pointer(&moved.encode()).is_ok()
        {
            pointer = moved;
        }
    }
    let active = &pointer.active.product;
    #[cfg(windows)]
    if entry::may_arrange(active) {
        windows::arrange(&root_store, &store, active);
    }
    #[cfg(target_os = "linux")]
    if entry::may_arrange(active) {
        linux::arrange(root_store.root(), store.root(), active);
    }
    #[cfg(target_os = "macos")]
    let _ = active;
    retention::remove_unused_windows(&store, &pointer, ready_window(&root_store).as_deref());
}

/// Places the window entry from the published window version `version` when the store has none yet.
/// The window of an AppImage that was never updated runs from no store, watches the window pointer
/// and starts the entry as soon as that names a newer version, so the entry comes before the
/// pointer. One that is there starts whichever version is active and waits for [`tend`].
#[cfg(target_os = "linux")]
pub(in crate::cli::update) fn place_first_entry(desktop: &Path, version: &str) {
    if entry::may_arrange(version) {
        linux::place_first_entry(desktop, version);
    }
}

/// The window version the store root's ready record offers with its runtime version, which the
/// window store keeps until it is installed or replaced.
fn ready_window(root_store: &ReleaseStore) -> Option<String> {
    let pointer = root_store
        .pointer()
        .ok()
        .flatten()
        .and_then(|bytes| Pointer::parse(&bytes))?;
    root_store
        .ready()
        .filter(|ready| ready.offered_over(&pointer))
        .and_then(|ready| ready.window)
        .map(|window| window.product)
}

#[cfg(not(target_os = "macos"))]
mod entry;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(windows)]
mod windows;
