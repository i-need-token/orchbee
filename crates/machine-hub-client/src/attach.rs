//! Attach or start: the one way a client reaches the hub of its data root, starting it when no
//! endpoint exists and replacing a hub of another version that nothing holds, as far as the call's
//! [`Start`] allows. Concurrent callers each may start a hub; the lock lets one serve and every
//! caller connects to it. The first `attach` names the client's local Session where the hub's
//! answer lists `sessions`. A hub without it, of an earlier release, serves one catalog to every
//! client, so only a client of `default` uses it, and any other treats it as a hub of another
//! version. A release hub admits every offer whose generations overlap its own, so a hub that
//! outlived an update admits the newer client; the client never uses a hub older than itself and
//! replaces it at once instead, unless a sign-in question waits for its answer there or it carries
//! the remote nodes of another Session of an older version.

use super::{
    AttachFailure, Attached, Attachment, HUB_ENTRY, Incompatible, Target,
    connection::{PAUSE, Reached, capacity_retry_left, connect, exchange},
    control, holders,
};
use crate::endpoint::LocalStream;
use orchbee_connection_handshake::{
    Answer, Build, CapabilityName, CapabilitySet, ConnectionKind, InitiatorMessage, Offer,
    OfferFailure, ProductVersion, Rejection, RejectionReason, SESSIONS, TCP, conclude_offer,
};
use orchbee_local_runtime::{
    DataRoot, PRODUCT_VERSION, RetainedChild, SessionName, compare_product_versions,
    create_private_directory, machine_hub_endpoint, spawn_retained,
};
#[cfg(windows)]
use orchbee_local_runtime::{
    LogLevel, LogValue, StandardStartFailure, TokenRights, log_event,
    spawn_retained_with_standard_rights, token_rights,
};
use orchbee_machine_protocol::{
    Connection, Delivery, FrameDecoder, Gates, Message,
    hub::{self, AttachOutcome, Reply, Request},
};
use std::{
    ffi::OsStr,
    io::{self, Read, Write},
    net::Shutdown,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard, PoisonError},
    thread,
    time::{Duration, Instant},
};

#[cfg(test)]
mod tests;

/// Hubs one call may start.
const STARTS: u8 = 8;
/// The pause after a `stopping` answer doubles from [`PAUSE`] up to this.
const CLOSING_PAUSE_MAX: Duration = Duration::from_millis(250);
/// How long a call waits after a hub it started exited 0, having lost the lock to another hub that
/// has not bound yet, before it starts one again; it doubles with each loss up to the maximum.
const RESTART_PAUSE: Duration = Duration::from_millis(200);
const RESTART_PAUSE_MAX: Duration = Duration::from_millis(1_600);
/// How long a call that may start no hub waits, once the endpoint is gone, for a hub somebody else
/// starts.
const GONE_WAIT: Duration = Duration::from_secs(10);
/// One read of the carrier.
pub(super) const READ_BUFFER_BYTES: usize = 64 * 1024;

/// An attached connection: its carrier, its protocol state, and whatever arrived after the reply in
/// the same reads.
pub(super) struct Link {
    pub(super) stream: LocalStream,
    pub(super) connection: Connection<hub::Hub>,
    pub(super) decoder: FrameDecoder,
    pub(super) early: Vec<Delivery<hub::Hub>>,
    pub(super) attached: Attached,
    /// The capability names the hub's answer lists; a gated request goes only where it is listed.
    pub(super) capabilities: CapabilitySet,
}

/// Whether a call may start a hub.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Start {
    /// Whenever no endpoint exists, once a closing hub is gone too: `open`.
    Always,
    /// Whenever no endpoint exists, until a hub this call did not drain answers `stopping`, which
    /// ends the call `closing` at once: the owner's re-attachment after a lost connection, and a
    /// holder's restart after its owner ended, whose hub may have been asked to stop.
    UntilStopping,
    /// Never, except in place of a hub older than this client that it drained: the owner's
    /// re-attachment after its hub was asked to stop. The call attaches to a hub somebody else
    /// starts, replaces a hub older than itself as [`Start::Always`] does, reports any other hub
    /// of another version without replacing it, and fails `closing` at its deadline or
    /// [`GONE_WAIT`] after the endpoint is gone.
    Never,
    /// Never, and only to the hub serving the data root now: no endpoint, or a hub answering
    /// `stopping`, fails `closing` at once, a hub of another version is reported without being
    /// replaced, and nothing is created.
    Present,
}

/// Ends an attach or start early, for the owner's `close`. It is checked before every attempt, it
/// ends the reads of the attempt in flight at once, and a hub starts only under its lock, so once
/// [`Cancel::cancel`] returns no start is under way and none begins.
#[derive(Default)]
pub(super) struct Cancel(Mutex<Cancelling>);

