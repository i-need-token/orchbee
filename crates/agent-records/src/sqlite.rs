//! Tables of an SQLite database that another program keeps open, read from its files alone: it
//! takes no lock, starts no recovery and writes nothing, so it can neither hold that program up
//! nor change what it owns. <https://sqlite.org/fileformat2.html> describes the format.
//!
//! What was committed last may still lie in the write-ahead log beside the database, and a program
//! that writes moves pages while they are read. [`Database::unchanged`] tells whether that
//! happened, and only what was read before it answers yes is to be believed.

use std::{
    cell::{Cell, RefCell},
    collections::HashMap,
    ffi::OsString,
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

const HEADER_BYTES: usize = 100;
const LOG_HEADER_BYTES: usize = 32;
const FRAME_HEADER_BYTES: usize = 24;
/// A larger log is one its program lost control of.
const MAXIMUM_LOG_BYTES: u64 = 1024 * 1024 * 1024;
const MAXIMUM_ROW_BYTES: usize = 64 * 1024 * 1024;
const MAXIMUM_DEPTH: usize = 16;
const TABLE_INTERIOR: u8 = 0x05;
const TABLE_LEAF: u8 = 0x0d;

/// A database as it stood when it was opened.
pub struct Database {
    file: RefCell<File>,
    path: PathBuf,
    header: [u8; HEADER_BYTES],
    log: Option<Log>,
    page_bytes: usize,
    /// The bytes of a page that hold content.
    usable: usize,
    /// How much of the database may still be read.
    left: Cell<u64>,
}

/// The write-ahead log, up to its last committed transaction.
struct Log {
    file: RefCell<File>,
    header: [u8; LOG_HEADER_BYTES],
    /// Where the last committed content of each page stands.
    pages: HashMap<u32, u64>,
    /// Where the first frame after the last committed one would stand.
    end: u64,
}

/// A table and the names of its columns, in the order rows hold them.
pub struct Table {
    root: u32,
    columns: Vec<String>,
}

/// Which rows of a table are given, whether the last one first, and up to how many bytes one is whole.
struct Walk<'a> {
    table: &'a Table,
    from: i64,
    back: bool,
    whole: usize,
}

/// One row: its number, which stays with it, and its columns.
pub struct Row<'a> {
    pub number: i64,
    columns: &'a [String],
    values: Vec<Value<'a>>,
}

#[derive(Clone, Copy)]
enum Value<'a> {
    Integer(i64),
    Real(f64),
    Text(&'a [u8]),
    Blob(&'a [u8]),
    Other,
}

impl Row<'_> {
    pub fn text(&self, column: &str) -> Option<&str> {
        match self.value(column)? {
            Value::Text(bytes) => std::str::from_utf8(bytes).ok(),
            _ => None,
        }
    }

    /// The bytes of a text or a blob.
    pub fn bytes(&self, column: &str) -> Option<&[u8]> {
        match self.value(column)? {
            Value::Text(bytes) | Value::Blob(bytes) => Some(bytes),
            _ => None,
        }
    }

    pub fn integer(&self, column: &str) -> Option<i64> {
        match self.value(column)? {
            Value::Integer(value) => Some(value),
            _ => None,
        }
    }

    /// A number with a fraction; SQLite stores one without as an integer.
    pub fn real(&self, column: &str) -> Option<f64> {
        match self.value(column)? {
            Value::Real(value) => Some(value),
            _ => None,
        }
    }

    fn value(&self, column: &str) -> Option<Value<'_>> {
        let at = self.columns.iter().position(|name| name == column)?;
        // A row written before a column was added ends before it.
        self.values.get(at).copied()
    }
}

fn damaged() -> io::Error {
    io::ErrorKind::InvalidData.into()
}

impl Database {
    /// Opens the database at `path`.
    ///
    /// # Errors
    ///
    /// It cannot be read, or is not a UTF-8 SQLite database.
    pub fn open(path: &Path) -> io::Result<Self> {
        Self::open_within(path, u64::MAX)
    }

