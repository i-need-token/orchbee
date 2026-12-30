//! Antigravity takes this program's place, so nothing of Orchbee's stays beside it.

use std::{
    ffi::OsString,
    fs, io,
    os::unix::{fs::PermissionsExt, process::CommandExt},
    path::Path,
    process::Command,
};

use super::NAME;

/// Whether a shell would run `file`.
pub(super) fn runs(file: &Path) -> bool {
    fs::metadata(file)
        .is_ok_and(|metadata| metadata.is_file() && metadata.permissions().mode() & 0o111 != 0)
}

/// Antigravity gives the command of its status line to `sh`.
pub(super) fn reaches_shell() -> bool {
    true
}

/// Becomes `program`, under the name a shell gives it. Returns only why that failed.
pub(super) fn start(program: &Path, arguments: &[OsString]) -> io::Error {
    Command::new(program).arg0(NAME).args(arguments).exec()
}
