//! What a view of a whole graph asks of single commits and tags once it knows their names: the line
//! that describes each commit in sight, all there is to say of one commit or one tag, and which
//! commits meet a search. A name the repository holds no commit for is passed over, since the graph
//! that listed it may be older than what Git pruned since.

use super::{
    command::{self, Access},
    discovery::Found,
    errors::{Classifier, GitError, GitErrorCode},
    history::{
        FIRST_PARENT_VERSION, MESSAGE_LIMIT, NAME_LIMIT, Paged, SKIP_LIMIT, Statistics, cut,
        record, shortstat, walkable,
    },
    output::GitOutput,
    runner::{self, Flow, Limits},
    searched_paths,
};
use orchbee_files_protocol::ErrorCode;
use std::{process::Command, sync::Mutex, time::Duration};

/// How long a search may go through a history: one of a few hundred thousand commits takes minutes
/// where Git has to open their folders.
pub(super) const SEARCH_DEADLINE: Duration = Duration::from_secs(10 * 60);
/// The most standard output [`summaries`] reads; what is left is for another request.
const OUTPUT_LIMIT: usize = 16 * 1024 * 1024;
/// The most bytes of a subject and of a commit's notes an answer carries.
const SUBJECT_LIMIT: usize = 1024;
const NOTES_LIMIT: usize = 16 * 1024;
/// A record separator, then the commit, the author, both times, the subject and the rest of the
/// message, which `-z` ends with NUL.
const SUMMARY: &str = "--format=%x1e%H%n%aN%n%aE%n%at%n%ct%n%s%n%b";
const DETAILS: &str = "--format=%H%n%P%n%aN%n%aE%n%at%n%cN%n%cE%n%ct%x00%N%x00%B%x00";
/// A tag and what it leads to, each field ended by NUL.
const TAG: &str = "--format=%(refname)%00%(objecttype)%00%(objectname)%00%(*objecttype)%00\
    %(*objectname)%00%(taggername)%00%(taggeremail)%00%(taggerdate:unix)%00\
    %(contents:signature)%00%(contents)%00";
const TAG_FIELDS: usize = 10;

/// What a row says of one commit.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Summary {
    pub(super) commit: String,
    pub(super) author_name: String,
    pub(super) author_email: String,
    /// Seconds since the Unix epoch.
    pub(super) author_time: i64,
    pub(super) commit_time: i64,
    /// The first paragraph of the message as one line, cut to 1 KiB.
    pub(super) subject: String,
    /// Whether the message goes on after it.
    pub(super) body: bool,
    pub(super) statistics: Option<Statistics>,
}

/// The commits that some of the requested names have.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct Summaries {
    /// Each with the index of its name in the request, in that order.
    pub(super) commits: Vec<(usize, Summary)>,
    /// How many of the names, from the first on, this settles.
    pub(super) settled: usize,
}

/// `git.commits`.
pub(super) fn summaries(
    found: &Found,
    version: (u32, u32, u32),
    names: &[String],
    statistics: bool,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Summaries, GitError> {
    let mut command = log(found);
    command.args(["--no-walk=unsorted", "-z", SUMMARY]);
    if statistics {
        command.arg("--shortstat");
        if version >= FIRST_PARENT_VERSION {
            command.arg("--diff-merges=first-parent");
        }
    }
    command.args(["--stdin", "--"]);
    let mut bytes = Vec::new();
    let mut full = false;
    runner::stream(command, lines(names)?, limits, output, |piece| {
        if bytes.len() + piece.len() > OUTPUT_LIMIT {
            full = true;
            return Flow::Enough;
        }
        bytes.extend_from_slice(piece);
        Flow::More
    })?
    .checked(Classifier::General)?;

    let mut summaries = Summaries::default();
    let mut rest = &bytes[..];
    while !rest.is_empty() {
        let Some((fields, counted, next)) = record(rest, false) else {
            if full {
                break;
            }
            return Err(GitError::new(ErrorCode::Failed));
        };
        if full && next.is_empty() {
            // It ran to where reading stopped, which may have cut its statistics.
            break;
        }
        let summary = summary(fields, counted).ok_or(GitError::new(ErrorCode::Failed))?;
        // Git keeps the order of the names, and leaves out those it has no commit for.
        let left = names.iter().skip(summaries.settled);
        if let Some(passed) = left.clone().position(|name| *name == summary.commit) {
            let index = summaries.settled + passed;
            summaries.commits.push((index, summary));
            summaries.settled = index + 1;
        }
        rest = next;
    }
    if !full {
        summaries.settled = names.len();
    } else if summaries.commits.is_empty() {
        return Err(GitError::git(GitErrorCode::OutputTooLarge));
    }
    Ok(summaries)
}

fn summary(fields: &[u8], counted: &[u8]) -> Option<Summary> {
    let text = String::from_utf8_lossy(fields);
    let mut fields = text.splitn(7, '\n');
    let commit = fields.next().filter(|name| command::is_object_name(name))?;
    Some(Summary {
        commit: commit.to_owned(),
        author_name: cut(fields.next()?, NAME_LIMIT).0,
        author_email: cut(fields.next()?, NAME_LIMIT).0,
        author_time: fields.next()?.parse().ok()?,
        commit_time: fields.next()?.parse().ok()?,
        subject: cut(fields.next()?, SUBJECT_LIMIT).0,
        body: fields.next().is_some_and(|body| !body.trim().is_empty()),
        statistics: shortstat(counted),
    })
}

/// All there is to say of one commit.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Details {
    pub(super) commit: String,
    pub(super) parents: Vec<String>,
    pub(super) author_name: String,
    pub(super) author_email: String,
    /// Seconds since the Unix epoch.
    pub(super) author_time: i64,
    pub(super) committer_name: String,
    pub(super) committer_email: String,
    pub(super) commit_time: i64,
    /// The raw message without its last line end, cut to 64 KiB.
    pub(super) message: String,
    pub(super) message_cut: bool,
    /// What Git's notes say of it, cut to 16 KiB.
    pub(super) notes: Option<String>,
    /// What it changed against its first parent.
    pub(super) statistics: Option<Statistics>,
}

