//! What one `git for-each-ref` tells: every branch, remote branch and tag with the object it names,
//! which of them is checked out, what each remote's HEAD names, and whether there are a stash and
//! replaced objects, on which an answer depends too. HEAD needs another read only when it names no
//! branch that has a commit.
//!
//! What the objects say, [`Listing::complete`] reads apart. Git opens each of them for it, which
//! takes longer than all the rest, but an object never changes: a repository that is as it was
//! costs none of that, and one that changed only the objects the last answer did not meet.

use super::{MAXIMUM_SECONDS, Source};
use crate::git::{
    command,
    errors::{Classifier, GitError},
    native_paths,
    runner::{self, Flow},
};
use orchbee_files_protocol::{ErrorCode, FilePath};
use serde::Serialize;
use std::{cmp::Reverse, collections::HashMap, fs};

/// Git 2.23 added `%(worktreepath)`.
const WORKTREE_VERSION: (u32, u32, u32) = (2, 23, 0);
/// The most a listing takes, enough for several hundred thousand references, and the most a commit
/// takes.
const LISTING_BYTES: usize = 64 * 1024 * 1024;
/// The longest reference name an answer carries.
const NAME_BYTES: usize = 1024;
/// The references an answer lists.
const NAMESPACES: [&str; 3] = ["refs/heads/", "refs/remotes/", "refs/tags/"];
/// Every field ends with NUL, which none holds, and a reference with a line end after its last.
const FORMAT: &str = "--format=%(refname)%00%(objectname)%00%(symref)%00%(upstream)%00%(HEAD)%00";
/// The fields of a reference: those of [`FORMAT`], the working tree that has it checked out, the
/// commit it leads to where that is not the object itself, and that commit's time in seconds. Git
/// leaves the last two empty for [`Listing::complete`].
const FIELDS: usize = 8;

/// What Git wrote.
pub(super) struct Listing(Vec<u8>);

impl Listing {
    pub(super) fn read(source: &Source<'_>) -> Result<Self, GitError> {
        let mut format = FORMAT.to_owned();
        if source.version >= WORKTREE_VERSION {
            format.push_str("%(worktreepath)");
        }
        format.push_str("%00%00%00");
        let mut command = source.command();
        command
            .args(["for-each-ref", &format])
            .args(NAMESPACES)
            .args(["refs/stash", "refs/replace"]);
        let mut listed = Vec::new();
        runner::stream(command, Vec::new(), source.limits, source.output, |piece| {
            if listed.len() + piece.len() > LISTING_BYTES {
                return Flow::TooLarge;
            }
            listed.extend_from_slice(piece);
            Flow::More
        })?
        .checked(Classifier::General)?;
        Ok(Self(listed))
    }

    pub(super) fn bytes(&self) -> &[u8] {
        &self.0
    }

    /// This listing with the commit each reference leads to and when that was committed, without
    /// the references that lead to none or to one that is gone. Git reads only the objects that
    /// neither this listing nor `earlier` tells of already.
    pub(super) fn complete(
        &self,
        source: &Source<'_>,
        earlier: Option<&Self>,
    ) -> Result<Self, GitError> {
        let mut known = HashMap::new();
        for listing in [earlier, Some(self)].into_iter().flatten() {
            for [_, object, .., commit, seconds] in records(&listing.0) {
                if !seconds.is_empty() {
                    known.insert(object, Some((commit, seconds)));
                }
            }
        }
        let mut unknown = Vec::new();
        for [name, object, ..] in records(&self.0) {
            if in_namespace(name) {
                known.entry(object).or_insert_with(|| {
                    unknown.push(object);
                    None
                });
            }
        }
        let read = objects(source, &unknown, "")?;
        let read = unknown.into_iter().zip(&read).collect::<Vec<_>>();
        // Asked to peel all of them, Git would take twice as long.
        let tags = read
            .iter()
            .filter(|(_, object)| matches!(object, Object::Tag))
            .map(|(name, _)| *name)
            .collect::<Vec<_>>();
        let peeled = objects(source, &tags, "^{commit}")?;
        for (object, read) in read.into_iter().chain(tags.into_iter().zip(&peeled)) {
            if let Object::Commit { name, seconds } = read {
                let commit = Some(name.as_slice()).filter(|name| *name != object);
                let commit = commit.unwrap_or_default();
                known.insert(object, Some((commit, seconds.as_slice())));
            }
        }

        let mut text = Vec::with_capacity(self.0.len());
        for [name, object, symbolic, upstream, checked_out, worktree, ..] in records(&self.0) {
            let (commit, seconds) = if in_namespace(name) {
                let Some(Some(known)) = known.get(object) else {
                    continue;
                };
                *known
            } else {
                ([].as_slice(), [].as_slice())
            };
            for field in [
                name,
                object,
                symbolic,
                upstream,
                checked_out,
                worktree,
                commit,
                seconds,
            ] {
                text.extend_from_slice(field);
                text.push(0);
            }
        }
        Ok(Self(text))
    }

