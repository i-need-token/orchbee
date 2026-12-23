//! A walk's commits, read while Git writes them. Each name goes straight into the answer's text, so
//! a history of hundreds of thousands of commits is held once; a parent is told as a row once every
//! row is known, since a commit whose clock was wrong may come after its parent.

use super::{MAXIMUM_SECONDS, Source};
use crate::git::{
    errors::{Classifier, GitError},
    runner::{self, Flow},
};
use orchbee_files_protocol::ErrorCode;
use std::io::Write as _;

/// A place of [`Rows::places`] that holds no row.
const FREE: u32 = u32::MAX;

/// What ends a walk early.
#[derive(Clone, Copy)]
pub(super) struct Bounds {
    /// The most commits it lists.
    pub(super) commits: usize,
    /// The most bytes the answer may take.
    pub(super) bytes: u64,
}

/// How an answer writes a parent that is none of its rows.
#[derive(Clone, Copy, Eq, PartialEq)]
pub(super) enum Elsewhere {
    /// The walk did not reach it: `null`.
    Unreached,
    /// An earlier answer may hold it: its full name.
    Named,
}

/// The commits of one walk, whose names the answer's text holds from `start` on.
pub(super) struct Rows {
    start: usize,
    /// The digits of a name, 40 or 64; 0 before the first row.
    digits: usize,
    /// The names of each row's parents, one row's after another's.
    parents: Vec<u8>,
    /// How many of `parents` belong to the rows up to each one.
    ends: Vec<u32>,
    /// When each row was committed, in seconds.
    times: Vec<i64>,
}

impl Rows {
    /// No commits, for a walk with nowhere to start.
    pub(super) const fn none() -> Self {
        Self {
            start: 0,
            digits: 0,
            parents: Vec::new(),
            ends: Vec::new(),
            times: Vec::new(),
        }
    }

    /// Runs `rev-list` from the revisions in `input`, one on each line, and adds the names of the
    /// commits it lists to `text`; also whether there are more commits than the walk may list.
    pub(super) fn walk(
        source: &Source<'_>,
        options: &[&str],
        input: Vec<u8>,
        bounds: Bounds,
        text: &mut Vec<u8>,
    ) -> Result<(Self, bool), GitError> {
        let mut command = source.command();
        // No option that orders: each of them makes Git read all of history before it lists the
        // first commit unless the repository has a commit-graph file.
        command
            .args(["rev-list", "--parents", "--timestamp"])
            .args(options)
            .arg(format!("--max-count={}", bounds.commits.saturating_add(1)))
            .arg("--stdin");
        let mut rows = Self {
            start: text.len(),
            ..Self::none()
        };
        let (mut more, mut over) = (false, false);
        let mut begun = Vec::new();
        let ran = runner::stream(command, input, source.limits, source.output, |piece| {
            let mut rest = piece;
            while let Some(end) = rest.iter().position(|byte| *byte == b'\n') {
                if rows.times.len() == bounds.commits {
                    more = true;
                    return Flow::Enough;
                }
                let (line, next) = rest.split_at(end);
                let read = if begun.is_empty() {
                    rows.add(line, text)
                } else {
                    begun.extend_from_slice(line);
                    let read = rows.add(&begun, text);
                    begun.clear();
                    read
                };
                if read.is_none() {
                    return Flow::Malformed;
                }
                rest = next.get(1..).unwrap_or_default();
            }
            begun.extend_from_slice(rest);
            if text.len() as u64 > bounds.bytes {
                over = true;
                return Flow::Enough;
            }
            Flow::More
        })?;
        if over {
            return Err(GitError::new(ErrorCode::TooLarge));
        }
        ran.checked(Classifier::General)?;
        Ok((rows, more))
    }

    /// Reads one line: the commit's time in seconds, its name and its parents' names.
    fn add(&mut self, line: &[u8], text: &mut Vec<u8>) -> Option<()> {
        let mut words = line.split(|byte| *byte == b' ');
        let seconds = std::str::from_utf8(words.next()?).ok()?;
        let seconds = seconds.parse::<i64>().unwrap_or(MAXIMUM_SECONDS);
        let name = words.next()?;
        if self.digits == 0 {
            self.digits = Some(name.len()).filter(|digits| matches!(digits, 40 | 64))?;
        }
        text.extend_from_slice(self.checked(name)?);
        for parent in words {
            let parent = self.checked(parent)?;
            self.parents.extend_from_slice(parent);
        }
        let end = self.parents.len() / self.digits;
        self.ends.push(u32::try_from(end).ok()?);
        self.times
            .push(seconds.clamp(-MAXIMUM_SECONDS, MAXIMUM_SECONDS));
        Some(())
    }

