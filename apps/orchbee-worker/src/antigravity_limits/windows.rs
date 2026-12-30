//! The managed startup of a PowerShell has no room for the definition of `agy`, so it is given the
//! commands that define it.
use orchbee_local_runtime::SHELL_COMMANDS_VARIABLE;
use std::{
    fs::{self, File},
    io,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

#[cfg(test)]
mod tests;

pub(super) const VARIABLE: &str = SHELL_COMMANDS_VARIABLE;

/// Defines `agy` where a line the person types would start `agy.exe` by it. It is an alias, since a
/// function changes the arguments it hands on: `--` is lost and `a,b` becomes two. The second one is
/// for functions of theirs that say `agy.exe`.
const COMMANDS: &str = "$env:ORCHBEE_SHELL_COMMANDS = $null
try {
\tif ((Get-Command agy -ErrorAction Ignore | Select-Object -First 1 -ExpandProperty Name) -eq 'agy.exe') {
\t\t'agy', 'agy.exe' | ForEach-Object { Set-Alias $_ '{program}' -Scope Global }
\t}
} catch {
}";
/// The name of a copy that ran when another took its place ends with this.
const ASIDE: &str = "old";

/// The commands for `program`, where its path can stand in them.
pub(super) fn value(program: &str) -> Option<String> {
    // PowerShell takes typographic quotes for its own.
    if program.contains(['\u{2018}', '\u{2019}', '\u{201a}', '\u{201b}']) {
        return None;
    }
    Some(COMMANDS.replace("{program}", &program.replace('\'', "''")))
}

/// A new file, as private as its folder.
pub(super) fn create(file: &Path) -> io::Result<File> {
    File::create_new(file)
}

/// Windows replaces and removes no program that runs, but lets it have another name. The ones that
/// were set aside go once they no longer run.
pub(super) fn put(staged: &Path, program: &Path) -> io::Result<()> {
    let folder = program.parent().ok_or(io::ErrorKind::InvalidInput)?;
    for entry in fs::read_dir(folder)?.flatten() {
        if entry.path().extension().is_some_and(|name| name == ASIDE) {
            let _ = fs::remove_file(entry.path());
        }
    }
    let Err(error) = fs::rename(staged, program) else {
        return Ok(());
    };
    let now = SystemTime::now().duration_since(UNIX_EPOCH);
    let now = now.map_or(0, |now| now.as_millis());
    let aside = program.with_extension(format!("{now}.{ASIDE}"));
    fs::rename(program, &aside).map_err(|_| error)?;
    fs::rename(staged, program).inspect_err(|_| {
        let _ = fs::rename(&aside, program);
    })
}
