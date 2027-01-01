//! User-owned defaults for an exact main checkout. A malformed or ambiguous list grants no
//! command. A settings snapshot carries the commands for the page that edits them; debug output and
//! a diagnostic bundle never do.

use super::{MAXIMUM_STRUCTURED_ENTRIES, MAXIMUM_STRUCTURED_VALUE_BYTES, normalize};
use orchbee_workbench_protocol::{
    WorkbenchDirectoryPath, WorktreePathPattern, WorktreeReference, WorktreeRepositorySettings,
};
use std::{ffi::OsString, path::Path};

/// What the file says of one repository, and where a create without a path goes there.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorktreeRepository {
    pub settings: WorktreeRepositorySettings,
    /// The entry's `path` with a leading `~` resolved.
    pub destination: Option<WorktreePathPattern>,
}

impl WorktreeRepository {
    /// The setup as one launch, in the configured-command shell's own syntax. No repository data,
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
        let path = entry
            .path
            .as_deref()
            .map(WorktreePathPattern::parse)
            .transpose()
            .map_err(|error| error.reason())?;
        let destination = path
            .as_ref()
            .map(|path| destination(path, file, env).ok_or("invalid-path"))
            .transpose()?;
        if repositories
            .iter()
            .any(|repository| repository.settings.names(directory.as_str()))
            || entry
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
                .is_some_and(|line| line.len() > 4096)
        {
            return Err("value-too-long");
        }
        repositories.push(repository);
    }
    Ok(repositories)
}

/// The pattern a create follows: a leading `~` is resolved here, and a relative one stays, because
/// it starts in each repository.
pub(super) fn destination(
    pattern: &WorktreePathPattern,
    file: &Path,
    env: &impl Fn(&str) -> Option<OsString>,
) -> Option<WorktreePathPattern> {
    if !pattern.starts_at_home() {
        return Some(pattern.clone());
    }
    let resolved = normalize(pattern.as_str(), file, env, "worktrees.path").ok()?;
    WorktreePathPattern::parse(&resolved).ok()
}