    /// Opens the database at `path`, of which no more than `most` bytes are read, its log included:
    /// what would take more cannot be read.
    ///
    /// # Errors
    ///
    /// As [`Self::open`].
    pub fn open_within(path: &Path, most: u64) -> io::Result<Self> {
        let log = beside(path, "-wal");
        let logged = std::fs::metadata(&log).map_or(0, |log| log.len());
        let left = most.checked_sub(logged).ok_or_else(damaged)?;
        let mut file = File::open(path)?;
        let mut header = [0; HEADER_BYTES];
        file.read_exact(&mut header)?;
        let page_bytes = match u16::from_be_bytes([header[16], header[17]]) {
            1 => 65_536,
            size if size.is_power_of_two() && size >= 512 => usize::from(size),
            _ => return Err(damaged()),
        };
        let encoding = u32::from_be_bytes([header[56], header[57], header[58], header[59]]);
        if !header.starts_with(b"SQLite format 3\0") || encoding > 1 {
            return Err(damaged());
        }
        Ok(Self {
            log: Log::open(&log, page_bytes)?,
            file: RefCell::new(file),
            path: path.to_owned(),
            header,
            page_bytes,
            usable: page_bytes - usize::from(header[20]),
            left: Cell::new(left),
        })
    }

    /// Whether nothing was written since the database was opened, so that what was read since
    /// belongs together.
    pub fn unchanged(&self) -> bool {
        let same = || -> io::Result<bool> {
            let mut header = [0; HEADER_BYTES];
            File::open(&self.path)?.read_exact(&mut header)?;
            // Without a log a program writes in place while its journal is there.
            let journal = std::fs::metadata(beside(&self.path, "-journal"));
            let writes = journal.is_ok_and(|journal| journal.len() > 0);
            let log = Log::open(&beside(&self.path, "-wal"), self.page_bytes)?;
            let logs = match (&self.log, &log) {
                (Some(before), Some(now)) => before.header == now.header && before.end == now.end,
                (None, None) => true,
                _ => false,
            };
            Ok(header == self.header && logs && !writes)
        };
        same().unwrap_or(false)
    }

    /// The table `name`, when the database has one.
    ///
    /// # Errors
    ///
    /// The database cannot be read.
    pub fn table(&self, name: &str) -> io::Result<Option<Table>> {
        let schema = Table {
            root: 1,
            columns: ["type", "name", "tbl_name", "rootpage", "sql"]
                .map(str::to_owned)
                .to_vec(),
        };
        let mut found = None;
        self.rows(&schema, i64::MIN, |row| {
            if row.text("type") == Some("table") && row.text("name") == Some(name) {
                let root = row
                    .integer("rootpage")
                    .and_then(|root| root.try_into().ok());
                let columns = row.text("sql").map(columns);
                found = root.zip(columns);
            }
            found.is_none()
        })?;
        Ok(found.map(|(root, columns)| Table { root, columns }))
    }