    /// The references told of, as the working tree at `toplevel` has one checked out. One whose
    /// name is not UTF-8, which no request could name, is left out. Until the listing is complete,
    /// each stands for the object it names, which is where Git starts to walk as well.
    pub(super) fn references(&self, toplevel: &str) -> References<'_> {
        let mut references = References::default();
        for [
            name,
            object,
            symbolic,
            upstream,
            checked_out,
            worktree,
            commit,
            seconds,
        ] in records(&self.0)
        {
            let Ok(name) = std::str::from_utf8(name) else {
                continue;
            };
            let text = |field| std::str::from_utf8(field).unwrap_or_default();
            let object = text(object);
            if name == "refs/stash" {
                references.stash = true;
                continue;
            }
            if name.starts_with("refs/replace/") {
                references.replaced.extend([name, object]);
                continue;
            }
            let remote = name
                .strip_prefix("refs/remotes/")
                .and_then(|rest| rest.strip_suffix("/HEAD"));
            if let Some(remote) = remote {
                if !symbolic.is_empty() {
                    references.defaults.push((remote, text(symbolic)));
                }
                continue;
            }
            let (commit, object) = if commit.is_empty() {
                (object, None)
            } else {
                (text(commit), Some(object))
            };
            if name.len() > NAME_BYTES || !command::is_object_name(commit) {
                continue;
            }
            let worktree = if checked_out == b"*" {
                references.current = Some((name, commit));
                // Git would name the Git directory of a submodule, which lies elsewhere.
                Some(toplevel.to_owned())
            } else {
                Some(text(worktree))
                    .filter(|path| !path.is_empty())
                    .map(native_paths::from_git)
            };
            references.listed.push(Reference {
                name,
                commit,
                time: milliseconds(text(seconds)),
                upstream: Some(text(upstream)).filter(|name| !name.is_empty()),
                gone: false,
                object,
                worktree: worktree.and_then(|path| FilePath::new(path).ok()),
            });
        }
        references.settle();
        references
    }
}

/// The references of a listing's `text`, each as its fields.
fn records(text: &[u8]) -> impl Iterator<Item = [&[u8]; FIELDS]> {
    let mut fields = text.split(|byte| *byte == 0);
    std::iter::from_fn(move || {
        let mut record = [[].as_slice(); FIELDS];
        for field in &mut record {
            *field = fields.next()?;
        }
        record[0] = record[0].strip_prefix(b"\n").unwrap_or(record[0]);
        Some(record)
    })
}

/// What an object is.
enum Object {
    Commit {
        name: Vec<u8>,
        seconds: Vec<u8>,
    },
    Tag,
    /// Of another kind, or not there.
    Other,
}

