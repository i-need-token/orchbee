//! Tables that a program only adds rows to, such as a log, in a database it keeps open. Each read goes on
//! where the last one ended, so only the first one takes long.

use crate::{
    files::created,
    sqlite::{Database, Row},
};
use std::{
    io,
    path::{Path, PathBuf},
};

/// How often a read that the program wrote under starts again.
const TRIES: usize = 4;

/// One such table, and how far it was read.
#[derive(Debug, Default)]
pub struct Followed {
    database: PathBuf,
    /// When the database was made, which another made in its place tells from it.
    made: Option<u64>,
    /// The number of the last row read.
    last: i64,
}

impl Followed {
    /// Nothing read yet of the database at `path`.
    pub fn new(path: &Path) -> Self {
        Self {
            database: path.to_owned(),
            made: made(path),
            last: 0,
        }
    }

    /// Whether the database at `path` is the one that was read.
    pub fn is(&self, path: &Path) -> bool {
        self.database == path && self.made == made(path)
    }

    /// What `find` gives of the rows that `table` gained since the last read, in their order; nothing
    /// where the database holds more than `most` bytes or cannot be read as it stood at one time.
    pub fn added<T>(
        &mut self,
        table: &str,
        most: u64,
        find: impl Fn(&Row<'_>) -> Option<T>,
    ) -> Vec<T> {
        (0..TRIES)
            .find_map(|_| self.read(table, most, &find).ok())
            .unwrap_or_default()
    }

    fn read<T>(
        &mut self,
        table: &str,
        most: u64,
        find: impl Fn(&Row<'_>) -> Option<T>,
    ) -> io::Result<Vec<T>> {
        let database = Database::open_within(&self.database, most)?;
        let (mut last, mut added) = (self.last, Vec::new());
        if let Some(table) = database.table(table)? {
            database.rows(&table, last.saturating_add(1), |row| {
                last = row.number;
                added.extend(find(row));
                true
            })?;
        }
        if !database.unchanged() {
            return Err(io::ErrorKind::ResourceBusy.into());
        }
        self.last = last;
        Ok(added)
    }
}

fn made(path: &Path) -> Option<u64> {
    created(&std::fs::metadata(path).ok()?)
}
