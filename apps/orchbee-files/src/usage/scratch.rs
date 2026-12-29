//! A folder of its own for one test of the usage report.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

use orchbee_local_runtime::PrivateCache;

/// Removed with everything in it when the test ends.
pub(super) struct Folder(PathBuf);

impl Folder {
    pub(super) fn new() -> Self {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        // The store admits only private folders, reached without a link on the way.
        let base = orchbee_git_process::canonical_path(&std::env::temp_dir()).unwrap();
        let path = Path::new(base.as_native()).join(format!(
            "orchbee-files-usage-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        PrivateCache::prepare(&path).unwrap();
        Self(path)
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
