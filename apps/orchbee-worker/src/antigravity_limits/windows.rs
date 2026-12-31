//! The managed startup of a PowerShell has no room for the definition of `agy`, so it is given the
//! commands that define it. bash gets a function with its environment, and [cmd](cmd) an alias.
use super::Shell;
use orchbee_local_runtime::{SHELL_COMMANDS_VARIABLE, shell_search_path};
use std::{
    env,
    fs::{self, File},
    io,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

pub(super) mod cmd;
#[cfg(test)]
mod tests;

/// Names bash the program.
const PROGRAM_VARIABLE: &str = "ORCHBEE_ANTIGRAVITY";
/// How a bash calls a function `agy` in its environment.
const FUNCTION_VARIABLE: &str = "BASH_FUNC_agy%%";
/// Runs the program where `agy` stands for Antigravity itself. The startup files of the person run
/// behind it, so a function or an alias of theirs takes its place, and a script called `agy` is run
/// as ever. bash hands the function on to the scripts it runs. No `/` stands in it, which the bash of
/// Git for Windows could take for the beginning of a path.
const FUNCTION: &str = concat!(
    "() { local p h; ",
    r#"if [ -x "${ORCHBEE_ANTIGRAVITY-}" ] && p=$(type -P agy) "#,
    r#"&& IFS= read -r -n 2 h <"$p" && [ "$h" != '#!' ]; "#,
    r#"then "$ORCHBEE_ANTIGRAVITY" "$@"; else command agy "$@"; fi; }"#,
);
/// The programs that a name without an extension stands for, in the order Windows tries them.
const EXTENSIONS: [&str; 4] = ["com", "exe", "bat", "cmd"];

/// Defines `agy` where a line the person types would start `agy.exe` by it. It is an alias, since a
/// function changes the arguments it hands on: `--` is lost and `a,b` becomes two. The second one is
/// for functions of theirs that say `agy.exe`. It is one line, since cmd shows it among its variables.
const COMMANDS: &str = concat!(
    "$env:ORCHBEE_SHELL_COMMANDS = $null; try { if ((Get-Command agy -ErrorAction Ignore | ",
    "Select-Object -First 1 -ExpandProperty Name) -eq 'agy.exe') { 'agy', 'agy.exe' | ",
    "ForEach-Object { Set-Alias $_ '{program}' -Scope Global } } } catch { }",
);
/// The name of a copy that ran when another took its place ends with this.
const ASIDE: &str = "old";

/// What a shell is told of the program it is given, if any.
pub(super) fn entries(
    given: Option<(Shell, &str)>,
) -> impl Iterator<Item = (&'static str, Option<String>)> {
    let (commands, program) = match given {
        // From cmd Orchbee starts an Agent through a PowerShell where its arguments ask for one.
        Some((Shell::Managed | Shell::Cmd, program)) => (commands(program), None),
        Some((Shell::Bash, program)) => (None, Some(program.to_owned())),
        None => (None, None),
    };
    let function = program.is_some().then(|| FUNCTION.to_owned());
    [
        (SHELL_COMMANDS_VARIABLE, commands),
        (PROGRAM_VARIABLE, program),
    ]
    .into_iter()
    .chain(function.map(|function| (FUNCTION_VARIABLE, Some(function))))
}

/// Whether the first `agy` that a new shell finds is Antigravity and no script of the person's.
pub(super) fn installed() -> bool {
    let path = shell_search_path().unwrap_or_default();
    let found = env::split_paths(&path)
        .filter(|folder| folder.is_absolute())
        .flat_map(|folder| EXTENSIONS.map(|extension| (extension, folder.join("agy"))))
        .find(|(extension, file)| file.with_extension(extension).is_file());
    found.is_some_and(|(extension, _)| extension == "exe")
}

/// The commands for `program`, where its path can stand in them.
fn commands(program: &str) -> Option<String> {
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
