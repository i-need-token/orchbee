//! The read side of the per-user release store: where the store root is, which version its pointer
//! names active, and whether a folder is one of its version folders. The Client's install, update
//! and uninstall commands and its Session start read the store through this owner, so the root rule
//! and the pointer's file name and bound exist once. Reading takes no lock, creates nothing and
//! starts no process. The Client's release store owns every write but those that follow a
//! fallback: beside this read side, [`fallback`] owns the transitions of the pointer's fallback
//! record and the recorder that the processes running from a store version share, which writes the
//! pointer under the same `install.lock`, and what follows the pointer is shared with the Client's
//! writer: the store's links on macOS and Linux ([`links`]) and the window store's move after a
//! fallback ([`window_follow`]).
mod fallback;
#[cfg(unix)]
mod links;
mod ready;
mod window_follow;
pub(crate) use fallback::restore_sources;
pub use fallback::{
    FallbackEvent, FallbackOutcome, FallbackRecorder, Recorded, VersionHeld, activation_text,
    complete_move, follow_fallback, held_versions, record_event,
};
#[cfg(unix)]
pub use links::{
    LinkOccupant, RELEASE_BIN, StagedLink, command_link, command_link_occupant, follow_pointer,
    follow_store, links_behind, stage_store_link, stage_store_links, store_link, version_client,
};
pub use ready::{RELEASE_READY, ReadyRecord, ReadyRelease, ready_release};
pub use window_follow::{WINDOW_STORE, follow_window, window_after_fallback};

use crate::{PrivateCache, automatic_updates_live, compare_product_versions, environment_stem};
use orchbee_release_records::Pointer;
use std::{
    cmp::Ordering,
    ffi::OsString,
    io,
    path::{Path, PathBuf},
};

/// The store folder that keeps version folders apart from the fixed names beside them.
pub const RELEASE_VERSIONS: &str = "versions";
/// The pointer that alone names the store's active version.
pub const RELEASE_POINTER: &str = "active.json";
/// The most pointer bytes any reader or writer accepts.
pub const RELEASE_POINTER_LIMIT: usize = 16 * 1024;

/// The version the store's pointer names active, and its immutable folder under the store root.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ActiveRelease {
    pub version: String,
    pub directory: PathBuf,
}

