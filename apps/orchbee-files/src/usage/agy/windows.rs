//! Windows has no way for Antigravity to take this program's place, so it runs beside it, in the same
//! console, and this program ends as it does.

use std::{
    env,
    ffi::OsString,
    fs, io,
    path::Path,
    process::{self, Command},
    time::Instant,
};

use orchbee_local_runtime::{
    CommandOutput, DataRoot, resolve_windows_program, run_windows_command, windows_system_program,
    write_console_sequence,
};

use super::{NAME, in_terminal};

/// What the person typed of `arguments`. cmd titles its window with the line it runs, which there is
/// the path of this program, so the title says again what they typed.
pub(super) fn typed(arguments: &[OsString]) -> &[OsString] {
    match arguments.split_first() {
        Some((first, typed)) if first == DataRoot::ANTIGRAVITY_TYPED_IN_CMD => {
            // cmd takes its title back once the run ends, but not from one in a pipe.
            if in_terminal() {
                let _ = entitle();
            }
            typed
        }
        _ => arguments,
    }
}

/// Has the title be what cmd makes of the name alone.
fn entitle() -> io::Result<()> {
    let cmd = windows_system_program("cmd.exe")?;
    write_console_sequence(format!("\x1b]0;{} - {NAME}\x07", cmd.display()).as_bytes())
}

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

/// Runs `command` without a window until `deadline` at the latest.
pub(super) fn run(command: Command, deadline: Instant) -> CommandOutput {
    run_windows_command(command, Some(deadline), || Ok(false))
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
