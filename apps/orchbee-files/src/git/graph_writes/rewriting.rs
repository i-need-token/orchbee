//! `git.rewrite`: an interactive rebase that asks nothing. Its list of steps reaches Git through
//! the rebase's standard input, which the sequence editor writes where Git wants the list, so no
//! file of Orchbee's own is left when the rebase stops at a conflict and goes on days later.
//!
//! A new message is prepared as a commit, made before the rebase starts: the same change by the
//! same author under that message, which the list then names in place of the original. Git's own
//! `reword` and `squash` would ask an editor for it, and drop the lines that start with `#`.
//!
//! The oldest commits that stay as they are stay the same commits, since the rebase starts after
//! them. Every commit of the range stands in the list, the ones left out as dropped, so Git itself
//! refuses the list when another process committed meanwhile.

use super::{begin_with, git, idle, object, still};
use crate::git::{
    command::{self, Access},
    discovery::Found,
    errors::{Classifier, GitError, GitErrorCode, GraphStep},
    mutations::{Context, retried},
    runner,
};
use orchbee_files_protocol::{ErrorCode, RewriteAction, RewriteStep};
use std::collections::{HashMap, HashSet};

/// The editor that writes the rebase's standard input into the list Git hands it. Git runs an
/// editor through its shell, with the list's path as an argument of its own.
const WRITE_LIST: &str = r#"f() { cat >"$1"; }; f"#;
/// What Git says about a list that lacks a commit of the range.
const COMMITS_MISSING: &str = "some commits may have been dropped accidentally";

/// `git.rewrite`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::git) struct Rewrite {
    /// The commit HEAD must still name.
    pub(in crate::git) head: String,
    /// The commit before the oldest of `steps`; none when that is a first commit.
    pub(in crate::git) base: Option<String>,
    /// The oldest commits after `base`, in the order they are to be applied.
    pub(in crate::git) steps: Vec<RewriteStep>,
    /// Stashes uncommitted changes meanwhile.
    pub(in crate::git) autostash: bool,
}

/// Commits that become one.
struct Joined<'a> {
    first: &'a str,
    others: Vec<&'a str>,
    /// What its message is put together from.
    message: Vec<Text<'a>>,
}

