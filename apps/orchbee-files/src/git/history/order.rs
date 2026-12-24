//! The order in which a graph lists commits, which is that of Git's `--topo-order`: each above its
//! parents, and one line of history after another. Git itself reads all of history before it lists
//! the first commit in that order, unless the repository has a commit-graph file, and a clone has
//! none: 14 seconds for the 1.5 million commits of the Linux kernel. So Git lists commits as it
//! meets them, newest first, which it does at once, and they are put in order here, a block at a
//! time. A history that fits one block stands as Git would list it. A commit whose clock was wrong
//! may stand below its parent where one block ends and the next begins.

use super::LogQuery;
use crate::git::{
    command::{self, Access},
    discovery::Found,
    errors::{Classifier, GitError},
    output::GitOutput,
    runner::{self, Limits},
};
use orchbee_files_protocol::ErrorCode;
use std::{collections::HashMap, process::Command, sync::Mutex};

/// How many commits are put in order together. Git lists as many of the kernel's in a quarter of a
/// second, and the first page is then the one Git itself would give.
pub(in crate::git) const BLOCK: usize = 20_000;

/// The commits one page of a graph lists.
pub(in crate::git) struct Page {
    pub(in crate::git) names: Vec<String>,
    /// Whether commits may follow these.
    pub(in crate::git) more: bool,
}

/// The page of `query`, whose walk is put in order in blocks of `block` commits.
pub(in crate::git) fn page(
    found: &Found,
    query: &LogQuery,
    block: usize,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Page, GitError> {
    // One commit asked for by its name needs no walk.
    if let [name] = &query.revisions[..]
        && (query.all, query.skip, query.limit) == (false, 0, 1)
        && command::is_object_name(name)
    {
        return Ok(Page {
            names: vec![name.clone()],
            more: true,
        });
    }
    let size = block as u64;
    let mut start = query.skip / size * size;
    let mut names = Vec::new();
    loop {
        let mut command = found.command(Access::Read, None);
        command.args(["rev-list", "--parents"]);
        command.args([format!("--skip={start}"), format!("--max-count={block}")]);
        let input = start_from(&mut command, query);
        command.arg("--");
        let ran = runner::run(command, input, limits, output)?.checked(Classifier::General)?;
        let listed = String::from_utf8_lossy(&ran.stdout);
        let ordered = order(&listed);
        if !ordered.iter().all(|name| command::is_object_name(name)) {
            return Err(GitError::new(ErrorCode::Failed));
        }
        let full = ordered.len() >= block;
        let before = usize::try_from(query.skip.saturating_sub(start)).unwrap_or(usize::MAX);
        let wanted = query.limit + 1 - names.len();
        let ordered = ordered.into_iter().skip(before).take(wanted);
        names.extend(ordered.map(str::to_owned));
        start += size;
        if names.len() > query.limit || !full {
            break;
        }
    }
    let more = names.len() > query.limit;
    names.truncate(query.limit);
    Ok(Page { names, more })
}

/// Has `command` walk from where `query` says; what it reads from its standard input.
pub(super) fn start_from(command: &mut Command, query: &LogQuery) -> Vec<u8> {
    let mut input = Vec::new();
    if query.all {
        command.args(["--branches", "--remotes", "--tags"]);
    }
    if !query.revisions.is_empty() {
        command.arg("--stdin");
        for revision in &query.revisions {
            input.extend_from_slice(revision.as_bytes());
            input.push(b'\n');
        }
    }
    input
}

/// Puts commits in order. Each line of `listed` names a commit, then its parents.
fn order(listed: &str) -> Vec<&str> {
    let commits = listed
        .lines()
        .map(|line| line.split(' ').collect::<Vec<_>>())
        .collect::<Vec<_>>();
    let places = commits
        .iter()
        .enumerate()
        .map(|(place, names)| (names[0], place))
        .collect::<HashMap<_, _>>();
    let parents = |place: usize| {
        commits[place][1..]
            .iter()
            .filter_map(|parent| places.get(parent).copied())
    };
    // How many of each commit's children are still to be listed.
    let mut children = vec![0_usize; commits.len()];
    for parent in (0..commits.len()).flat_map(parents) {
        children[parent] += 1;
    }
    // The commits that may come next, the last one first: a line is followed down to where it left
    // another before that one goes on, and a merge's last parent comes before its first.
    let mut next = (0..commits.len())
        .rev()
        .filter(|place| children[*place] == 0)
        .collect::<Vec<_>>();
    let mut ordered = Vec::with_capacity(commits.len());
    while let Some(place) = next.pop() {
        ordered.push(commits[place][0]);
        for parent in parents(place) {
            children[parent] -= 1;
            if children[parent] == 0 {
                next.push(parent);
            }
        }
    }
    ordered
}
