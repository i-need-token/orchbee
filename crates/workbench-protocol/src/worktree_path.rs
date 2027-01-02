//! The Worktree path pattern: where a new checkout goes, written once as `worktrees.path` and
//! resolved for each repository and branch. Resolution is lexical and never touches the
//! filesystem; the Server resolves a create's destination and both Clients preview with the same
//! rule, which the shared conformance corpus pins for the TypeScript mirror.

use crate::{WorkbenchDirectoryPath, WorkbenchDirectoryPathError, directory::is_absolute_path};
use serde::{Deserialize, Deserializer, Serialize, de};

/// Checkouts go into a folder beside the repository, one subfolder per branch.
pub const DEFAULT_WORKTREE_PATH: &str = "../{repo}-worktrees/{branch}";
pub const MAXIMUM_WORKTREE_PATH_PATTERN_BYTES: usize = 4096;
/// The longest folder name that names a repository, in UTF-8 bytes.
pub const MAXIMUM_REPOSITORY_NAME_BYTES: usize = 255;

const REPO: &str = "{repo}";
const BRANCH: &str = "{branch}";

/// Why a pattern is refused, each with the reason diagnostics and refusals name.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorktreePathPatternError {
    /// Blank, longer than the bound, or holding a control character.
    Invalid,
    /// A brace that does not open `{repo}` or `{branch}`.
    UnknownVariable,
    /// No `{branch}`, so every worktree would land in one folder.
    MissingBranch,
}

impl WorktreePathPatternError {
    #[must_use]
    pub const fn reason(self) -> &'static str {
        match self {
            Self::Invalid => "invalid-path",
            Self::UnknownVariable => "unknown-variable",
            Self::MissingBranch => "missing-branch",
        }
    }
}

#[derive(Clone, Copy)]
enum Part<'a> {
    Text(&'a str),
    Repo,
    Branch,
}

/// The parts of `text` in order, or why it is not a pattern.
fn parts(text: &str) -> Result<Vec<Part<'_>>, WorktreePathPatternError> {
    if text.trim().is_empty()
        || text.len() > MAXIMUM_WORKTREE_PATH_PATTERN_BYTES
        || text.chars().any(char::is_control)
    {
        return Err(WorktreePathPatternError::Invalid);
    }
    let mut parts = Vec::new();
    let mut rest = text;
    while let Some(start) = rest.find(['{', '}']) {
        if start > 0 {
            parts.push(Part::Text(&rest[..start]));
        }
        let tail = &rest[start..];
        if let Some(after) = tail.strip_prefix(REPO) {
            parts.push(Part::Repo);
            rest = after;
        } else if let Some(after) = tail.strip_prefix(BRANCH) {
            parts.push(Part::Branch);
            rest = after;
        } else {
            return Err(WorktreePathPatternError::UnknownVariable);
        }
    }
    if !rest.is_empty() {
        parts.push(Part::Text(rest));
    }
    if parts.iter().any(|part| matches!(part, Part::Branch)) {
        Ok(parts)
    } else {
        Err(WorktreePathPatternError::MissingBranch)
    }
}

/// An admitted `worktrees.path`: a relative path starts in the repository's folder, `~` starts
/// in the home folder, and `{repo}` and `{branch}` stand for the repository's folder name and
/// the branch's folder name.
#[derive(Clone, Debug, Eq, Hash, PartialEq, Serialize)]
#[serde(transparent)]
pub struct WorktreePathPattern(String);

impl<'de> Deserialize<'de> for WorktreePathPattern {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        Self::parse(&String::deserialize(deserializer)?)
            .map_err(|error| de::Error::custom(error.reason()))
    }
}

impl WorktreePathPattern {
    /// # Errors
    /// Returns why `text` is not a pattern.
    pub fn parse(text: &str) -> Result<Self, WorktreePathPatternError> {
        parts(text).map(|_| Self(text.to_owned()))
    }

    #[must_use]
    pub fn default_pattern() -> Self {
        Self(DEFAULT_WORKTREE_PATH.to_owned())
    }

    /// The pattern an absolute `worktrees.directory` folder stands for: the repository's folder
    /// name and then the branch's under it, joined with the folder's own separator.
    ///
    /// # Errors
    /// Returns why the joined text is not a pattern, such as a folder holding a brace.
    pub fn under(directory: &WorkbenchDirectoryPath) -> Result<Self, WorktreePathPatternError> {
        Self::under_folder(directory.as_str())
    }

    /// The pattern the earlier `worktrees.directory` setting stands for, as a settings page shows
    /// it: the folder as written when it starts at `~` or is absolute, else under the folder of
    /// `settings_file`, where a relative folder starts; then the repository's folder name and the
    /// branch's under it. `None` when they make no pattern.
    #[must_use]
    pub fn for_directory(folder: &str, settings_file: Option<&str>) -> Option<Self> {
        if starts_at_home(folder) || folder.starts_with('/') || is_absolute_path(folder.as_bytes())
        {
            return Self::under_folder(folder).ok();
        }
        let file = settings_file?;
        let parent = &file[..file.rfind(['/', '\\'])?];
        let separator = if file.starts_with('/') || !file.contains('\\') {
            '/'
        } else {
            '\\'
        };
        Self::under_folder(&format!("{parent}{separator}{folder}")).ok()
    }

