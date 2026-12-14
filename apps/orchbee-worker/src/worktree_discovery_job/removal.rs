//! Reads what removing a linked checkout would discard once a removal-facts job has read its status
//! headers: the files its uncommitted changes touch, and whether its branch's commits are already in
//! the branch they merge into. Merged means the target or its upstream holds the work, as an
//! ancestor or because merging the branch would change nothing; a fact Git cannot settle within
//! the job's bounds stays unknown or unproven, never guessed in the direction that loses work.

use super::{
    CommandSpec, JobOutcome, OwnerReport, Program, Stage, StageOutput, StageRun, TestHooks,
    owner_report, run_stage,
};
use orchbee_capability_node_protocol::{
    GitObjectId, GitReference, WorktreeRemovalBranch, WorktreeRemovalFacts,
    WorktreeUncommittedFiles,
};
use std::{
    collections::BTreeMap,
    ffi::OsString,
    path::{Path, PathBuf},
    sync::atomic::AtomicBool,
    time::{Duration, Instant},
};

/// The longest listing the uncommitted files may take, within the job's own deadline, so a slow
/// listing still leaves time to read the branch.
const LISTING_BUDGET: Duration = Duration::from_secs(2);
/// The branches compared when the repository names no base and its remote no default branch.
const CONVENTIONAL_TARGETS: [&str; 2] = ["refs/heads/main", "refs/heads/master"];
/// Their usual upstreams, listed with them so the usual comparison needs one listing.
const CONVENTIONAL_UPSTREAMS: [&str; 2] =
    ["refs/remotes/origin/main", "refs/remotes/origin/master"];
const REMOTE_DEFAULT: &str = "refs/remotes/origin/HEAD";

/// The reading part of a removal-facts job.
pub(super) struct Removal {
    directory: PathBuf,
    base: Option<GitReference>,
}

impl Removal {
    pub(super) fn new(directory: &Path, base: Option<GitReference>) -> Self {
        Self {
            directory: directory.to_owned(),
            base,
        }
    }

    fn git<'a>(&self, args: impl IntoIterator<Item = &'a str>) -> CommandSpec {
        CommandSpec {
            git_context: Some((self.directory.clone(), false)),
            // Status and merges can start filters and merge drivers, which may need the launcher's
            // search path.
            program: Program::Exact(orchbee_git_process::GIT_PROGRAM.into()),
            args: [
                "-c",
                "core.fsmonitor=false",
                "-c",
                "core.untrackedCache=false",
            ]
            .into_iter()
            .chain(args)
            .map(OsString::from)
            .collect(),
        }
    }
}

/// Ends a removal-facts job whose status headers Git has read.
pub(super) fn run(
    removal: &Removal,
    headers: &[u8],
    cancel: &AtomicBool,
    deadline: Instant,
    hooks: Option<&TestHooks>,
) -> OwnerReport {
    let reader = Reader {
        removal,
        cancel,
        hooks,
    };
    let uncommitted = match reader.uncommitted(deadline.min(Instant::now() + LISTING_BUDGET)) {
        Ok(uncommitted) => uncommitted,
        Err(report) => return *report,
    };
    let branch = match head(headers) {
        Some((name, tip)) => match reader.branch(&name, tip, deadline) {
            Ok(branch) => branch,
            Err(report) => return *report,
        },
        None => None,
    };
    owner_report(JobOutcome::RemovalFactsCompleted(WorktreeRemovalFacts {
        uncommitted,
        branch,
    }))
}

/// The branch named by `git status --porcelain=v2 --branch` headers and the commit it names; `None`
/// for a detached checkout, a branch without a commit, or headers that form does not write.
fn head(headers: &[u8]) -> Option<(GitReference, GitObjectId)> {
    let text = std::str::from_utf8(headers).ok()?;
    let (mut oid, mut head) = (None, None);
    for line in text.lines() {
        if let Some(value) = line.strip_prefix("# branch.oid ") {
            oid = Some(value);
        } else if let Some(value) = line.strip_prefix("# branch.head ") {
            head = Some(value);
        }
    }
    let head = head.filter(|head| *head != "(detached)" && pattern_safe(head))?;
    Some((GitReference::new(head).ok()?, GitObjectId::new(oid?).ok()?))
}

/// Whether a name is matched only literally by Git's reference patterns. Git refuses these
/// characters in branch names; a name that has one is never matched.
fn pattern_safe(name: &str) -> bool {
    !name.is_empty() && !name.contains(['*', '?', '[', '\\'])
}

