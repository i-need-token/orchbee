use super::exists;
use std::path::Path;

/// The files of an organization's settings.
const MANAGED: [&str; 2] = [
    "/etc/claude-code/managed-settings.json",
    "/etc/claude-code/managed-settings.d",
];

pub(super) fn is_managed() -> bool {
    MANAGED.iter().any(|path| exists(Path::new(path)))
}

/// The value a terminal starts with unless its launch names one: the Worker's own.
pub(super) fn inherited(name: &str) -> Option<String> {
    std::env::var(name).ok()
}
