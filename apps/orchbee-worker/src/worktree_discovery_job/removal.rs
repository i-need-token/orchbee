//! Reads what removing a linked checkout would discard once a removal-facts job has listed the
//! repository's checkouts: the files its uncommitted changes touch, and whether its branch's commits
//! are already in the branch they merge into. Merged means the target or its upstream holds the
//! work, as an ancestor or because merging the branch would change nothing, or that the branch of the
//! main checkout does, which is then the target; a fact Git cannot settle within the job's bounds
//! stays unknown or unproven, never guessed in the direction that loses work. The branch is read from
//! the repository, which still tells it when a removal that was cut off took the checkout's `.git`.

use super::{
    JobOutcome, OwnerReport, STDOUT_CAP, Stage, StageOutput, StageRun, TestHooks, owner_report,
    read_command, run_stage,
};
use crate::{
    worktree_listing::{self, Entry},
    worktree_records::{self, GitFile},
};
use orchbee_capability_node_protocol::{
    GitObjectId, GitReference, WorktreeRemovalBranch, WorktreeRemovalFacts,
    WorktreeUncommittedFiles,
};
use std::{
    collections::BTreeMap,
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
    /// The checkout.
    directory: PathBuf,
    /// The folder in which Git finds the checkout's repository.
    repository: PathBuf,
    base: Option<GitReference>,
}

impl Removal {
    pub(super) fn new(directory: &Path, repository: &Path, base: Option<GitReference>) -> Self {
        Self {
            directory: directory.to_owned(),
            repository: repository.to_owned(),
            base,
        }
    }
}

