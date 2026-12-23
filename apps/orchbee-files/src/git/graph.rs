//! `git.graph`: the shape of a repository's history as one snapshot, which a read transfer carries as
//! JSON. One listing of the references names everything an answer tells, and all that is read after it
//! starts from the object names it gave, so the commits, the references and the stashes agree
//! however the repository changes meanwhile.
//!
//! An answer's `state` stands for all of that, so asking again while nothing changed costs only the
//! listing. A Client whose answer is still remembered gets what changed since: the references that
//! differ, and the commits that nothing it listed reached. Any other gets the whole graph, and so
//! does one whose difference Git cannot tell, as once it pruned a commit that answer listed.

mod answer;
mod listing;
mod logs;
mod memory;
mod walk;

pub(super) use memory::Memory;

use super::{
    command::Access,
    discovery::Found,
    errors::GitError,
    history::{self, walkable},
    output::GitOutput,
    ports::ShowRead,
    reads,
    relay::hex,
    runner::Limits,
    show,
};
use answer::{Before, Told, tips};
use listing::{Head, Listing, Reference, References};
use logs::Stash;
use memory::Answer;
use orchbee_files_protocol::ErrorCode;
use sha2::{Digest as _, Sha256};
use std::{
    fs::File,
    io::{Read as _, Seek as _, SeekFrom},
    path::Path,
    process::Command,
    sync::{Arc, Mutex},
    thread,
};

/// Git's seconds are held to the range whose milliseconds JSON carries exactly.
const MAXIMUM_SECONDS: i64 = 9_007_199_254_740;
/// The most references an answer lists.
const REFERENCES: usize = 20_000;
/// The most of a file read to tell whether it changed, far past what any of them holds.
const FILE_BYTES: u64 = 16 * 1024 * 1024;

/// Stands for content, to tell whether it changed.
type Digest = [u8; 32];

/// The repository an answer reads and what its commands run under.
#[derive(Clone, Copy)]
pub(super) struct Source<'a> {
    found: &'a Found,
    version: (u32, u32, u32),
    limits: &'a Limits,
    output: &'a Mutex<GitOutput>,
    /// Whether the repository keeps its references and their logs in tables instead of files.
    reftable: bool,
}

impl<'a> Source<'a> {
    pub(super) fn new(
        found: &'a Found,
        version: (u32, u32, u32),
        limits: &'a Limits,
        output: &'a Mutex<GitOutput>,
    ) -> Self {
        Self {
            found,
            version,
            limits,
            output,
            reftable: found.common_dir.join("reftable").is_dir(),
        }
    }

    fn command(&self) -> Command {
        self.found.command(Access::Read, None)
    }
}

/// What a request asks for.
pub(super) struct Query {
    /// The most commits a whole graph lists.
    pub(super) commits: usize,
    /// The revisions to walk from alone; with none, the walk starts from everything listed.
    pub(super) revisions: Vec<String>,
    /// The state of the answer the Client holds.
    pub(super) state: Option<String>,
}

/// Serves the graph of the repository at `found` through `read`.
pub(super) fn serve(
    found: &Found,
    version: (u32, u32, u32),
    query: &Query,
    memory: &Mutex<Memory>,
    read: Box<dyn ShowRead>,
    output: &Mutex<GitOutput>,
) {
    let limits = Limits::new("graph", history::DEADLINE, read.cancellation());
    let source = Source::new(found, version, &limits, output);
    match content(&source, query, memory, read.limit()) {
        Ok(content) => read.supply(Arc::new(content)),
        Err(error) => show::fail(read, error),
    }
}

