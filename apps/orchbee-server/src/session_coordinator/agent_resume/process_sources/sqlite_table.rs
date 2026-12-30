//! Reads the rows of one table, or the last row of a larger one, in an SQLite database another process
//! may be writing, by SQLite's documented file format (<https://www.sqlite.org/fileformat2.html>):
//! the table's root page from the schema on page 1, then the pages below it, each as the last
//! transaction the write-ahead log holds whole left it. It takes no lock, never writes and holds no
//! file open between reads, so a read a checkpoint overtakes can fail or see the table as it was;
//! the caller reads again. All of a database that is not UTF-8 reads as damaged. A table whose
//! columns stand in another order from one database to the next is read by the names its own schema
//! gives them.

use std::{
    borrow::Cow,
    collections::HashMap,
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::Path,
};

/// The most bytes of pages one read takes, those that long rows go on in included: 16,384 pages of
/// the usual 4 KiB. It bounds how long a large table takes, and a damaged one that leads back to
/// itself.
const MAXIMUM_READ_BYTES: usize = 64 * 1024 * 1024;
/// The most pages between a table's root and its rows, which bounds one that leads back to itself.
const MAXIMUM_DEPTH: usize = 20;
/// The most bytes of a row kept; a longer one reads as damaged.
const MAXIMUM_ROW_BYTES: usize = 16 * 1024 * 1024;
/// The most bytes kept of a row read for some columns alone, which hold single words, and of what a
/// row says of its columns.
const MAXIMUM_WORDS_BYTES: usize = 64 * 1024;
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
    /// Null, as an integer primary key reads, which is its row's ID, or a real number.
    Other,
}

/// What was read of a database's write-ahead log, from which the next read goes on.
#[derive(Debug, Default)]
pub(super) struct Log {
    /// The log's header, which another replaces as the log starts anew after a checkpoint.
    header: [u8; LOG_HEADER_BYTES],
    /// Where the last whole transaction ends, and the running checksum there.
    end: u64,
    sum: (u32, u32),
    /// Where the latest copy of each page starts that a whole transaction left there.
    pages: HashMap<u32, u64>,
}

/// The rows of the table `name` in the database at `path`, by their row IDs in order, with what `log`
/// holds of the write-ahead log from the reads before; none where the database has no such table.
pub(super) fn rows(path: &Path, name: &str, log: &mut Log) -> io::Result<Vec<Vec<Value>>> {
    let mut database = Database::open(path, log)?;
    let Some(root) = database.root(name)? else {
        return Ok(Vec::new());
    };
    let mut rows = Vec::new();
    database.table(root, None, |row| rows.push(row))?;
    database.stands()?;
    Ok(rows)
}

/// Gives `each` the values every row of the table `name` in the database at `path` holds in the
/// columns `wanted` names, in that order, with `log` as [`rows`] takes it; what the other columns
/// hold is passed over. A value is none where the row ends before its column, as one written before
/// that was added does. What `each` made of the rows counts only where this returns true: false says
/// that the database has no such table, or that its schema does not tell where each of those columns
/// stands.
pub(super) fn columns<const N: usize>(
    path: &Path,
    name: &str,
    wanted: [&str; N],
    log: &mut Log,
    mut each: impl FnMut([Option<Value>; N]),
) -> io::Result<bool> {
    let mut database = Database::open(path, log)?;
    let Some((root, schema)) = database.schema(name)? else {
        return Ok(false);
    };
    let declared = std::str::from_utf8(&schema).ok().and_then(declared);
    let Some(places) = declared.and_then(|declared| {
        let place = |wanted: &&str| {
            (declared.iter()).position(|column| column.eq_ignore_ascii_case(wanted))
        };
        wanted.iter().map(place).collect::<Option<Vec<_>>>()
    }) else {
        return Ok(false);
    };
    database.table(root, Some(&places), |row| {
        each(std::array::from_fn(|index| row.get(places[index]).cloned()));
    })?;
    database.stands()?;
    Ok(true)
}

/// The last row of the table `name` in the database at `path`, after its row ID, with `log` as
/// [`rows`] takes it; none for a table without one.
pub(super) fn last_row(
    path: &Path,
    name: &str,
    log: &mut Log,
) -> io::Result<Option<(i64, Vec<Value>)>> {
    last(path, name, log, |database, page, at| {
        database.row(page, at, None)
    })
}

/// The row ID alone of the row [`last_row`] finds, whatever the row holds.
pub(super) fn last_id(path: &Path, name: &str, log: &mut Log) -> io::Result<Option<i64>> {
    last(path, name, log, |_, page, at| {
        let (_, at) = varint(page, at)?;
        let (id, _) = varint(page, at)?;
        Ok(id as i64)
    })
}

