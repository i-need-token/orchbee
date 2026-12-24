//! Unix Git program and paths: `git` as process creation finds it on `PATH`, and absolute UTF-8
//! paths compared byte for byte.
use orchbee_local_runtime::{CommandChild, CommandSpawnFailure};
use std::{
    borrow::Cow,
    ffi::OsString,
    path::{Path, PathBuf},
    process::Command,
};

/// The name process creation resolves on `PATH`.
pub const GIT_PROGRAM: &str = "git";

/// Whether a command ends with the process that runs it, however that one ends. Here it goes on
/// until it next writes to an output that nobody reads any more.
pub const ENDS_WITH_OWNER: bool = false;

/// No launcher stands in front of Git.
pub(crate) fn git_behind_launcher() -> Option<(PathBuf, Vec<(&'static str, OsString)>)> {
    None
}

/// Starts a Git command as the owner of everything it starts.
pub fn start(command: Command) -> Result<CommandChild, CommandSpawnFailure> {
    CommandChild::spawn(command)
}

/// Whether `path` is one a Git owner may resolve: any absolute path.
pub fn is_admissible_path(path: &Path) -> bool {
    path.is_absolute()
}

/// A resolved path is already in the system's spelling.
pub(crate) fn native_spelling(resolved: String) -> Option<String> {
    Some(resolved)
}

/// Git prints and accepts a Unix path exactly as the system spells it.
pub(crate) fn git_spelling(native: &str) -> Cow<'_, str> {
    Cow::Borrowed(native)
}

/// The spelling under which a checkout path Git recorded names the same checkout.
pub fn checkout_spelling(value: &str) -> String {
    value.trim_end_matches('/').to_owned()
}
