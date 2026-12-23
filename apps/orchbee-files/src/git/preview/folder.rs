//! A folder of its own for one command, which only this user can enter, removed with its content
//! once the command has ended. On Windows each user's folder for temporary files is private already.

use super::super::relay::{hex, random};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

/// A fresh folder, removed when dropped.
pub(super) struct Folder(PathBuf);

impl Folder {
    /// A folder nobody can guess the name of.
    pub(super) fn create() -> io::Result<Self> {
        let name = format!("orchbee-merge-{}", hex(&random::<16>()?));
        let folder = std::env::temp_dir().join(name);
        create_private(&folder)?;
        Ok(Self(folder))
    }

    pub(super) fn path(&self) -> &Path {
        &self.0
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

#[cfg(unix)]
fn create_private(folder: &Path) -> io::Result<()> {
    use std::os::unix::fs::DirBuilderExt;
    fs::DirBuilder::new().mode(0o700).create(folder)
}

#[cfg(windows)]
fn create_private(folder: &Path) -> io::Result<()> {
    fs::create_dir(folder)
}