#[derive(Default)]
struct Cancelling {
    cancelled: bool,
    /// A handle to the carrier the attempt in flight reads.
    reading: Option<LocalStream>,
}

impl Cancel {
    fn lock(&self) -> MutexGuard<'_, Cancelling> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Cancels every call that takes this, now and later, after a start under way has finished.
    pub(super) fn cancel(&self) {
        let mut cancelling = self.lock();
        cancelling.cancelled = true;
        if let Some(stream) = cancelling.reading.take() {
            let _ended = stream.shutdown(Shutdown::Both);
        }
    }

    fn is_cancelled(&self) -> bool {
        self.lock().cancelled
    }

    /// Runs `start` unless cancelled, holding the lock throughout, so `cancel` waits for it.
    fn start<T>(&self, start: impl FnOnce() -> T) -> Option<T> {
        let cancelling = self.lock();
        let started = (!cancelling.cancelled).then(start);
        drop(cancelling);
        started
    }

    /// Lets `cancel` end the reads of `stream` until the guard drops; `None` once cancelled.
    fn watch(&self, stream: &LocalStream) -> Option<Watch<'_>> {
        let mut cancelling = self.lock();
        if cancelling.cancelled {
            return None;
        }
        cancelling.reading = stream.try_clone().ok();
        Some(Watch(self))
    }
}

/// The attempt in flight, whose reads [`Cancel::cancel`] ends.
struct Watch<'a>(&'a Cancel);

impl Drop for Watch<'_> {
    fn drop(&mut self) {
        self.0.lock().reading = None;
    }
}

/// The endpoint of `root`, after creating `internal/machines/` privately.
fn endpoint(root: &DataRoot) -> Result<PathBuf, AttachFailure> {
    drop(create_private_directory(&root.machines()).map_err(|_| AttachFailure::DataRoot)?);
    machine_hub_endpoint(root).map_err(|_| AttachFailure::DataRoot)
}