/// `git.commit-details`; `not-found` when the repository has no such commit.
pub(super) fn details(
    found: &Found,
    version: (u32, u32, u32),
    commit: &str,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Details, GitError> {
    if !command::is_object_name(commit) {
        return Err(GitError::new(ErrorCode::InvalidRequest));
    }
    let mut command = log(found);
    command.args(["--no-walk", "--shortstat", DETAILS]);
    if version >= FIRST_PARENT_VERSION {
        command.arg("--diff-merges=first-parent");
    }
    command.args([commit, "--"]);
    let ran = runner::run(command, Vec::new(), limits, output)?.checked(Classifier::General)?;
    if ran.stdout.is_empty() {
        return Err(GitError::new(ErrorCode::NotFound));
    }
    parse_details(&String::from_utf8_lossy(&ran.stdout)).ok_or(GitError::new(ErrorCode::Failed))
}

fn parse_details(text: &str) -> Option<Details> {
    let mut parts = text.splitn(4, '\0');
    let mut fields = parts.next()?.splitn(8, '\n');
    let commit = fields.next().filter(|name| command::is_object_name(name))?;
    let parents = fields.next()?.split_whitespace();
    let details = Details {
        commit: commit.to_owned(),
        parents: parents.map(str::to_owned).collect(),
        author_name: cut(fields.next()?, NAME_LIMIT).0,
        author_email: cut(fields.next()?, NAME_LIMIT).0,
        author_time: fields.next()?.parse().ok()?,
        committer_name: cut(fields.next()?, NAME_LIMIT).0,
        committer_email: cut(fields.next()?, NAME_LIMIT).0,
        commit_time: fields.next()?.parse().ok()?,
        message: String::new(),
        message_cut: false,
        notes: None,
        statistics: None,
    };
    let notes = cut(parts.next()?.trim_end(), NOTES_LIMIT).0;
    let message = parts.next()?;
    let (message, message_cut) = cut(message.strip_suffix('\n').unwrap_or(message), MESSAGE_LIMIT);
    Some(Details {
        message,
        message_cut,
        notes: (!notes.is_empty()).then_some(notes),
        statistics: shortstat(parts.next()?.as_bytes()),
        ..details
    })
}

/// A tag. A lightweight one names a commit itself; an annotated one has an object of its own.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Tag {
    pub(super) object: String,
    /// The commit it leads to.
    pub(super) commit: String,
    pub(super) annotation: Option<Annotation>,
}

/// What an annotated tag says.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) struct Annotation {
    /// An old tag may name no one, nor a time.
    pub(super) tagger_name: String,
    pub(super) tagger_email: String,
    /// Seconds since the Unix epoch.
    pub(super) time: Option<i64>,
    /// The raw message without its signature and its last line end, cut to 64 KiB.
    pub(super) message: String,
    pub(super) message_cut: bool,
}