/// What `read` makes of the last row of the table `name`, whose cell starts at a place on a page.
fn last<T>(
    path: &Path,
    name: &str,
    log: &mut Log,
    read: impl FnOnce(&mut Database<'_>, &[u8], usize) -> io::Result<T>,
) -> io::Result<Option<T>> {
    let mut database = Database::open(path, log)?;
    let Some(root) = database.root(name)? else {
        return Ok(None);
    };
    let Some((page, at)) = database.last(root)? else {
        return Ok(None);
    };
    let found = read(&mut database, &page, at)?;
    database.stands()?;
    Ok(Some(found))
}

struct Database<'a> {
    file: File,
    page_bytes: usize,
    /// The bytes of a page that hold content, before those SQLite reserves at its end.
    usable: usize,
    /// The write-ahead log with what was read of it; none where the database has none.
    log: Option<(File, &'a mut Log)>,
    /// The bytes of the pages read so far.
    read: usize,
}

impl<'a> Database<'a> {
    /// Opens the database at `path`, and reads its write-ahead log on from what `read` holds of it.
    fn open(path: &Path, read: &'a mut Log) -> io::Result<Self> {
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
        let mut name = path.as_os_str().to_owned();
        name.push("-wal");
        let log = match File::open(name) {
            Ok(mut file) => match read.read_on(&mut file, page_bytes) {
                Ok(()) => Some((file, read)),
                // One without a whole header of its own holds nothing.
                Err(error) if ends_or_damaged(&error) => None,
                Err(error) => return Err(error),
            },
            Err(error) if error.kind() == io::ErrorKind::NotFound => None,
            Err(error) => return Err(error),
        };
        Ok(Self {
            file,
            page_bytes,
            usable: page_bytes - usize::from(header[20]),
            log,
            read: 0,
        })
    }

    /// The page `page`, while the pages read stay within [`MAXIMUM_READ_BYTES`].
    fn page(&mut self, page: u32) -> io::Result<Vec<u8>> {
        self.read += self.page_bytes;
        if self.read > MAXIMUM_READ_BYTES {
            return Err(damaged());
        }
        let mut bytes = vec![0; self.page_bytes];
        if let Some((file, read)) = &mut self.log
            && let Some(start) = read.pages.get(&page)
        {
            file.seek(SeekFrom::Start(*start))?;
            file.read_exact(&mut bytes)?;
            return Ok(bytes);
        }
        let before = page.checked_sub(1).ok_or_else(damaged)?;
        self.file
            .seek(SeekFrom::Start(u64::from(before) * self.page_bytes as u64))?;
        self.file.read_exact(&mut bytes)?;
        Ok(bytes)
    }

    /// Whether the write-ahead log is still the one its pages were read from: one that starts anew
    /// writes its header first, and then over those.
    fn stands(&mut self) -> io::Result<()> {
        let Some((file, read)) = &mut self.log else {
            return Ok(());
        };
        let mut header = [0; LOG_HEADER_BYTES];
        file.seek(SeekFrom::Start(0))?;
        file.read_exact(&mut header)?;
        if header == read.header {
            Ok(())
        } else {
            Err(damaged())
        }
    }

    /// The root page of the table `name`; none where the database has no such table.
    fn root(&mut self, name: &str) -> io::Result<Option<u32>> {
        Ok(self.schema(name)?.map(|(root, _)| root))
    }

    /// The root page of the table `name` and the statement that creates it; none where the database
    /// has no such table.
    fn schema(&mut self, name: &str) -> io::Result<Option<(u32, Vec<u8>)>> {
        let mut found = None;
        self.table(1, None, |row| match <[Value; 5]>::try_from(row) {
            Ok(
                [
                    Value::Bytes(kind),
                    Value::Bytes(named),
                    _,
                    Value::Integer(root),
                    Value::Bytes(statement),
                ],
            ) if found.is_none() && kind == b"table" && named == name.as_bytes() => {
                found = u32::try_from(root).ok().map(|root| (root, statement));
            }
            _ => {}
        })?;
        Ok(found)
    }

    /// The page with the last row of the table whose root page is `root`, and where its cell starts
    /// there.
    fn last(&mut self, root: u32) -> io::Result<Option<(Vec<u8>, usize)>> {
        let mut number_of = root;
        for _ in 0..MAXIMUM_DEPTH {
            let page = self.page(number_of)?;
            match slice(&page, 0, 1)? {
                [0x05] => number_of = number(&page, 8, 4)? as u32,
                [0x0d] => {
                    let Some(last) = number(&page, 3, 2)?.checked_sub(1) else {
                        return Ok(None);
                    };
                    let at = number(&page, 8 + 2 * last, 2)?;
                    return Ok(Some((page, at)));
                }
                _ => return Err(damaged()),
            }
        }
        Err(damaged())
    }

    /// Gives `each` every row of the table whose root page is `root`, as [`Self::row`] reads it.
    fn table(
        &mut self,
        root: u32,
        wanted: Option<&[usize]>,
        mut each: impl FnMut(Vec<Value>),
    ) -> io::Result<()> {
        let mut waiting = vec![root];
        while let Some(number_of) = waiting.pop() {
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
                    each(self.row(&page, at, wanted)?.1);
                }
            }
            if interior {
                below.push(number(&page, start + 8, 4)? as u32);
            }
            // The leftmost page below comes next, so the rows stay in order.
            waiting.extend(below.into_iter().rev());
            if waiting.len() > MAXIMUM_READ_BYTES / self.page_bytes {
                return Err(damaged());
            }
        }
        Ok(())
    }

    /// The row whose cell on the leaf page `page` starts at `at`, after its row ID. With the places
    /// of some columns `wanted`, it ends with the last of them, and the others read as
    /// [`Value::Other`] whatever they hold.
    fn row(
        &mut self,
        page: &[u8],
        at: usize,
        wanted: Option<&[usize]>,
    ) -> io::Result<(i64, Vec<Value>)> {
        let (length, at) = varint(page, at)?;
        let (id, at) = varint(page, at)?;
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
        let mut row = Row {
            part: Cow::Borrowed(slice(page, at, kept)?),
            at: 0,
            next: if kept < length {
                number(page, at + kept, 4)? as u32
            } else {
                0
            },
            left: length,
            database: self,
        };
        // What says of each column which kind of value it holds, and how long, starts with its own
        // length.
        let (length, mut at) = varint(&row.part, 0)?;
        let length = usize::try_from(length).map_err(|_| damaged())?;
        if length > MAXIMUM_WORDS_BYTES {
            return Err(damaged());
        }
        let header = row.take(length)?;
        let mut room = match wanted {
            Some(_) => MAXIMUM_WORDS_BYTES,
            None => MAXIMUM_ROW_BYTES,
        };
        let mut values = Vec::new();
        while at < header.len()
            && wanted.is_none_or(|w| w.iter().any(|place| *place >= values.len()))
        {
            let (kind, next) = varint(&header, at)?;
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
            if wanted.is_some_and(|wanted| !wanted.contains(&values.len())) {
                row.pass(bytes, |_| {})?;
                values.push(Value::Other);
                continue;
            }
            room = room.checked_sub(bytes).ok_or_else(damaged)?;
            let value = row.take(bytes)?;
            values.push(match kind {
                8 | 9 => Value::Integer(i64::from(kind == 9)),
                1..=6 => Value::Integer(signed(&value)),
                12.. => Value::Bytes(value),
                _ => Value::Other,
            });
        }
        Ok((id as i64, values))
    }
}

