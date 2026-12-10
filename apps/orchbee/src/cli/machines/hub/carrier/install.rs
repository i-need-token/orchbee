//! The sender of a carrier's `install` channel: on its own thread it writes the release's records
//! into the link under the channel's credit, `release.json`, `release.json.sig` and then every
//! listed file in manifest order, tells the Machine the bytes sent, and ends the channel. The
//! helper's `close` settles the install; the sender stops when the channel or the link goes.

use super::{
    super::{sources::Source, state::Shared},
    LinkLine,
    copy::{Progress, tell},
};
use orchbee_machine_protocol::hub::InstallFailure;
use std::{
    fs::File,
    io::{self, Read},
    sync::atomic::AtomicBool,
};

/// The bytes one write offers the link.
const CHUNK: usize = 256 * 1024;

/// Why the records stopped.
enum Stopped {
    /// The channel or the link ended: the Machine hears why from either.
    Gone,
    /// A file of the release could not be read here.
    Unreadable,
}

/// Sends the release `source` on the `install` channel `channel` of `carrier`, counting on from
/// the `placed` bytes a copy already sent for the Client it placed; once the install is
/// `given_up`, the Machine hears nothing more of it.
pub(super) fn send(
    shared: &Shared,
    line: &LinkLine,
    (carrier, channel): (u64, u32),
    source: &Source,
    placed: u64,
    given_up: &AtomicBool,
) {
    let mut progress = Progress::new(shared, carrier);
    match records(line, channel, source, placed, &mut progress) {
        Ok(done) => {
            progress.flush(done);
            tell(shared, carrier, given_up, |machine, cx| {
                machine.sent(carrier, cx)
            });
        }
        Err(Stopped::Unreadable) => tell(shared, carrier, given_up, |machine, cx| {
            machine.install_failed(carrier, InstallFailure::Failed, cx)
        }),
        Err(Stopped::Gone) => {}
    }
}

/// Writes every record and then `end`; the bytes sent in all, counting on from `placed`.
fn records(
    line: &LinkLine,
    channel: u32,
    source: &Source,
    placed: u64,
    progress: &mut Progress<'_>,
) -> Result<u64, Stopped> {
    let (manifest, signature) = source.documents().map_err(|_| Stopped::Unreadable)?;
    write(
        line,
        channel,
        &header("release.json", manifest.len() as u64),
    )?;
    write(line, channel, &manifest)?;
    write(
        line,
        channel,
        &header("release.json.sig", signature.len() as u64),
    )?;
    write(line, channel, &signature)?;
    let mut done = placed;
    let mut buffer = vec![0; CHUNK];
    for (path, size) in source.files() {
        write(line, channel, &header(path, *size))?;
        let mut file = File::open(source.file(path))
            .map_err(|_| Stopped::Unreadable)?
            .take(*size);
        let mut left = *size;
        while left > 0 {
            let read = match file.read(&mut buffer) {
                // The file shrank under the hub: its records would not match the manifest.
                Ok(0) => return Err(Stopped::Unreadable),
                Ok(read) => read,
                Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
                Err(_) => return Err(Stopped::Unreadable),
            };
            write(line, channel, buffer.get(..read).unwrap_or_default())?;
            left -= read as u64;
            done += read as u64;
            progress.report(done);
        }
    }
    let mut wire = line.lock();
    if !wire.open || wire.connection.end(channel).is_err() {
        return Err(Stopped::Gone);
    }
    drop(wire);
    line.wake();
    Ok(done)
}

/// A record's header: the path's length and bytes, then the content's size, both big-endian.
fn header(path: &str, size: u64) -> Vec<u8> {
    let length = u16::try_from(path.len()).unwrap_or(u16::MAX);
    let mut header = Vec::with_capacity(2 + path.len() + 8);
    header.extend_from_slice(&length.to_be_bytes());
    header.extend_from_slice(path.as_bytes());
    header.extend_from_slice(&size.to_be_bytes());
    header
}

/// Commits all of `bytes` to the channel, waiting for credit between writes.
fn write(line: &LinkLine, channel: u32, bytes: &[u8]) -> Result<(), Stopped> {
    let mut offset = 0;
    let mut wire = line.lock();
    loop {
        if !wire.open {
            return Err(Stopped::Gone);
        }
        let rest = bytes.get(offset..).unwrap_or_default();
        offset += wire
            .connection
            .write(channel, rest)
            .map_err(|_| Stopped::Gone)?;
        // The writer sends what was committed; a reader paused at the backlog may read again.
        line.wake();
        if offset >= bytes.len() {
            return Ok(());
        }
        wire = line.wait(wire);
    }
}