/// Connects to the hub of `target`'s data root, offers `machine-hub` and attaches as `attachment`
/// of its local Session, starting the hub from its program when none runs and `start` allows it,
/// within `deadline`. `cancel` ends the call early with `timeout`.
pub(super) fn attach(
    target: &Target,
    attachment: Attachment,
    deadline: Instant,
    start: Start,
    cancel: &Cancel,
) -> Result<Link, AttachFailure> {
    let (root, session) = (&target.root, &target.session);
    // Only a Session's Server has just become that Session, so only it skips it among the
    // Sessions an older hub carries remote nodes for.
    let server_of = attachment.session_server.then_some(session.as_str());
    let endpoint = if start == Start::Present {
        // A data root that does not exist yet has no hub.
        machine_hub_endpoint(root).map_err(|_| AttachFailure::Closing)?
    } else {
        endpoint(root)?
    };
    let executable = &target.program;
    let mut child: Option<RetainedChild> = None;
    let mut starts = 0;
    let mut restart_pause = RESTART_PAUSE;
    let mut rest_until: Option<Instant> = None;
    let mut first_capacity: Option<Instant> = None;
    // The last definite answer was `stopping`, and the pause before the next attempt.
    let mut closing = false;
    let mut closing_pause = PAUSE;
    // An incompatible hub this call drained answers as before until it exits.
    let mut replaced = false;
    // Under `Never`: when the endpoint was found gone after the last `stopping` answer.
    let mut gone_since: Option<Instant> = None;
    loop {
        if cancel.is_cancelled() {
            return Err(AttachFailure::Timeout);
        }
        if Instant::now() >= deadline {
            return Err(if closing || start == Start::Never {
                AttachFailure::Closing
            } else {
                AttachFailure::Timeout
            });
        }
        let mut stopping = false;
        match attempt(&endpoint, attachment, session, deadline, cancel) {
            Ok(((stream, connection, decoder, early, hub), capabilities)) => {
                return Ok(Link {
                    stream,
                    connection,
                    decoder,
                    early,
                    attached: Attached { hub, starts },
                    capabilities,
                });
            }
            Err(Attempt::Stopping) => stopping = true,
            Err(Attempt::Lost) => {}
            Err(Attempt::Violation) => return Err(AttachFailure::Lost),
            // Its one catalog is not this Session's, or it serves an earlier release's behavior.
            Err(Attempt::OneCatalog(version) | Attempt::Older(version)) => {
                if !replaced {
                    replace(&endpoint, version, server_of, start, deadline, cancel)?;
                    replaced = true;
                }
                stopping = true;
            }
            Err(Attempt::Refused(rejection)) => match rejection.reason {
                RejectionReason::Stopping => stopping = true,
                RejectionReason::Capacity => {
                    closing = false;
                    if !capacity_retry_left(&mut first_capacity) {
                        return Err(AttachFailure::Unavailable);
                    }
                }
                RejectionReason::InitiatorTooOld
                | RejectionReason::InitiatorTooNew
                | RejectionReason::FingerprintMismatch => {
                    let version = rejection.product_version.as_str().to_owned();
                    if !replaced {
                        replace(&endpoint, version, server_of, start, deadline, cancel)?;
                        replaced = true;
                    }
                    stopping = true;
                }
                RejectionReason::EnvironmentMismatch => {
                    return Err(AttachFailure::Incompatible(Incompatible::Environment {
                        environment: rejection.environment.as_str().to_owned(),
                    }));
                }
                _ => return Err(AttachFailure::Incompatible(Incompatible::Protocol)),
            },
            Err(Attempt::Foreign) => {
                return Err(AttachFailure::Incompatible(Incompatible::Protocol));
            }
            Err(Attempt::Denied) => return Err(AttachFailure::Denied),
            Err(Attempt::Elevated) => return Err(AttachFailure::Elevated),
            Err(Attempt::Nothing) if start == Start::Present => return Err(AttachFailure::Closing),
            Err(Attempt::Nothing) if start == Start::Never && !replaced => {
                closing = false;
                if gone_since.get_or_insert_with(Instant::now).elapsed() >= GONE_WAIT {
                    return Err(AttachFailure::Closing);
                }
            }
            Err(Attempt::Nothing) => {
                closing = false;
                if let Some(running) = child.as_mut() {
                    match running.try_wait() {
                        Ok(None) => {}
                        // It lost the lock to another hub, or closed at once: connect again.
                        Ok(Some(status)) if status.success() => {
                            child = None;
                            rest_until = Some(Instant::now() + restart_pause);
                            restart_pause = (restart_pause * 2).min(RESTART_PAUSE_MAX);
                        }
                        Ok(Some(_)) | Err(_) => return Err(AttachFailure::Unavailable),
                    }
                }
                let rested = rest_until.is_none_or(|until| Instant::now() >= until);
                if child.is_none() && rested {
                    if starts == STARTS {
                        return Err(AttachFailure::Unavailable);
                    }
                    let Some(spawned) = cancel.start(|| start_hub(executable)) else {
                        return Err(AttachFailure::Timeout);
                    };
                    starts += 1;
                    child = Some(spawned.map_err(|_| AttachFailure::Unavailable)?);
                }
            }
        }
        let pause = if stopping {
            if start == Start::Present || (start == Start::UntilStopping && !replaced) {
                return Err(AttachFailure::Closing);
            }
            closing = true;
            gone_since = None;
            let pause = closing_pause;
            closing_pause = (closing_pause * 2).min(CLOSING_PAUSE_MAX);
            pause
        } else {
            closing_pause = PAUSE;
            PAUSE
        };
        thread::sleep(pause.min(deadline.saturating_duration_since(Instant::now())));
    }
}

/// Starts a hub. On Windows a process that fails the standard-rights gate, as Win32-OpenSSH starts
/// an administrator's shell, starts it with a standard token derived from its own, so the hub
/// admits this user's standard processes beside its administrator ones; when that start fails it
/// starts the hub with its own token, as before, and records `machine-hub-rights` with `reason`
/// `derive`, `still-elevated` or `start`, the last with the start's `error`.
fn start_hub(executable: &Path) -> io::Result<RetainedChild> {
    let entry = [OsStr::new(HUB_ENTRY)];
    #[cfg(windows)]
    if !token_rights().is_ok_and(TokenRights::is_standard) {
        match spawn_retained_with_standard_rights(executable, &entry) {
            Ok(child) => return Ok(child),
            Err(failure) => {
                let (reason, error) = match failure {
                    StandardStartFailure::Derive => ("derive", None),
                    StandardStartFailure::StillElevated => ("still-elevated", None),
                    StandardStartFailure::Start(error) => ("start", Some(error.kind())),
                };
                let mut fields = vec![("reason", LogValue::Token(reason))];
                fields.extend(error.map(|kind| ("error", LogValue::from(kind))));
                log_event(LogLevel::Warning, "machine-hub-rights", &fields);
            }
        }
    }
    spawn_retained(executable, &entry)
}

/// The failure that names a hub of another version, `version`, that this call leaves running.
fn held(version: String) -> AttachFailure {
    AttachFailure::Incompatible(Incompatible::Held { version })
}