    /// The absolute folder this pattern places checkouts under when it is that folder, then the
    /// repository's folder name and the branch's, each after the same separator: the inverse of
    /// [`Self::under`], which the sealed `worktreesDirectory` can state. `None` for any other
    /// pattern, a leading `~` included.
    #[must_use]
    pub fn folder(&self) -> Option<WorkbenchDirectoryPath> {
        let (folder, separator) = ['/', '\\'].into_iter().find_map(|separator| {
            self.0
                .strip_suffix(&format!("{separator}{REPO}{separator}{BRANCH}"))
                .map(|folder| (folder, separator))
        })?;
        if folder.contains(['{', '}']) {
            return None;
        }
        // A root folder lost its separator to the join, as `/` or `C:` does.
        WorkbenchDirectoryPath::parse(folder)
            .or_else(|_| WorkbenchDirectoryPath::parse(&format!("{folder}{separator}")))
            .ok()
    }

    fn under_folder(folder: &str) -> Result<Self, WorktreePathPatternError> {
        let separator = if folder.starts_with('/') || !folder.contains('\\') {
            '/'
        } else {
            '\\'
        };
        let folder = folder.trim_end_matches(['/', '\\']);
        Self::parse(&format!("{folder}{separator}{REPO}{separator}{BRANCH}"))
    }

    /// Where a checkout of `branch` goes for the repository at `repository_root`, as a form or
    /// settings page shows it: a leading `~` stays as written, and without a branch yet
    /// `{branch}` stays in the path. `None` where [`Self::resolve`] refuses.
    #[must_use]
    pub fn example(
        &self,
        repository_root: &WorkbenchDirectoryPath,
        branch: Option<&str>,
    ) -> Option<String> {
        self.show(repository_root, repository_name(repository_root), branch)
    }

    /// As [`Self::example`], for the folder [`Self::resolve_group`] names.
    #[must_use]
    pub fn group_example(
        &self,
        first_root: &WorkbenchDirectoryPath,
        group: &str,
        branch: Option<&str>,
    ) -> Option<String> {
        self.show(first_root, group, branch)
    }

    fn show(
        &self,
        root: &WorkbenchDirectoryPath,
        repo: &str,
        branch: Option<&str>,
    ) -> Option<String> {
        if self.starts_at_home() {
            return self.substitute(repo, branch).ok();
        }
        self.locate(root, repo, branch)
            .ok()
            .map(|path| path.as_str().to_owned())
    }

