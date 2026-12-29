//! The ledger between two runs of this process, in one file of the data root that every Session of
//! it shares. It holds counts, the names of models, folders and record files, and the keys of the
//! answers counted; never a prompt, a reply, a title or a command.
//!
//! A process reads the file when it starts to count and replaces it whole. Two processes that
//! count at the same time each keep a complete ledger, and the last one to save wins: what only
//! the other had read is read again.

use std::{io, path::PathBuf};

use orchbee_local_runtime::PrivateCache;
use sha2::{Digest, Sha256};

use super::ledger::Ledger;

/// Names the store's lock and staging file.
const RECORD: &str = "usage";
/// A build that lays the ledger out anew gives it a new name and takes this one over, so that an
/// older build beside it neither misreads nor replaces what it cannot read again.
const FILE: &str = "ledger-1";
const MAXIMUM_BYTES: usize = 512 * 1024 * 1024;
const DIGEST_BYTES: usize = 32;
const NUMBER_BYTES: usize = 8;

pub(super) struct Store {
    folder: PathBuf,
}

impl Store {
    pub(super) const fn new(folder: PathBuf) -> Self {
        Self { folder }
    }

    /// The stored ledger, or an empty one where none is stored or the file is damaged.
    ///
    /// # Errors
    ///
    /// The file cannot be read now, or a build that knows more wrote it: it must not be replaced.
    pub(super) fn load(&self) -> io::Result<Ledger> {
        let Some(bytes) = PrivateCache::read_existing(&self.folder, FILE, MAXIMUM_BYTES)? else {
            return Ok(Ledger::default());
        };
        let Some((ledger, keys)) = opened(&bytes) else {
            return Ok(Ledger::default());
        };
        let ledger: Ledger = serde_json::from_slice(ledger)?;
        restored(ledger, keys).ok_or_else(|| io::ErrorKind::InvalidData.into())
    }

    /// Replaces the stored ledger with `packed`.
    ///
    /// # Errors
    ///
    /// Another process saves right now, or the file cannot be written; the stored one stays.
    pub(super) fn save(&self, packed: &[u8]) -> io::Result<()> {
        PrivateCache::acquire(&self.folder, RECORD)?.replace(FILE, packed)
    }
}

/// The file `ledger` is stored as: a digest of what follows, the length of the JSON, the JSON, and
/// for each record of it the number of its keys and the keys.
pub(super) fn packed(ledger: &Ledger) -> io::Result<Vec<u8>> {
    let mut body = vec![0; NUMBER_BYTES];
    serde_json::to_writer(&mut body, ledger)?;
    let length = body.len() - NUMBER_BYTES;
    body[..NUMBER_BYTES].copy_from_slice(&number(length));
    for entry in ledger.records.values() {
        body.extend(number(entry.keys.len()));
        body.extend(entry.keys.iter().flat_map(|key| key.to_le_bytes()));
    }
    let mut file = Sha256::digest(&body).to_vec();
    file.append(&mut body);
    Ok(file)
}

/// The JSON and the keys of a file that is as it was written.
fn opened(file: &[u8]) -> Option<(&[u8], &[u8])> {
    let (digest, body) = file.split_at_checked(DIGEST_BYTES)?;
    if Sha256::digest(body).as_slice() != digest {
        return None;
    }
    let (length, rest) = body.split_first_chunk()?;
    rest.split_at_checked(length_of(*length)?)
}

fn restored(ledger: Ledger, mut keys: &[u8]) -> Option<Ledger> {
    ledger.restored(|| {
        let (count, rest) = keys.split_first_chunk()?;
        let bytes = length_of(*count)?.checked_mul(NUMBER_BYTES)?;
        let (own, rest) = rest.split_at_checked(bytes)?;
        keys = rest;
        let (own, _) = own.as_chunks::<NUMBER_BYTES>();
        Some(own.iter().map(|key| u64::from_le_bytes(*key)).collect())
    })
}

fn number(value: usize) -> [u8; NUMBER_BYTES] {
    u64::try_from(value).unwrap_or(u64::MAX).to_le_bytes()
}

fn length_of(number: [u8; NUMBER_BYTES]) -> Option<usize> {
    usize::try_from(u64::from_le_bytes(number)).ok()
}
