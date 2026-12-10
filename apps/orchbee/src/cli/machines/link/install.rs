//! The `install` channel's worker: it reads the hub's release records as they arrive, keeps the
//! manifest and its signature document, writes each listed file into the reception's folder while
//! checking its path, size and digest against the manifest, and after the opener's `end` has the
//! release installed, or published beside a higher active version, and closes the channel with
//! the outcome. Credit for received bytes returns only once they are written, so the hub's window
//! bounds what this end holds.

use super::state::{Shared, Step, next};
use crate::cli::update::{
    ReceivedAdmission, ReceivedDeclaration, ReceivedFile, ReceivedRefusal, ReceivedSettled,
    Reception, received_write_refusal,
};
use orchbee_machine_protocol::link::{
    self, MAXIMUM_INSTALL_FILE_BYTES, MAXIMUM_INSTALL_MANIFEST_BYTES, MAXIMUM_INSTALL_PATH_BYTES,
    MAXIMUM_INSTALL_SIGNATURE_BYTES,
};
use sha2::{Digest, Sha256};
use std::{
    fs::File,
    io::Write,
    sync::{Arc, atomic::AtomicBool},
};

/// The two documents that come before the listed files, in order.
const DOCUMENTS: [(&str, u64); 2] = [
    ("release.json", MAXIMUM_INSTALL_MANIFEST_BYTES),
    ("release.json.sig", MAXIMUM_INSTALL_SIGNATURE_BYTES),
];
/// The size field of a record.
const SIZE_BYTES: usize = 8;

/// Serves the `install` channel `channel`, whose `open` declared `open`, until it settles.
pub(super) fn receive(
    link: &Shared,
    channel: u32,
    open: &link::InstallOpen,
    cancel: Arc<AtomicBool>,
) {
    let outcome = match Reception::begin(cancel) {
        Ok(reception) => run(link, channel, open, reception),
        Err(refusal) => Some(refused(refusal)),
    };
    let mut state = link.lock();
    if let Some(outcome) = outcome {
        state.settle(channel, outcome);
    }
    state.channels.release(channel);
    link.wake();
}

/// Reads the records until they settle the channel; none when the channel or the link ended
/// first, which leaves nothing installed.
fn run(
    link: &Shared,
    channel: u32,
    open: &link::InstallOpen,
    reception: Reception,
) -> Option<link::Outcome> {
    let declared = ReceivedDeclaration {
        version: open.version.as_str(),
        platform: open.platform.as_str(),
        files: open.files.get(),
        bytes: open.bytes.get(),
    };
    let mut records = Records::new(reception);
    loop {
        match next(link, channel) {
            Step::Gone => return None,
            Step::Write(bytes) => {
                let read = records.feed(&bytes, &declared);
                // The bytes are written or refused: the hub may send as many again.
                let _taken = link.lock().connection.take(channel, bytes.len());
                link.wake();
                match read {
                    Ok(None) => {}
                    Ok(Some(settled)) => return Some(installed(settled)),
                    Err(refusal) => return Some(refused(refusal)),
                }
            }
            Step::OpenerEnded => {
                let Some(reception) = records.complete() else {
                    return Some(link::Outcome::VerificationFailed);
                };
                // Publication may change the store from here on.
                link.lock().channels.begin(channel);
                return Some(match reception.finish() {
                    Ok(settled) => installed(settled),
                    Err(refusal) => refused(refusal),
                });
            }
        }
    }
}

const fn installed(settled: ReceivedSettled) -> link::Outcome {
    match settled {
        ReceivedSettled::Installed => link::Outcome::Installed,
        ReceivedSettled::Present => link::Outcome::Present,
        ReceivedSettled::Beside => link::Outcome::Beside,
    }
}

const fn refused(refusal: ReceivedRefusal) -> link::Outcome {
    match refusal {
        ReceivedRefusal::VerificationFailed => link::Outcome::VerificationFailed,
        ReceivedRefusal::PlatformMismatch => link::Outcome::PlatformMismatch,
        ReceivedRefusal::ForeignArchitecture => link::Outcome::ForeignArchitecture,
        ReceivedRefusal::Downgrade => link::Outcome::Downgrade,
        ReceivedRefusal::StoreUnwritable => link::Outcome::StoreUnwritable,
        ReceivedRefusal::DiskFull => link::Outcome::DiskFull,
        ReceivedRefusal::InUse => link::Outcome::InUse,
        ReceivedRefusal::Busy => link::Outcome::Busy,
        ReceivedRefusal::Failed => link::Outcome::Failed,
    }
}

/// Where a record's content goes.
enum Sink {
    /// `release.json` or `release.json.sig`, kept to be verified.
    Document(Vec<u8>),
    /// A listed file, hashed as it is written.
    File { file: File, hash: Sha256 },
}

/// The record sequence read so far.
struct Records {
    /// The header bytes of the record being read: its path length, path and size.
    header: Vec<u8>,
    /// The current record's content: its sink and the bytes it still takes.
    content: Option<(Sink, u64)>,
    /// Records completed: the two documents, then the listed files.
    done: usize,
    manifest: Vec<u8>,
    /// The listed files, once the manifest is admitted.
    expected: Vec<ReceivedFile>,
    /// Declared last, so a file being written closes before the reception empties its folder.
    reception: Reception,
}

