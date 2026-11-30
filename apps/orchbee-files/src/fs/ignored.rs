//! The entries a listing marks as ignored: those the `.gitignore` files from a root down to each
//! listed directory ignore, as VS Code's Explorer applies the ones in its tree (`FilesFilter` in
//! `explorerViewer.ts`). The innermost file that says anything of an entry decides, and a
//! `.gitignore` itself is never ignored. A directory's own file says nothing of the directory; in
//! VS Code a directory whose file holds `*`, as a tool's cache directory's does, goes once it
//! expands. Each listing reads the files again, so it needs no watch of its own; a file that cannot
//! be read or passes 1 MiB ignores nothing.

use std::{
    fs,
    path::{Path, PathBuf},
};

use orchbee_files_protocol::{Entry, EntryKind};

use super::listing::Page;
use crate::{scope::path::NativePath, search::IgnoreFile};

const NAME: &str = ".gitignore";
const MAXIMUM_BYTES: u64 = 1 << 20;

/// The `.gitignore` files on the way to one directory, outermost first.
struct Ignores {
    levels: Vec<Level>,
}

struct Level {
    file: IgnoreFile,
    /// The directories below the file's, down to the one reached, each with a slash after its name.
    below: String,
}

/// Marks the entries of `page`, which lists `path`, with those of its descendants. `path` is `root`
/// or lies below it.
pub(super) fn mark(page: &mut Page, root: &NativePath, path: &NativePath) {
    let mut directory = PathBuf::from(root.as_str());
    let mut ignores = Ignores { levels: Vec::new() };
    ignores.read(&directory);
    for name in path.below(root).into_iter().flatten() {
        directory.push(name);
        ignores.enter(name, &directory);
    }
    ignores.mark(&mut page.entries);
    for descendant in &mut page.descendants {
        if let Some(name) = descendant.path.file_name() {
            ignores.enter(&name.to_string_lossy(), &descendant.path);
        }
        ignores.mark(&mut descendant.entries);
    }
}

impl Ignores {
    /// Reaches `directory`, named `name` in the one reached before.
    fn enter(&mut self, name: &str, directory: &Path) {
        for level in &mut self.levels {
            level.below.push_str(name);
            level.below.push('/');
        }
        self.read(directory);
    }

    fn read(&mut self, directory: &Path) {
        let path = directory.join(NAME);
        // Opening anything but a file, such as a pipe, could wait.
        let readable = fs::metadata(&path)
            .is_ok_and(|metadata| metadata.is_file() && metadata.len() <= MAXIMUM_BYTES);
        if readable && let Ok(contents) = fs::read(&path) {
            self.levels.push(Level {
                file: IgnoreFile::parse(&String::from_utf8_lossy(&contents)),
                below: String::new(),
            });
        }
    }

    /// Marks the entries of the directory reached.
    fn mark(&self, entries: &mut [Entry]) {
        if self.levels.is_empty() {
            return;
        }
        for entry in entries {
            entry.ignored = entry.name.as_str() != NAME && self.ignores(entry);
        }
    }

    fn ignores(&self, entry: &Entry) -> bool {
        let directory = entry.kind == EntryKind::Directory;
        self.levels
            .iter()
            .rev()
            .find_map(|level| {
                let path = format!("{}{}", level.below, entry.name.as_str());
                level.file.decides(&path, directory)
            })
            .unwrap_or(false)
    }
}