/// Reads the objects that `names` name, each with `suffix` after it, in that order.
fn objects(source: &Source<'_>, names: &[&[u8]], suffix: &str) -> Result<Vec<Object>, GitError> {
    if names.is_empty() {
        return Ok(Vec::new());
    }
    let mut input = Vec::new();
    for name in names {
        for part in [name, suffix.as_bytes(), b"\n"] {
            input.extend_from_slice(part);
        }
    }
    let mut command = source.command();
    command.args(["cat-file", "--batch", "--buffer"]);
    let mut objects = Vec::with_capacity(names.len());
    let mut begun = Vec::new();
    // What is still to come of an object that was read already.
    let mut passed = 0_usize;
    runner::stream(command, input, source.limits, source.output, |piece| {
        let (rest, piece) = piece.split_at(passed.min(piece.len()));
        passed -= rest.len();
        begun.extend_from_slice(piece);
        let mut read = 0_usize;
        while let Some((object, bytes)) = begun.get(read..).and_then(first_object) {
            objects.push(object);
            read = read.saturating_add(bytes);
        }
        passed += read.saturating_sub(begun.len());
        begun.drain(..read.min(begun.len()));
        if begun.len() > LISTING_BYTES {
            Flow::TooLarge
        } else {
            Flow::More
        }
    })?
    .checked(Classifier::General)?;
    if objects.len() == names.len() {
        Ok(objects)
    } else {
        Err(GitError::new(ErrorCode::Failed))
    }
}

/// The first object of `text` and the bytes it takes, which may be more than are there yet: only a
/// commit's content is waited for, since a tag may name a file of any size. A line with its name, its
/// kind and its size comes before its content, which a line end follows; of one that is not there, a
/// line that names no size is all.
fn first_object(text: &[u8]) -> Option<(Object, usize)> {
    let start = text.iter().position(|byte| *byte == b'\n')? + 1;
    let line = std::str::from_utf8(text.get(..start - 1)?).ok()?;
    let mut words = line.split(' ');
    let (name, kind) = (words.next()?, words.next()?);
    let Some(size) = words.next() else {
        return Some((Object::Other, start));
    };
    let end = start.checked_add(size.parse().ok()?)?;
    let object = match kind {
        "commit" => Object::Commit {
            name: name.into(),
            seconds: committed(text.get(start..end)?).to_string().into_bytes(),
        },
        "tag" => Object::Tag,
        _ => Object::Other,
    };
    Some((object, end.checked_add(1)?))
}

/// When the commit with this `content` was committed, in seconds; 0 when Git cannot read it either.
fn committed(content: &[u8]) -> i64 {
    content
        .split(|byte| *byte == b'\n')
        .take_while(|line| !line.is_empty())
        .find(|line| line.starts_with(b"committer "))
        .and_then(|line| line.rsplit(|byte| *byte == b'>').next())
        .and_then(|date| std::str::from_utf8(date).ok())
        .and_then(|date| date.split_whitespace().next())
        .and_then(|seconds| seconds.parse().ok())
        .unwrap_or_default()
}

/// One branch, remote branch or tag, as an answer lists it.
#[derive(Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Reference<'a> {
    pub(super) name: &'a str,
    /// The commit it leads to.
    pub(super) commit: &'a str,
    /// When the commit was committed, in milliseconds.
    time: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    upstream: Option<&'a str>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    gone: bool,
    /// An annotated tag's own object.
    #[serde(skip_serializing_if = "Option::is_none")]
    object: Option<&'a str>,
    /// The working tree that has the branch checked out.
    #[serde(skip_serializing_if = "Option::is_none")]
    worktree: Option<FilePath>,
}

impl<'a> Reference<'a> {
    /// The object it names, whether its listing is complete or not. Git walks from there as it
    /// walks from the commit.
    pub(super) fn object(&self) -> &'a str {
        self.object.unwrap_or(self.commit)
    }
}

/// What a listing told.
#[derive(Default)]
pub(super) struct References<'a> {
    /// In name order.
    pub(super) listed: Vec<Reference<'a>>,
    /// The checked-out one's name and commit.
    pub(super) current: Option<(&'a str, &'a str)>,
    /// The name of each remote with a HEAD, and the reference that HEAD names.
    pub(super) defaults: Vec<(&'a str, &'a str)>,
    pub(super) stash: bool,
    /// Each replaced object's reference and what replaces it.
    pub(super) replaced: Vec<&'a str>,
}

