//! Windows and macOS report every change below a folder to one watch, whatever its size.

use super::super::memory::{Follow, Refusal};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use std::path::Path;

/// The watched checkouts, which `notify` knows by itself.
#[derive(Default)]
pub(super) struct Watched;

impl Watched {
    /// Watches the checkout, and tells whether folders are watched that were not before.
    pub(super) fn follow(
        &mut self,
        watcher: &mut RecommendedWatcher,
        follow: &Follow,
    ) -> Result<bool, Refusal> {
        if follow.begin {
            watcher
                .watch(&follow.root, RecursiveMode::Recursive)
                .map_err(|_| Refusal::Passing)?;
        }
        Ok(false)
    }

    /// Stops watching the checkout at `root`; a watch that already ended is no failure.
    pub(super) fn release(&mut self, watcher: &mut RecommendedWatcher, root: &Path) {
        let _ = watcher.unwatch(root);
    }
}
