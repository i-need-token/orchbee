//! Reads the rows of one small table in an SQLite database another process may be writing, by
//! SQLite's documented file format (<https://www.sqlite.org/fileformat2.html>): the table's root
//! page from the schema on page 1, then the pages below it, each as the last transaction the
//! write-ahead log holds whole left it. It takes no lock and never writes, so a read a checkpoint
//! overtakes can fail or see the table as it was; the caller reads again. A value that continues on
//! overflow pages reads as absent, and so does all of a database that is not UTF-8.

use std::{
    collections::HashMap,
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::Path,
};

/// The most pages of a table read, which bounds a damaged table that leads back to itself.
const MAXIMUM_PAGES: usize = 1024;
/// The most bytes of a write-ahead log read; a longer one is no conversation's.
const MAXIMUM_LOG_BYTES: u64 = 256 * 1024 * 1024;
const FILE_HEADER_BYTES: usize = 100;
const LOG_HEADER_BYTES: usize = 32;
const FRAME_HEADER_BYTES: usize = 24;

/// One value of a row.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(super) enum Value {
    Integer(i64),
    /// A text's UTF-8 or a blob.
    Bytes(Vec<u8>),
    /// Null, a real number, or a value that is not whole on the row's own page.
    Other,
}

/// The rows of the table `name` in the database at `path`, by their row IDs in order; none where
/// the database has no such table.
pub(super) fn rows(path: &Path, name: &str) -> io::Result<Vec<Vec<Value>>> {
    let mut database = Database::open(path)?;
    let schema = database.table(1)?;
    let root = schema.iter().find_map(|row| match row.as_slice() {
        [
            Value::Bytes(kind),
            Value::Bytes(named),
            _,
            Value::Integer(root),
            ..,
        ] if kind == b"table" && named == name.as_bytes() => u32::try_from(*root).ok(),
        _ => None,
    });
    root.map_or_else(|| Ok(Vec::new()), |root| database.table(root))
}

struct Database {
    file: File,
    page_bytes: usize,
    /// The bytes of a page that hold content, before those SQLite reserves at its end.
    usable: usize,
    /// The write-ahead log, and where in it the latest whole copy of each page it holds starts.
    log: Vec<u8>,
    logged: HashMap<u32, usize>,
}

impl Database {
    fn open(path: &Path) -> io::Result<Self> {
        let mut file = File::open(path)?;
        let mut header = [0; FILE_HEADER_BYTES];
        file.read_exact(&mut header)?;
        let page_bytes = match u16::from_be_bytes([header[16], header[17]]) {
            1 => 65_536,
            bytes => usize::from(bytes),
        };
        let utf8 = number(&header, 56, 4)? <= 1;
        if !header.starts_with(b"SQLite format 3\0") || page_bytes < 512 || !utf8 {
            return Err(damaged());
        }
        let mut log = Vec::new();
        let mut name = path.as_os_str().to_owned();
        name.push("-wal");
        match File::open(name) {
            Ok(file) => {
                file.take(MAXIMUM_LOG_BYTES).read_to_end(&mut log)?;
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) => return Err(error),
        }
        let logged = logged_pages(&log, page_bytes).unwrap_or_default();
        Ok(Self {
            file,
            page_bytes,
            usable: page_bytes - usize::from(header[20]),
            log,
            logged,
        })
    }

    fn page(&mut self, page: u32) -> io::Result<Vec<u8>> {
        if let Some(start) = self.logged.get(&page) {
            return Ok(slice(&self.log, *start, self.page_bytes)?.to_vec());
        }
        let before = page.checked_sub(1).ok_or_else(damaged)?;
        self.file
            .seek(SeekFrom::Start(u64::from(before) * self.page_bytes as u64))?;
        let mut bytes = vec![0; self.page_bytes];
        self.file.read_exact(&mut bytes)?;
        Ok(bytes)
    }

    /// The rows of the table whose root page is `root`.
    fn table(&mut self, root: u32) -> io::Result<Vec<Vec<Value>>> {
        let mut rows = Vec::new();
        let mut waiting = vec![root];
        let mut read = 0;
        while let Some(number_of) = waiting.pop() {
            read += 1;
            if read > MAXIMUM_PAGES {
                return Err(damaged());
            }
            let page = self.page(number_of)?;
            let start = if number_of == 1 { FILE_HEADER_BYTES } else { 0 };
            let cells = number(&page, start + 3, 2)?;
            let interior = match slice(&page, start, 1)? {
                [0x05] => true,
                [0x0d] => false,
                _ => return Err(damaged()),
            };
            let pointers = start + if interior { 12 } else { 8 };
            let mut below = Vec::new();
            for cell in 0..cells {
                let at = number(&page, pointers + 2 * cell, 2)?;
                if interior {
                    below.push(number(&page, at, 4)? as u32);
                } else {
                    rows.push(self.row(&page, at)?);
                }
            }
            if interior {
                below.push(number(&page, start + 8, 4)? as u32);
            }
            // The leftmost page below comes next, so the rows stay in order.
            waiting.extend(below.into_iter().rev());
        }
        Ok(rows)
    }

