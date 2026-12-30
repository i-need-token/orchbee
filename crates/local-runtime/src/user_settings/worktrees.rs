//! User-owned defaults for an exact main checkout. A malformed or ambiguous list grants no
//! command. A settings snapshot carries the command text for the settings page that edits it;
//! debug output and a diagnostic bundle never do.

use super::{MAXIMUM_STRUCTURED_ENTRIES, MAXIMUM_STRUCTURED_VALUE_BYTES, SettingsError, normalize};
use orchbee_workbench_protocol::{
    WorkbenchDirectoryPath, WorktreePathPattern, WorktreeReference, WorktreeRepositorySettings,
    same_directory_spelling,
};
use std::{ffi::OsString, path::Path};

/// One repository's defaults: what the file says of it, and what a create follows.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeRepository {
    /// The entry as the file spells it, with the folder its `root` names.
    pub settings: WorktreeRepositorySettings,
    /// The entry's `path` with a leading `~` resolved to the home folder: the pattern a create in
    /// this repository follows before the one for every repository.
    pub destination: Option<WorktreePathPattern>,
}

impl WorktreeRepository {
    /// The main checkout's folder.
    #[must_use]
    pub fn root(&self) -> &str {
        self.settings.directory.as_str()
    }

    /// Whether `root` is relative, so that it names a folder below the settings file's own. The
    /// grammars keep an absolute path as written.
    pub(super) fn root_is_relative(&self) -> bool {
        let root = self.settings.root.as_str();
        let home = root
            .strip_prefix('~')
            .is_some_and(|rest| rest.is_empty() || rest.starts_with(['/', '\\']));
        !home && root != self.root()
    }

    /// The setup as one launch in the configured-command shell's own syntax. No repository data,
    /// including the branch or destination, ever becomes part of this line.
    #[must_use]
    pub fn setup_line(&self) -> Option<String> {
        let lines = &self.settings.after_create;
        (!lines.is_empty()).then(|| lines.join(" && "))
    }
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Entry {
    root: String,
    base: Option<WorktreeReference>,
    path: Option<String>,
    #[serde(default)]
    after_create: Vec<String>,
}

/// Longest setup of one repository, its commands joined into one line.
const MAXIMUM_SETUP_BYTES: usize = 4096;

pub(super) fn parse(
    value: &toml::Value,
    file: &Path,
    env: &impl Fn(&str) -> Option<OsString>,
) -> Result<Vec<WorktreeRepository>, &'static str> {
    let entries = value.as_array().ok_or("wrong-type")?;
    if entries.len() > MAXIMUM_STRUCTURED_ENTRIES
        || serde_json::to_vec(value).map_or(usize::MAX, |bytes| bytes.len())
            > MAXIMUM_STRUCTURED_VALUE_BYTES
    {
        return Err("value-too-long");
    }
    let mut repositories: Vec<WorktreeRepository> = Vec::with_capacity(entries.len());
    for entry in entries {
        let entry: Entry = entry.clone().try_into().map_err(|_| "invalid-value")?;
        let directory = normalize(&entry.root, file, env, "worktrees.repositories")
            .ok()
            .and_then(|root| WorkbenchDirectoryPath::parse(&root).ok())
            .ok_or("invalid-path")?;
        let path = entry.path.as_deref().map(WorktreePathPattern::parse);
        let path = path.transpose().map_err(|error| error.reason())?;
        let destination = path
            .as_ref()
            .map(|path| destination(path, file, env, "worktrees.repositories"))
            .transpose()
            .map_err(|error| error.reason)?;
        if repositories
            .iter()
            .any(|repo| same_directory_spelling(repo.root(), directory.as_str()))
        {
            return Err("duplicate-root");
        }
        if entry
            .after_create
            .iter()
            .any(|line| line.trim().is_empty() || line.chars().any(char::is_control))
        {
            return Err("invalid-value");
        }
        let repository = WorktreeRepository {
            settings: WorktreeRepositorySettings {
                root: entry.root,
                directory,
                base: entry.base,
                path,
                after_create: entry.after_create,
            },
            destination,
        };
        if repository.settings.after_create.len() > MAXIMUM_STRUCTURED_ENTRIES
            || repository
                .setup_line()
                .is_some_and(|line| line.len() > MAXIMUM_SETUP_BYTES)
        {
            return Err("value-too-long");
        }
        repositories.push(repository);
    }
    Ok(repositories)
}

/// `pattern` with a leading `~` resolved to the home folder. Only the home folder resolves on
/// load: a relative pattern starts in each repository.
pub(super) fn destination(
    pattern: &WorktreePathPattern,
    file: &Path,
    env: &impl Fn(&str) -> Option<OsString>,
    key: &'static str,
) -> Result<WorktreePathPattern, SettingsError> {
    if !pattern.starts_at_home() {
        return Ok(pattern.clone());
    }
    normalize(pattern.as_str(), file, env, key)
        .ok()
        .and_then(|text| WorktreePathPattern::parse(&text).ok())
        .ok_or(SettingsError::new(key, "invalid-path"))
}
