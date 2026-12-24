//! Windows Git program and paths: the Git for Windows launcher's own Git for reads, started without
//! a console, and absolute drive paths only, compared without case or separator style.
use orchbee_local_runtime::{CommandChild, CommandSpawnFailure};
use std::{
    borrow::Cow,
    ffi::{OsStr, OsString},
    fs, io,
    path::{Path, PathBuf},
    process::Command,
};

/// The name process creation resolves to the first `git.exe` it finds.
pub const GIT_PROGRAM: &str = "git.exe";

/// Whether a command ends with the process that runs it, however that one ends.
pub const ENDS_WITH_OWNER: bool = true;

/// The folders a Git for Windows installation keeps its Git in, one per build architecture; on x64
/// it is `ucrt64` since version 2.56.
const INSTALLATION_GIT_FOLDERS: [&str; 4] = ["ucrt64", "mingw64", "clangarm64", "mingw32"];

/// The Git behind the Git for Windows launcher and the variables that launcher sets for it, when the
/// launcher is the first `git.exe` process creation would find: `<installation>\cmd\git.exe` or
/// `<installation>\bin\git.exe`, which only sets the search path and variables helper programs use
/// and starts `<installation>\<architecture>\bin\git.exe`. Any other first match, and any doubt,
/// gives none.
pub(crate) fn git_behind_launcher() -> Option<(PathBuf, Vec<(&'static str, OsString)>)> {
    let target = launcher_target(searched_folders()?)?;
    let environment = launcher_environment(&target, |name| std::env::var_os(name))?;
    Some((target, environment))
}

/// Starts a Git command as the owner of everything it starts. The Git behind the launcher, named by
/// its own path, needs no console and gives its children none, so it is started without one, which
/// spares the console host process; the launcher and any other `git.exe` get a hidden console.
pub fn start(command: Command) -> Result<CommandChild, CommandSpawnFailure> {
    if is_behind_launcher(command.get_program()) {
        CommandChild::spawn_contained_without_console(command)
    } else {
        CommandChild::spawn_contained(command)
    }
}

/// Whether `program` is the full path of the Git an installation keeps behind its launcher.
fn is_behind_launcher(program: &OsStr) -> bool {
    let program = Path::new(program);
    let named = |folder: Option<&Path>, names: &[&str]| {
        folder.and_then(Path::file_name).is_some_and(|name| {
            names
                .iter()
                .any(|expected| name.eq_ignore_ascii_case(expected))
        })
    };
    let folder = program.parent();
    program.is_absolute()
        && named(folder, &["bin"])
        && named(folder.and_then(Path::parent), &INSTALLATION_GIT_FOLDERS)
}

/// The variables the launcher sets before it starts `target`, `<installation>\<architecture>\bin\
/// git.exe`, given the environment `variable` reads: `MSYSTEM`; `PLINK_PROTOCOL` and `HOME` where
/// they are missing; the installation's folders and the person's `bin` in front of `PATH`; and the
/// `MSYS` options chosen when it was installed, which it keeps in a file.
fn launcher_environment(
    target: &Path,
    variable: impl Fn(&str) -> Option<OsString>,
) -> Option<Vec<(&'static str, OsString)>> {
    let git_folder = target.parent()?;
    let architecture = git_folder.parent()?;
    let installation = architecture.parent()?;
    let mut environment = vec![("MSYSTEM", architecture.file_name()?.to_ascii_uppercase())];
    if variable("PLINK_PROTOCOL").is_none() {
        environment.push(("PLINK_PROTOCOL", "ssh".into()));
    }
    let home = variable("HOME").or_else(|| {
        let home = home_folder(&variable)?;
        environment.push(("HOME", home.clone()));
        Some(home)
    });
    let mut folders = vec![git_folder.to_owned(), installation.join("usr").join("bin")];
    folders.extend(home.map(|home| Path::new(&home).join("bin")));
    let mut path = OsString::new();
    for folder in folders {
        path.push(folder);
        path.push(";");
    }
    path.push(variable("PATH")?);
    environment.push(("PATH", path));
    let mut options = variable("MSYS");
    let settings = fs::read_to_string(installation.join(r"etc\git-bash.config"));
    for line in settings.unwrap_or_default().lines() {
        if let Some(chosen) = line.strip_prefix("MSYS=") {
            let mut all = OsString::from(chosen);
            if let Some(given) = options {
                all.push(" ");
                all.push(given);
            }
            options = Some(all);
        }
    }
    environment.extend(options.map(|options| ("MSYS", options)));
    Some(environment)
}

/// The home folder the launcher gives Git when none is set: `HOMEDRIVE` and `HOMEPATH` where they
/// name a folder other than the system's, otherwise `USERPROFILE`.
fn home_folder(variable: impl Fn(&str) -> Option<OsString>) -> Option<OsString> {
    let share = variable("HOMEPATH").map(|folder| {
        let mut home = variable("HOMEDRIVE").unwrap_or_default();
        home.push(folder);
        home
    });
    share
        .filter(|home| {
            let system = winsafe::GetSystemDirectory().is_ok_and(|system| {
                home.to_str()
                    .is_some_and(|home| home.eq_ignore_ascii_case(&system))
            });
            !system && Path::new(home).is_dir()
        })
        .or_else(|| variable("USERPROFILE"))
}

/// The folders process creation searches for a bare program name, in its order, when the command
/// leaves `PATH` as the running process has it: the process's own folder, the system folder, the
/// Windows folder that holds it, then the process's `PATH`.
fn searched_folders() -> Option<Vec<PathBuf>> {
    let application = std::env::current_exe().ok()?.parent()?.to_owned();
    let system = PathBuf::from(winsafe::GetSystemDirectory().ok()?);
    let windows = system.parent()?.to_owned();
    let search_path = std::env::var_os("PATH")?;
    let listed =
        std::env::split_paths(&search_path).filter(|folder| !folder.as_os_str().is_empty());
    Some(
        [application, system, windows]
            .into_iter()
            .chain(listed)
            .collect(),
    )
}

fn launcher_target(folders: Vec<PathBuf>) -> Option<PathBuf> {
    let launcher = first_holding_git(folders)?;
    let folder = launcher.parent()?;
    let folder_name = folder.file_name()?.to_str()?;
    if !launcher.is_absolute()
        || !launcher.is_file()
        || !(folder_name.eq_ignore_ascii_case("cmd") || folder_name.eq_ignore_ascii_case("bin"))
    {
        return None;
    }
    let installation = folder.parent()?;
    let mut targets = INSTALLATION_GIT_FOLDERS
        .into_iter()
        .map(|architecture| {
            installation
                .join(architecture)
                .join("bin")
                .join(GIT_PROGRAM)
        })
        .filter(|target| target.is_file());
    let target = targets.next()?;
    targets.next().is_none().then_some(target)
}

/// The match process creation takes: the first folder holding anything named `git.exe`. A folder
/// that cannot be inspected leaves the answer in doubt.
fn first_holding_git(folders: Vec<PathBuf>) -> Option<PathBuf> {
    for folder in folders {
        let candidate = folder.join(GIT_PROGRAM);
        match candidate.symlink_metadata() {
            Ok(_) => return Some(candidate),
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(_) => return None,
        }
    }
    None
}

/// Whether `path` is one a Git owner may resolve: an absolute drive path, verbatim or not. Network,
/// device and relative paths are not.
pub fn is_admissible_path(path: &Path) -> bool {
    use std::path::{Component, Prefix};
    path.is_absolute()
        && matches!(path.components().next(), Some(Component::Prefix(prefix))
            if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
}

/// A resolved path without its verbatim prefix; none for a network location.
pub(crate) fn native_spelling(resolved: String) -> Option<String> {
    if resolved.starts_with("\\\\?\\UNC\\") {
        return None;
    }
    Some(match resolved.strip_prefix("\\\\?\\") {
        Some(native) => native.to_owned(),
        None => resolved,
    })
}

/// Git prints and accepts a Windows path with forward slashes.
pub(crate) fn git_spelling(native: &str) -> Cow<'_, str> {
    Cow::Owned(native.replace('\\', "/"))
}

/// The spelling under which a checkout path Git recorded names the same checkout.
pub fn checkout_spelling(value: &str) -> String {
    value
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_ascii_lowercase()
}

#[cfg(test)]
mod tests;