    /// The pattern's text with `repo` for `{repo}` and, given one, `{branch}` filled in.
    fn substitute(
        &self,
        repo: &str,
        branch: Option<&str>,
    ) -> Result<String, WorkbenchDirectoryPathError> {
        let mut text = String::new();
        for part in parts(&self.0).map_err(|_| WorkbenchDirectoryPathError)? {
            match part {
                Part::Text(value) => text.push_str(value),
                Part::Repo => text.push_str(repo),
                Part::Branch => match branch {
                    Some(branch) => text.push_str(&worktree_folder_name(branch)),
                    None => text.push_str(BRANCH),
                },
            }
        }
        Ok(text)
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// Whether the pattern starts in the home folder: `~` alone or followed by a separator.
    #[must_use]
    pub fn starts_at_home(&self) -> bool {
        starts_at_home(&self.0)
    }

    /// Where a checkout of `branch` goes for the repository whose main checkout is
    /// `repository_root`. A path absolute in the repository's own grammar stands as written;
    /// any other starts in the repository's folder. `.` and `..` resolve lexically and the
    /// result takes the separator of the path it starts from.
    ///
    /// # Errors
    /// Returns a path error for a pattern that still starts at `~`, one absolute only in the
    /// other platform's grammar, a `..` above the root, or a result over the path bound.
    pub fn resolve(
        &self,
        repository_root: &WorkbenchDirectoryPath,
        branch: &str,
    ) -> Result<WorkbenchDirectoryPath, WorkbenchDirectoryPathError> {
        self.locate(
            repository_root,
            repository_name(repository_root),
            Some(branch),
        )
    }

    /// Where the folder goes that holds a worktree of `branch` of each of several repositories: as
    /// [`Self::resolve`] places one of the first, whose main checkout is `first_root`, with the
    /// folder name `group` for `{repo}`.
    ///
    /// # Errors
    /// As [`Self::resolve`].
    pub fn resolve_group(
        &self,
        first_root: &WorkbenchDirectoryPath,
        group: &str,
        branch: &str,
    ) -> Result<WorkbenchDirectoryPath, WorkbenchDirectoryPathError> {
        self.locate(first_root, group, Some(branch))
    }

    fn locate(
        &self,
        repository_root: &WorkbenchDirectoryPath,
        repo: &str,
        branch: Option<&str>,
    ) -> Result<WorkbenchDirectoryPath, WorkbenchDirectoryPathError> {
        let root = repository_root.as_str();
        let windows = !root.starts_with('/');
        let text = self.substitute(repo, branch)?;
        if starts_at_home(&text) {
            return Err(WorkbenchDirectoryPathError);
        }
        let joined = if absolute(&text, windows) {
            text
        } else if text.starts_with('/') || (windows && text.starts_with('\\')) || drive(&text) {
            // Rooted in the other grammar, or a Windows drive-relative or current-drive path.
            return Err(WorkbenchDirectoryPathError);
        } else {
            // The pattern's own separators carry on the root's, which a verbatim root needs.
            let separator = separator(root, windows);
            let text = if windows {
                text.replace(['/', '\\'], &separator.to_string())
            } else {
                text
            };
            let root = if windows {
                root.trim_end_matches(['/', '\\'])
            } else {
                root.trim_end_matches('/')
            };
            format!("{root}{separator}{text}")
        };
        WorkbenchDirectoryPath::parse(&normalize(&joined, windows)?)
    }
}

fn starts_at_home(text: &str) -> bool {
    text == "~" || text.starts_with("~/") || text.starts_with("~\\")
}

/// A drive-letter spelling, absolute or not.
fn drive(text: &str) -> bool {
    matches!(text.as_bytes(), [letter, b':', ..] if letter.is_ascii_alphabetic())
}

fn absolute(text: &str, windows: bool) -> bool {
    if windows {
        !text.starts_with('/') && is_absolute_path(text.as_bytes())
    } else {
        text.starts_with('/')
    }
}

/// The separator a path continues with: POSIX and verbatim paths have one, a Windows drive path
/// takes the one after its drive.
fn separator(path: &str, windows: bool) -> char {
    if !windows || path.starts_with(r"\\?\") {
        return if windows { '\\' } else { '/' };
    }
    if path.as_bytes().get(2) == Some(&b'\\') {
        '\\'
    } else {
        '/'
    }
}

/// The absolute `path` with `.` and `..` resolved and one separator throughout; an error for a
/// `..` above the root. A verbatim path takes only `\` as a separator, as Windows does.
fn normalize(path: &str, windows: bool) -> Result<String, WorkbenchDirectoryPathError> {
    let separator = separator(path, windows);
    let verbatim = windows && path.starts_with(r"\\?\");
    let (root, rest) = if !windows {
        ("/".to_owned(), &path[1..])
    } else if verbatim {
        (format!(r"{}\", &path[..6]), &path[6..])
    } else {
        (format!("{}{separator}", &path[..2]), &path[2..])
    };
    let parts_of = |character: char| match (windows, verbatim) {
        (false, _) => character == '/',
        (true, true) => character == '\\',
        (true, false) => character == '/' || character == '\\',
    };
    let mut components: Vec<&str> = Vec::new();
    for piece in rest.split(parts_of) {
        match piece {
            "" | "." => {}
            ".." => {
                components.pop().ok_or(WorkbenchDirectoryPathError)?;
            }
            name => components.push(name),
        }
    }
    Ok(format!("{root}{}", components.join(&separator.to_string())))
}

/// The folder name of a repository's main checkout, or `repository` where its root names no folder.
#[must_use]
pub fn repository_name(root: &WorkbenchDirectoryPath) -> &str {
    let root = root.as_str();
    let windows = !root.starts_with('/');
    let name = if windows {
        root.split(['/', '\\'])
            .rfind(|part| !part.is_empty() && *part != ".")
    } else {
        root.split('/')
            .rfind(|part| !part.is_empty() && *part != ".")
    };
    match name {
        Some(name) if name != ".." && !(windows && name.ends_with(':')) && name != "?" => name,
        _ => "repository",
    }
}

/// Whether `name` can name a repository's folder: bounded, and free of separators and control
/// characters.
pub(crate) fn is_repository_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= MAXIMUM_REPOSITORY_NAME_BYTES
        && !name
            .chars()
            .any(|character| character.is_control() || matches!(character, '/' | '\\'))
}

/// The folder a branch's checkout takes: letters, digits, `-`, `_` and `.` stay, any other
/// character becomes `-`, runs of `-` collapse, and `-` and `.` leave both ends. A name with
/// nothing left is `worktree`.
#[must_use]
pub fn worktree_folder_name(branch: &str) -> String {
    let mut folder = String::with_capacity(branch.len());
    for character in branch.chars() {
        if character.is_alphanumeric() || matches!(character, '_' | '.') {
            folder.push(character);
        } else if !folder.ends_with('-') {
            folder.push('-');
        }
    }
    let folder = folder.trim_matches(['-', '.']);
    if folder.is_empty() {
        "worktree".to_owned()
    } else {
        folder.to_owned()
    }
}
