//! Validates bounded absolute directory wire paths and compares admitted spellings under the
//! association rule. It does not probe the filesystem, resolve dot components, or establish that
//! two spellings identify the same directory object.

use std::fmt;

use serde::{Deserialize, Deserializer, Serialize, Serializer, de};

pub const MAXIMUM_DIRECTORY_PATH_BYTES: usize = 4096;

/// Compares admitted directory spellings under the Worktree association rule for their shape.
/// POSIX-rooted spellings compare byte for byte, because a Linux or macOS volume may be case
/// sensitive, so `/repo/Foo` and `/repo/foo` can be two directories. Windows drive spellings may
/// differ only in separators, trailing separators and ASCII case, including the drive letter. A
/// POSIX spelling never equals a Windows one. An uncertain spelling compares unequal, so a caller
/// hides an action rather than addressing another directory. This performs no filesystem identity
/// check, canonicalization, verbatim-prefix or dot-component resolution.
#[must_use]
pub fn same_directory_spelling(left: &str, right: &str) -> bool {
    if left.starts_with('/') || right.starts_with('/') {
        return left == right;
    }
    same_windows_path_spelling(left, right)
}

/// Whether the admitted spelling `path` is `folder` or lies below it, under the two rules of
/// [`same_directory_spelling`]. A dot component may climb out, so a path with one is not inside.
#[must_use]
pub fn directory_spelling_within(path: &str, folder: &str) -> bool {
    let within = |path: &str, folder: &str| {
        path.strip_prefix(folder.trim_end_matches('/'))
            .is_some_and(|rest| {
                rest.trim_end_matches('/').is_empty()
                    || (rest.starts_with('/')
                        && rest.split('/').all(|part| part != "." && part != ".."))
            })
    };
    if path.starts_with('/') || folder.starts_with('/') {
        return within(path, folder);
    }
    let spelled = |path: &str| path.replace('\\', "/").to_ascii_lowercase();
    within(&spelled(path), &spelled(folder))
}

fn same_windows_path_spelling(left: &str, right: &str) -> bool {
    left.replace('\\', "/")
        .trim_end_matches('/')
        .eq_ignore_ascii_case(right.replace('\\', "/").trim_end_matches('/'))
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WorkbenchDirectoryPathError;

impl fmt::Display for WorkbenchDirectoryPathError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(
            "directory path must be an absolute local-platform UTF-8 path of 1 through 4096 bytes without NUL",
        )
    }
}

impl std::error::Error for WorkbenchDirectoryPathError {}

#[derive(Clone, Debug, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct WorkbenchDirectoryPath(String);

impl WorkbenchDirectoryPath {
    pub fn parse(value: &str) -> Result<Self, WorkbenchDirectoryPathError> {
        if !is_absolute_path(value.as_bytes())
            || value.len() > MAXIMUM_DIRECTORY_PATH_BYTES
            || value.contains('\0')
        {
            return Err(WorkbenchDirectoryPathError);
        }
        Ok(Self(value.to_owned()))
    }

    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// The owned backing capacity of its buffer, an accounting surface for retained-ledger
    /// budgets.
    #[must_use]
    pub fn owned_capacity(&self) -> usize {
        self.0.capacity()
    }

    /// The spelling Windows itself gives a drive path: every `/` becomes `\`, so a path Git
    /// reports with `/` reads like one the system reports. POSIX-rooted paths and `\\?\` verbatim
    /// paths, where `/` is an ordinary name character, keep their spelling. Like
    /// [`same_windows_path_spelling`], this is lexical and never touches the filesystem.
    #[must_use]
    pub fn with_native_separators(&self) -> Self {
        let path = self.0.as_bytes();
        if matches!(path, [letter, b':', b'\\' | b'/', ..] if letter.is_ascii_alphabetic()) {
            Self(self.0.replace('/', "\\"))
        } else {
            self.clone()
        }
    }
}

impl Serialize for WorkbenchDirectoryPath {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(self.as_str())
    }
}

impl<'de> Deserialize<'de> for WorkbenchDirectoryPath {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = String::deserialize(deserializer)?;
        Self::parse(&value).map_err(de::Error::custom)
    }
}

/// Platform-independent wire syntax; the execution owner validates local meaning.
/// Windows admits drive-absolute paths, including verbatim drive paths. No UNC,
/// device namespace, drive-relative, or current-drive-rooted backslash spelling.
pub(crate) fn is_absolute_path(value: &[u8]) -> bool {
    if value.first() == Some(&b'/') {
        return true;
    }
    let drive = value.strip_prefix(br"\\?\").unwrap_or(value);
    matches!(drive, [letter, b':', b'\\' | b'/', ..] if letter.is_ascii_alphabetic())
}

#[cfg(test)]
mod tests;
