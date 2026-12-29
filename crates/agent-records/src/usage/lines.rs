//! The whole lines of a record from where its last reading stopped, packed records unpacked as
//! they are read.

use super::Watch;
use ruzstd::decoding::StreamingDecoder;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use std::{
    ffi::OsStr,
    fs::File,
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::atomic::Ordering,
};

const PACKED: &str = "zst";
const BUFFER_BYTES: usize = 256 * 1024;
/// A longer line is skipped: no answer's line comes near it.
const MAXIMUM_LINE_BYTES: u64 = 64 * 1024 * 1024;
/// The most bytes before a place that tell whether the record still goes on from it.
const TAIL_BYTES: usize = 64;

/// Where a reading stopped.
#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub struct Place {
    /// The bytes read, unpacked and up to the end of a whole line.
    pub offset: u64,
    /// How many of them, at the end of that line, `tail` was made of.
    length: u8,
    tail: u64,
}

impl Place {
    /// A place in the midst of a record, where what follows up to the end of the line says nothing.
    pub(super) const fn midst(offset: u64) -> Self {
        Self {
            offset,
            length: 0,
            tail: 0,
        }
    }
}

/// `path` as it is named while the record is not packed.
pub(super) fn unpacked(path: &Path) -> PathBuf {
    if packed(path) {
        path.with_extension("")
    } else {
        path.to_owned()
    }
}

pub(super) fn packed(path: &Path) -> bool {
    path.extension() == Some(OsStr::new(PACKED))
}

/// A record's file, whose reads count for the one that watches.
struct Counted<'a> {
    file: File,
    watch: &'a Watch,
}

impl Read for Counted<'_> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        let read = self.file.read(buffer)?;
        let bytes = u64::try_from(read).unwrap_or(0);
        self.watch.read.fetch_add(bytes, Ordering::Relaxed);
        Ok(read)
    }
}

/// The unpacked bytes of `path` after its first `offset`.
fn open<'a>(path: &Path, offset: u64, watch: &'a Watch) -> io::Result<Box<dyn BufRead + 'a>> {
    let mut file = File::open(path)?;
    if !packed(path) {
        file.seek(SeekFrom::Start(offset))?;
        let counted = Counted { file, watch };
        return Ok(Box::new(BufReader::with_capacity(BUFFER_BYTES, counted)));
    }
    let source = BufReader::with_capacity(BUFFER_BYTES, Counted { file, watch });
    let decoder = StreamingDecoder::new(source).map_err(io::Error::other)?;
    let mut reader = BufReader::with_capacity(BUFFER_BYTES, decoder);
    io::copy(&mut (&mut reader).take(offset), &mut io::sink())?;
    Ok(Box::new(reader))
}

/// Whether `path` still holds before `place` what it held when it was read: an Agent may write a
/// record anew.
pub(super) fn goes_on(path: &Path, place: &Place) -> io::Result<bool> {
    if place.length == 0 {
        return Ok(true);
    }
    let Some(start) = place.offset.checked_sub(u64::from(place.length)) else {
        return Ok(false);
    };
    let mut tail = vec![0; usize::from(place.length)];
    match open(path, start, &Watch::default())?.read_exact(&mut tail) {
        Ok(()) => Ok(hash(&tail) == place.tail),
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => Ok(false),
        Err(error) => Err(error),
    }
}

/// Gives each whole line of `path` after `place` to `line` and moves `place` past it, until the
/// last whole line or `watch` ends the reading. A line that is not UTF-8 is passed over.
pub(super) fn read(
    path: &Path,
    place: &mut Place,
    watch: &Watch,
    mut line: impl FnMut(&str),
) -> io::Result<()> {
    let mut reader = open(path, place.offset, watch)?;
    let mut bytes = Vec::new();
    while !watch.stopped() {
        bytes.clear();
        let mut length = (&mut reader)
            .take(MAXIMUM_LINE_BYTES)
            .read_until(b'\n', &mut bytes)?;
        let whole = bytes.last() == Some(&b'\n');
        if !whole {
            if bytes.len() < usize::try_from(MAXIMUM_LINE_BYTES).unwrap_or(usize::MAX) {
                break;
            }
            length += reader.skip_until(b'\n')?;
        }
        if whole && let Ok(text) = std::str::from_utf8(&bytes) {
            line(text);
        }
        let tail = if whole {
            &bytes[bytes.len().saturating_sub(TAIL_BYTES)..]
        } else {
            &[]
        };
        *place = Place {
            offset: place.offset + u64::try_from(length).unwrap_or(0),
            length: u8::try_from(tail.len()).unwrap_or(0),
            tail: hash(tail),
        };
    }
    Ok(())
}

/// Parses `line` when it holds every one of `marks`, which is far quicker to see.
pub(super) fn parsed<T: DeserializeOwned>(line: &str, marks: &[&str]) -> Option<T> {
    let marked = marks.iter().all(|mark| line.contains(mark));
    marked.then(|| serde_json::from_str(line).ok()).flatten()
}

/// All of the record at `path`, for an Agent that writes it anew each time.
pub(super) fn whole(path: &Path, place: &mut Place, watch: &Watch) -> io::Result<Vec<u8>> {
    let whole = bounded(path, MAXIMUM_LINE_BYTES)?;
    let length = u64::try_from(whole.len()).unwrap_or(0);
    watch.read.fetch_add(length, Ordering::Relaxed);
    *place = Place {
        offset: length,
        ..Place::default()
    };
    Ok(whole)
}

/// The file at `path`, which may hold `most` bytes.
pub(super) fn bounded(path: &Path, most: u64) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    File::open(path)?.take(most + 1).read_to_end(&mut bytes)?;
    if u64::try_from(bytes.len()).is_ok_and(|length| length <= most) {
        Ok(bytes)
    } else {
        Err(io::ErrorKind::FileTooLarge.into())
    }
}

/// The names that lead from the folder named `folder` to `path`, its own last.
pub(super) fn below<'a>(path: &'a Path, folder: &str) -> Vec<&'a str> {
    let names = path.iter().rev().map_while(OsStr::to_str);
    let mut names: Vec<&str> = names.take_while(|name| *name != folder).collect();
    names.reverse();
    names
}

/// 64-bit FNV-1a, the same in every build.
pub(super) fn hash<'a>(bytes: impl IntoIterator<Item = &'a u8>) -> u64 {
    bytes.into_iter().fold(0xcbf2_9ce4_8422_2325, |hash, byte| {
        (hash ^ u64::from(*byte)).wrapping_mul(0x0100_0000_01b3)
    })
}
