//! The names of a file list that Explorer find looks for, matched as VS Code ef5ca45's Explorer
//! find matches them (`explorerViewer.ts` `searchInWorkspace`): a file when its path below its
//! folder matches `**/` and the glob of one name, a directory above a listed file when its own name
//! matches that glob, both without case. VS Code has rg list every file and tests each path, so a
//! glob that rg reads otherwise, such as an unclosed brace, means here what it means to VS Code.
//! Names that do not fit one Result record are left to the next page, which reports `limitHit` as
//! more matches do.

use std::collections::HashSet;

use orchbee_files_protocol::{FilePath, MAXIMUM_REPLY_BYTES, SearchNameKind};

use super::{file_list::FileList, glob::Globs, paths, scoring::json_length};

/// How many files are read between looks at the call's cancellation.
const CHECK_EVERY: usize = 4096;
/// The result without paths, at its longest.
const ENVELOPE: usize = r#"{"paths":[],"truncated":false,"limitHit":false}"#.len();

/// One page of the names a glob matches.
pub(super) struct Found {
    /// The files or directories, in the list's order.
    pub(super) paths: Vec<FilePath>,
    /// More match than were returned.
    pub(super) limit_hit: bool,
}

/// What to find in a list.
pub(super) struct Query<'a> {
    pub(super) kind: SearchNameKind,
    /// The glob of one name.
    pub(super) glob: &'a str,
    /// How many matches earlier pages returned.
    pub(super) skip: usize,
    /// The most names to return.
    pub(super) maximum: usize,
}

/// The names of `list` that `query` asks for; `None` once `cancelled` holds.
pub(super) fn find(
    list: &FileList,
    query: &Query<'_>,
    cancelled: impl Fn() -> bool,
) -> Option<Found> {
    let mut page = Page {
        skip: query.skip,
        maximum: query.maximum,
        size: ENVELOPE,
        found: Found {
            paths: Vec::new(),
            limit_hit: false,
        },
    };
    let names = Globs::new([query.glob], true);
    let at_any_depth = format!("**/{}", query.glob);
    let paths = Globs::new([at_any_depth.as_str()], true);
    let one_name = within_one_name(query.glob);
    let mut walked = HashSet::new();
    for index in 0..list.len() {
        if index % CHECK_EVERY == 0 && cancelled() {
            return None;
        }
        let file = list.file(index);
        match query.kind {
            SearchNameKind::File => {
                let matches = if one_name {
                    names.matches(file.label, None)
                } else {
                    paths.matches(file.path, None)
                };
                if matches {
                    page.add(|| file.folder.below(file.path));
                }
            }
            SearchNameKind::Directory => {
                // Innermost first; the directories above a walked one were walked with it.
                let mut end = file.path.len() - file.label.len();
                while end > 0 {
                    let directory = &file.path[..end - 1];
                    if !walked.insert((file.folder.path.as_str(), directory)) {
                        break;
                    }
                    end = paths::basename_start(directory);
                    if names.matches(&directory[end..], None) {
                        page.add(|| file.folder.below(directory));
                    }
                }
            }
        }
        if page.found.limit_hit {
            break;
        }
    }
    Some(page.found)
}

/// Whether `glob` stays within one name, so that `**/` and it match a path whose last name it
/// matches: it holds no separator and neither braces nor a class, which may match one.
fn within_one_name(glob: &str) -> bool {
    !glob.contains(['/', '\\', '{', '['])
}

/// The page being filled.
struct Page {
    /// Matches still to leave out.
    skip: usize,
    maximum: usize,
    /// The reply's size so far.
    size: usize,
    found: Found,
}

impl Page {
    /// Counts one match and adds its `path` while the page has room; one the wire cannot carry
    /// counts for nothing.
    fn add(&mut self, path: impl FnOnce() -> Option<FilePath>) {
        let Some(path) = path() else {
            return;
        };
        if self.skip > 0 {
            self.skip -= 1;
            return;
        }
        let bytes = json_length(&path) + usize::from(!self.found.paths.is_empty());
        if self.found.paths.len() >= self.maximum || self.size + bytes > MAXIMUM_REPLY_BYTES {
            self.found.limit_hit = true;
            return;
        }
        self.size += bytes;
        self.found.paths.push(path);
    }
}