/// `git.tag-details` of the tag with the full name `name`; `not-found` when there is none, or when
/// it leads to no commit.
pub(super) fn tag(
    found: &Found,
    name: &str,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Tag, GitError> {
    let mut command = found.command(Access::Read, None);
    command.args(["-c", "i18n.logOutputEncoding=UTF-8", "for-each-ref", TAG]);
    command.arg("--").arg(name);
    let ran = runner::run(command, Vec::new(), limits, output)?.checked(Classifier::General)?;
    let text = String::from_utf8_lossy(&ran.stdout);
    let fields = text.split('\0').collect::<Vec<_>>();
    // The name also matches references in a folder of that name, which Git ends with a line each.
    fields
        .chunks_exact(TAG_FIELDS)
        .find(|fields| fields[0].trim_start_matches('\n') == name)
        .and_then(parse_tag)
        .ok_or(GitError::new(ErrorCode::NotFound))
}

fn parse_tag(fields: &[&str]) -> Option<Tag> {
    let [
        _,
        kind,
        object,
        peeled_kind,
        peeled,
        tagger,
        email,
        time,
        signature,
        contents,
    ] = fields
    else {
        return None;
    };
    let commit = match (*kind, *peeled_kind) {
        ("commit", _) => object,
        (_, "commit") => peeled,
        _ => return None,
    };
    let annotation = (*kind == "tag").then(|| {
        let message = contents.strip_suffix(signature).unwrap_or(contents);
        let (message, message_cut) =
            cut(message.strip_suffix('\n').unwrap_or(message), MESSAGE_LIMIT);
        let email = email.strip_prefix('<').unwrap_or(email);
        Annotation {
            tagger_name: cut(tagger, NAME_LIMIT).0,
            tagger_email: cut(email.strip_suffix('>').unwrap_or(email), NAME_LIMIT).0,
            time: time.parse().ok(),
            message,
            message_cut,
        }
    });
    Some(Tag {
        object: (*object).to_owned(),
        commit: (*commit).to_owned(),
        annotation,
    })
}

/// What a commit must meet, all of it.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(super) struct Search {
    /// Its message holds this.
    pub(super) text: Option<String>,
    /// Its author's name or address holds this.
    pub(super) author: Option<String>,
    /// It changes a file this stands for, as [`searched_paths`] reads it.
    pub(super) path: Option<String>,
    /// It was committed at this time or later, in milliseconds since the Unix epoch.
    pub(super) since: Option<i64>,
    /// It was committed at this time or earlier.
    pub(super) until: Option<i64>,
    /// `text` and `author` are extended regular expressions.
    pub(super) regex: bool,
    pub(super) case_sensitive: bool,
    /// Look for part of a path in the files there are now alone.
    pub(super) quick: bool,
    /// Where to search from; none searches every branch, remote branch and tag, and HEAD.
    pub(super) revisions: Vec<String>,
    pub(super) limit: usize,
    pub(super) skip: u64,
}

/// `git.find-commits`: the names of one page, the newest first, and whether others may follow.
pub(super) fn find(
    found: &Found,
    search: &Search,
    limits: &Limits,
    output: &Mutex<GitOutput>,
) -> Result<Paged<(Vec<String>, bool)>, GitError> {
    let nothing = Paged {
        start: search.skip,
        value: (Vec::new(), false),
    };
    if search.skip > SKIP_LIMIT {
        return Ok(nothing);
    }
    let mut input = lines(&search.revisions)?;
    if let Some(path) = &search.path {
        if path.contains('\n') {
            return Err(GitError::new(ErrorCode::InvalidRequest));
        }
        let pathspecs = if search.quick {
            searched_paths::present(found, path, search.case_sensitive, limits, output)?
        } else {
            vec![searched_paths::every(found, path, search.case_sensitive)]
        };
        if pathspecs.is_empty() {
            return Ok(nothing);
        }
        input.extend_from_slice(b"--\n");
        for pathspec in pathspecs {
            input.extend_from_slice(pathspec.as_bytes());
            input.push(b'\n');
        }
    }
    let mut command = log(found);
    command.arg("--format=%H");
    if let Some(text) = &search.text {
        command.arg(format!("--grep={text}"));
    }
    if let Some(author) = &search.author {
        command.arg(format!("--author={author}"));
    }
    command.arg(if search.regex {
        "--extended-regexp"
    } else {
        "--fixed-strings"
    });
    if !search.case_sensitive {
        command.arg("--regexp-ignore-case");
    }
    // Git counts seconds, in an `int`.
    let most = i64::from(i32::MAX);
    if let Some(since) = search.since {
        let seconds = since.div_euclid(1000) + i64::from(since.rem_euclid(1000) > 0);
        command.arg(format!("--max-age={}", seconds.clamp(0, most)));
    }
    if let Some(until) = search.until.map(|until| until.div_euclid(1000))
        && until < most
    {
        command.arg(format!("--min-age={}", until.max(0)));
    }
    command.arg(format!("--max-count={}", search.limit.saturating_add(1)));
    command.arg(format!("--skip={}", search.skip));
    if search.revisions.is_empty() {
        command.args(["--branches", "--remotes", "--tags", "HEAD"]);
    }
    command.args(["--stdin", "--"]);
    let ran = runner::run(command, input, limits, output)?.checked(Classifier::General)?;
    let listed = String::from_utf8_lossy(&ran.stdout);
    let mut commits = listed.lines().map(str::to_owned).collect::<Vec<_>>();
    let more = commits.len() > search.limit;
    commits.truncate(search.limit);
    Ok(Paged {
        start: search.skip,
        value: (commits, more),
    })
}

/// `git log` that passes over names that name nothing.
fn log(found: &Found) -> Command {
    let mut command = found.command(Access::Read, None);
    command.args(["-c", "i18n.logOutputEncoding=UTF-8"]);
    command.args(["log", "--no-show-signature", "--ignore-missing"]);
    command
}

/// Revisions as Git reads them from its standard input, none of them an option.
fn lines(revisions: &[String]) -> Result<Vec<u8>, GitError> {
    let mut lines = Vec::new();
    for revision in revisions {
        if !walkable(revision) {
            return Err(GitError::new(ErrorCode::InvalidRequest));
        }
        lines.extend_from_slice(revision.as_bytes());
        lines.push(b'\n');
    }
    Ok(lines)
}
