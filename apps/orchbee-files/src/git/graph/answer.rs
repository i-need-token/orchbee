//! The text of an answer: a whole graph, or what differs from an earlier one. It is written member by
//! member into one buffer, since a large repository's takes tens of megabytes, which a tree of values
//! would multiply. The references come last: what they lead to is read while the walk runs.

use super::{
    Source,
    listing::{Head, Reference, References},
    logs::{Stash, Visit},
    memory::Answer,
    walk::{Bounds, Elsewhere, Rows},
};
use crate::git::{errors::GitError, reads::Remote};
use orchbee_files_protocol::{ErrorCode, GitName, Text};
use serde::Serialize;

/// The most commits told as a difference; for more, the whole graph costs no more to tell.
const NEW_COMMITS: usize = 50_000;

/// What an answer tells besides its commits, its references and the remotes.
pub(super) struct Told<'a> {
    pub(super) state: &'a str,
    pub(super) head: &'a Head,
    /// Whether there are more references than it lists.
    pub(super) truncated: bool,
    pub(super) stashes: &'a [Stash],
    pub(super) visited: Vec<Visit>,
    pub(super) shallow: bool,
}

/// An earlier answer, to tell only what differs from it.
pub(super) struct Before<'a> {
    pub(super) answer: &'a Answer,
    /// Those it listed.
    pub(super) references: References<'a>,
}

impl Told<'_> {
    /// The whole graph: the commits, `most` of them, that `starts` lead to.
    pub(super) fn whole(
        &self,
        source: &Source<'_>,
        starts: &[&str],
        most: usize,
        bytes: u64,
    ) -> Result<Written, GitError> {
        let mut written = self.open("graph")?;
        let mut input = Vec::new();
        lines(&mut input, "", starts.iter().copied());
        let bounds = Bounds {
            commits: most,
            bytes,
        };
        // A reference may name a commit that is gone, which leaves the others to show.
        let options = ["--ignore-missing"];
        let more = written.commits(source, &options, input, bounds, Elsewhere::Unreached)?;
        written.member("more", &more)?;
        Ok(written)
    }

    /// What `starts` lead to and `before` did not, or none when that is too much to tell. Git fails
    /// when it no longer has an object `before` named, and must not ignore that: it would list
    /// commits that the earlier answer held as new.
    pub(super) fn since(
        &self,
        source: &Source<'_>,
        starts: &[&str],
        before: &Before<'_>,
        bytes: u64,
    ) -> Result<Option<Written>, GitError> {
        let answer = before.answer;
        let reached = tips(&answer.head, &before.references, &answer.stashes.1);
        let mut written = self.open("changes")?;
        written.member("base", &answer.state)?;
        let mut new = starts
            .iter()
            .copied()
            .filter(|start| reached.binary_search(start).is_err())
            .peekable();
        let mut input = Vec::new();
        if new.peek().is_some() {
            lines(&mut input, "", new);
            lines(&mut input, "^", reached);
        }
        let bounds = Bounds {
            commits: NEW_COMMITS,
            bytes,
        };
        let more = written.commits(source, &[], input, bounds, Elsewhere::Named)?;
        Ok((!more).then_some(written))
    }

    fn open(&self, kind: &str) -> Result<Written, GitError> {
        let mut written = Written(vec![b'{']);
        written.member("kind", kind)?;
        written.member("state", self.state)?;
        written.member("head", self.head)?;
        written.member("refsTruncated", &self.truncated)?;
        written.member("stashes", self.stashes)?;
        written.member("visited", &self.visited)?;
        written.member("shallow", &self.shallow)?;
        Ok(written)
    }
}

/// Every object an answer names whose commits it tells, in name order: what its walk starts from,
/// so a Client can always tell which commits something still reaches.
pub(super) fn tips<'a>(
    head: &'a Head,
    references: &References<'a>,
    stashes: &'a [Stash],
) -> Vec<&'a str> {
    let mut tips = head
        .commit
        .as_deref()
        .into_iter()
        .chain(references.listed.iter().map(Reference::object))
        .chain(stashes.iter().map(|stash| stash.base.as_str()))
        .collect::<Vec<_>>();
    tips.sort_unstable();
    tips.dedup();
    tips
}