/// `ORCHBEE_INSTALL_DIR`, or `%LOCALAPPDATA%\Programs\Orchbee` for release and
/// `%LOCALAPPDATA%\Programs\<stem>` for a development or test build, so only release names the
/// release store. A relative path, or one longer than 2048 bytes or holding `;`, `%`, a quote or a
/// control character, is refused.
#[cfg(windows)]
pub fn release_store_root(env: impl Fn(&str) -> Option<OsString>) -> io::Result<PathBuf> {
    let path = match env("ORCHBEE_INSTALL_DIR") {
        Some(value) => PathBuf::from(value),
        None => PathBuf::from(env("LOCALAPPDATA").ok_or(io::ErrorKind::NotFound)?)
            .join("Programs")
            .join(if crate::is_release() {
                "Orchbee"
            } else {
                crate::environment_stem()
            }),
    };
    if !path.is_absolute()
        || path
            .to_str()
            .is_none_or(|s| s.len() > 2048 || s.contains([';', '%', '\0', '\r', '\n', '"']))
    {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    Ok(path)
}

/// `ORCHBEE_INSTALL_DIR`, or `$HOME/.local/share/orchbee` for release and
/// `$HOME/.local/share/<stem>` for a development or test build, so only release names the release
/// store; `XDG_DATA_HOME` is not read. A relative path, one that spells a `.` or `..` component, or
/// one longer than 1024 bytes or holding `:`, `$`, a backquote, a backslash, a quote or a control
/// character, is refused.
#[cfg(not(windows))]
pub fn release_store_root(env: impl Fn(&str) -> Option<OsString>) -> io::Result<PathBuf> {
    let path = match env("ORCHBEE_INSTALL_DIR") {
        Some(value) => PathBuf::from(value),
        None => PathBuf::from(env("HOME").ok_or(io::ErrorKind::NotFound)?)
            .join(".local")
            .join("share")
            .join(if crate::is_release() {
                "orchbee"
            } else {
                crate::environment_stem()
            }),
    };
    if !path.is_absolute()
        || path.to_str().is_none_or(|s| {
            s.len() > 1024
                || s.contains([':', '$', '`', '\\', '"', '\''])
                || s.chars().any(char::is_control)
                || s.split('/').any(|part| matches!(part, "." | ".."))
        })
    {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    Ok(path)
}

/// The store's active version under the store's private admission: a missing root or pointer, or
/// bytes that are no pointer record, mean none. An unsafe root or pointer, or a pointer over the
/// bound, is an error. A replacement is a whole-file rename, so a reader sees the old pointer or the
/// new one; a read that meets the rename's momentary hold fails and may be retried.
pub fn active_release(root: &Path) -> io::Result<Option<ActiveRelease>> {
    Ok(read_pointer(root)?.map(|pointer| ActiveRelease {
        directory: root.join(RELEASE_VERSIONS).join(&pointer.active.product),
        version: pointer.active.product,
    }))
}

/// The store's pointer under the store's private admission, as [`active_release`] reads it.
fn read_pointer(root: &Path) -> io::Result<Option<Pointer>> {
    Ok(
        PrivateCache::read_existing(root, RELEASE_POINTER, RELEASE_POINTER_LIMIT)?
            .and_then(|bytes| Pointer::parse(&bytes)),
    )
}

/// What a Session start reads from the store's pointer besides the active version.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StoreStanding {
    pub active: ActiveRelease,
    /// The versions a fallback holds, while automatic updates run: none of them starts a Session.
    pub held: Vec<String>,
    /// The version the latest move went down from, when `previous` names a higher version than the
    /// active one, as only a person's `install --allow-downgrade` or channel switch leaves it, since
    /// a fallback leaves no `previous`. Such a store keeps its version against every install channel
    /// that carries a version not above this one, so the person's downgrade holds.
    pub left: Option<String>,
}

/// The store's pointer as a Session start reads it, as [`active_release`] reads it; a pointer that
/// records another environment's stem is refused as `InvalidData`, since that store belongs to
/// builds of another environment.
pub fn store_standing(root: &Path) -> io::Result<Option<StoreStanding>> {
    let Some(pointer) = read_pointer(root)? else {
        return Ok(None);
    };
    if pointer
        .stem()
        .is_some_and(|stem| stem != environment_stem())
    {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let held = if automatic_updates_live() {
        held_versions(&pointer)
    } else {
        Vec::new()
    };
    let left = pointer
        .previous
        .as_ref()
        .filter(|previous| {
            compare_product_versions(&previous.product, &pointer.active.product)
                == Ordering::Greater
        })
        .map(|previous| previous.product.clone());
    Ok(Some(StoreStanding {
        active: ActiveRelease {
            directory: root.join(RELEASE_VERSIONS).join(&pointer.active.product),
            version: pointer.active.product,
        },
        held,
        left,
    }))
}

/// Whether the folder `directory` goes away while a process that runs from it lives on: the mount
/// of the Linux AppImage this process runs from, which ends when the AppImage's window quits. A
/// Session's programs never run from there.
pub fn cohort_disappears(directory: &Path) -> bool {
    cfg!(target_os = "linux")
        && std::env::var_os("APPDIR")
            .map(PathBuf::from)
            .is_some_and(|mount| mount.is_absolute() && directory.starts_with(mount))
}

/// The root of the store whose version folder holds `executable`; none for a program anywhere else.
/// A process started from a store version serves that store, whatever store the environment names:
/// the fallback recorder records there and the automatic helper stages there.
pub fn release_store_of(executable: &Path) -> Option<PathBuf> {
    let directory = executable.parent()?;
    is_release_version_directory(directory)
        .then(|| Some(directory.parent()?.parent()?.to_path_buf()))
        .flatten()
}

/// Whether `directory` has the shape of a store version folder: its parent is named `versions`, in
/// any letter case as Windows resolves it, and its own name is a version name. Any store's version
/// folders qualify, whatever its root.
pub fn is_release_version_directory(directory: &Path) -> bool {
    fn name(path: &Path) -> Option<&str> {
        path.file_name()?.to_str()
    }
    name(directory).is_some_and(orchbee_release_records::valid_version)
        && directory
            .parent()
            .and_then(name)
            .is_some_and(|parent| parent.eq_ignore_ascii_case(RELEASE_VERSIONS))
}

/// The window directory whose bundled release directory `directory` is, where a window carries its
/// Client: `<window>` when `directory` is `<window>/<name>.app/Contents/Resources/cohort` on macOS,
/// where the window's file list sits beside the bundle, and `<window>/resources/cohort` elsewhere.
/// The shape alone decides, wherever the window lies.
pub fn window_of_cohort(directory: &Path) -> Option<&Path> {
    let mut folders = directory.ancestors();
    let named = |folder: Option<&Path>, name: &str| {
        folder
            .and_then(Path::file_name)
            .is_some_and(|own| own == name)
    };
    let shaped = if cfg!(target_os = "macos") {
        named(folders.next(), "cohort")
            && named(folders.next(), "Resources")
            && named(folders.next(), "Contents")
            && folders.next().is_some_and(|bundle| {
                bundle
                    .extension()
                    .is_some_and(|extension| extension == "app")
            })
    } else {
        named(folders.next(), "cohort") && named(folders.next(), "resources")
    };
    folders.next().filter(|_| shaped)
}