/// A part of a new commit's message.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Text<'a> {
    /// This commit's message.
    Of(&'a str),
    Given(&'a str),
}

/// What a commit with another message keeps of the original.
struct Original {
    tree: String,
    parents: Vec<String>,
    author_name: String,
    author_email: String,
    /// Seconds since the Unix epoch and the time zone.
    author_date: String,
    message: String,
}

/// `git.rewrite`.
pub(super) fn rewrite(
    found: &Found,
    rewrite: &Rewrite,
    context: &Context<'_>,
) -> Result<(), GitError> {
    idle(found)?;
    still(found, "HEAD", &rewrite.head, context)?;
    let range = range(found, rewrite, context)?;
    let steps = &rewrite.steps;
    let mut listed = steps
        .iter()
        .map(|step| step.commit.as_str())
        .collect::<HashSet<_>>();
    let oldest = range
        .get(..steps.len())
        .filter(|oldest| oldest.iter().all(|commit| listed.remove(commit.as_str())))
        .ok_or(GitError::new(ErrorCode::StaleRevision))?;
    let dropped = |step: &RewriteStep| step.action == RewriteAction::Drop;
    if rewrite.base.is_none() && steps.len() == range.len() && steps.iter().all(dropped) {
        // Git would leave an empty commit in place of the whole history.
        return Err(GitError::new(ErrorCode::InvalidRequest));
    }
    let same = unchanged(steps, oldest);
    if same == steps.len() {
        return Ok(());
    }
    let base = oldest[..same].last().or(rewrite.base.as_ref());
    let groups = joined(&steps[same..])?;
    let prepared = prepared(found, &groups, context)?;

    let mut list = String::new();
    let mut line = |command: &str, commit: &str| {
        list.push_str(command);
        list.push(' ');
        list.push_str(commit);
        list.push('\n');
    };
    let left_out = steps[same..].iter().filter(|step| dropped(step));
    for commit in left_out.map(|step| step.commit.as_str()) {
        line("drop", commit);
    }
    for original in groups.iter().map(|group| group.first) {
        if prepared.contains_key(original) {
            line("drop", original);
        }
    }
    for group in &groups {
        let first = prepared
            .get(group.first)
            .map_or(group.first, String::as_str);
        line("pick", first);
        for other in &group.others {
            line("fixup", other);
        }
    }
    for commit in &range[steps.len()..] {
        line("pick", commit);
    }
    rebase(found, base, rewrite.autostash, &list, context)
}

/// Runs the rebase of the commits after `base` with `list` as its steps.
fn rebase(
    found: &Found,
    base: Option<&String>,
    autostash: bool,
    list: &str,
    context: &Context<'_>,
) -> Result<(), GitError> {
    let autostash = format!("rebase.autoStash={autostash}");
    let arguments = [
        // The list says all there is to do: no merges to make again, no branches to move along.
        "-c",
        "rebase.rebaseMerges=false",
        "-c",
        "rebase.updateRefs=false",
        "-c",
        "rebase.missingCommitsCheck=error",
        "-c",
        &autostash,
        "rebase",
        "--interactive",
        "--no-autosquash",
        "--empty=drop",
        // Git would take over a prepared commit that already stands where it belongs, without the
        // signature the user's configuration may ask for.
        "--no-ff",
        base.map_or("--root", String::as_str),
    ];
    let mut incomplete = false;
    let rebased = begin_with(found, context, || {
        let mut command = git(found, &arguments, context);
        command.env("GIT_SEQUENCE_EDITOR", WRITE_LIST);
        let ran = runner::run(
            command,
            list.as_bytes().to_vec(),
            context.limits,
            context.output,
        )?;
        incomplete = String::from_utf8_lossy(&ran.stderr).contains(COMMITS_MISSING);
        ran.checked(Classifier::Graph(GraphStep::Rebase))
    });
    if incomplete {
        super::run(found, &["rebase", "--abort"], GraphStep::Rebase, context)?;
        return Err(GitError::new(ErrorCode::StaleRevision));
    }
    rebased.map(drop)
}

/// The commits after `base` up to HEAD, from the oldest on, each the parent of the next.
fn range(found: &Found, rewrite: &Rewrite, context: &Context<'_>) -> Result<Vec<String>, GitError> {
    let range = match &rewrite.base {
        Some(base) => format!("{}..{}", object(base)?, rewrite.head),
        None => rewrite.head.clone(),
    };
    let mut command = found.command(Access::Read, None);
    command.args(["rev-list", "--reverse", "--parents", &range, "--"]);
    let ran = runner::run(command, Vec::new(), context.limits, context.output)?
        .checked(Classifier::General)?;
    let listed = String::from_utf8_lossy(&ran.stdout);
    if listed.lines().any(|line| line.split(' ').count() > 2) {
        return Err(GitError::git(GitErrorCode::MergeCommitInRange));
    }
    let oldest = listed.lines().next().map(|line| line.split(' ').nth(1));
    if oldest != Some(rewrite.base.as_deref()) {
        // A `base` that is no ancestor of HEAD would move the branch to it.
        return Err(GitError::new(ErrorCode::StaleRevision));
    }
    Ok(listed
        .lines()
        .filter_map(|line| line.split(' ').next())
        .map(str::to_owned)
        .collect())
}

/// How many of the `oldest` commits stay as they are where they are, with nothing joined to them.
fn unchanged(steps: &[RewriteStep], oldest: &[String]) -> usize {
    let picked = steps
        .iter()
        .zip(oldest)
        .take_while(|(step, commit)| {
            step.action == RewriteAction::Pick && step.commit.as_str() == commit.as_str()
        })
        .count();
    let next = steps[picked..]
        .iter()
        .find(|step| step.action != RewriteAction::Drop);
    let joins = next
        .is_some_and(|step| matches!(step.action, RewriteAction::Squash(_) | RewriteAction::Fixup));
    picked - usize::from(joins && picked > 0)
}

/// The commits `steps` leave, each with those joined to it.
fn joined(steps: &[RewriteStep]) -> Result<Vec<Joined<'_>>, GitError> {
    let mut groups = Vec::<Joined<'_>>::new();
    for step in steps {
        let commit = step.commit.as_str();
        let message = match &step.action {
            RewriteAction::Pick => Text::Of(commit),
            RewriteAction::Reword(message) => Text::Given(message.as_str()),
            RewriteAction::Drop => continue,
            RewriteAction::Squash(_) | RewriteAction::Fixup => {
                let group = groups
                    .last_mut()
                    .ok_or(GitError::new(ErrorCode::InvalidRequest))?;
                group.others.push(commit);
                match &step.action {
                    RewriteAction::Squash(Some(message)) => {
                        group.message = vec![Text::Given(message.as_str())];
                    }
                    RewriteAction::Squash(None) => group.message.push(Text::Of(commit)),
                    _ => {}
                }
                continue;
            }
        };
        groups.push(Joined {
            first: commit,
            others: Vec::new(),
            message: vec![message],
        });
    }
    Ok(groups)
}