impl<'a> References<'a> {
    /// Tells upstreams that exist from those that are gone.
    fn settle(&mut self) {
        self.listed.sort_unstable_by_key(|reference| reference.name);
        let names = self
            .listed
            .iter()
            .map(|reference| reference.name)
            .collect::<Vec<_>>();
        for reference in &mut self.listed {
            if let Some(upstream) = reference.upstream
                && names.binary_search(&upstream).is_err()
            {
                reference.upstream = None;
                // Whether a reference of another kind exists was not asked.
                reference.gone = in_namespace(upstream);
            }
        }
    }

    /// The reference with the full name `name`.
    pub(super) fn find(&self, name: &str) -> Option<&Reference<'a>> {
        self.listed
            .binary_search_by_key(&name, |reference| reference.name)
            .ok()
            .and_then(|at| self.listed.get(at))
    }

    /// Keeps the checked-out reference and those with the newest commits, `most` in all; whether
    /// that left any out.
    pub(super) fn keep_newest(&mut self, most: usize) -> bool {
        if self.listed.len() <= most {
            return false;
        }
        let current = self.current.map(|(name, _)| name);
        self.listed.sort_unstable_by_key(|reference| {
            (
                Some(reference.name) != current,
                Reverse(reference.time),
                reference.name,
            )
        });
        self.listed.truncate(most);
        self.listed.sort_unstable_by_key(|reference| reference.name);
        true
    }
}

/// What HEAD names.
#[derive(Serialize)]
pub(super) struct Head {
    /// The full name of the branch that is checked out; none when HEAD names a commit itself.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) branch: Option<String>,
    /// None while the branch has no commit.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(super) commit: Option<String>,
}

impl Head {
    /// What HEAD names, as far as `references` do not tell.
    pub(super) fn read(source: &Source<'_>, references: &References<'_>) -> Result<Self, GitError> {
        if let Some((branch, commit)) = references.current {
            return Ok(Self {
                branch: Some(branch.to_owned()),
                commit: Some(commit.to_owned()),
            });
        }
        let file = fs::read_to_string(source.found.git_dir.join("HEAD")).unwrap_or_default();
        let named = file.trim_end();
        if command::is_object_name(named) {
            return Ok(Self {
                branch: None,
                commit: Some(named.to_owned()),
            });
        }
        // A reftable repository's file names a branch that cannot exist, to tell older programs.
        let branch = named.strip_prefix("ref:").map(str::trim_start);
        let branch = branch.filter(|name| name.starts_with("refs/heads/") && !source.reftable);
        if let Some(branch) = branch {
            // A branch that was checked out since the listing is as the listing found it.
            let commit = references.find(branch).map(|reference| reference.commit);
            return Ok(Self {
                branch: Some(branch.to_owned()),
                commit: commit.map(str::to_owned),
            });
        }
        let mut command = source.command();
        command.args(["rev-parse", "HEAD", "--symbolic-full-name", "HEAD"]);
        let ran = runner::run(command, Vec::new(), source.limits, source.output)?;
        if ran.status.is_some_and(|status| status.success()) {
            let text = String::from_utf8_lossy(&ran.stdout);
            let mut lines = text.lines().map(str::to_owned);
            return Ok(Self {
                commit: lines.next(),
                branch: lines.next().filter(|name| name != "HEAD"),
            });
        }
        let mut command = source.command();
        command.args(["symbolic-ref", "HEAD"]);
        let ran = runner::run(command, Vec::new(), source.limits, source.output)?
            .checked(Classifier::General)?;
        Ok(Self {
            branch: Some(String::from_utf8_lossy(&ran.stdout).trim_end().to_owned()),
            commit: None,
        })
    }
}

/// Whether `name` is the full name of what an answer may list.
pub(super) fn in_namespace(name: impl AsRef<[u8]>) -> bool {
    let name = name.as_ref();
    NAMESPACES
        .iter()
        .any(|prefix| name.starts_with(prefix.as_bytes()))
}

/// Git's decimal seconds as milliseconds.
fn milliseconds(seconds: &str) -> i64 {
    seconds
        .parse::<i64>()
        .unwrap_or_default()
        .clamp(-MAXIMUM_SECONDS, MAXIMUM_SECONDS)
        * 1000
}