/// Adds a line for each of `names`, with `mark` before it.
fn lines<'a>(input: &mut Vec<u8>, mark: &str, names: impl IntoIterator<Item = &'a str>) {
    for name in names {
        for part in [mark, name, "\n"] {
            input.extend_from_slice(part.as_bytes());
        }
    }
}

/// An answer's JSON object as far as it is written.
pub(super) struct Written(Vec<u8>);

impl Written {
    /// Begins the member `name` and gives the text its value goes to.
    fn begin(&mut self, name: &str) -> &mut Vec<u8> {
        if self.0.len() > 1 {
            self.0.push(b',');
        }
        self.0.push(b'"');
        self.0.extend_from_slice(name.as_bytes());
        self.0.extend_from_slice(b"\":");
        &mut self.0
    }

    fn member(&mut self, name: &str, value: &(impl Serialize + ?Sized)) -> Result<(), GitError> {
        serde_json::to_writer(self.begin(name), value).map_err(|_| GitError::new(ErrorCode::Failed))
    }

    /// Adds the commits that the lines of `input` lead to; whether there are more than `bounds`
    /// admits.
    fn commits(
        &mut self,
        source: &Source<'_>,
        options: &[&str],
        input: Vec<u8>,
        bounds: Bounds,
        elsewhere: Elsewhere,
    ) -> Result<bool, GitError> {
        let names = self.begin("names");
        names.push(b'"');
        let (rows, more) = if input.is_empty() {
            (Rows::none(), false)
        } else {
            Rows::walk(source, options, input, bounds, names)?
        };
        names.push(b'"');
        rows.write_parents(self.begin("parents"), elsewhere);
        rows.write_times(self.begin("times"));
        Ok(more)
    }

    /// The finished text, with `references`, or those that differ from `before`'s, and `remotes`.
    pub(super) fn finish(
        mut self,
        references: &References<'_>,
        before: Option<&Before<'_>>,
        remotes: &[Remote],
    ) -> Result<Vec<u8>, GitError> {
        let listed = &references.listed;
        if let Some(Before {
            references: before, ..
        }) = before
        {
            let changed =
                |reference: &&Reference<'_>| before.find(reference.name) != Some(*reference);
            self.member("refs", &listed.iter().filter(changed).collect::<Vec<_>>())?;
            let removed = before.listed.iter().map(|reference| reference.name);
            let removed = removed.filter(|name| references.find(name).is_none());
            self.member("removed", &removed.collect::<Vec<_>>())?;
        } else {
            self.member("refs", listed)?;
        }
        let remotes = remotes.iter().filter_map(|remote| {
            Some(RemoteTold {
                name: GitName::new(remote.name.as_str()).ok()?,
                fetch_url: remote
                    .fetch_url
                    .as_deref()
                    .and_then(|url| Text::new(url).ok()),
                push_url: remote
                    .push_url
                    .as_deref()
                    .and_then(|url| Text::new(url).ok()),
                head: references
                    .defaults
                    .iter()
                    .find(|(name, _)| *name == remote.name)
                    .map(|(_, head)| *head),
            })
        });
        self.member("remotes", &remotes.collect::<Vec<_>>())?;
        self.0.push(b'}');
        Ok(self.0)
    }
}

/// A remote, as an answer lists it.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RemoteTold<'a> {
    name: GitName,
    #[serde(skip_serializing_if = "Option::is_none")]
    fetch_url: Option<Text<1, 4096>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    push_url: Option<Text<1, 4096>>,
    /// The full name of its default branch here.
    #[serde(skip_serializing_if = "Option::is_none")]
    head: Option<&'a str>,
}