    /// The row whose cell on the leaf page `page` starts at `at`.
    fn row(&self, page: &[u8], at: usize) -> io::Result<Vec<Value>> {
        let (length, at) = varint(page, at)?;
        let (_, at) = varint(page, at)?;
        let length = usize::try_from(length).map_err(|_| damaged())?;
        // What a page keeps of a longer row, the rest of which lies on overflow pages.
        let most = self.usable - 35;
        let kept = if length <= most {
            length
        } else {
            let least = (self.usable - 12) * 32 / 255 - 23;
            let kept = least + (length - least) % (self.usable - 4);
            if kept <= most { kept } else { least }
        };
        let row = slice(page, at, kept)?;
        let (header, mut at) = varint(row, 0)?;
        let mut body = usize::try_from(header).map_err(|_| damaged())?;
        let mut values = Vec::new();
        while at < header as usize {
            let (kind, next) = varint(row, at)?;
            at = next;
            let bytes = match kind {
                0 | 8 | 9 => 0,
                1..=4 => kind,
                5 => 6,
                6 | 7 => 8,
                12.. => (kind - 12) / 2,
                _ => return Err(damaged()),
            };
            let bytes = usize::try_from(bytes).map_err(|_| damaged())?;
            let value = body
                .checked_add(bytes)
                .and_then(|end| row.get(body..end))
                .map(<[u8]>::to_vec);
            values.push(match (kind, value) {
                (8 | 9, _) => Value::Integer(i64::from(kind == 9)),
                (1..=6, Some(value)) => Value::Integer(signed(&value)),
                (12.., Some(value)) => Value::Bytes(value),
                _ => Value::Other,
            });
            body = body.saturating_add(bytes);
        }
        Ok(values)
    }
}

/// Where in the write-ahead log `log` the latest copy of each page starts that a whole transaction
/// left there: frames count while their salts are the log's and their running checksum holds, up to
/// the last one that ends a transaction.
fn logged_pages(log: &[u8], page_bytes: usize) -> io::Result<HashMap<u32, usize>> {
    let header = slice(log, 0, LOG_HEADER_BYTES)?;
    let big_endian = match number(header, 0, 4)? {
        0x377f_0682 => false,
        0x377f_0683 => true,
        _ => return Err(damaged()),
    };
    let mut sum = checksum(&header[..24], (0, 0), big_endian);
    if number(header, 8, 4)? != page_bytes || !matches_sum(&header[24..], sum) {
        return Err(damaged());
    }
    let mut logged = HashMap::new();
    let mut transaction = Vec::new();
    let mut at = LOG_HEADER_BYTES;
    while let Ok(frame) = slice(log, at, FRAME_HEADER_BYTES + page_bytes) {
        let (head, page) = frame.split_at(FRAME_HEADER_BYTES);
        sum = checksum(page, checksum(&head[..8], sum, big_endian), big_endian);
        if head[8..16] != header[16..24] || !matches_sum(&head[16..], sum) {
            break;
        }
        transaction.push((number(head, 0, 4)? as u32, at + FRAME_HEADER_BYTES));
        if number(head, 4, 4)? != 0 {
            logged.extend(transaction.drain(..));
        }
        at += frame.len();
    }
    Ok(logged)
}

/// SQLite's running checksum of a write-ahead log over `bytes`, whole pairs of 32-bit words.
fn checksum(bytes: &[u8], (mut first, mut second): (u32, u32), big_endian: bool) -> (u32, u32) {
    let word = |bytes: &[u8]| {
        let bytes = [bytes[0], bytes[1], bytes[2], bytes[3]];
        if big_endian {
            u32::from_be_bytes(bytes)
        } else {
            u32::from_le_bytes(bytes)
        }
    };
    for pair in bytes.chunks_exact(8) {
        first = first.wrapping_add(word(&pair[..4])).wrapping_add(second);
        second = second.wrapping_add(word(&pair[4..])).wrapping_add(first);
    }
    (first, second)
}

fn matches_sum(stored: &[u8], (first, second): (u32, u32)) -> bool {
    stored[..4] == first.to_be_bytes() && stored[4..8] == second.to_be_bytes()
}

/// The big-endian number of `bytes` bytes, at most 4, at `at`.
fn number(page: &[u8], at: usize, bytes: usize) -> io::Result<usize> {
    let digits = slice(page, at, bytes)?;
    Ok(digits
        .iter()
        .fold(0, |number, byte| number << 8 | usize::from(*byte)))
}

/// A big-endian two's complement number of 1 to 8 bytes.
fn signed(bytes: &[u8]) -> i64 {
    let negative = bytes.first().is_some_and(|byte| byte & 0x80 != 0);
    bytes
        .iter()
        .fold(if negative { -1 } else { 0 }, |number, byte| {
            number << 8 | i64::from(*byte)
        })
}

/// The variable-length number at `at`, and where it ends.
fn varint(bytes: &[u8], at: usize) -> io::Result<(u64, usize)> {
    let mut number = 0_u64;
    for index in 0..9 {
        let byte = *bytes.get(at + index).ok_or_else(damaged)?;
        if index == 8 {
            return Ok((number << 8 | u64::from(byte), at + 9));
        }
        number = number << 7 | u64::from(byte & 0x7f);
        if byte & 0x80 == 0 {
            return Ok((number, at + index + 1));
        }
    }
    Err(damaged())
}

fn slice(bytes: &[u8], at: usize, length: usize) -> io::Result<&[u8]> {
    at.checked_add(length)
        .and_then(|end| bytes.get(at..end))
        .ok_or_else(damaged)
}

fn damaged() -> io::Error {
    io::ErrorKind::InvalidData.into()
}