impl Records {
    fn new(reception: Reception) -> Self {
        Self {
            header: Vec::new(),
            content: None,
            done: 0,
            manifest: Vec::new(),
            expected: Vec::new(),
            reception,
        }
    }

    /// Takes `bytes` of the records. The release settles early when the store already holds it as
    /// the active version.
    fn feed(
        &mut self,
        mut bytes: &[u8],
        declared: &ReceivedDeclaration<'_>,
    ) -> Result<Option<ReceivedSettled>, ReceivedRefusal> {
        while !bytes.is_empty() {
            match &mut self.content {
                None => bytes = self.head(bytes)?,
                Some((sink, remaining)) => {
                    let take = usize::try_from(*remaining)
                        .unwrap_or(usize::MAX)
                        .min(bytes.len());
                    let (piece, rest) = bytes.split_at(take);
                    bytes = rest;
                    *remaining -= take as u64;
                    match sink {
                        Sink::Document(document) => document.extend_from_slice(piece),
                        Sink::File { file, hash } => {
                            file.write_all(piece)
                                .map_err(|error| received_write_refusal(&error))?;
                            hash.update(piece);
                        }
                    }
                }
            }
            // A record whose content is all here, an empty one included, completes now.
            if matches!(self.content, Some((_, 0)))
                && let Some(settled) = self.finish_record(declared)?
            {
                return Ok(Some(settled));
            }
        }
        Ok(None)
    }

    /// Reads header bytes from `bytes` and returns the rest; a complete header starts the
    /// record's content.
    fn head<'a>(&mut self, bytes: &'a [u8]) -> Result<&'a [u8], ReceivedRefusal> {
        // Once the listed files arrived, nothing may follow.
        if self.done >= DOCUMENTS.len() && self.done == DOCUMENTS.len() + self.expected.len() {
            return Err(ReceivedRefusal::VerificationFailed);
        }
        let needed = |header: &[u8]| match header {
            [high, low, ..] => 2 + usize::from(u16::from_be_bytes([*high, *low])) + SIZE_BYTES,
            _ => 2,
        };
        let mut rest = bytes;
        while self.header.len() < needed(&self.header) && !rest.is_empty() {
            let take = (needed(&self.header) - self.header.len()).min(rest.len());
            let (piece, after) = rest.split_at(take);
            self.header.extend_from_slice(piece);
            rest = after;
            if let [high, low] = self.header[..] {
                let length = u16::from_be_bytes([high, low]);
                if length == 0 || length > MAXIMUM_INSTALL_PATH_BYTES {
                    return Err(ReceivedRefusal::VerificationFailed);
                }
            }
        }
        if self.header.len() < needed(&self.header) {
            return Ok(rest);
        }
        let header = std::mem::take(&mut self.header);
        let (path, size) = header
            .get(2..)
            .and_then(|tail| tail.split_at_checked(tail.len().checked_sub(SIZE_BYTES)?))
            .and_then(|(path, size)| {
                Some((
                    std::str::from_utf8(path).ok()?,
                    u64::from_be_bytes(size.try_into().ok()?),
                ))
            })
            .ok_or(ReceivedRefusal::VerificationFailed)?;
        let sink = match DOCUMENTS.get(self.done) {
            Some((name, limit)) if path == *name && size <= *limit => {
                Sink::Document(Vec::with_capacity(usize::try_from(size).unwrap_or(0)))
            }
            Some(_) => return Err(ReceivedRefusal::VerificationFailed),
            None => {
                let file = self
                    .expected
                    .get(self.done - DOCUMENTS.len())
                    .filter(|file| {
                        file.path == path && file.size == size && size <= MAXIMUM_INSTALL_FILE_BYTES
                    })
                    .ok_or(ReceivedRefusal::VerificationFailed)?;
                Sink::File {
                    file: self.reception.create(&file.path)?,
                    hash: Sha256::new(),
                }
            }
        };
        self.content = Some((sink, size));
        Ok(rest)
    }

    /// Completes the current record: the signature document admits the manifest, and a listed
    /// file's digest must match.
    fn finish_record(
        &mut self,
        declared: &ReceivedDeclaration<'_>,
    ) -> Result<Option<ReceivedSettled>, ReceivedRefusal> {
        let Some((sink, _)) = self.content.take() else {
            return Ok(None);
        };
        let index = self.done;
        self.done += 1;
        match sink {
            Sink::Document(document) if index == 0 => self.manifest = document,
            Sink::Document(signature) => {
                match self.reception.admit(&self.manifest, signature, declared)? {
                    ReceivedAdmission::Receive(expected) => self.expected = expected,
                    ReceivedAdmission::Settled(settled) => return Ok(Some(settled)),
                }
            }
            Sink::File { file, hash } => {
                drop(file);
                let expected = self
                    .expected
                    .get(index - DOCUMENTS.len())
                    .ok_or(ReceivedRefusal::VerificationFailed)?;
                if crate::hex::encode(&hash.finalize()) != expected.sha256 {
                    return Err(ReceivedRefusal::VerificationFailed);
                }
            }
        }
        Ok(None)
    }

    /// The reception once every record arrived whole; none otherwise.
    fn complete(self) -> Option<Reception> {
        (self.header.is_empty()
            && self.content.is_none()
            && self.done == DOCUMENTS.len() + self.expected.len()
            && !self.expected.is_empty())
        .then_some(self.reception)
    }
}