/// Drains an incompatible hub of this environment, of version `version`, when nothing holds it and
/// `start` lets this call, the Server of the local Session `server_of` when it names one, replace
/// it; otherwise reports it. A hub older than this client is held only by the sign-in question it
/// reports open and by a Session of an older version but `server_of` whose remote nodes it
/// carries, every opening but `present` replaces it, and one whose `query` cannot be read now
/// fails `unavailable`, so a later attachment asks again; any other hub only an opening that may
/// start one replaces, when the holder check finds nothing.
fn replace(
    endpoint: &Path,
    version: String,
    server_of: Option<&str>,
    start: Start,
    deadline: Instant,
    cancel: &Cancel,
) -> Result<(), AttachFailure> {
    let older = older(&version);
    let may_replace = match start {
        Start::Always | Start::UntilStopping => true,
        Start::Never => older,
        Start::Present => false,
    };
    if !may_replace {
        // Somebody else's hub: this owner may not replace what it cannot start.
        return Err(held(version));
    }
    let hub = match control::queried(endpoint, deadline) {
        Ok(Some(hub)) => hub,
        // It went meanwhile: nothing is left to replace.
        Ok(None) if older => return Ok(()),
        // An older hub that cannot say now is asked again by a later attachment.
        Err(_) if older => return Err(AttachFailure::Unavailable),
        // Whatever cannot be proved unheld stays.
        Ok(None) | Err(_) => return Err(held(version)),
    };
    let found = if older {
        holders::Hub::Older {
            server_of,
            login_question: hub.login_question,
            node_sessions: hub.node_sessions.as_deref(),
        }
    } else {
        holders::Hub::NotOlder(hub.process_id)
    };
    match holders::held(found, deadline) {
        Some(holders::Holder::LoginQuestion) => {
            return Err(AttachFailure::Incompatible(Incompatible::Asking {
                version,
            }));
        }
        Some(holders::Holder::Session(carrier)) => {
            let (version, session) = match carrier {
                Some(carrier) => (carrier.version, Some(carrier.session)),
                None => (version, None),
            };
            return Err(AttachFailure::Incompatible(Incompatible::Carrying {
                version,
                session,
            }));
        }
        Some(holders::Holder::Client) => return Err(held(version)),
        None => {}
    }
    // A closed owner leaves the hub as it found it.
    if cancel.is_cancelled() {
        return Err(AttachFailure::Timeout);
    }
    control::drain(endpoint, deadline).map_err(|_| AttachFailure::Unavailable)
}

/// How one attempt ended, short of `attached`.
enum Attempt {
    /// No endpoint.
    Nothing,
    /// The endpoint refused this process.
    Denied,
    /// A hub started as administrator refused this standard process.
    Elevated,
    /// The hub refused the offer.
    Refused(Rejection),
    /// The hub, of the version it names, serves one catalog to every client, and this client's
    /// Session is not `default`.
    OneCatalog(String),
    /// The hub admitted the offer but is of the earlier version it names.
    Older(String),
    /// The answer was not a handshake answer to this offer.
    Foreign,
    /// The hub answered the attachment `stopping`, sent `bye`, or closed in `closing`.
    Stopping,
    /// The carrier failed, the deadline passed, or the call was cancelled; another attempt may
    /// succeed.
    Lost,
    /// Either side broke the protocol.
    Violation,
}

type Exchanged = (
    LocalStream,
    Connection<hub::Hub>,
    FrameDecoder,
    Vec<Delivery<hub::Hub>>,
    hub::HubState,
);

/// One connection: connect, offer `machine-hub`, and attach as a client of `session`, with its
/// reads ended by `cancel`; the capability names the answer lists come with it.
fn attempt(
    endpoint: &Path,
    attachment: Attachment,
    session: &SessionName,
    deadline: Instant,
    cancel: &Cancel,
) -> Result<(Exchanged, CapabilitySet), Attempt> {
    let stream = connect(endpoint, deadline).map_err(|reached| match reached {
        Reached::Nothing => Attempt::Nothing,
        Reached::Lost => Attempt::Lost,
        Reached::Denied => Attempt::Denied,
        Reached::Elevated => Attempt::Elevated,
    })?;
    let Some(_watch) = cancel.watch(&stream) else {
        return Err(Attempt::Lost);
    };
    let answer = offer(&stream, deadline)?;
    if older(answer.product_version.as_str()) {
        return Err(Attempt::Older(answer.product_version.as_str().to_owned()));
    }
    let named = if answer.capabilities.contains(SESSIONS) {
        orchbee_machine_protocol::SessionName::new(session.as_str()).ok()
    } else if session.is_default() {
        // The one catalog such a hub serves is `default`'s.
        None
    } else {
        return Err(Attempt::OneCatalog(
            answer.product_version.as_str().to_owned(),
        ));
    };
    let gates = Gates::of(&answer.capabilities);
    exchange_attach(stream, attachment, named, gates, deadline)
        .map(|exchanged| (exchanged, answer.capabilities))
}

