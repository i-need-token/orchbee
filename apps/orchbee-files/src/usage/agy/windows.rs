//! Windows has no way for Antigravity to take this program's place, so it runs beside it, in the same
//! console, and this program ends as it does.

use std::{
    env,
    ffi::OsString,
    fs, io,
    path::Path,
    process::{self, Command},
};

use orchbee_local_runtime::{resolve_windows_program, windows_system_program};

pub(super) fn runs(file: &Path) -> bool {
    file.is_file()
}

/// Whether the command of a status line reaches the system's own `cmd`: Antigravity gives it to the
/// one that comes first on the search path.
pub(super) fn reaches_shell() -> bool {
    let first = env::current_dir().map(|folder| resolve_windows_program("cmd", &folder));
    let system = windows_system_program("cmd.exe").and_then(fs::canonicalize);
    match (first.and_then(fs::canonicalize), system) {
        (Ok(first), Ok(system)) => first == system,
        _ => false,
    }
}

/// Runs `program` and ends with its exit code. Returns only why it did not start.
pub(super) fn start(program: &Path, arguments: &[OsString]) -> io::Error {
    // Ctrl+C and Ctrl+Break reach both programs, and only Antigravity decides what they do.
    let _ = ctrlc::set_handler(|| {});
    match Command::new(program).args(arguments).status() {
        Ok(status) => process::exit(status.code().unwrap_or(1)),
        Err(error) => error,
    }
}