/// The bytes of one row, read in order from its leaf page on through its overflow pages.
struct Row<'r, 'a> {
    database: &'r mut Database<'a>,
    /// The page it is read from now, or what the leaf page keeps of it, and where it goes on there.
    part: Cow<'r, [u8]>,
    at: usize,
    /// The overflow page after that.
    next: u32,
    /// The bytes of the row not read yet.
    left: usize,
}

impl Row<'_, '_> {
    /// Gives `each` the next `bytes` of the row, in parts.
    fn pass(&mut self, mut bytes: usize, mut each: impl FnMut(&[u8])) -> io::Result<()> {
        self.left = self.left.checked_sub(bytes).ok_or_else(damaged)?;
        while bytes > 0 {
            if self.at == self.part.len() {
                let mut page = self.database.page(self.next)?;
                page.truncate(self.database.usable);
                self.next = number(&page, 0, 4)? as u32;
                (self.part, self.at) = (Cow::Owned(page), 4);
            }
            let end = self.part.len().min(self.at + bytes);
            each(&self.part[self.at..end]);
            bytes -= end - self.at;
            self.at = end;
        }
        Ok(())
    }

    fn take(&mut self, bytes: usize) -> io::Result<Vec<u8>> {
        let mut taken = Vec::new();
        self.pass(bytes, |part| taken.extend_from_slice(part))?;
        Ok(taken)
    }
}