/// How one Git start of the job ended, for a fact that may stay unknown.
enum Ran {
    Exited {
        code: Option<i32>,
        stdout: Vec<u8>,
    },
    /// The start ran out of time or bytes.
    Overran,
    /// Git could not start.
    Failed,
}

struct Reader<'a> {
    removal: &'a Removal,
    cancel: &'a AtomicBool,
    hooks: Option<&'a TestHooks>,
}

/// One reference as `for-each-ref` lists it.
struct Listed {
    tree: String,
    upstream: String,
    symref: String,
}

impl Reader<'_> {
    /// Runs one Git start to its exit. A cancelled job, or a start whose end is unproven, ends the
    /// job with its report.
    fn git<'s>(
        &self,
        args: impl IntoIterator<Item = &'s str>,
        budget: Instant,
    ) -> Result<Ran, Box<OwnerReport>> {
        // Each start has its own output bound, and its diagnostics stay out of the result.
        let (mut stdout_total, mut stderr) = (0, Vec::new());
        let mut output = StageOutput {
            stdout_total: &mut stdout_total,
            stderr: &mut stderr,
        };
        let spec = self.removal.git(args);
        match run_stage(
            &spec,
            Stage::List,
            self.cancel,
            budget,
            &mut output,
            self.hooks,
        ) {
            StageRun::Exited {
                status_code,
                stdout,
            } => Ok(Ran::Exited {
                code: status_code,
                stdout,
            }),
            StageRun::Ended(report) if !report.child_reaped => Err(Box::new(report)),
            StageRun::Ended(report) => match report.outcome {
                JobOutcome::Cancelled => Err(Box::new(report)),
                JobOutcome::Timeout | JobOutcome::TooLarge { .. } => Ok(Ran::Overran),
                _ => Ok(Ran::Failed),
            },
        }
    }

    /// The standard output of a start that exited 0; `None` otherwise.
    fn output<'s>(
        &self,
        args: impl IntoIterator<Item = &'s str>,
        budget: Instant,
    ) -> Result<Option<Vec<u8>>, Box<OwnerReport>> {
        Ok(match self.git(args, budget)? {
            Ran::Exited {
                code: Some(0),
                stdout,
            } => Some(stdout),
            Ran::Exited { .. } | Ran::Overran | Ran::Failed => None,
        })
    }

    /// The files `git worktree remove` would refuse to discard without `--force`, listed with the
    /// same submodule rule.
    fn uncommitted(&self, budget: Instant) -> Result<WorktreeUncommittedFiles, Box<OwnerReport>> {
        let listing = self.git(
            [
                "status",
                "--porcelain=v2",
                "-z",
                "--untracked-files=all",
                "--ignore-submodules=none",
            ],
            budget,
        )?;
        Ok(match listing {
            Ran::Exited {
                code: Some(0),
                stdout,
            } => counted(&stdout)
                .map_or(WorktreeUncommittedFiles::Unknown, |(changed, untracked)| {
                    WorktreeUncommittedFiles::Counted { changed, untracked }
                }),
            // Only output past the bound overruns before the deadline: the files are many.
            Ran::Overran if Instant::now() < budget => WorktreeUncommittedFiles::Many,
            Ran::Exited { .. } | Ran::Overran | Ran::Failed => WorktreeUncommittedFiles::Unknown,
        })
    }

    fn branch(
        &self,
        name: &GitReference,
        tip: GitObjectId,
        deadline: Instant,
    ) -> Result<Option<WorktreeRemovalBranch>, Box<OwnerReport>> {
        let local = format!("refs/heads/{}", name.as_str());
        let base = self.removal.base.as_ref().map(GitReference::as_str);
        let mut patterns: Vec<String> = [REMOTE_DEFAULT]
            .into_iter()
            .chain(CONVENTIONAL_TARGETS)
            .chain(CONVENTIONAL_UPSTREAMS)
            .map(str::to_owned)
            .chain(base.into_iter().flat_map(base_candidates))
            .collect();
        let Some(mut listed) = self.references(&patterns, deadline)? else {
            return Ok(Some(kept(name, tip)));
        };
        // The remote's default branch, as its local branch when there is one.
        let default = listed
            .get(REMOTE_DEFAULT)
            .and_then(|head| head.symref.strip_prefix("refs/remotes/origin/"))
            .filter(|default| pattern_safe(default))
            .map(str::to_owned);
        let default_local = default
            .as_ref()
            .map(|default| format!("refs/heads/{default}"));
        if let Some(reference) = &default_local
            && !patterns.contains(reference)
        {
            let Some(more) = self.references(std::slice::from_ref(reference), deadline)? else {
                return Ok(Some(kept(name, tip)));
            };
            listed.extend(more);
            patterns.push(reference.clone());
        }
        let target = base
            .into_iter()
            .flat_map(base_candidates)
            .chain(default_local)
            .chain(default.is_some().then(|| REMOTE_DEFAULT.to_owned()))
            .chain(CONVENTIONAL_TARGETS.map(str::to_owned))
            .find(|reference| listed.contains_key(reference));
        let Some(target) = target else {
            return self.untargeted(name, tip, &local, deadline);
        };
        let mut compared = vec![target.clone()];
        let upstream = listed[&target].upstream.clone();
        if !upstream.is_empty() && pattern_safe(&upstream) {
            if !patterns.contains(&upstream) {
                let Some(more) = self.references(std::slice::from_ref(&upstream), deadline)? else {
                    return Ok(Some(kept(name, tip)));
                };
                listed.extend(more);
            }
            if listed.contains_key(&upstream) {
                compared.push(upstream);
            }
        }
        // The remote default stands for the branch it names.
        let target_name = if target == REMOTE_DEFAULT {
            listed[REMOTE_DEFAULT].symref.clone()
        } else {
            target
        };
        let merged = self.merged(&tip, &compared, &listed, deadline)?;
        let unique_commits = self.unique_commits(name, &tip, deadline)?;
        let checked_out_elsewhere = self.checked_out_elsewhere(&local, deadline)?;
        let protected = target_name == local
            || remote_branch(&target_name) == Some(name.as_str())
            || default.as_deref() == Some(name.as_str());
        Ok(Some(WorktreeRemovalBranch {
            name: name.clone(),
            tip,
            target: GitReference::new(abbreviated(&target_name)).ok(),
            merged,
            unique_commits,
            deletable: !protected && checked_out_elsewhere == Some(false),
        }))
    }

    /// A branch in a repository with none of the candidate targets: nothing holds its work but the
    /// other references.
    fn untargeted(
        &self,
        name: &GitReference,
        tip: GitObjectId,
        local: &str,
        deadline: Instant,
    ) -> Result<Option<WorktreeRemovalBranch>, Box<OwnerReport>> {
        let unique_commits = self.unique_commits(name, &tip, deadline)?;
        let checked_out_elsewhere = self.checked_out_elsewhere(local, deadline)?;
        Ok(Some(WorktreeRemovalBranch {
            name: name.clone(),
            tip,
            target: None,
            merged: false,
            unique_commits,
            deletable: checked_out_elsewhere == Some(false),
        }))
    }

    /// The references among `patterns` that exist, by their full names; `None` when Git could not
    /// list them.
    fn references(
        &self,
        patterns: &[String],
        deadline: Instant,
    ) -> Result<Option<BTreeMap<String, Listed>>, Box<OwnerReport>> {
        let format = "--format=%(refname)%00%(tree)%00%(upstream)%00%(symref)";
        let args = ["for-each-ref", format, "--"]
            .into_iter()
            .chain(patterns.iter().map(String::as_str));
        let Some(stdout) = self.output(args, deadline)? else {
            return Ok(None);
        };
        Ok(listed(&stdout, patterns))
    }

    /// Whether one of `compared` holds the work at `tip`: as an ancestor, or because merging `tip`
    /// into it would leave its tree unchanged, as after a squash or rebase merge. A merge Git cannot
    /// write, such as on a Git older than 2.38, proves nothing.
    fn merged(
        &self,
        tip: &GitObjectId,
        compared: &[String],
        listed: &BTreeMap<String, Listed>,
        deadline: Instant,
    ) -> Result<bool, Box<OwnerReport>> {
        let ancestry = ["rev-list", "--count", tip.as_str(), "--not"]
            .into_iter()
            .chain(compared.iter().map(String::as_str));
        if self.output(ancestry, deadline)?.as_deref() == Some(b"0\n") {
            return Ok(true);
        }
        for reference in compared {
            let merge = [
                "merge-tree",
                "--write-tree",
                "--no-messages",
                reference.as_str(),
                tip.as_str(),
            ];
            if let Some(stdout) = self.output(merge, deadline)?
                && stdout.strip_suffix(b"\n") == Some(listed[reference].tree.as_bytes())
            {
                return Ok(true);
            }
        }
        Ok(false)
    }

    /// The commits at `tip` that no other branch, remote-tracking branch or tag reaches.
    fn unique_commits(
        &self,
        name: &GitReference,
        tip: &GitObjectId,
        deadline: Instant,
    ) -> Result<Option<u32>, Box<OwnerReport>> {
        // `--exclude` patterns for `--branches` leave out the `refs/heads/` prefix.
        let exclude = format!("--exclude={}", name.as_str());
        let args = [
            "rev-list",
            "--count",
            tip.as_str(),
            "--not",
            exclude.as_str(),
            "--branches",
            "--remotes",
            "--tags",
        ];
        Ok(self.output(args, deadline)?.and_then(|stdout| {
            let text = std::str::from_utf8(&stdout).ok()?.strip_suffix('\n')?;
            text.parse::<u32>()
                .ok()
                .filter(|count| count.to_string() == text)
        }))
    }

    /// Whether a checkout besides this one has `local` checked out; `None` when Git could not say.
    fn checked_out_elsewhere(
        &self,
        local: &str,
        deadline: Instant,
    ) -> Result<Option<bool>, Box<OwnerReport>> {
        let listing = self.output(["worktree", "list", "--porcelain", "-z"], deadline)?;
        Ok(listing.map(|listing| {
            let line = format!("branch {local}");
            listing
                .split(|byte| *byte == 0)
                .filter(|field| *field == line.as_bytes())
                .count()
                > 1
        }))
    }
}

