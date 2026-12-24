//! The entries of a checkout whose contents no line count depends on: what Git ignores, and
//! repositories inside the checkout, which Git names without looking into them. A change there asks
//! Git nothing.

use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
};

/// The most entries kept. Folders go first, since each stands for everything in it; a change of an
/// entry left out only asks Git again.
const MAXIMUM_ENTRIES: usize = 4096;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Entry {
    IgnoredFile,
    IgnoredFolder,
    /// A folder that holds a repository of its own.
    Repository,
}

/// The entries, by their path relative to the checkout.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(in super::super) struct Apart(HashMap<PathBuf, Entry>);

impl Apart {
    /// Takes the ignored entries Git listed, each with whether it is a folder, and the folders it
    /// named as repositories.
    pub(in super::super) fn new<'a>(
        ignored: impl IntoIterator<Item = (&'a Path, bool)>,
        repositories: impl IntoIterator<Item = &'a Path>,
    ) -> Self {
        let (mut folders, mut files) = (Vec::new(), Vec::new());
        folders.extend(
            repositories
                .into_iter()
                .map(|path| (path, Entry::Repository)),
        );
        for (path, folder) in ignored {
            if folder {
                folders.push((path, Entry::IgnoredFolder));
            } else if files.len() < MAXIMUM_ENTRIES {
                files.push((path, Entry::IgnoredFile));
            }
        }
        Self(
            folders
                .into_iter()
                .chain(files)
                .take(MAXIMUM_ENTRIES)
                .map(|(path, entry)| (path.to_owned(), entry))
                .collect(),
        )
    }

    /// Whether `relative` is one of the entries or lies in one.
    pub(super) fn covers(&self, relative: &Path) -> bool {
        !self.0.is_empty() && relative.ancestors().any(|at| self.0.contains_key(at))
    }

    /// Whether the entry at exactly `relative` was a folder.
    pub(super) fn is_folder(&self, relative: &Path) -> bool {
        self.0
            .get(relative)
            .is_some_and(|entry| *entry != Entry::IgnoredFile)
    }

    /// Whether the entry at exactly `relative` is a repository.
    pub(super) fn is_repository(&self, relative: &Path) -> bool {
        self.0.get(relative) == Some(&Entry::Repository)
    }

    /// The entries that count in a checkout where `later` are apart.
    pub(super) fn missing_in(&self, later: &Self) -> Vec<PathBuf> {
        self.0
            .keys()
            .filter(|entry| !later.covers(entry))
            .cloned()
            .collect()
    }

    /// Adds a folder found to hold a repository.
    pub(super) fn add_repository(&mut self, relative: PathBuf) {
        self.0.insert(relative, Entry::Repository);
    }

    /// Has what is at `relative` count again.
    pub(super) fn remove(&mut self, relative: &Path) {
        self.0.remove(relative);
    }
}

/// The folder whose `.git` the path `relative` is or lies in, itself relative to the checkout.
pub(super) fn repository_entry(relative: &Path) -> Option<&Path> {
    relative
        .ancestors()
        .filter(|at| at.file_name().is_some_and(|name| name == ".git"))
        .last()?
        .parent()
}

/// The outermost folder inside the checkout at `root` that `relative` is or lies in and that holds a
/// repository of its own, such as a submodule, which Git does not list.
pub(super) fn repository_above(root: &Path, relative: &Path) -> Option<PathBuf> {
    relative
        .ancestors()
        .filter(|at| !at.as_os_str().is_empty() && holds_repository(&root.join(at)))
        .last()
        .map(Path::to_owned)
}

/// Whether `folder` holds a `.git` that Git takes for a repository, so that a checkout around it
/// leaves out what is in the folder.
pub(super) fn holds_repository(folder: &Path) -> bool {
    let entry = folder.join(".git");
    fs::metadata(&entry)
        .is_ok_and(|found| !found.is_dir() || entry.join("HEAD").symlink_metadata().is_ok())
}
