//! The window store's answer when the runtime pointer holds the window's active version after a
//! fallback: the window pointer moves back to its `previous` version when that version is not above
//! the runtime's active one and its folder is still there, and otherwise the held window version
//! stays, its bundled Client handing every Session start to the store's active Client. The
//! fallback's own recorder applies it at once; the window store's arrangement applies it again on
//! every run, which repairs a fallback an earlier build committed without it.
use super::{RELEASE_POINTER, RELEASE_POINTER_LIMIT, RELEASE_VERSIONS};
use crate::{PrivateCache, compare_product_versions};
use orchbee_release_records::Pointer;
use std::{
    cmp::Ordering,
    io,
    path::Path,
    time::{Duration, Instant},
};

/// The window store's folder below the store root.
pub const WINDOW_STORE: &str = "desktop";
/// How often [`follow_window`] tries the window store's lock, and for how long.
const LOCK_RETRY: Duration = Duration::from_millis(50);
const LOCK_BOUND: Duration = Duration::from_secs(2);

/// The window pointer that follows the runtime pointer `runtime`, whose fallback record holds
/// `held` above its active version: none while the window's active version is not held; otherwise
/// its `previous` version made active, with no `previous`, when that version is not above the
/// runtime's active one and `present` finds its folder; otherwise none, and the held window version
/// stays.
pub fn window_after_fallback(
    window: &Pointer,
    runtime: &Pointer,
    held: &[String],
    present: impl FnOnce(&str) -> bool,
) -> Option<Pointer> {
    if !held.contains(&window.active.product) {
        return None;
    }
    let previous = window.previous.as_ref()?;
    if compare_product_versions(&previous.product, &runtime.active.product) == Ordering::Greater
        || !present(&previous.product)
    {
        return None;
    }
    let mut moved = window.clone();
    moved.active = previous.clone();
    moved.previous = None;
    Some(moved)
}

/// Applies [`window_after_fallback`] to the window store below `root` under its `install.lock`,
/// tried within two seconds; the caller holds the store root's lock, which comes first. Best effort:
/// a window store that is missing, busy or unreadable stays as it is.
pub fn follow_window(root: &Path, runtime: &Pointer, held: &[String]) {
    let desktop = root.join(WINDOW_STORE);
    if !std::fs::symlink_metadata(&desktop).is_ok_and(|metadata| metadata.is_dir()) {
        return;
    }
    let _ignored = (|| -> io::Result<()> {
        let give_up = Instant::now() + LOCK_BOUND;
        let mut lock = loop {
            match PrivateCache::acquire_with_lock(&desktop, "install", "active") {
                Ok(lock) => break lock,
                Err(error)
                    if error.kind() == io::ErrorKind::WouldBlock && Instant::now() < give_up =>
                {
                    std::thread::sleep(LOCK_RETRY);
                }
                Err(error) => return Err(error),
            }
        };
        let Some(window) = lock
            .read(RELEASE_POINTER, RELEASE_POINTER_LIMIT)?
            .and_then(|bytes| Pointer::parse(&bytes))
        else {
            return Ok(());
        };
        let present = |product: &str| {
            std::fs::symlink_metadata(desktop.join(RELEASE_VERSIONS).join(product))
                .is_ok_and(|metadata| metadata.is_dir())
        };
        if let Some(moved) = window_after_fallback(&window, runtime, held, present) {
            lock.replace(RELEASE_POINTER, &moved.encode())?;
        }
        Ok(())
    })();
}