impl Log {
    /// Reads the transactions `file` holds whole after those read before, or all of a log that
    /// started anew since. Frames count while their salts are the log's and their running checksum
    /// holds, up to the last one that ends a transaction.
    fn read_on(&mut self, file: &mut File, page_bytes: usize) -> io::Result<()> {
        let mut header = [0; LOG_HEADER_BYTES];
        file.read_exact(&mut header)?;
        let big_endian = match number(&header, 0, 4)? {
            0x377f_0682 => false,
            0x377f_0683 => true,
            _ => return Err(damaged()),
        };
        if header != self.header {
            let sum = checksum(&header[..24], (0, 0), big_endian);
            if number(&header, 8, 4)? != page_bytes || !matches_sum(&header[24..], sum) {
                return Err(damaged());
            }
            *self = Self {
                header,
                end: LOG_HEADER_BYTES as u64,
                sum,
                pages: HashMap::new(),
            };
        }
        file.seek(SeekFrom::Start(self.end))?;
        let (mut at, mut sum) = (self.end, self.sum);
        let mut head = [0; FRAME_HEADER_BYTES];
        let mut page = vec![0; page_bytes];
        let mut transaction = Vec::new();
        while at < MAXIMUM_LOG_BYTES {
            match file.read_exact(&mut head) {
                Ok(()) if head[8..16] == header[16..24] => {}
                Ok(()) => break,
                Err(error) if ends_or_damaged(&error) => break,
                Err(error) => return Err(error),
            }
            match file.read_exact(&mut page) {
                Ok(()) => {}
                Err(error) if ends_or_damaged(&error) => break,
                Err(error) => return Err(error),
            }
            sum = checksum(&page, checksum(&head[..8], sum, big_endian), big_endian);
            if !matches_sum(&head[16..], sum) {
                break;
            }
            transaction.push((number(&head, 0, 4)? as u32, at + FRAME_HEADER_BYTES as u64));
            at += (FRAME_HEADER_BYTES + page_bytes) as u64;
            if number(&head, 4, 4)? != 0 {
                self.pages.extend(transaction.drain(..));
                (self.end, self.sum) = (at, sum);
            }
        }
        Ok(())
    }
}

/// The columns that `statement`, which creates a table, declares, in the order its rows hold them.
/// None where it cannot be read to the end of them, or one is computed, which a row may not hold.
fn declared(statement: &str) -> Option<Vec<String>> {
    const CONSTRAINTS: [&str; 5] = ["CONSTRAINT", "PRIMARY", "UNIQUE", "CHECK", "FOREIGN"];
    let is =
        |token: &str, words: &[&str]| words.iter().any(|word| token.eq_ignore_ascii_case(word));
    let in_word = |c: char| c.is_alphanumeric() || c == '_' || c == '$';
    let mut columns = Vec::new();
    let mut depth = 0_usize;
    // Whether the next word starts a declaration, which it names.
    let mut starts = false;
    let mut rest = statement;
    while let Some(first) = rest.chars().next() {
        let closing = match first {
            '\'' | '"' | '`' => Some(first),
            '[' => Some(']'),
            _ => None,
        };
        let length = if rest.starts_with("--") {
            rest.find('\n')?
        } else if let Some(comment) = rest.strip_prefix("/*") {
            comment.find("*/")? + 4
        } else if let Some(closing) = closing {
            rest[1..].find(closing)? + 2
        } else if in_word(first) {
            rest.find(|c| !in_word(c))?
        } else {
            first.len_utf8()
        };
        let (token, after) = rest.split_at(length);
        rest = after;
        match first {
            '(' => {
                depth += 1;
                starts = depth == 1;
            }
            ')' => {
                depth = depth.checked_sub(1)?;
                if depth == 0 {
                    return Some(columns);
                }
            }
            ',' => starts = depth == 1,
            _ if depth != 1 || !(closing.is_some() || in_word(first)) => {}
            // The constraints of the table follow its last column.
            _ if starts && is(token, &CONSTRAINTS) => return Some(columns),
            _ if starts => {
                starts = false;
                let quoted = closing.map(|_| token[1..token.len() - 1].to_owned());
                columns.push(quoted.unwrap_or_else(|| token.to_owned()));
            }
            _ if is(token, &["GENERATED", "AS"]) => return None,
            _ => {}
        }
    }
    None
}

/// Whether what was to be read is not there whole, or not what it should be.
fn ends_or_damaged(error: &io::Error) -> bool {
    matches!(
        error.kind(),
        io::ErrorKind::UnexpectedEof | io::ErrorKind::InvalidData
    )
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