/// A branch whose target Git could not settle, which is not offered for deletion.
fn kept(name: &GitReference, tip: GitObjectId) -> WorktreeRemovalBranch {
    WorktreeRemovalBranch {
        name: name.clone(),
        tip,
        target: None,
        merged: false,
        unique_commits: None,
        deletable: false,
    }
}

/// The references a configured base may name: a full name as itself, otherwise a local branch
/// before a remote-tracking one.
fn base_candidates(base: &str) -> Vec<String> {
    if !pattern_safe(base) {
        Vec::new()
    } else if base.starts_with("refs/heads/") || base.starts_with("refs/remotes/") {
        vec![base.to_owned()]
    } else {
        vec![format!("refs/heads/{base}"), format!("refs/remotes/{base}")]
    }
}

/// The branch a remote-tracking reference names, after its remote's name.
fn remote_branch(reference: &str) -> Option<&str> {
    reference
        .strip_prefix("refs/remotes/")
        .and_then(|rest| rest.split_once('/'))
        .map(|(_, branch)| branch)
}

/// A reference as Git abbreviates a branch: `main`, `origin/main`.
fn abbreviated(reference: &str) -> &str {
    reference
        .strip_prefix("refs/heads/")
        .or_else(|| reference.strip_prefix("refs/remotes/"))
        .unwrap_or(reference)
}