    fn checked<'n>(&self, name: &'n [u8]) -> Option<&'n [u8]> {
        (name.len() == self.digits && name.iter().all(u8::is_ascii_hexdigit)).then_some(name)
    }

    /// The name of `row`, which `text` holds.
    fn name<'t>(&self, text: &'t [u8], row: usize) -> &'t [u8] {
        let at = self.start + row * self.digits;
        text.get(at..at + self.digits).unwrap_or_default()
    }

    /// The rows by their names: a table at least twice as large as their number, in which a row is
    /// at the place its name gives or at the first free one after it. It holds no names, so it
    /// takes at most 16 bytes for each commit.
    fn places(&self, text: &[u8]) -> Vec<u32> {
        let mut places = vec![FREE; (self.times.len() * 2).next_power_of_two()];
        for (row, number) in (0..self.times.len()).zip(0_u32..) {
            let mut at = place(self.name(text, row), places.len());
            while places[at] != FREE {
                at = (at + 1) % places.len();
            }
            places[at] = number;
        }
        places
    }

    fn row(&self, places: &[u32], text: &[u8], name: &[u8]) -> Option<usize> {
        let mut at = place(name, places.len());
        while places[at] != FREE {
            let row = usize::try_from(places[at]).ok()?;
            if self.name(text, row) == name {
                return Some(row);
            }
            at = (at + 1) % places.len();
        }
        None
    }

    /// Adds the JSON array of each row's parents to `text`: 0 for none, a parent's row as its
    /// distance from the child's, and an array of those for several.
    pub(super) fn write_parents(&self, text: &mut Vec<u8>, elsewhere: Elsewhere) {
        let places = self.places(text);
        text.push(b'[');
        let mut first = 0;
        for (row, end) in self.ends.iter().enumerate() {
            if row > 0 {
                text.push(b',');
            }
            let end = usize::try_from(*end).unwrap_or(usize::MAX) * self.digits;
            let parents = self.parents.get(first..end).unwrap_or_default();
            first = end;
            let several = parents.len() > self.digits;
            if parents.is_empty() {
                text.push(b'0');
            }
            if several {
                text.push(b'[');
            }
            for (index, parent) in parents.chunks_exact(self.digits).enumerate() {
                if index > 0 {
                    text.push(b',');
                }
                match self.row(&places, text, parent) {
                    // A slice holds at most `isize::MAX` rows, so neither number wraps.
                    Some(parent) => number(text, parent as i64 - row as i64),
                    None if elsewhere == Elsewhere::Named => {
                        text.push(b'"');
                        text.extend_from_slice(parent);
                        text.push(b'"');
                    }
                    None => text.extend_from_slice(b"null"),
                }
            }
            if several {
                text.push(b']');
            }
        }
        text.push(b']');
    }

    /// Adds the JSON array of each row's time to `text`, in seconds since the row before it.
    pub(super) fn write_times(&self, text: &mut Vec<u8>) {
        text.push(b'[');
        let mut before = 0;
        for (row, time) in self.times.iter().enumerate() {
            if row > 0 {
                text.push(b',');
            }
            number(text, time - before);
            before = *time;
        }
        text.push(b']');
    }
}

/// Where a name's row is first looked for among `places`, a power of two of them.
fn place(name: &[u8], places: usize) -> usize {
    // Object names are evenly spread already; the multiplication carries what the digits' other
    // bits hold into the bits that choose.
    let digits = name
        .first_chunk::<8>()
        .map_or(0, |digits| u64::from_le_bytes(*digits));
    let mixed = digits.wrapping_mul(0x9e37_79b9_7f4a_7c15) >> 32;
    usize::try_from(mixed).unwrap_or(0) & (places - 1)
}

/// Adds `number`'s decimal digits to `text`, which takes every write.
fn number(text: &mut Vec<u8>, number: i64) {
    let _ = write!(text, "{number}");
}
