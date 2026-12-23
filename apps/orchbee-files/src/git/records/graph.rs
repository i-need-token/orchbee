//! The records of the `files-graph` reads. An answer that is one commit or one tag always fits its
//! record: a message whose escapes would make it larger is cut further, and says so.

use super::{
    super::{
        commits::{Details, Summaries, Summary, Tag},
        errors::GitError,
        history::{self, Paged, Statistics},
        reflog::Entry,
        worktrees::Worktree,
    },
    ENTRY_BUDGET, admit, answered, commit_names, count, milliseconds, paged, safe, size,
};
use orchbee_files_protocol::{
    CommitName, FilePath, FilesReply, GitCommitDetailsResult, GitCommitSummary, GitCommitsResult,
    GitFindCommitsResult, GitName, GitPreviewMergeResult, GitReflogEntry, GitReflogResult,
    GitStatistics, GitTagDetailsResult, GitWorktree, GitWorktreesResult, Integer, InvalidValue,
    List, MergePreview, StatusCounts, Text,
};
use serde::Serialize;

/// The most names one page of a search lists, entries a log's answer has, bytes of what moved a
/// reference, working trees an answer lists and conflicting paths a preview names, as the protocol
/// bounds them.
const FOUND_PAGE: usize = 2000;
const LOG_ENTRIES: usize = 500;
const LOG_MESSAGE: usize = 1024;
const WORKTREES: usize = 100;
const CONFLICTS: usize = 100;

/// `git.commits`. The answer ends before the first commit that does not fit, which the Client asks
/// for again.
pub(in crate::git) fn commits(read: Result<Summaries, GitError>) -> FilesReply {
    answered(read, |Summaries { commits, settled }| {
        let (mut budget, mut taken) = (ENTRY_BUDGET, settled);
        let mut records = Vec::new();
        for (index, commit) in commits {
            let record = summary(commit).ok_or(InvalidValue)?;
            if !admit(&mut budget, &record) {
                taken = index;
                break;
            }
            records.push(record);
        }
        Ok(FilesReply::GitCommits(GitCommitsResult {
            commits: List::new(records)?,
            taken: Integer::new(count(taken))?,
        }))
    })
}

fn summary(commit: Summary) -> Option<GitCommitSummary> {
    Some(GitCommitSummary {
        commit: CommitName::new(commit.commit).ok()?,
        author_name: Text::new(commit.author_name).ok()?,
        author_email: Text::new(commit.author_email).ok()?,
        author_time: milliseconds(commit.author_time),
        commit_time: milliseconds(commit.commit_time),
        subject: Text::new(commit.subject).ok()?,
        body: commit.body,
        statistics: commit.statistics.map(statistics),
    })
}

fn statistics(statistics: Statistics) -> GitStatistics {
    GitStatistics {
        files: safe(statistics.files),
        insertions: safe(statistics.insertions),
        deletions: safe(statistics.deletions),
    }
}

/// `git.commit-details`.
pub(in crate::git) fn commit_details(read: Result<Details, GitError>) -> FilesReply {
    answered(read, |details| {
        let record = GitCommitDetailsResult {
            commit: CommitName::new(details.commit)?,
            parents: commit_names(details.parents).ok_or(InvalidValue)?,
            author_name: Text::new(details.author_name)?,
            author_email: Text::new(details.author_email)?,
            author_time: milliseconds(details.author_time),
            committer_name: Text::new(details.committer_name)?,
            committer_email: Text::new(details.committer_email)?,
            commit_time: milliseconds(details.commit_time),
            message: Text::default(),
            message_truncated: details.message_cut,
            notes: details.notes.map(Text::new).transpose()?,
            statistics: details.statistics.map(statistics),
        };
        fitted(&details.message, |message, cut| {
            Ok(GitCommitDetailsResult {
                message: Text::new(message)?,
                message_truncated: details.message_cut || cut,
                ..record.clone()
            })
        })
        .map(FilesReply::GitCommitDetails)
    })
}