/// For each group with another message than its first commit's: the commit prepared with that
/// message, by the first commit's name.
fn prepared<'a>(
    found: &Found,
    groups: &[Joined<'a>],
    context: &Context<'_>,
) -> Result<HashMap<&'a str, String>, GitError> {
    let changed = groups
        .iter()
        .filter(|group| group.message != [Text::Of(group.first)])
        .collect::<Vec<_>>();
    let mut wanted = Vec::new();
    for group in &changed {
        wanted.push(group.first);
        wanted.extend(group.message.iter().filter_map(|text| match text {
            Text::Of(commit) => Some(*commit),
            Text::Given(_) => None,
        }));
    }
    let originals = originals(found, &wanted, context)?;
    let original = |commit: &str| {
        originals
            .get(commit)
            .ok_or(GitError::new(ErrorCode::StaleRevision))
    };
    let mut prepared = HashMap::new();
    for group in changed {
        let mut message = String::new();
        for text in &group.message {
            let text = cleaned(match text {
                Text::Of(commit) => &original(commit)?.message,
                Text::Given(text) => text,
            });
            if !message.is_empty() && !text.is_empty() {
                message.push('\n');
            }
            message.push_str(&text);
        }
        if message.is_empty() {
            return Err(GitError::git(GitErrorCode::EmptyCommitMessage));
        }
        let commit = prepare(found, original(group.first)?, &message, context)?;
        prepared.insert(group.first, commit);
    }
    Ok(prepared)
}

/// `message` as `git commit` cleans one it is given: no blank lines around it, only one between two
/// paragraphs, and no spaces at the end of a line.
fn cleaned(message: &str) -> String {
    let mut cleaned = String::with_capacity(message.len() + 1);
    let mut blank = false;
    for line in message.lines().map(str::trim_end) {
        if line.is_empty() {
            blank = !cleaned.is_empty();
            continue;
        }
        if blank {
            cleaned.push('\n');
            blank = false;
        }
        cleaned.push_str(line);
        cleaned.push('\n');
    }
    cleaned
}

/// What the commits prepared for `commits` take from them.
fn originals(
    found: &Found,
    commits: &[&str],
    context: &Context<'_>,
) -> Result<HashMap<String, Original>, GitError> {
    if commits.is_empty() {
        return Ok(HashMap::new());
    }
    let mut command = found.command(Access::Read, None);
    command.args(["-c", "i18n.logOutputEncoding=UTF-8", "log", "-z"]);
    command.args(["--no-show-signature", "--no-walk=unsorted", "--date=raw"]);
    command.args(["--format=%H%n%T%n%P%n%an%n%ae%n%ad%n%B", "--stdin", "--"]);
    let mut input = Vec::new();
    for commit in commits {
        input.extend_from_slice(commit.as_bytes());
        input.push(b'\n');
    }
    let ran = runner::run(command, input, context.limits, context.output)?
        .checked(Classifier::General)?;
    let read = String::from_utf8_lossy(&ran.stdout);
    let read = read.split('\0').filter(|record| !record.is_empty());
    read.map(|record| {
        let mut fields = record.splitn(7, '\n').map(str::to_owned);
        let mut next = || fields.next().ok_or(GitError::new(ErrorCode::Failed));
        let commit = next()?;
        let original = Original {
            tree: next()?,
            parents: next()?.split_whitespace().map(str::to_owned).collect(),
            author_name: next()?,
            author_email: next()?,
            author_date: next()?,
            message: next()?,
        };
        Ok((commit, original))
    })
    .collect()
}

/// A commit with the change and the author of `original`, and `message`.
fn prepare(
    found: &Found,
    original: &Original,
    message: &str,
    context: &Context<'_>,
) -> Result<String, GitError> {
    let mut arguments = vec!["-c", "i18n.commitEncoding=UTF-8", "commit-tree"];
    for parent in &original.parents {
        arguments.extend(["-p", parent]);
    }
    arguments.extend(["-F", "-", object(&original.tree)?]);
    let ran = retried(context, || {
        let mut command = git(found, &arguments, context);
        command
            .env("GIT_AUTHOR_NAME", &original.author_name)
            .env("GIT_AUTHOR_EMAIL", &original.author_email)
            .env("GIT_AUTHOR_DATE", format!("@{}", original.author_date));
        runner::run(
            command,
            message.as_bytes().to_vec(),
            context.limits,
            context.output,
        )?
        .checked(Classifier::Graph(GraphStep::Rebase))
    })
    .map_err(|error| super::named_identity(found, error, context))?;
    let commit = String::from_utf8_lossy(&ran.stdout).trim().to_owned();
    if command::is_object_name(&commit) {
        Ok(commit)
    } else {
        Err(GitError::new(ErrorCode::Failed))
    }
}
