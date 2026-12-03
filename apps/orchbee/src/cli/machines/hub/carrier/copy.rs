//! The start of a copy carrier, in its owner thread before the link threads run: the copy line's
//! report names the remote system, the remote may install the release itself, and otherwise the
//! hub picks its release for that system, writes the Client's byte count and the Client itself,
//! and reads the copy line's [`READY`] before the writer sends the offer.
//! `docs/machines.md#the-copy-line` owns the rules.

use super::{Launch, LinkLine};
use crate::cli::machines::hub::state::Shared;
use orchbee_machine_protocol::{Token, hub::InstallFailure};
use orchbee_workbench_client::application::machine_ssh::{
    READY, RemoteAnswer, RemoteInstall, reported,
};
use std::{
    fs::File,
    io::{self, PipeReader, PipeWriter, Read, Write},
    time::{Duration, Instant},
};

/// The longest line the copy line writes before the helper starts.
const LINE: usize = 64;
/// One read of the Client.
const CHUNK: usize = 64 * 1024;
/// The Machine hears of the copy's progress at most this often, and once this many bytes went.
const PROGRESS_EVERY: Duration = Duration::from_millis(250);
const PROGRESS_BYTES: u64 = 1024 * 1024;

/// Has the remote install the release itself or places the Client there, and returns the
/// carrier's input and output once the copy line runs the installed release's helper or the
/// Client; `None` when the copy ended first, after which the carrier's end says why, or when it
/// failed here, which the Machine has heard.
pub(super) fn place(
    shared: &Shared,
    launch: &Launch,
    carrier: u64,
    line: &LinkLine,
    mut input: PipeWriter,
    mut output: PipeReader,
) -> Option<(PipeWriter, PipeReader)> {
    let report = text(shared, carrier, &mut output)?;
    let Some((platform, architecture)) = reported(&report) else {
        fail(shared, carrier, InstallFailure::Failed);
        return None;
    };
    let (Ok(platform), Ok(architecture)) = (Token::new(platform), Token::new(architecture)) else {
        fail(shared, carrier, InstallFailure::Failed);
        return None;
    };
    if let Some(remote) = launch
        .remote
        .as_ref()
        .filter(|_| RemoteInstall::runs_on(platform.as_str()))
    {
        let (named, kind) = (platform.clone(), architecture.clone());
        shared.lock().machine_of(carrier, |machine, cx| {
            machine.installing_itself(carrier, named, kind, cx)
        });
        shared.wake();
        // A copy installs only this build's own version, as its line was made for.
        let program = remote.program(env!("CARGO_PKG_VERSION"));
        if input.write_all(program.as_bytes()).is_err() {
            return None;
        }
        let answer = text(shared, carrier, &mut output)?;
        let mut hub = shared.lock();
        match RemoteAnswer::read(&answer) {
            Some(RemoteAnswer::Installed) => {
                hub.machine_of(carrier, |machine, cx| machine.installed_itself(carrier, cx));
                drop(hub);
                shared.wake();
                return Some((input, output));
            }
            Some(RemoteAnswer::Offline) => {
                hub.machine_of(carrier, |machine, _| machine.offline_itself(carrier));
            }
            Some(RemoteAnswer::Failed(status)) => {
                hub.machine_of(carrier, |machine, cx| {
                    machine.failed_itself(carrier, status, cx)
                });
                drop(hub);
                shared.wake();
                return None;
            }
            None => {
                drop(hub);
                fail(shared, carrier, InstallFailure::Failed);
                return None;
            }
        }
        drop(hub);
        shared.wake();
    }
    let Some(source) = launch.sources.get(&platform, &architecture) else {
        fail(shared, carrier, InstallFailure::NoRelease);
        return None;
    };
    let total = source.copy_bytes();
    let (client, size) = source.client();
    {
        let mut hub = shared.lock();
        if let Some(handle) = hub.carriers.get_mut(&carrier) {
            handle.source = Some(source.clone());
        }
        hub.machine_of(carrier, |machine, cx| {
            machine.copying(carrier, platform, architecture, total, cx)
        });
    }
    shared.wake();
    let Ok(file) = File::open(client) else {
        fail(shared, carrier, InstallFailure::Failed);
        return None;
    };
    if input.write_all(format!("{size}\n").as_bytes()).is_err() {
        return None;
    }
    let mut progress = Progress::new(shared, carrier);
    let mut file = file.take(size);
    let mut buffer = vec![0; CHUNK];
    let mut sent = 0;
    loop {
        if !line.lock().open {
            return None;
        }
        let read = match file.read(&mut buffer) {
            Ok(0) => break,
            Ok(read) => read,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => {
                fail(shared, carrier, InstallFailure::Failed);
                return None;
            }
        };
        if input
            .write_all(buffer.get(..read).unwrap_or_default())
            .is_err()
        {
            return None;
        }
        sent += read as u64;
        progress.report(sent);
    }
    // The Client shrank under the hub: the remote waits for bytes that never come.
    if sent != size {
        fail(shared, carrier, InstallFailure::Failed);
        return None;
    }
    progress.flush(sent);
    if text(shared, carrier, &mut output)? != READY.as_bytes() {
        fail(shared, carrier, InstallFailure::Failed);
        return None;
    }
    Some((input, output))
}

/// Tells the Machine of `carrier` that its install failed with `failure`.
pub(super) fn fail(shared: &Shared, carrier: u64, failure: InstallFailure) {
    shared.lock().machine_of(carrier, |machine, cx| {
        machine.install_failed(carrier, failure, cx)
    });
    shared.wake();
}

/// One line of the copy line, without its LF or a CR before it; `None` when the output ended,
/// or, once the Machine heard that the install failed, when the line runs longer than any the
/// copy line writes, as when the remote shell writes something else first.
fn text(shared: &Shared, carrier: u64, output: &mut PipeReader) -> Option<Vec<u8>> {
    let mut line = Vec::new();
    let mut byte = [0];
    loop {
        match output.read(&mut byte) {
            Ok(0) => return None,
            Ok(_) if byte[0] == b'\n' => break,
            Ok(_) if line.len() >= LINE => {
                fail(shared, carrier, InstallFailure::Failed);
                return None;
            }
            Ok(_) => line.push(byte[0]),
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(_) => return None,
        }
    }
    if line.last() == Some(&b'\r') {
        line.pop();
    }
    Some(line)
}

/// The copy's progress as the Machine hears it: once [`PROGRESS_BYTES`] more went and
/// [`PROGRESS_EVERY`] passed, so a fast copy sends few events.
pub(super) struct Progress<'a> {
    shared: &'a Shared,
    carrier: u64,
    told: u64,
    at: Instant,
}

impl<'a> Progress<'a> {
    pub(super) fn new(shared: &'a Shared, carrier: u64) -> Self {
        Self {
            shared,
            carrier,
            told: 0,
            at: Instant::now(),
        }
    }

    /// `done` bytes are copied.
    pub(super) fn report(&mut self, done: u64) {
        if done.saturating_sub(self.told) >= PROGRESS_BYTES && self.at.elapsed() >= PROGRESS_EVERY {
            self.flush(done);
        }
    }

    /// Tells the Machine `done` now.
    pub(super) fn flush(&mut self, done: u64) {
        self.told = done;
        self.at = Instant::now();
        let carrier = self.carrier;
        self.shared.lock().machine_of(carrier, |machine, cx| {
            machine.transferred(carrier, done, cx)
        });
        self.shared.wake();
    }
}
