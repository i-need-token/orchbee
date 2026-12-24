//! Linux watches each folder by itself. A walk finds the folders of a checkout, leaving out Git's
//! own, the ignored ones and the inside of repositories in it, and following no link; folders that
//! came to be later are walked too. Each folder is watched before its entries are read, so that one
//! created meanwhile is reported or found. The folders of all checkouts share one budget, a quarter
//! of what the system lets a user watch, and a checkout that does not fit is not watched.

use super::super::{
    apart::{Apart, holds_repository},
    memory::{Follow, Refusal},
};
use notify::{ErrorKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

/// The most folders watched at once, each of which holds about a kilobyte of kernel memory.
const MAXIMUM_FOLDERS: usize = 32_768;
/// The budget when the system does not tell its limit.
const UNTOLD_BUDGET: usize = 2_048;

/// The watched folders of each checkout.
#[derive(Default)]
pub(super) struct Watched(HashMap<PathBuf, HashSet<PathBuf>>);

/// How many folders may be watched under the system's limit as it is now.
fn budget() -> usize {
    fs::read_to_string("/proc/sys/fs/inotify/max_user_watches")
        .ok()
        .and_then(|limit| limit.trim().parse::<usize>().ok())
        .map_or(UNTOLD_BUDGET, |limit| (limit / 4).min(MAXIMUM_FOLDERS))
}

impl Watched {
    /// Watches the checkout, or the folders that came to be in it, and tells whether folders are
    /// watched that were not before.
    pub(super) fn follow(
        &mut self,
        watcher: &mut RecommendedWatcher,
        follow: &Follow,
    ) -> Result<bool, Refusal> {
        let root = follow.root.as_path();
        if follow.moved.unknown {
            self.release(watcher, root);
        }
        self.unwatch_vanished(watcher, root, &follow.moved.vanished);
        let starts: Vec<PathBuf> = if follow.begin || follow.moved.unknown {
            vec![root.to_owned()]
        } else {
            follow.moved.appeared.iter().cloned().collect()
        };
        let before = self.count();
        for start in starts {
            if let Err(refusal) = self.walk(watcher, root, start, &follow.apart) {
                self.release(watcher, root);
                return Err(refusal);
            }
        }
        Ok(self.count() > before)
    }

    /// Stops watching the checkout at `root`.
    pub(super) fn release(&mut self, watcher: &mut RecommendedWatcher, root: &Path) {
        for folder in self.0.remove(root).unwrap_or_default() {
            self.unwatch(watcher, &folder);
        }
    }

    fn count(&self) -> usize {
        self.0.values().map(HashSet::len).sum()
    }

    /// Ends the watch of a folder no checkout holds any more; one that already ended is no failure.
    fn unwatch(&self, watcher: &mut RecommendedWatcher, folder: &Path) {
        if !self.0.values().any(|held| held.contains(folder)) {
            let _ = watcher.unwatch(folder);
        }
    }

    /// Lets go of the folders at and below each path that is gone, whose watches would follow the
    /// folders to where they were moved.
    fn unwatch_vanished(
        &mut self,
        watcher: &mut RecommendedWatcher,
        root: &Path,
        vanished: &HashSet<PathBuf>,
    ) {
        let Some(held) = self.0.get_mut(root) else {
            return;
        };
        if vanished.is_disjoint(held) {
            return;
        }
        let gone: Vec<PathBuf> = held
            .extract_if(|folder| folder.ancestors().any(|at| vanished.contains(at)))
            .collect();
        for folder in gone {
            self.unwatch(watcher, &folder);
        }
    }

    /// Watches the folders at and below `start` that count in the checkout at `root`.
    fn walk(
        &mut self,
        watcher: &mut RecommendedWatcher,
        root: &Path,
        start: PathBuf,
        apart: &Apart,
    ) -> Result<(), Refusal> {
        if !start.symlink_metadata().is_ok_and(|found| found.is_dir()) {
            return Ok(());
        }
        let budget = budget();
        let mut next = vec![start];
        while let Some(folder) = next.pop() {
            let Ok(relative) = folder.strip_prefix(root) else {
                continue;
            };
            let own = relative.as_os_str().is_empty();
            if apart.covers(relative) && !apart.is_repository(relative) {
                continue;
            }
            if !self.0.get(root).is_some_and(|held| held.contains(&folder)) {
                if self.count() >= budget {
                    return Err(Refusal::Passing);
                }
                match watcher.watch(&folder, RecursiveMode::NonRecursive) {
                    Ok(()) => {}
                    Err(error) if own || matches!(error.kind, ErrorKind::MaxFilesWatch) => {
                        return Err(Refusal::Passing);
                    }
                    // It went away again, or cannot be read, by Git neither.
                    Err(_) => continue,
                }
                self.0
                    .entry(root.to_owned())
                    .or_default()
                    .insert(folder.clone());
            }
            let Ok(entries) = fs::read_dir(&folder) else {
                continue;
            };
            let mut below = Vec::new();
            let mut nested = false;
            for entry in entries.flatten() {
                if entry.file_name() == ".git" {
                    nested = !own && holds_repository(&folder);
                } else if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
                    below.push(entry.path());
                }
            }
            if !nested {
                next.append(&mut below);
            }
        }
        Ok(())
    }
}
