//! Whether this environment's desktop app is on this computer. Its installers leave no common
//! record, so this looks where each of them puts the app: the release store's window folder, an
//! Applications folder on macOS and the Linux package's folder. The folder a window keeps in the
//! data root stands for an app that no installer placed, such as an AppImage, once it ran here.

use crate::{DataRoot, WINDOW_STORE, release_store_root};
use std::{ffi::OsString, path::PathBuf};

/// Whether the desktop app of this environment is on this computer, or once ran here. `env`
/// supplies the variables that move the store and the home folder.
#[must_use]
pub fn desktop_app_present(root: &DataRoot, env: impl Fn(&str) -> Option<OsString>) -> bool {
    root.desktop().is_dir()
        || release_store_root(&env).is_ok_and(|store| store.join(WINDOW_STORE).is_dir())
        || installed_places(&env).iter().any(|place| place.is_dir())
}

/// Where a person's drag from the disk image puts the release application.
#[cfg(target_os = "macos")]
fn installed_places(env: &impl Fn(&str) -> Option<OsString>) -> Vec<PathBuf> {
    if !crate::is_release() {
        return Vec::new();
    }
    let mut places = vec![PathBuf::from("/Applications/Orchbee.app")];
    places.extend(env("HOME").map(|home| PathBuf::from(home).join("Applications/Orchbee.app")));
    places
}

/// Where the Linux package puts the application.
#[cfg(target_os = "linux")]
fn installed_places(_env: &impl Fn(&str) -> Option<OsString>) -> Vec<PathBuf> {
    vec![PathBuf::from("/opt").join(crate::environment_stem())]
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn installed_places(_env: &impl Fn(&str) -> Option<OsString>) -> Vec<PathBuf> {
    Vec::new()
}
