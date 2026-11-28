//! The hub's askpass endpoint: each askpass helper hands it one question, which the hub matches to
//! a running carrier by its ticket and gives that Machine; the helper's connection then says only
//! whether the answer was taken, or, after the hub named a remembered answer for the helper to read
//! itself, whether it found one. No answer ever reaches this endpoint.
//! `docs/machines.md#askpass-helper` owns the pairing.

use super::{carrier::Launch, machine::Raised, state::Shared};
use crate::cli::machines::askpass::{
    ANSWER_ROLE, ASKPASS_ROLE, Asked, RAISE_HEADER_BYTES, REMEMBERED, Raise, TAKEN, TICKET_BYTES,
    UNREMEMBERED, hex, question, unhex,
};
use orchbee_machine_hub_client::{
    self as machine_endpoint, LocalListener, LocalStream, names_private_endpoint, private_endpoint,
};
use orchbee_machine_protocol::{AnswerToken, PathText, hub::AnswerEndpoint, hub::QuestionKind};
use orchbee_workbench_client::application::machine_credentials::SecretKind;
use std::{
    io::{Read, Write},
    net::Shutdown,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

/// Helper connections served at once.
pub(super) const HELPERS: usize = 16;
/// The bound on reading a helper's record.
const RECORD: Duration = Duration::from_secs(5);
/// The listener's pause between accept attempts.
const ACCEPT_PAUSE: Duration = Duration::from_millis(10);
/// Binds the askpass endpoint under a fresh name; its name and listener.
pub(super) fn bind() -> Option<(String, LocalListener)> {
    let mut suffix = [0; 8];
    getrandom::fill(&mut suffix).ok()?;
    let path = private_endpoint(
        ASKPASS_ROLE,
        &format!("{}-{}", std::process::id(), hex(&suffix)),
    );
    let name = path.to_str()?.to_owned();
    let listener = machine_endpoint::bind(&path).ok()?;
    listener.set_nonblocking(true).ok()?;
    Some((name, listener))
}

/// Accepts helpers until `stop`; each proves its user before a byte is read and is read on its own
/// thread, at most 16 at once.
pub(super) fn listen(
    shared: &Arc<Shared>,
    launch: &Arc<Launch>,
    listener: &LocalListener,
    stop: &AtomicBool,
) {
    while !stop.load(Ordering::Acquire) {
        let Ok((stream, ())) = listener.accept() else {
            thread::sleep(ACCEPT_PAUSE);
            continue;
        };
        {
            let mut hub = shared.lock();
            if hub.helpers >= HELPERS {
                continue;
            }
            hub.helpers += 1;
        }
        let started = {
            let (shared, launch) = (shared.clone(), launch.clone());
            thread::Builder::new()
                .name("orchbee-hub-askpass".into())
                .spawn(move || serve(&shared, &launch, &stream))
        };
        if started.is_err() {
            shared.lock().helpers -= 1;
        }
    }
}

fn serve(shared: &Shared, launch: &Launch, stream: &LocalStream) {
    if let Some((carrier, serial)) = admit(shared, launch, stream) {
        follow(shared, stream, carrier, serial);
    }
    let _closed = stream.shutdown(Shutdown::Both);
    shared.lock().helpers -= 1;
    shared.wake();
}

/// Reads the helper's record and hands its question to the Machine whose carrier its ticket names;
/// that carrier and the helper's registration, or `None` to close it. A helper the hub cannot ask
/// for a carrier it knows ends that carrier first, so `ssh` never reads the empty answer a refused
/// helper would leave; a record without a known ticket names no carrier to end. Whether `ssh` may be
/// given a remembered answer is read, once in the hub's life, before the lock is taken.
fn admit(shared: &Shared, launch: &Launch, stream: &LocalStream) -> Option<(u64, u64)> {
    let raise = read(stream)?;
    let ticket = unhex(&raise.ticket).filter(|ticket| *ticket != [0; TICKET_BYTES])?;
    let raised = raise.question.and_then(raised);
    let recallable = raised
        .as_ref()
        .is_some_and(|raised| SecretKind::of(&raised.kind).is_some())
        && launch.recalls();
    let mut hub = shared.lock();
    let carrier = hub
        .carriers
        .iter()
        .find(|(_, handle)| handle.ticket == ticket)
        .map(|(carrier, _)| *carrier)?;
    // `ssh` asks one question at a time; a second helper of one carrier is not asked.
    let admitted =
        raised.and_then(|raised| Some((raised, hub.admit_asker(carrier, stream.clone())?)));
    let serial = match admitted {
        Some((raised, serial)) => {
            hub.machine_of(carrier, |machine, cx| {
                machine.question(carrier, raised, recallable, cx)
            });
            Some(serial)
        }
        None => {
            hub.machine_of(carrier, |machine, cx| machine.refuse(carrier, cx));
            None
        }
    };
    let recall = hub.take_recall(carrier);
    drop(hub);
    shared.wake();
    // A recall the helper never reads leaves it waiting; its leaving then ends the attempt.
    if let Some(record) = recall {
        let _sent = stream
            .set_write_timeout(Some(RECORD))
            .and_then(|()| (&*stream).write_all(&record));
    }
    serial.map(|serial| (carrier, serial))
}

/// Waits for the helper's last byte, or its leaving, and tells the Machine, unless the hub already
/// closed this helper. A helper that found nothing remembered says so and keeps its question.
fn follow(shared: &Shared, stream: &LocalStream, carrier: u64, serial: u64) {
    let waits = stream.set_read_timeout(None).is_ok();
    loop {
        let mut byte = [0; 1];
        let read = (waits && matches!((&*stream).read(&mut byte), Ok(1))).then_some(byte[0]);
        let mut hub = shared.lock();
        if read == Some(UNREMEMBERED) {
            if hub.holds_asker(carrier, serial) {
                hub.machine_of(carrier, |machine, cx| machine.unrecalled(carrier, cx));
            }
            drop(hub);
            shared.wake();
            continue;
        }
        if hub.release_asker(carrier, serial) {
            match read {
                Some(TAKEN) => {
                    hub.machine_of(carrier, |machine, cx| machine.taken(carrier, cx));
                }
                Some(REMEMBERED) => {
                    hub.machine_of(carrier, |machine, _| machine.recalled(carrier));
                }
                _ => hub.machine_of(carrier, |machine, cx| machine.unanswered(carrier, cx)),
            }
        }
        drop(hub);
        shared.wake();
        return;
    }
}

/// The helper's record within its bound.
fn read(stream: &LocalStream) -> Option<Raise> {
    let deadline = Instant::now() + RECORD;
    let mut header = [0; RAISE_HEADER_BYTES];
    read_before(stream, &mut header, deadline)?;
    let mut json = vec![0; Raise::length(&header)?];
    read_before(stream, &mut json, deadline)?;
    serde_json::from_slice(&json).ok()
}

/// The question a record asks, as the hub admits it.
fn raised(raise: Asked) -> Option<Raised> {
    let kind = match (raise.kind.as_str(), raise.host_key) {
        ("password", None) => QuestionKind::Password,
        ("key-passphrase", None) => QuestionKind::KeyPassphrase,
        ("host-key", Some(host_key)) => QuestionKind::HostKey { host_key },
        ("other", None) => QuestionKind::Other,
        _ => return None,
    };
    let endpoint = PathText::new(raise.endpoint)
        .ok()
        .filter(|endpoint| names_private_endpoint(endpoint.as_str(), ANSWER_ROLE))?;
    Some(Raised {
        kind,
        prompt: question::prompt_text(&raise.prompt)?,
        answer: AnswerEndpoint {
            endpoint,
            token: AnswerToken::from_bytes(unhex(&raise.token)?),
        },
    })
}

/// Fills `buffer` from `stream` before `deadline`.
fn read_before(stream: &LocalStream, buffer: &mut [u8], deadline: Instant) -> Option<()> {
    let mut filled = 0;
    while filled < buffer.len() {
        let remaining = deadline.checked_duration_since(Instant::now())?;
        stream
            .set_read_timeout(Some(remaining.max(Duration::from_millis(1))))
            .ok()?;
        match (&*stream).read(buffer.get_mut(filled..)?) {
            Ok(0) | Err(_) => return None,
            Ok(read) => filled += read,
        }
    }
    Some(())
}
