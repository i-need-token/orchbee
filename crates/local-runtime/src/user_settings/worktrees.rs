//! User-owned defaults for an exact main checkout. A malformed or ambiguous list grants no
//! command, and neither a settings snapshot nor debug output carries the command text.

use super::{MAXIMUM_STRUCTURED_ENTRIES, MAXIMUM_STRUCTURED_VALUE_BYTES, normalize};
use orchbee_workbench_protocol::{WorktreeReference, same_directory_spelling};
use std::{ffi::OsString, fmt, path::Path};

#[derive(Clone, Eq, PartialEq)]
pub struct WorktreeRepository {
    pub root: String,
    pub base: Option<WorktreeReference>,
    pub after_create: Option<String>,
}

impl fmt::Debug for WorktreeRepository {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("WorktreeRepository")
            .field("root", &self.root)
            .field("base", &self.base)
            .field("has_setup", &self.after_create.is_some())
            .finish()
    }
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Entry {
    root: String,
    base: Option<WorktreeReference>,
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
        let root = normalize(&entry.root, file, env, "worktrees.repositories")
            .map_err(|_| "invalid-path")?;
        if repositories
            .iter()
            .any(|repo| same_directory_spelling(&repo.root, &root))
            || entry
                .after_create
                .iter()
                .any(|line| line.trim().is_empty() || line.chars().any(char::is_control))
        {
            return Err("invalid-value");
        }
        // One launch, using the configured-command shell's own syntax. No repository data,
        // including the branch or destination, ever becomes part of this line.
        let command = entry.after_create.join(" && ");
        if entry.after_create.len() > MAXIMUM_STRUCTURED_ENTRIES || command.len() > 4096 {
            return Err("value-too-long");
        }
        repositories.push(WorktreeRepository {
            root,
            base: entry.base,
            after_create: (!command.is_empty()).then_some(command),
        });
    }
    Ok(repositories)
}