/// `git.tag-details`.
pub(in crate::git) fn tag_details(read: Result<Tag, GitError>) -> FilesReply {
    answered(read, |tag| {
        let record = GitTagDetailsResult {
            object: CommitName::new(tag.object)?,
            commit: CommitName::new(tag.commit)?,
            tagger_name: None,
            tagger_email: None,
            time: None,
            message: None,
            message_truncated: false,
        };
        let Some(annotation) = tag.annotation else {
            return Ok(FilesReply::GitTagDetails(record));
        };
        fitted(&annotation.message, |message, cut| {
            Ok(GitTagDetailsResult {
                tagger_name: Some(Text::new(annotation.tagger_name.as_str())?),
                tagger_email: Some(Text::new(annotation.tagger_email.as_str())?),
                time: annotation.time.map(milliseconds),
                message: Some(Text::new(message)?),
                message_truncated: annotation.message_cut || cut,
                ..record.clone()
            })
        })
        .map(FilesReply::GitTagDetails)
    })
}

/// The record `make` makes with as much of `message` as fits one Result record; it also learns
/// whether that is less than all of it.
fn fitted<R: Serialize>(
    message: &str,
    make: impl Fn(&str, bool) -> Result<R, InvalidValue>,
) -> Result<R, InvalidValue> {
    let mut kept = message.to_owned();
    loop {
        let record = make(&kept, kept.len() < message.len())?;
        if kept.is_empty() || size(&record).is_some_and(|size| size <= ENTRY_BUDGET) {
            return Ok(record);
        }
        kept = history::cut(&kept, kept.len() / 2).0;
    }
}

/// `git.find-commits`.
pub(in crate::git) fn find_commits(
    read: Result<Paged<(Vec<String>, bool)>, GitError>,
) -> FilesReply {
    answered(read, |Paged { start, value }| {
        let (names, more) = value;
        let (commits, cursor) = paged(start, names, more, FOUND_PAGE, |name| {
            CommitName::new(name).ok()
        });
        Ok(FilesReply::GitFindCommits(GitFindCommitsResult {
            commits: List::new(commits)?,
            cursor,
        }))
    })
}

/// `git.preview-merge`; `None` stands for a Git too old to tell.
pub(in crate::git) fn preview_merge(read: Result<Option<Vec<String>>, GitError>) -> FilesReply {
    answered(read, |conflicts| {
        let state = match &conflicts {
            None => MergePreview::Unsupported,
            Some(paths) if paths.is_empty() => MergePreview::Clean,
            Some(_) => MergePreview::Conflicts,
        };
        let conflicts = conflicts.unwrap_or_default();
        let number = safe(count(conflicts.len()));
        Ok(FilesReply::GitPreviewMerge(GitPreviewMergeResult {
            state,
            paths: List::new(fitting(conflicts, CONFLICTS, |path| {
                FilePath::new(path).ok()
            }))?,
            count: number,
        }))
    })
}

/// `git.reflog`.
pub(in crate::git) fn reflog(read: Result<Vec<Entry>, GitError>) -> FilesReply {
    answered(read, |entries| {
        let entries = fitting(entries, LOG_ENTRIES, |entry| {
            Some(GitReflogEntry {
                commit: CommitName::new(entry.commit).ok()?,
                time: milliseconds(entry.time),
                message: Text::new(history::cut(&entry.message, LOG_MESSAGE).0).ok()?,
            })
        });
        Ok(FilesReply::GitReflog(GitReflogResult {
            entries: List::new(entries)?,
        }))
    })
}

/// `git.worktrees`.
pub(in crate::git) fn worktrees(read: Result<Vec<Worktree>, GitError>) -> FilesReply {
    answered(read, |worktrees| {
        Ok(FilesReply::GitWorktrees(GitWorktreesResult {
            worktrees: List::new(fitting(worktrees, WORKTREES, worktree))?,
        }))
    })
}

fn worktree(worktree: Worktree) -> Option<GitWorktree> {
    Some(GitWorktree {
        path: FilePath::new(worktree.path).ok()?,
        commit: worktree.commit.map(CommitName::new).transpose().ok()?,
        branch: worktree.branch.map(GitName::new).transpose().ok()?,
        bare: worktree.bare,
        locked: worktree.locked,
        prunable: worktree.prunable,
        changes: worktree.changes.map(|changes| StatusCounts {
            merge: safe(count(changes.merge)),
            index: safe(count(changes.index)),
            working_tree: safe(count(changes.working_tree)),
            untracked: safe(count(changes.untracked)),
        }),
    })
}

/// The records of the first `values`, at most `most`, that fit one Result record. One the protocol
/// cannot carry is left out.
fn fitting<T, R: Serialize>(
    values: Vec<T>,
    most: usize,
    record: impl Fn(T) -> Option<R>,
) -> Vec<R> {
    paged(0, values, false, most, record).0
}
