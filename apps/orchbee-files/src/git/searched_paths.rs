//! Which files a search looks at, from what a person types: one file or folder, or part of a path.
//!
//! Git finds every change to a file whose path holds a part, but opens each folder a commit changed
//! to do so, which takes most of a minute for some ten thousand commits. The files the repository
//! has now tell which few paths hold it, and a log limited to those takes about a second, though it
//! passes over files that are gone or that other branches alone have.

use super::{
    command::Access,
    discovery::Found,
    errors::{Classifier, GitError, GitErrorCode},
    native_paths,
    output::GitOutput,
    runner::{self, Limits},
};
use std::{collections::BTreeSet, sync::Mutex};

/// The most paths a quick search looks at: Git opens more folders of every commit for each.
const PATHS_LIMIT: usize = 100;

/// The pathspec of every file `pattern` ever stood for. With a `/` in front, or as an absolute path,
/// it is the file or folder there below the repository's toplevel; anything else is part of a path,
/// in which `*` stands for any text.
pub(super) fn every(found: &Found, pattern: &str, case_sensitive: bool) -> String {
    match place(found, pattern) {
        Some(path) => exactly(&path),
        None => Part::new(pattern, case_sensitive).pathspec(),
    }
}

/// The pathspecs of the files the repository has now that `pattern` stands for; none when it has no
/// such file, or more than a search is quick for.
pub(super) fn present(
    found: &Found,
    pattern: &str,
    case_sensitive: bool,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Vec<String>, GitError> {
    if let Some(path) = place(found, pattern) {
        return Ok(vec![exactly(&path)]);
    }
    let mut command = found.command(Access::Read, None);
    command.args(["ls-files", "-z"]);
    let listed = match runner::run(command, Vec::new(), limits, output) {
        Ok(ran) => ran.checked(Classifier::General)?.stdout,
        Err(error) if error.git_error_code == Some(GitErrorCode::OutputTooLarge) => Vec::new(),
        Err(error) => return Err(error),
    };
    let part = Part::new(pattern, case_sensitive);
    let mut paths = BTreeSet::new();
    let listed = listed.split(|byte| *byte == 0);
    for path in listed.filter_map(|path| part.start_of(std::str::from_utf8(path).ok()?)) {
        if paths.insert(path) && paths.len() > PATHS_LIMIT {
            return Ok(Vec::new());
        }
    }
    let paths = paths.into_iter().filter(|path| !path.contains('\n'));
    Ok(paths.map(exactly).collect())
}

/// The path below the toplevel that `pattern` names, `""` for the toplevel itself; `None` for part of
/// a path.
fn place(found: &Found, pattern: &str) -> Option<String> {
    let native = native_paths::from_git(pattern);
    let path = match native_paths::relative(&found.toplevel, &native) {
        Some(relative) => native_paths::git_relative(relative),
        None => native_paths::git_relative(&native)
            .strip_prefix('/')?
            .to_owned(),
    };
    Some(path.trim_matches('/').to_owned())
}

fn exactly(path: &str) -> String {
    format!(":(top,literal){path}")
}

/// Part of a path as typed, between whose pieces any text may stand.
struct Part {
    pieces: Vec<String>,
    /// The pieces as they compare.
    compared: Vec<String>,
    case_sensitive: bool,
}

impl Part {
    fn new(pattern: &str, case_sensitive: bool) -> Self {
        let pattern = native_paths::git_relative(pattern);
        let compared = if case_sensitive {
            pattern.clone()
        } else {
            pattern.to_lowercase()
        };
        let pieces = |pattern: &str| pattern.split('*').map(str::to_owned).collect();
        Self {
            pieces: pieces(&pattern),
            compared: pieces(&compared),
            case_sensitive,
        }
    }

    fn is_in(&self, path: &str) -> bool {
        let lowercase;
        let mut rest = if self.case_sensitive {
            path
        } else {
            lowercase = path.to_lowercase();
            &lowercase
        };
        self.compared.iter().all(|piece| {
            let after = rest.split_once(piece.as_str()).map(|(_, after)| after);
            rest = after.unwrap_or_default();
            after.is_some()
        })
    }

    /// The first folder of `path` that holds this, with everything in it, or else `path` if it does.
    fn start_of<'a>(&self, path: &'a str) -> Option<&'a str> {
        if !self.is_in(path) {
            return None;
        }
        let folder = path
            .match_indices('/')
            .find(|(end, _)| self.is_in(&path[..=*end]))
            .map(|(end, _)| &path[..end]);
        Some(folder.unwrap_or(path))
    }

    /// This for Git to match, which folds the case of ASCII letters alone.
    fn pathspec(&self) -> String {
        let magic = if self.case_sensitive {
            "top"
        } else {
            "top,icase"
        };
        let pieces = self.pieces.iter().map(|piece| plainly(piece));
        format!(":({magic})*{}*", pieces.collect::<Vec<_>>().join("*"))
    }
}

/// `text` without a meaning to Git's matching: in brackets, since a backslash separates names on
/// Windows.
fn plainly(text: &str) -> String {
    let mut plain = String::with_capacity(text.len());
    for character in text.chars() {
        match character {
            '?' | '[' => plain.extend(['[', character, ']']),
            '\\' => plain.push_str(r"[\\]"),
            _ => plain.push(character),
        }
    }
    plain
}
