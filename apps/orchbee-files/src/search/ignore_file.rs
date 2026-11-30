//! One folder's `.gitignore` as VS Code ef5ca45's Explorer reads it (`services/search/common/
//! ignoreFile.ts`), which matches globs rather than Git's own rules: a line that ends with a slash
//! ignores directories alone, a line that holds `!` anywhere includes what it names again, whatever
//! its place, and a line that holds a slash before its end names paths below the folder, any other
//! one name at any depth. VS Code matches absolute paths and puts the folder's path in the glob;
//! here paths are relative to the folder, so a folder's own name is never read as a glob.

use super::{glob::Globs, js};
use crate::scope::path::CASE_SENSITIVE;

/// What one `.gitignore` ignores below its folder.
pub(crate) struct IgnoreFile {
    /// What its lines say of every entry.
    all: Rules,
    /// What its lines, those that end with a slash too, say of directories.
    directories: Rules,
}

struct Rules {
    ignored: Globs,
    /// What `!` lines name, which the ignored globs then leave alone.
    included: Globs,
}

impl IgnoreFile {
    /// Reads `contents` with the case of names as the machine compares them.
    pub(crate) fn parse(contents: &str) -> Self {
        Self::with_case(contents, !CASE_SENSITIVE)
    }

    pub(super) fn with_case(contents: &str, ignore_case: bool) -> Self {
        let lines: Vec<&str> = contents
            .split('\n')
            .map(js::trim)
            .filter(|line| !line.is_empty() && !line.starts_with('#'))
            .collect();
        let of_all = lines.iter().copied().filter(|line| !line.ends_with('/'));
        Self {
            all: Rules::new(of_all, ignore_case),
            directories: Rules::new(lines.iter().copied(), ignore_case),
        }
    }

    /// Whether the file ignores the entry at `path`, the names below its folder joined with `/`;
    /// `None` leaves that to the files above it. The folders on the way are not looked at.
    pub(crate) fn decides(&self, path: &str, directory: bool) -> Option<bool> {
        let path = js::units(path);
        let included_directory = directory && self.directories.included.matches(&path, None);
        if directory && !included_directory && self.directories.ignored.matches(&path, None) {
            return Some(true);
        }
        let included = self.all.included.matches(&path, None);
        if !included && self.all.ignored.matches(&path, None) {
            return Some(true);
        }
        (included_directory || included).then_some(false)
    }
}

impl Rules {
    fn new<'a>(lines: impl Iterator<Item = &'a str>, ignore_case: bool) -> Self {
        let (included, ignored): (Vec<&str>, Vec<&str>) =
            lines.partition(|line| line.contains('!'));
        let globs = |lines: &[&str]| {
            let globs: Vec<String> = lines.iter().map(|line| glob(line)).collect();
            Globs::new(globs.iter().map(String::as_str), ignore_case)
        };
        Self {
            ignored: globs(&ignored),
            included: globs(&included),
        }
    }
}

/// `gitignoreLineToGlob`, relative to the folder, without the `!` of an including line.
fn glob(line: &str) -> String {
    let line = line.replace('!', "");
    match line.find('/') {
        Some(first) if first + 1 < line.len() => line.strip_prefix('/').unwrap_or(&line).to_owned(),
        _ => format!("**/{line}"),
    }
}
