//! The lines of a record from its last to its first. An Agent appends to its record, so what it
//! wrote last is read without the rest.

use std::{
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::Path,
};

/// How much is read at once.
const BLOCK_BYTES: u64 = 256 * 1024;
/// A record is read no further back than this from its end.
const MAXIMUM_BYTES: u64 = 8 * 1024 * 1024;

/// The lines of one record, last first, without their ends and without empty ones. The lines end
/// where the bound is reached or a read fails: what came before is not known.
pub(super) struct Lines {
    file: File,
    /// Where the bytes not read yet end.
    end: u64,
    /// How many of them may still be read.
    left: u64,
    /// The bytes read and not given yet; its first line may begin before them.
    held: Vec<u8>,
}

impl Lines {
    pub(super) fn of(record: &Path) -> io::Result<Self> {
        let mut file = File::open(record)?;
        let end = file.seek(SeekFrom::End(0))?;
        Ok(Self {
            file,
            end,
            left: MAXIMUM_BYTES,
            held: Vec::new(),
        })
    }

    /// Reads the block before the bytes held; false when there is none or it is not to be read.
    fn read_back(&mut self) -> bool {
        let size = BLOCK_BYTES.min(self.end).min(self.left);
        let Ok(length) = usize::try_from(size) else {
            return false;
        };
        let mut block = vec![0; length];
        if size == 0
            || self.file.seek(SeekFrom::Start(self.end - size)).is_err()
            || self.file.read_exact(&mut block).is_err()
        {
            return false;
        }
        self.end -= size;
        self.left -= size;
        block.append(&mut self.held);
        self.held = block;
        true
    }
}

impl Iterator for Lines {
    type Item = Vec<u8>;

    fn next(&mut self) -> Option<Vec<u8>> {
        loop {
            if let Some(at) = self.held.iter().rposition(|byte| *byte == b'\n') {
                let line = self.held.split_off(at + 1);
                self.held.truncate(at);
                if !line.trim_ascii().is_empty() {
                    return Some(line);
                }
            } else if self.end == 0 {
                let line = std::mem::take(&mut self.held);
                return (!line.trim_ascii().is_empty()).then_some(line);
            } else if !self.read_back() {
                return None;
            }
        }
    }
}