/// The answer to `query`, at most `limit` bytes of JSON.
///
/// # Errors
///
/// `invalid-request` for a revision Git would read as an option, `too-large` past `limit`, or how
/// Git failed.
pub(super) fn content(
    source: &Source<'_>,
    query: &Query,
    memory: &Mutex<Memory>,
    limit: u64,
) -> Result<Vec<u8>, GitError> {
    if !query.revisions.iter().all(|revision| walkable(revision)) {
        return Err(GitError::new(ErrorCode::InvalidRequest));
    }
    let (repository, common) = (&source.found.git_dir, &source.found.common_dir);
    // Each file is read before Git reads what it stands for: a change in between then gives the
    // next answer another state instead of hiding behind this one's.
    let shallow = Tail::read(&common.join("shallow"), FILE_BYTES);
    let configuration = Tail::read(&common.join("config"), FILE_BYTES).unwrap_or_default();
    let listing = Listing::read(source)?;
    let toplevel = source.found.toplevel.as_str();
    let references = listing.references(toplevel);
    let head = Head::read(source, &references)?;
    let latest = show::lock(memory).latest(repository);
    let (stash_log, stashes) = stash_log(source, &references, latest.as_deref())?;
    let boundary = shallow.as_ref().map_or(Digest::default(), Tail::digest);
    let edge = digest(
        [boundary.as_slice()]
            .into_iter()
            .chain(references.replaced.iter().map(|part| part.as_bytes())),
    );
    let remotes_mark = configuration.digest();

    let covered = digest(
        [
            repository.as_os_str().as_encoded_bytes(),
            query.commits.to_le_bytes().as_slice(),
            listing.bytes(),
            head.branch.as_deref().unwrap_or_default().as_bytes(),
            head.commit.as_deref().unwrap_or_default().as_bytes(),
            stash_log.as_slice(),
            remotes_mark.as_slice(),
            edge.as_slice(),
        ]
        .into_iter()
        .chain(query.revisions.iter().map(String::as_bytes)),
    );
    let state = format!("g{}", hex(&covered[..20]));
    let held = query.state.as_deref();
    let earlier = held.and_then(|held| show::lock(memory).recall(repository, held));
    if held == Some(state.as_str()) {
        return Ok(br#"{"kind":"unchanged"}"#.to_vec());
    }

    let stashes = match stashes {
        Some(stashes) => stashes,
        None => logs::stashes(source)?,
    };
    let met = latest
        .as_deref()
        .filter(|latest| latest.edge == edge)
        .map(|latest| &latest.listing);
    let listing = if references.listed.len() > REFERENCES {
        // The walk starts from the newest alone, so which those are must be known before.
        listing.complete(source, met)?
    } else {
        listing
    };
    let mut references = listing.references(toplevel);
    let everything = query.revisions.is_empty();
    let mut starts = named(&query.revisions, &head, &references);
    let truncated = references.keep_newest(REFERENCES);
    if everything {
        starts = tips(&head, &references, &stashes);
    }
    let before = earlier
        .as_deref()
        .filter(|earlier| everything && earlier.commits == query.commits && earlier.edge == edge)
        .map(|answer| {
            let mut references = answer.listing.references(toplevel);
            references.keep_newest(REFERENCES);
            Before { answer, references }
        });
    let told = Told {
        state: &state,
        head: &head,
        truncated,
        stashes: &stashes,
        visited: logs::visited(source, &references),
        shallow: shallow.is_some(),
    };
    // A file that the configuration includes may change without it.
    let includes = String::from_utf8_lossy(&configuration.bytes)
        .to_ascii_lowercase()
        .contains("[include");
    let known = latest
        .as_ref()
        .filter(|latest| latest.remotes.0 == remotes_mark && !includes)
        .map(|latest| latest.remotes.1.clone());
    let (written, completed, read) = thread::scope(|scope| {
        let completed = scope.spawn(|| listing.complete(source, met));
        let read = known
            .is_none()
            .then(|| scope.spawn(|| reads::remotes(source.found, source.limits, source.output)));
        let difference = before
            .as_ref()
            .map(|before| told.since(source, &starts, before, limit));
        let written = match difference {
            Some(Ok(Some(written))) => Ok((written, before.as_ref())),
            Some(Err(error)) if error.code == ErrorCode::Cancelled => Err(error),
            _ => told
                .whole(source, &starts, query.commits, limit)
                .map(|written| (written, None)),
        };
        let read = read.map(thread::ScopedJoinHandle::join);
        (written, completed.join(), read)
    });
    let (written, before) = written?;
    let failed = |_| GitError::new(ErrorCode::Failed);
    let listing = completed.map_err(failed)??;
    let mut references = listing.references(toplevel);
    references.keep_newest(REFERENCES);
    let remotes = match (known, read) {
        (Some(known), _) => known,
        (None, Some(read)) => read.map_err(failed)??,
        (None, None) => return Err(GitError::new(ErrorCode::Failed)),
    };
    let content = written.finish(&references, before, &remotes)?;
    if content.len() as u64 > limit {
        return Err(GitError::new(ErrorCode::TooLarge));
    }
    if everything {
        show::lock(memory).keep(Answer {
            repository: repository.clone(),
            state,
            commits: query.commits,
            edge,
            listing,
            head,
            stashes: (stash_log, stashes),
            remotes: (remotes_mark, remotes),
        });
    }
    Ok(content)
}

/// What stands for the stash list, and the list itself where it is known: there is none, the last
/// answer read it from the same log, or, where no file holds the log, Git listed it.
fn stash_log(
    source: &Source<'_>,
    references: &References<'_>,
    latest: Option<&Answer>,
) -> Result<(Digest, Option<Vec<Stash>>), GitError> {
    if !references.stash {
        return Ok((Digest::default(), Some(Vec::new())));
    }
    let log = source.found.common_dir.join("logs/refs/stash");
    if let Some(log) = Tail::read(&log, FILE_BYTES) {
        let mark = log.digest();
        let known = latest
            .filter(|latest| latest.stashes.0 == mark)
            .map(|latest| latest.stashes.1.clone());
        return Ok((mark, known));
    }
    let stashes = logs::stashes(source)?;
    let listed = serde_json::to_vec(&stashes).map_err(|_| GitError::new(ErrorCode::Failed))?;
    Ok((digest([listed.as_slice()]), Some(stashes)))
}

/// Where to walk from for `revisions`. The full name of a reference, and HEAD, mean what the listing
/// gave, and a reference that is not there is left out; Git reads anything else, and leaves out what
/// it does not know.
fn named<'a>(revisions: &'a [String], head: &'a Head, references: &References<'a>) -> Vec<&'a str> {
    revisions
        .iter()
        .filter_map(|revision| {
            if revision == "HEAD" {
                head.commit.as_deref()
            } else if listing::in_namespace(revision) {
                references.find(revision).map(Reference::object)
            } else {
                Some(revision.as_str())
            }
        })
        .collect()
}

/// The digest of `parts`, each with its length, so that no two lists of parts share one.
fn digest<'p>(parts: impl IntoIterator<Item = &'p [u8]>) -> Digest {
    let mut digest = Sha256::new();
    for part in parts {
        digest.update(part.len().to_le_bytes());
        digest.update(part);
    }
    digest.finalize().into()
}

/// The size of a file and the last of its bytes.
#[derive(Default)]
struct Tail {
    size: u64,
    bytes: Vec<u8>,
}

impl Tail {
    /// Reads the last `most` bytes of the file at `path`; none where it cannot be read.
    fn read(path: &Path, most: u64) -> Option<Self> {
        let mut file = File::open(path).ok()?;
        let size = file.metadata().ok()?.len();
        file.seek(SeekFrom::Start(size.saturating_sub(most))).ok()?;
        let mut bytes = Vec::new();
        file.take(most).read_to_end(&mut bytes).ok()?;
        Some(Self { size, bytes })
    }

    fn digest(&self) -> Digest {
        digest([self.size.to_le_bytes().as_slice(), &self.bytes])
    }
}