/// Ends a removal-facts job once Git has listed the repository's checkouts. A repository that has
/// none at the directory is as little help as a Git that fails.
pub(super) fn run(
    removal: &Removal,
    listing: &[u8],
    cancel: &AtomicBool,
    deadline: Instant,
    hooks: Option<&TestHooks>,
) -> OwnerReport {
    let entries = worktree_listing::parse(listing).unwrap_or_default();
    let Some(index) = worktree_listing::position(&entries, &removal.directory) else {
        return owner_report(JobOutcome::GitFailed {
            stage: Stage::Probe,
            status: Some(0),
            stderr: Vec::new(),
        });
    };
    let reader = Reader {
        removal,
        entries: &entries,
        cancel,
        hooks,
    };
    let uncommitted = match reader.uncommitted(deadline.min(Instant::now() + LISTING_BUDGET)) {
        Ok(uncommitted) => uncommitted,
        Err(report) => return *report,
    };
    let checkout = &entries[index];
    // A detached checkout has no branch, and one without a commit nothing to delete.
    let branch = match (&checkout.branch, &checkout.tip) {
        (Some(name), Some(tip)) if pattern_safe(name.as_str()) => {
            match reader.branch(name, tip.clone(), deadline) {
                Ok(branch) => Some(branch),
                Err(report) => return *report,
            }
        }
        _ => None,
    };
    owner_report(JobOutcome::RemovalFactsCompleted(WorktreeRemovalFacts {
        uncommitted,
        branch,
    }))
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
    /// The repository's checkouts.
    entries: &'a [Entry],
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
    /// Runs one Git start in `at` to its exit. A cancelled job, or a start whose end is unproven,
    /// ends the job with its report.
    fn git<'s>(
        &self,
        at: &Path,
        args: impl IntoIterator<Item = &'s str>,
        budget: Instant,
    ) -> Result<Ran, Box<OwnerReport>> {
        // Each start has its own output bound, and its diagnostics stay out of the result.
        let (mut room, mut stderr) = (STDOUT_CAP, Vec::new());
        let mut output = StageOutput {
            room: &mut room,
            stderr: &mut stderr,
        };
        let spec = read_command(at, args);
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

    /// The standard output of a start in the repository that exited 0; `None` otherwise.
    fn output<'s>(
        &self,
        args: impl IntoIterator<Item = &'s str>,
        budget: Instant,
    ) -> Result<Option<Vec<u8>>, Box<OwnerReport>> {
        Ok(match self.git(&self.removal.repository, args, budget)? {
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
        let checkout = &self.removal.directory;
        let begun = match worktree_records::git_file(checkout) {
            // Git finds no checkout there. The removal looks into what is left by other means, and
            // refuses changes that nobody was asked about.
            Ok(GitFile::Absent) => return Ok(WorktreeUncommittedFiles::Unknown),
            Ok(GitFile::Names(records)) => worktree_records::removal_began(&records),
            _ => false,
        };
        if begun {
            return self.uncommitted_in_the_rest(budget);
        }
        let listing = self.git(
            checkout,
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

    /// The uncommitted files of a checkout that an earlier removal had begun to delete, without the
    /// files it deleted.
    fn uncommitted_in_the_rest(
        &self,
        budget: Instant,
    ) -> Result<WorktreeUncommittedFiles, Box<OwnerReport>> {
        let changed = [
            "diff",
            "--name-only",
            "-z",
            "--no-renames",
            "--diff-filter=d",
            "--ignore-submodules=none",
            "HEAD",
        ];
        let untracked = ["ls-files", "--others", "--exclude-standard", "-z"];
        let mut counts = [0; 2];
        for (count, args) in counts.iter_mut().zip([&changed[..], &untracked[..]]) {
            *count = match self.git(&self.removal.directory, args.iter().copied(), budget)? {
                Ran::Exited {
                    code: Some(0),
                    stdout,
                } => stdout.iter().fold(0u32, |names, byte| {
                    names.saturating_add(u32::from(*byte == 0))
                }),
                Ran::Overran if Instant::now() < budget => {
                    return Ok(WorktreeUncommittedFiles::Many);
                }
                Ran::Exited { .. } | Ran::Overran | Ran::Failed => {
                    return Ok(WorktreeUncommittedFiles::Unknown);
                }
            };
        }
        let [changed, untracked] = counts;
        Ok(WorktreeUncommittedFiles::Counted { changed, untracked })
    }

    fn branch(
        &self,
        name: &GitReference,
        tip: GitObjectId,
        deadline: Instant,
    ) -> Result<WorktreeRemovalBranch, Box<OwnerReport>> {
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
            return Ok(kept(name, tip));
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
                return Ok(kept(name, tip));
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
            return self.untargeted(name, tip, deadline);
        };
        let mut compared = vec![target.clone()];
        let upstream = listed[&target].upstream.clone();
        if !upstream.is_empty() && pattern_safe(&upstream) {
            if !patterns.contains(&upstream) {
                let Some(more) = self.references(std::slice::from_ref(&upstream), deadline)? else {
                    return Ok(kept(name, tip));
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
        let (target_name, merged) = if self.merged(&tip, &compared, &listed, deadline)? {
            (target_name, true)
        } else if let Some(holder) = self.main_checkout_holding(name, &tip, deadline)? {
            (holder, true)
        } else {
            (target_name, false)
        };
        let unique_commits = self.unique_commits(name, &tip, deadline)?;
        let protected = target_name == local
            || remote_branch(&target_name) == Some(name.as_str())
            || default.as_deref() == Some(name.as_str());
        Ok(WorktreeRemovalBranch {
            name: name.clone(),
            tip,
            target: GitReference::new(abbreviated(&target_name)).ok(),
            merged,
            unique_commits,
            deletable: !protected && !self.checked_out_elsewhere(name),
        })
    }

    /// The full name of the branch in the main checkout, where it holds the work at `tip`. Work that
    /// starts in a repository starts there unless a base is set, from `develop` for example, and goes
    /// back there; Git too deletes a branch without a question that is merged into it.
    fn main_checkout_holding(
        &self,
        name: &GitReference,
        tip: &GitObjectId,
        deadline: Instant,
    ) -> Result<Option<String>, Box<OwnerReport>> {
        let Some(branch) = self
            .entries
            .first()
            .and_then(|main| main.branch.as_ref())
            .filter(|branch| *branch != name && pattern_safe(branch.as_str()))
        else {
            return Ok(None);
        };
        let compared = [format!("refs/heads/{}", branch.as_str())];
        let Some(listed) = self.references(&compared, deadline)? else {
            return Ok(None);
        };
        let holds =
            listed.contains_key(&compared[0]) && self.merged(tip, &compared, &listed, deadline)?;
        let [reference] = compared;
        Ok(holds.then_some(reference))
    }

    /// A branch in a repository with none of the candidate targets: unless the main checkout holds its
    /// work, nothing does but the other references.
    fn untargeted(
        &self,
        name: &GitReference,
        tip: GitObjectId,
        deadline: Instant,
    ) -> Result<WorktreeRemovalBranch, Box<OwnerReport>> {
        let holder = self.main_checkout_holding(name, &tip, deadline)?;
        let unique_commits = self.unique_commits(name, &tip, deadline)?;
        Ok(WorktreeRemovalBranch {
            name: name.clone(),
            tip,
            target: holder
                .as_deref()
                .and_then(|holder| GitReference::new(abbreviated(holder)).ok()),
            merged: holder.is_some(),
            unique_commits,
            deletable: !self.checked_out_elsewhere(name),
        })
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

    /// Whether a checkout besides this one has the branch checked out.
    fn checked_out_elsewhere(&self, name: &GitReference) -> bool {
        self.entries
            .iter()
            .filter(|entry| entry.branch.as_ref() == Some(name))
            .count()
            > 1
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
