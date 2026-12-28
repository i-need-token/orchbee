//! Bounded disk: which runtime versions a store keeps, on every platform. After a completion moves
//! the pointer, and after a machine link publishes a version beside the active one, under the same
//! `install.lock`, every version that is neither active nor previous, nor the ready version the
//! ready record offers, nor marked as published for a completion that has not run yet or a node
//! that has not started from it, and from which no process runs leaves the store, and so do the
//! folders that earlier removals and stages left. A version or leftover that cannot go, because
//! something runs from it, nothing can be told, or the system refuses, stays for the next
//! completion; the store moves a version aside before deleting it, so `versions/` only ever holds
//! whole versions. A Session or Host refers to a version only through the processes its
//! registrations name, each started from that version's folder, and an Agent observation Capsule is
//! a copy in the data root that names no store version, so the process check of `running_programs`
//! is the whole reference check. The window store's arrangement removes window versions by the same
//! rule and check.
use super::running_programs::no_process_runs_from;
use crate::release_store::ReleaseStore;
use orchbee_release_records::Pointer;
use std::{io, path::Path};

/// Removes every version of `store` that `pointer`, the one the completion just wrote, names
/// neither active nor previous, other than the ready version, and every leftover folder, when no
/// process runs from it. Each failure keeps what it concerns and goes on to the next.
pub(super) fn remove_unused(store: &ReleaseStore, pointer: &Pointer) {
    let ready = store
        .ready()
        .filter(|ready| ready.offered_over(pointer))
        .map(|ready| ready.runtime.product);
    remove_unused_with(store, pointer, true, ready.as_deref(), no_process_runs_from);
}

/// Removes the unused versions of the window store `store` as [`remove_unused`] does, keeping
/// `ready`, the window version the store root's ready record offers. The macOS window store keeps
/// no previous version: its launcher backs up the replaced application bundle outside the store and
/// never reads `pointer.previous`.
pub(super) fn remove_unused_windows(store: &ReleaseStore, pointer: &Pointer, ready: Option<&str>) {
    remove_unused_with(
        store,
        pointer,
        !cfg!(target_os = "macos"),
        ready,
        no_process_runs_from,
    );
}

/// Removes `version`, whose files turned out damaged, from `store`, and answers whether it left. The
/// active version stays, as does one from which a process runs, and a store whose pointer cannot be
/// read keeps every version.
pub(super) fn remove_damaged(store: &ReleaseStore, version: &str) -> bool {
    let inactive = match store.pointer() {
        Ok(None) => true,
        Ok(Some(bytes)) => Pointer::parse(&bytes)
            .is_some_and(|pointer| !pointer.active.product.eq_ignore_ascii_case(version)),
        Err(_) => false,
    };
    inactive
        && store
            .version_path(version)
            .is_ok_and(|directory| no_process_runs_from(&directory).unwrap_or(false))
        && store.remove_version(version).is_ok()
}

/// [`remove_unused`] parameterized by whether `pointer.previous` stays alongside `pointer.active`,
/// by the ready version that stays too, and by `unused` as the process check (true when no process
/// runs from a folder; false or an error keeps it). A version marked as published for a completion
/// that has not run yet stays as well.
pub(in crate::cli::update) fn remove_unused_with(
    store: &ReleaseStore,
    pointer: &Pointer,
    keep_previous: bool,
    ready: Option<&str>,
    unused: fn(&Path) -> io::Result<bool>,
) {
    let kept = |version: &str| {
        pointer.active.product.eq_ignore_ascii_case(version)
            || (keep_previous
                && pointer
                    .previous
                    .as_ref()
                    .is_some_and(|previous| previous.product.eq_ignore_ascii_case(version)))
            || ready.is_some_and(|ready| ready.eq_ignore_ascii_case(version))
            || store.pending(version)
    };
    // A store that cannot be listed keeps everything; the next completion lists it again.
    for leftover in store.leftovers().unwrap_or_default() {
        if unused(&leftover).unwrap_or(false) {
            // What cannot be deleted now stays among the leftovers for the next completion.
            let _ = store.remove_leftover(&leftover);
        }
    }
    for version in store.versions().unwrap_or_default() {
        if kept(&version) {
            continue;
        }
        let Ok(directory) = store.version_path(&version) else {
            continue;
        };
        if unused(&directory).unwrap_or(false) {
            // A version that cannot be moved aside stays whole, and what cannot be deleted stays
            // among the leftovers; the next completion tries again.
            let _ = store.remove_version(&version);
        }
    }
    store.sweep_pending();
}