/// Whether a hub of product version `version` is older than this client.
fn older(version: &str) -> bool {
    compare_product_versions(version, PRODUCT_VERSION).is_lt()
}

/// Offers `machine-hub` and returns the hub's answer.
fn offer(stream: &LocalStream, deadline: Instant) -> Result<Answer, Attempt> {
    let mut offer = Offer::local(
        ConnectionKind::MachineHub,
        ProductVersion::new(PRODUCT_VERSION).expect("the product version is printable ASCII"),
        Build::default(),
        orchbee_local_runtime::environment_name(),
    );
    // A release build carries no page's connections until pages ship.
    if orchbee_local_runtime::web_pages_live() {
        offer.capabilities = offer
            .capabilities
            .with(CapabilityName::new(TCP).expect("a registered name"))
            .expect("one more name stays within the capability bound");
    }
    let reply = exchange(stream, &InitiatorMessage::Offer(offer.clone()), deadline)
        .map_err(|_| Attempt::Lost)?;
    match conclude_offer(&offer, reply) {
        Ok(answer) => Ok(answer),
        Err(OfferFailure::Rejected(rejection)) => Err(Attempt::Refused(rejection)),
        Err(OfferFailure::InvalidAnswer | OfferFailure::UnexpectedReply) => Err(Attempt::Foreign),
    }
}

/// Sends `attach`, naming `session` when the hub reads it, on an answered connection whose answer
/// negotiated `gates` and reads until its reply; later deliveries read with it are kept for the
/// owner.
fn exchange_attach(
    stream: LocalStream,
    attachment: Attachment,
    session: Option<orchbee_machine_protocol::SessionName>,
    gates: Gates,
    deadline: Instant,
) -> Result<Exchanged, Attempt> {
    let mut connection = Connection::<hub::Hub>::initiator();
    connection.set_gates(gates);
    let id = connection
        .request(Request::Attach(hub::Attach {
            presence: attachment.presence,
            asks: attachment.asks,
            watch: attachment.watch,
            session,
        }))
        .map_err(|_| Attempt::Violation)?;
    let mut bytes = Vec::new();
    while let Some(frame) = connection.poll_transmit() {
        bytes.extend_from_slice(&frame.encode());
    }
    let mut output = &stream;
    output.write_all(&bytes).map_err(|_| Attempt::Lost)?;
    let mut decoder = FrameDecoder::new();
    let mut buffer = vec![0; READ_BUFFER_BYTES];
    let mut early = Vec::new();
    let mut hub = None;
    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Err(Attempt::Lost);
        }
        stream
            .set_read_timeout(Some(remaining))
            .map_err(|_| Attempt::Lost)?;
        let mut input = &stream;
        let read = match input.read(&mut buffer) {
            Ok(0) | Err(_) => return Err(Attempt::Lost),
            Ok(read) => read,
        };
        let mut offset = 0;
        while let Some(rest) = buffer.get(offset..read).filter(|rest| !rest.is_empty()) {
            let (consumed, frame) = decoder.decode(rest).map_err(|_| Attempt::Violation)?;
            offset += consumed;
            if let Some(frame) = frame {
                let delivery = connection
                    .receive(&frame)
                    .map_err(|_| Attempt::Violation)?
                    .delivery;
                match delivery {
                    Some(Delivery::Message(Message::Reply {
                        id: answered,
                        reply: Reply::Attach(outcome),
                        ..
                    })) if answered == id => match outcome {
                        AttachOutcome::Attached { hub: state } => hub = Some(state),
                        AttachOutcome::Stopping | AttachOutcome::Unknown => {
                            return Err(Attempt::Stopping);
                        }
                    },
                    Some(Delivery::Message(Message::Bye { .. })) if hub.is_none() => {
                        return Err(Attempt::Stopping);
                    }
                    Some(delivery) if hub.is_some() => early.push(delivery),
                    _ => {}
                }
            }
            if consumed == 0 {
                break;
            }
        }
        if let Some(hub) = hub {
            stream.set_read_timeout(None).map_err(|_| Attempt::Lost)?;
            stream.set_write_timeout(None).map_err(|_| Attempt::Lost)?;
            return Ok((stream, connection, decoder, early, hub));
        }
    }
}
