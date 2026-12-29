use super::exists;
use std::path::Path;
use winsafe::{self as w, co};

/// The files of an organization's settings, and the key of its policies below the computer's and
/// the person's part of the registry.
const MANAGED: [&str; 2] = [
    r"C:\Program Files\ClaudeCode\managed-settings.json",
    r"C:\Program Files\ClaudeCode\managed-settings.d",
];
const POLICIES: &str = r"SOFTWARE\Policies\ClaudeCode";

pub(super) fn is_managed() -> bool {
    MANAGED.iter().any(|path| exists(Path::new(path)))
        || has_policies(&w::HKEY::LOCAL_MACHINE)
        || has_policies(&w::HKEY::CURRENT_USER)
}

/// A key that cannot be opened counts as there.
fn has_policies(root: &w::HKEY) -> bool {
    root.RegOpenKeyEx(Some(POLICIES), co::REG_OPTION::default(), co::KEY::READ)
        .map_or_else(
            |error| error != co::ERROR::FILE_NOT_FOUND && error != co::ERROR::PATH_NOT_FOUND,
            |_| true,
        )
}

/// The value a terminal starts with unless its launch names one: the Terminal Host takes it from the
/// registry.
pub(super) fn inherited(name: &str) -> Option<String> {
    orchbee_local_runtime::shell_variable(name)
}
