//! What `git worktree list --porcelain -z` says about the checkouts of a repository, as far as the
//! Worker's own Git owners need it. Git tells it from the repository's records, so it also knows a
//! worktree that has lost its `.git` or its folder.
use crate::git_repository::canonical_path;
use orchbee_capability_node_protocol::{AbsoluteCwd, GitObjectId, GitReference};
use orchbee_git_process::checkout_spelling;
use std::path::Path;

/// The reason Git itself gives for its lock on a worktree it is still creating.
const UNFINISHED: &str = "initializing";

/// One checkout; Git lists the repository's main one first.
pub(crate) struct Entry {
    pub(crate) path: AbsoluteCwd,
    pub(crate) branch: Option<GitReference>,
    /// The commit that is checked out; none while the branch has no commit.
    pub(crate) tip: Option<GitObjectId>,
    pub(crate) bare: bool,
    /// Why the worktree is locked; empty where whoever locked it gave no reason.
    pub(crate) lock: Option<String>,
}

impl Entry {
    /// Whether Git was ended before it finished creating the worktree, or creates it now.
    pub(crate) fn unfinished(&self) -> bool {
        self.lock.as_deref() == Some(UNFINISHED)
    }
}

/// Where among `entries` the checkout at `path` is, however either is spelled.
pub(crate) fn position(entries: &[Entry], path: &Path) -> Option<usize> {
    let path = resolved(path);
    entries
        .iter()
        .position(|entry| resolved(Path::new(entry.path.as_str())) == path)
}

/// `path` as the file system spells it, also where its last folders are gone, for comparison.
fn resolved(path: &Path) -> String {
    for existing in path.ancestors() {
        if let Ok(canonical) = canonical_path(existing)
            && let Ok(rest) = path.strip_prefix(existing)
            && let Some(joined) = Path::new(canonical.as_str()).join(rest).to_str()
        {
            return checkout_spelling(joined);
        }
    }
    checkout_spelling(&path.to_string_lossy())
}

/// Reads the listing. A record that Git does not write this way makes all of it unusable, so that
/// nobody acts on a checkout it does not prove.
pub(crate) fn parse(bytes: &[u8]) -> Result<Vec<Entry>, ()> {
    if !bytes.ends_with(&[0, 0]) {
        return Err(());
    }
    let mut entries = Vec::new();
    let mut fields = Vec::new();
    for field in bytes.split(|byte| *byte == 0) {
        if field.is_empty() {
            if !fields.is_empty() {
                entries.push(record(&fields)?);
                fields.clear();
            }
        } else {
            fields.push(field);
        }
    }
    if entries.is_empty() {
        return Err(());
    }
    Ok(entries)
}

fn record(fields: &[&[u8]]) -> Result<Entry, ()> {
    let path = fields
        .first()
        .and_then(|field| field.strip_prefix(b"worktree "))
        .ok_or(())?;
    let path = AbsoluteCwd::new(std::str::from_utf8(path).map_err(|_| ())?).map_err(|_| ())?;
    let mut branch = None;
    let mut bare = false;
    let mut detached = false;
    let mut head = None;
    let mut lock = None;
    let mut seen = std::collections::BTreeSet::new();
    for field in &fields[1..] {
        let (key, value) = field.split_at(
            field
                .iter()
                .position(|byte| *byte == b' ')
                .unwrap_or(field.len()),
        );
        if !seen.insert(key) {
            return Err(());
        }
        match key {
            b"worktree" => return Err(()),
            b"HEAD" => {
                let value = value.strip_prefix(b" ").ok_or(())?;
                let value = std::str::from_utf8(value).map_err(|_| ())?;
                head = Some(GitObjectId::new(value).map_err(|_| ())?);
            }
            b"branch" => {
                let value = value.strip_prefix(b" refs/heads/").ok_or(())?;
                branch = Some(
                    GitReference::new(std::str::from_utf8(value).map_err(|_| ())?)
                        .map_err(|_| ())?,
                );
            }
            b"bare" if value.is_empty() => bare = true,
            b"detached" if value.is_empty() => detached = true,
            b"bare" | b"detached" => return Err(()),
            b"locked" => {
                lock = Some(String::from_utf8_lossy(value.trim_ascii_start()).into_owned());
            }
            _ => {}
        }
    }
    if (bare && (head.is_some() || branch.is_some() || detached))
        || (!bare && (head.is_none() || branch.is_some() == detached))
    {
        return Err(());
    }
    Ok(Entry {
        path,
        branch,
        tip: head.filter(|commit| commit.as_str().bytes().any(|digit| digit != b'0')),
        bare,
        lock,
    })
}

#[cfg(test)]
mod tests;