/// `for-each-ref` records whose full names are exactly among `patterns`, which Git also matches
/// as prefixes up to a slash; `None` for output that format does not write.
fn listed(stdout: &[u8], patterns: &[String]) -> Option<BTreeMap<String, Listed>> {
    let text = std::str::from_utf8(stdout).ok()?;
    let mut references = BTreeMap::new();
    for line in text.lines() {
        let fields: Vec<&str> = line.split('\0').collect();
        let [name, tree, upstream, symref] = fields.as_slice() else {
            return None;
        };
        if patterns.iter().any(|pattern| pattern == name) {
            references.insert(
                (*name).to_owned(),
                Listed {
                    tree: (*tree).to_owned(),
                    upstream: (*upstream).to_owned(),
                    symref: (*symref).to_owned(),
                },
            );
        }
    }
    Some(references)
}

/// The changed tracked files and the untracked files in `git status --porcelain=v2 -z` records
/// without headers; `None` for any record that form does not write.
fn counted(stdout: &[u8]) -> Option<(u32, u32)> {
    let (mut changed, mut untracked) = (0u32, 0u32);
    let Some(records) = stdout.strip_suffix(b"\0") else {
        return stdout.is_empty().then_some((0, 0));
    };
    let mut records = records.split(|byte| *byte == 0);
    while let Some(record) = records.next() {
        // A path, the last field, may itself hold spaces.
        let fields = match record.first() {
            Some(b'1') => 9,
            Some(b'2') => 10,
            Some(b'u') => 11,
            Some(b'?') => 2,
            _ => return None,
        };
        let parts: Vec<_> = record.splitn(fields, |byte| *byte == b' ').collect();
        if parts.len() != fields || parts[0].len() != 1 || parts.last()?.is_empty() {
            return None;
        }
        if fields == 2 {
            untracked = untracked.checked_add(1)?;
        } else {
            changed = changed.checked_add(1)?;
        }
        // A rename or copy record is followed by the path it came from.
        if fields == 10 && records.next()?.is_empty() {
            return None;
        }
    }
    Some((changed, untracked))
}

#[cfg(test)]
mod tests;
