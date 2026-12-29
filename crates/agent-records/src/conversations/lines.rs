//! Reads a record's whole lines: those it gained since the last read, at most a budget at a time,
//! skipping a line too long to hold, or for a list only its first and last ones.

use std::{
    fs::File,
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    path::Path,
};

/// The most bytes one line may hold to be read; a longer one is skipped whole.
const MAXIMUM_LINE_BYTES: usize = 16 * 1024 * 1024;
/// The most bytes one read takes in; the rest waits for the next read.
const READ_BUDGET: u64 = 64 * 1024 * 1024;

/// What a read gives: the record started over, or one whole line without its line end.
pub(super) enum Line<'a> {
    /// The record is shorter than what was read of it: a new one, read from its start.
    Restart,
    Whole(&'a [u8]),
}

/// How far a record was read: to the end of its last whole line, or into a line too long to hold.
#[derive(Debug, Default)]
pub(super) struct Lines {
    offset: u64,
    /// The read ended inside a line too long to hold, which the next read skips to its end.
    skipping: bool,
}

impl Lines {
    /// Gives `each` every whole line `path` gained since the last read. Returns whether the read
    /// reached the record's end, which a line still being written does not hold back.
    pub(super) fn read(&mut self, path: &Path, mut each: impl FnMut(Line<'_>)) -> io::Result<bool> {
        let mut file = File::open(path)?;
        let length = file.metadata()?.len();
        if length < self.offset {
            *self = Self::default();
            each(Line::Restart);
        }
        let left = length - self.offset;
        if left == 0 {
            return Ok(true);
        }
        file.seek(SeekFrom::Start(self.offset))?;
        let mut reader = BufReader::with_capacity(256 * 1024, file.take(left.min(READ_BUDGET)));
        let mut line = Vec::new();
        // The bytes of the line being read so far.
        let mut pending = 0u64;
        loop {
            let buffer = reader.fill_buf()?;
            if buffer.is_empty() {
                break;
            }
            let read = buffer.len();
            match buffer.iter().position(|byte| *byte == b'\n') {
                Some(end) => {
                    if !self.skipping {
                        line.extend_from_slice(&buffer[..end]);
                        let whole = line.strip_suffix(b"\r").unwrap_or(line.as_slice());
                        each(Line::Whole(whole));
                    }
                    reader.consume(end + 1);
                    self.offset += pending + end as u64 + 1;
                    pending = 0;
                    self.skipping = false;
                    line.clear();
                }
                None => {
                    if !self.skipping {
                        line.extend_from_slice(buffer);
                        if line.len() > MAXIMUM_LINE_BYTES {
                            self.skipping = true;
                            line = Vec::new();
                        }
                    }
                    reader.consume(read);
                    pending += read as u64;
                }
            }
        }
        // What a skipped line held so far is passed, so a line longer than a read moves on.
        if self.skipping {
            self.offset += pending;
        }
        Ok(left <= READ_BUDGET)
    }
}

/// Whole lines of a record, each without its line end.
pub(super) type WholeLines = Vec<Vec<u8>>;

/// The whole lines among the first `head` bytes of the file at `path`, and among its last `tail`
/// bytes when it holds more than `head`; a line either cut leaves out is not given.
pub(super) fn ends(path: &Path, head: u64, tail: u64) -> io::Result<(WholeLines, WholeLines)> {
    let mut file = File::open(path)?;
    let length = file.metadata()?.len();
    let mut bytes = Vec::new();
    (&mut file).take(head).read_to_end(&mut bytes)?;
    let first = whole_lines(&bytes, true);
    if length <= head {
        return Ok((first, Vec::new()));
    }
    // Where the first part's last whole line ends: a last part that reaches it starts there.
    let end = bytes
        .iter()
        .rposition(|byte| *byte == b'\n')
        .map_or(0, |at| at as u64 + 1);
    let (start, from_line) = match length.saturating_sub(tail) {
        start if start <= end => (end, true),
        start => (start, false),
    };
    file.seek(SeekFrom::Start(start))?;
    bytes.clear();
    file.take(length - start).read_to_end(&mut bytes)?;
    Ok((first, whole_lines(&bytes, from_line)))
}

/// The lines `bytes` holds whole: each up to a line end, after the first line end unless `from_line`
/// says `bytes` starts a line.
fn whole_lines(bytes: &[u8], from_line: bool) -> WholeLines {
    let mut parts: Vec<&[u8]> = bytes.split(|byte| *byte == b'\n').collect();
    // What follows the last line end is a line still cut.
    parts.pop();
    let skip = usize::from(!from_line);
    parts
        .into_iter()
        .skip(skip)
        .map(|line| line.strip_suffix(b"\r").unwrap_or(line).to_vec())
        .collect()
}
