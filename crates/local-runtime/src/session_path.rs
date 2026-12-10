//! The `PATH` a macOS or Linux Session Server starts with, at a start and at a restart alike. The
//! Server's Worker, Terminal Host and terminals inherit it, so a terminal of a Session started from
//! a release or test cohort finds an Orchbee Client by its name, `orchbee` in release, even when the
//! person's shell profile never put `~/.local/bin` on `PATH`. A Server started from a store version
//! folder names the store's `bin` folder once it holds the store's active Client, so its terminals
//! find the version the store moves to rather than the one the Session started with, and drops every
//! version folder of that store an earlier Session or terminal left on `PATH`, which an update
//! retires. The added folder goes last, so an `orchbee` earlier on `PATH` still wins, and no shell
//! profile is ever edited.
use crate::{CohortArtifact, EnvironmentKind, environment_kind, is_release_version_directory};
use std::{
    ffi::{OsStr, OsString},
    os::unix::ffi::{OsStrExt, OsStringExt},
    path::Path,
};

/// The store's folder whose Client, a link the store keeps, names the store's active Client.
const STORE_COMMANDS: &str = "bin";

/// The `PATH` a Session Server started from `executable` gets, or `None` when it keeps this
/// process's own, as [`session_path`] composes it over this process's `PATH`. A development cohort's
/// folder is a build output folder and is left off.
pub(crate) fn server_path(executable: &Path) -> Option<OsString> {
    if environment_kind() == EnvironmentKind::Development {
        return None;
    }
    let client = CohortArtifact::Client.file_name();
    session_path(
        std::env::var_os("PATH").as_deref(),
        executable.parent()?,
        |commands| commands.join(&client).exists(),
    )
}

/// `inherited` as a Server started from `folder` gets it, or `None` when it stays as it is. Outside
/// a store `folder` ends it unless an entry names it. In a store's `versions/<version>` folder, every
/// entry naming one of that store's version folders goes, and the store's `bin` folder ends it in
/// `folder`'s place once `holds_client` says that folder holds the Client, unless an entry already
/// names it. An unset or empty `PATH`, which the system's default search then covers, stays, and so
/// does any `PATH` beside a `folder` that is relative or holds `:`, which no `PATH` entry can name.
fn session_path(
    inherited: Option<&OsStr>,
    folder: &Path,
    holds_client: impl Fn(&Path) -> bool,
) -> Option<OsString> {
    let inherited = inherited.map(OsStrExt::as_bytes).unwrap_or_default();
    let bytes = folder.as_os_str().as_bytes();
    if inherited.is_empty() || !bytes.starts_with(b"/") || bytes.contains(&b':') {
        return None;
    }
    let store = is_release_version_directory(folder)
        .then(|| folder.parent().zip(folder.parent().and_then(Path::parent)))
        .flatten();
    let (versions, added) = match store {
        Some((versions, root)) => {
            let commands = root.join(STORE_COMMANDS);
            let added = if holds_client(&commands) {
                commands
            } else {
                folder.to_path_buf()
            };
            (Some(trimmed(versions.as_os_str().as_bytes())), added)
        }
        None => (None, folder.to_path_buf()),
    };
    let added = trimmed(added.as_os_str().as_bytes());
    let mut kept = Vec::new();
    let mut named = false;
    for entry in inherited.split(|byte| *byte == b':') {
        let entry_trimmed = trimmed(entry);
        if entry_trimmed == added {
            named = true;
        } else if versions
            .as_deref()
            .is_some_and(|versions| version_folder_of(&entry_trimmed, versions))
        {
            continue;
        }
        kept.push(entry);
    }
    if !named {
        kept.push(added.as_slice());
    }
    let value = kept.join(&b':');
    (value != inherited).then(|| OsString::from_vec(value))
}

/// `entry` without trailing `/`, the root excepted.
fn trimmed(entry: &[u8]) -> Vec<u8> {
    let mut entry = entry.to_vec();
    while entry.len() > 1 && entry.ends_with(b"/") {
        entry.pop();
    }
    entry
}

/// Whether `entry` names a folder directly inside `versions`.
fn version_folder_of(entry: &[u8], versions: &[u8]) -> bool {
    entry
        .strip_prefix(versions)
        .and_then(|rest| rest.strip_prefix(b"/"))
        .is_some_and(|name| !name.is_empty() && !name.contains(&b'/'))
}

#[cfg(test)]
mod tests;
