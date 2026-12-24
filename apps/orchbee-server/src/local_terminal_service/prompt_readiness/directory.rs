//! Whether a shell's directory is the one a line expects, by the rules of the machine the shell
//! runs on. Only Agent session resume gives an expected directory.
use crate::local_terminal_service::TerminalPathRules;

/// Whether `left` and `right` name one directory by `rules`: this computer's own rule, or another
/// machine's spelling rule, since that machine's folders cannot be looked up here.
pub(super) fn same_directory_on(rules: TerminalPathRules, left: &str, right: &str) -> bool {
    match rules {
        TerminalPathRules::ThisComputer => same_directory(left, right),
        TerminalPathRules::Windows => same_windows_directory(left, right),
        TerminalPathRules::Posix => same_posix_spelling(left, right),
    }
}

/// Windows paths compare ASCII case-insensitively. One trailing separator is trimmed, except the
/// one that makes a drive root, since `C:` alone names the drive's current directory.
fn same_windows_directory(left: &str, right: &str) -> bool {
    fn trimmed(path: &str) -> &str {
        match path.strip_suffix(['\\', '/']) {
            Some(rest) if !(rest.len() == 2 && rest.as_bytes()[1] == b':') => rest,
            _ => path,
        }
    }
    trimmed(left).eq_ignore_ascii_case(trimmed(right))
}

/// POSIX paths are equal byte for byte after one trailing `/` is trimmed, except the root's.
fn same_posix_spelling(left: &str, right: &str) -> bool {
    fn trimmed(path: &str) -> &str {
        match path.strip_suffix('/') {
            Some(rest) if !rest.is_empty() => rest,
            _ => path,
        }
    }
    trimmed(left) == trimmed(right)
}

/// This computer's rule on Windows: [`same_windows_directory`].
#[cfg(windows)]
pub(super) fn same_directory(left: &str, right: &str) -> bool {
    same_windows_directory(left, right)
}

/// This computer's rule on POSIX: equal by [`same_posix_spelling`], or naming the same existing
/// directory: the same device and inode, as zsh, bash and fish decide whether `$PWD` still names the
/// current directory. A link, the `/private` spelling macOS gives `/tmp` and `/var`, and another
/// case on a case-insensitive volume therefore match, while a sibling that differs only by case on
/// a case-sensitive volume does not. A relative path never matches another spelling.
#[cfg(unix)]
pub(super) fn same_directory(left: &str, right: &str) -> bool {
    use std::os::unix::fs::MetadataExt;
    fn identity(path: &str) -> Option<(u64, u64)> {
        if !path.starts_with('/') {
            return None;
        }
        let metadata = std::fs::metadata(path).ok()?;
        metadata
            .is_dir()
            .then_some((metadata.dev(), metadata.ino()))
    }
    same_posix_spelling(left, right)
        || identity(left).is_some_and(|left| identity(right) == Some(left))
}