    /// Gives the rows of `table` whose number is at least `from` to `each`, in the order of their
    /// numbers, until it answers that it wants no more.
    ///
    /// # Errors
    ///
    /// The database cannot be read, or changed while it was.
    pub fn rows(
        &self,
        table: &Table,
        from: i64,
        mut each: impl FnMut(&Row<'_>) -> bool,
    ) -> io::Result<()> {
        let walk = Walk {
            table,
            from,
            back: false,
            whole: usize::MAX,
        };
        self.walk(&walk, table.root, 0, &mut each).map(drop)
    }

    /// Gives the rows of `table` to `each`, the last one first, until it answers that it wants no more.
    /// Of a row longer than `whole` bytes that goes on in pages of its own it has only what stands
    /// before those: a longer text is cut, and the columns after it are missing.
    ///
    /// # Errors
    ///
    /// As [`Self::rows`].
    pub fn rows_back(
        &self,
        table: &Table,
        whole: usize,
        mut each: impl FnMut(&Row<'_>) -> bool,
    ) -> io::Result<()> {
        let walk = Walk {
            table,
            from: i64::MIN,
            back: true,
            whole,
        };
        self.walk(&walk, table.root, 0, &mut each).map(drop)
    }

    fn walk(
        &self,
        walk: &Walk<'_>,
        number: u32,
        depth: usize,
        each: &mut impl FnMut(&Row<'_>) -> bool,
    ) -> io::Result<bool> {
        let page = self.page(number)?;
        // The first page begins with the header of the database.
        let start = if number == 1 { HEADER_BYTES } else { 0 };
        let kind = *page.get(start).ok_or_else(damaged)?;
        let head = if kind == TABLE_INTERIOR { 12 } else { 8 };
        if !matches!(kind, TABLE_INTERIOR | TABLE_LEAF) || depth > MAXIMUM_DEPTH {
            return Err(damaged());
        }
        // The rows after those of every cell of an inner page stand below it on one more.
        let last = |each: &mut _| self.walk(walk, long(&page, start + 8)?, depth + 1, each);
        if walk.back && kind == TABLE_INTERIOR && !last(each)? {
            return Ok(false);
        }
        let cells = usize::from(short(&page, start + 3)?);
        for step in 0..cells {
            let index = if walk.back { cells - 1 - step } else { step };
            let cell = usize::from(short(&page, start + head + index * 2)?);
            let mut cell = page.get(cell..self.usable).ok_or_else(damaged)?;
            if kind == TABLE_INTERIOR {
                let below = long(cell, 0)?;
                cell = &cell[4..];
                if varint(&mut cell)? >= walk.from && !self.walk(walk, below, depth + 1, each)? {
                    return Ok(false);
                }
                continue;
            }
            let length = usize::try_from(varint(&mut cell)?).map_err(|_| damaged())?;
            let number = varint(&mut cell)?;
            if number < walk.from {
                continue;
            }
            let content = self.content(cell, length, length <= walk.whole)?;
            let row = Row {
                number,
                columns: &walk.table.columns,
                values: values(&content)?,
            };
            if !each(&row) {
                return Ok(false);
            }
        }
        if !walk.back && kind == TABLE_INTERIOR {
            return last(each);
        }
        Ok(true)
    }

    /// The `length` bytes of a row that begin in `cell` and go on in pages of their own, or without
    /// those pages when not the `whole` is wanted.
    fn content(&self, cell: &[u8], length: usize, whole: bool) -> io::Result<Vec<u8>> {
        if length > MAXIMUM_ROW_BYTES {
            return Err(damaged());
        }
        let most = self.usable - 35;
        let here = if length <= most {
            length
        } else {
            let least = (self.usable - 12) * 32 / 255 - 23;
            let fitting = least + (length - least) % (self.usable - 4);
            if fitting <= most { fitting } else { least }
        };
        let mut content = cell.get(..here).ok_or_else(damaged)?.to_vec();
        if whole && here < length {
            let mut next = long(cell, here)?;
            while content.len() < length {
                let page = self.page(next)?;
                next = long(&page, 0)?;
                let left = (length - content.len()).min(self.usable - 4);
                content.extend_from_slice(&page[4..4 + left]);
            }
        }
        Ok(content)
    }

    fn page(&self, number: u32) -> io::Result<Vec<u8>> {
        let logged = self
            .log
            .as_ref()
            .and_then(|log| Some((&log.file, *log.pages.get(&number)?)));
        let bytes = u64::try_from(self.page_bytes).unwrap_or(u64::MAX);
        let before = u64::from(number).checked_sub(1).ok_or_else(damaged)?;
        let (file, at) = logged.unwrap_or((&self.file, before.saturating_mul(bytes)));
        let left = self.left.get().checked_sub(bytes).ok_or_else(damaged)?;
        self.left.set(left);
        let mut file = file.borrow_mut();
        let mut page = vec![0; self.page_bytes];
        file.seek(SeekFrom::Start(at))?;
        file.read_exact(&mut page)?;
        Ok(page)
    }
}

impl Log {
    /// The log at `path` when it holds something. A frame belongs to it while its salts are those
    /// of the header and the running checksum matches; what follows was there before, or is being
    /// written.
    fn open(path: &Path, page_bytes: usize) -> io::Result<Option<Self>> {
        let file = match File::open(path) {
            Ok(file) => file,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error),
        };
        let mut reader = io::BufReader::with_capacity(256 * 1024, file.take(MAXIMUM_LOG_BYTES));
        let mut header = [0; LOG_HEADER_BYTES];
        match reader.read_exact(&mut header) {
            Ok(()) => {}
            Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(None),
            Err(error) => return Err(error),
        }
        let magic = long(&header, 0)?;
        let big_endian = magic & 1 == 1;
        let mut sum = checksum([0, 0], &header[..24], big_endian);
        let sums = |bytes: &[u8], at| Ok::<_, io::Error>([long(bytes, at)?, long(bytes, at + 4)?]);
        if magic & !1 != 0x377f_0682
            || usize::try_from(long(&header, 8)?).ok() != Some(page_bytes)
            || sum != sums(&header, 24)?
        {
            return Ok(None);
        }
        let mut frame = vec![0; FRAME_HEADER_BYTES + page_bytes];
        let length = u64::try_from(frame.len()).unwrap_or(u64::MAX);
        let mut at = u64::try_from(LOG_HEADER_BYTES).unwrap_or(0);
        let (mut end, mut pages, mut open) = (at, HashMap::new(), Vec::new());
        while reader.read_exact(&mut frame).is_ok() {
            sum = checksum(sum, &frame[..8], big_endian);
            sum = checksum(sum, &frame[FRAME_HEADER_BYTES..], big_endian);
            if frame[8..16] != header[16..24] || sum != sums(&frame, 16)? {
                break;
            }
            open.push((long(&frame, 0)?, at + 24));
            at += length;
            // The last frame of a transaction says how many pages the database then has.
            if long(&frame, 4)? > 0 {
                pages.extend(open.drain(..));
                end = at;
            }
        }
        Ok(Some(Self {
            file: RefCell::new(reader.into_inner().into_inner()),
            header,
            pages,
            end,
        }))
    }
}

/// The file SQLite keeps beside the one at `path` under its name and `ending`.
fn beside(path: &Path, ending: &str) -> PathBuf {
    let mut name = OsString::from(path);
    name.push(ending);
    PathBuf::from(name)
}

fn checksum([mut one, mut two]: [u32; 2], bytes: &[u8], big_endian: bool) -> [u32; 2] {
    let (pairs, _) = bytes.as_chunks::<8>();
    for pair in pairs {
        let (first, second) = (
            [pair[0], pair[1], pair[2], pair[3]],
            [pair[4], pair[5], pair[6], pair[7]],
        );
        let number = |bytes| {
            if big_endian {
                u32::from_be_bytes(bytes)
            } else {
                u32::from_le_bytes(bytes)
            }
        };
        one = one.wrapping_add(number(first)).wrapping_add(two);
        two = two.wrapping_add(number(second)).wrapping_add(one);
    }
    [one, two]
}

fn short(bytes: &[u8], at: usize) -> io::Result<u16> {
    let bytes = bytes.get(at..).and_then(<[u8]>::first_chunk);
    bytes
        .map(|bytes| u16::from_be_bytes(*bytes))
        .ok_or_else(damaged)
}

fn long(bytes: &[u8], at: usize) -> io::Result<u32> {
    let bytes = bytes.get(at..).and_then(<[u8]>::first_chunk);
    bytes
        .map(|bytes| u32::from_be_bytes(*bytes))
        .ok_or_else(damaged)
}

/// The number at the start of `bytes`, of which it takes one to nine.
fn varint(bytes: &mut &[u8]) -> io::Result<i64> {
    let mut value: u64 = 0;
    for index in 0..9 {
        let (byte, rest) = bytes.split_first().ok_or_else(damaged)?;
        *bytes = rest;
        if index == 8 {
            value = value << 8 | u64::from(*byte);
        } else {
            value = value << 7 | u64::from(byte & 0x7f);
            if byte & 0x80 == 0 {
                break;
            }
        }
    }
    Ok(value.cast_signed())
}

/// The columns of the row `content` holds, up to where it ends.
fn values(content: &[u8]) -> io::Result<Vec<Value<'_>>> {
    let mut head = content;
    let length = usize::try_from(varint(&mut head)?).map_err(|_| damaged())?;
    let taken = content.len() - head.len();
    let mut head = head
        .get(..length.checked_sub(taken).ok_or_else(damaged)?)
        .ok_or_else(damaged)?;
    let mut body = content.get(length..).ok_or_else(damaged)?;
    let mut values = Vec::new();
    while !head.is_empty() {
        let kind = usize::try_from(varint(&mut head)?).map_err(|_| damaged())?;
        let bytes = match kind {
            0 | 8 | 9 => 0,
            1..=4 => kind,
            5 => 6,
            6 | 7 => 8,
            10 | 11 => return Err(damaged()),
            _ => (kind - 12) / 2,
        };
        let Some((own, rest)) = body.split_at_checked(bytes) else {
            if kind >= 13 && kind % 2 == 1 {
                let whole = body.utf8_chunks().next().map_or("", |chunk| chunk.valid());
                values.push(Value::Text(whole.as_bytes()));
            }
            break;
        };
        body = rest;
        values.push(match kind {
            8 => Value::Integer(0),
            9 => Value::Integer(1),
            1..=6 => {
                let negative = own[0] & 0x80 != 0;
                let start = if negative { -1 } else { 0 };
                let value = own
                    .iter()
                    .fold(start, |value, byte| value << 8 | i64::from(*byte));
                Value::Integer(value)
            }
            7 => Value::Real(f64::from_be_bytes(own.try_into().map_err(|_| damaged())?)),
            13.. if kind % 2 == 1 => Value::Text(own),
            12.. => Value::Blob(own),
            _ => Value::Other,
        });
    }
    Ok(values)
}

/// The names of the columns the statement `sql` creates a table with.
fn columns(sql: &str) -> Vec<String> {
    let body = sql.split_once('(').map_or("", |(_, body)| body);
    let mut columns = Vec::new();
    let (mut depth, mut quote, mut own) = (0_usize, None, String::new());
    for letter in body.chars() {
        match quote {
            Some(end) => {
                if letter == end {
                    quote = None;
                }
            }
            None => match letter {
                '"' | '`' | '\'' => quote = Some(letter),
                '[' => quote = Some(']'),
                '(' => depth += 1,
                ')' if depth == 0 => break,
                ')' => depth -= 1,
                ',' if depth == 0 => {
                    columns.extend(column(&own));
                    own.clear();
                    continue;
                }
                _ => {}
            },
        }
        own.push(letter);
    }
    columns.extend(column(&own));
    columns
}

/// The name of the column `definition` defines, unless it is a constraint of the table.
fn column(definition: &str) -> Option<String> {
    let definition = definition.trim();
    let end = match definition.chars().next()? {
        '[' => ']',
        quote @ ('"' | '`' | '\'') => quote,
        _ => {
            let name = definition.split_whitespace().next()?;
            let constraint = ["CONSTRAINT", "PRIMARY", "UNIQUE", "CHECK", "FOREIGN"]
                .iter()
                .any(|word| name.eq_ignore_ascii_case(word));
            return (!constraint).then(|| name.to_owned());
        }
    };
    definition[1..].split(end).next().map(str::to_owned)
}
