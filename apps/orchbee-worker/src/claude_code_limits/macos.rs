use super::exists;
use std::{fs, path::Path};

/// The files of an organization's settings.
const MANAGED: [&str; 2] = [
    "/Library/Application Support/ClaudeCode/managed-settings.json",
    "/Library/Application Support/ClaudeCode/managed-settings.d",
];
/// Where the profiles of a device management lie, for the whole computer and in one folder for each
/// person.
const PROFILES: &str = "/Library/Managed Preferences";
const PROFILE: &str = "com.anthropic.claudecode.plist";

pub(super) fn is_managed() -> bool {
    let profiles = Path::new(PROFILES);
    MANAGED.iter().any(|path| exists(Path::new(path)))
        || exists(&profiles.join(PROFILE))
        || fs::read_dir(profiles).is_ok_and(|people| {
            people
                .flatten()
                .any(|person| exists(&person.path().join(PROFILE)))
        })
}

/// The value a terminal starts with unless its launch names one: the Worker's own.
pub(super) fn inherited(name: &str) -> Option<String> {
    std::env::var(name).ok()
}
