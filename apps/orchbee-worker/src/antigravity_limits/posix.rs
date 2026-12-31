//! The managed startup of zsh, bash and fish defines `agy` itself, by the path it is given
//! (`apps/terminal-host/shell-integration`).
use super::Shell;
use std::{
    env,
    fs::{self, File, OpenOptions},
    io,
    os::unix::fs::OpenOptionsExt,
    path::Path,
};

const VARIABLE: &str = "ORCHBEE_ANTIGRAVITY";
/// Where the installer of Antigravity, or Homebrew, puts a program for the person's shells. The
/// search path of this process can lack them.
const FOLDERS: [&str; 3] = [".local/bin", "/opt/homebrew/bin", "/usr/local/bin"];

/// What a shell is told of the program it is given, if any.
pub(super) fn entries(
    given: Option<(Shell, &str)>,
) -> impl Iterator<Item = (&'static str, Option<String>)> {
    let program = given.map(|(Shell::Managed, program)| program.to_owned());
    std::iter::once((VARIABLE, program))
}

/// Whether an `agy` lies where a shell may look for it. The shell itself tells whether that is
/// Antigravity.
pub(super) fn installed() -> bool {
    let home = env::home_dir().unwrap_or_default();
    let own = env::var_os("PATH").unwrap_or_default();
    env::split_paths(&own)
        .chain(FOLDERS.map(|folder| home.join(folder)))
        .any(|folder| folder.join("agy").is_file())
}

/// A new file for a program of the person's alone.
pub(super) fn create(file: &Path) -> io::Result<File> {
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o700)
        .open(file)
}

/// A program that runs keeps its file where another one takes the name.
pub(super) fn put(staged: &Path, program: &Path) -> io::Result<()> {
    fs::rename(staged, program)
}
