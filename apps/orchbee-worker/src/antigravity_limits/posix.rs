//! The managed startup of zsh, bash and fish defines `agy` itself, by the path it is given
//! (`apps/terminal-host/shell-integration`).
use std::{
    fs::{self, File, OpenOptions},
    io,
    os::unix::fs::OpenOptionsExt,
    path::Path,
};

pub(super) const VARIABLE: &str = "ORCHBEE_ANTIGRAVITY";

/// What the variable says of `program`.
pub(super) fn value(program: &str) -> Option<String> {
    Some(program.to_owned())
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
