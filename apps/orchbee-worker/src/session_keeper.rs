//! The Session's Keeper as the Worker owns it: started once the Worker's first Host is ready, or
//! adopted from the Session record by a replacement Worker; each Host it starts registered with it
//! and told to attach it, again when its link failed; replaced once its process ended or it hangs;
//! and ended at a stop once the Host is gone. It is also updated when it runs another
//! installation's program: on Windows a new Keeper replaces it, and on macOS and Linux it executes
//! the new program in its own process. A Keeper another one took over from is retired (`retiring`).
//! A failed Keeper step leaves the terminals running unheld and the Worker serving, so nothing here
//! ends a program or the Worker (`proposals/platform/host-handover.md`, The Keeper's life from H2,
//! and the H4 design).
//!
//! A Host exchange runs either inside the Server request it serves, which watches that request's
//! Server stream, or between requests, where the Server's next request waits for it.

use std::{
    error::Error,
    io,
    num::NonZeroU32,
    path::Path,
    time::{Duration, Instant},
};

use orchbee_connection_handshake::{Build, ConnectionKind, EnvironmentName, Offer, ProductVersion};
use orchbee_local_ipc::LocalStream;
use orchbee_local_runtime::{
    DataRoot, ExactProcess, HoldingState, KeeperClient, KeeperProcess, KeeperRefusal, KeeperSlot,
    KeeperStatus, ModeCheckedLocalSessionRendezvous, RetainedChild,
};
use orchbee_terminal_protocol::{
    AttachKeeper, HandoverControl, HandoverProcess, HandoverRefusal, MessageRole,
};

use crate::host_connection::HostBrokerConnection;

mod refused;
mod retiring;
#[cfg(all(test, unix))]
mod tests;

pub(crate) use refused::{Refused, classify, token};
pub(crate) use retiring::RetiringKeeper;

/// How long a Keeper start or adoption may take, from its creation until it answered the Worker.
const CONNECT_BUDGET: Duration = Duration::from_secs(5);
/// How long the Worker waits to be served again by a Keeper that left it unanswered.
const REDIAL_BUDGET: Duration = Duration::from_secs(1);
/// How long ending a Keeper waits for it to exit.
const END_BOUND: Duration = Duration::from_secs(2);
/// How long a write of the Session record's Keeper slots may take.
const RECORD_BUDGET: Duration = Duration::from_secs(2);
/// How long a handover request between Server requests may take: a Host fails an `AttachKeeper`
/// that takes it more than two seconds, and the Server's next request waits meanwhile.
const BETWEEN_REQUESTS_BUDGET: Duration = Duration::from_secs(3);
/// How long after a Server request became readable the Keeper may still be waited for inside it: a
/// Host then has its whole time to attach the Keeper before that request's own exchange must start.
#[cfg(unix)]
pub(crate) const REQUEST_SHARE: Duration =
    crate::host_connection::LAST_START.saturating_sub(BETWEEN_REQUESTS_BUDGET);

/// Where a Host exchange runs: inside the Server request whose stream is named, which sends
/// nothing until it is answered, with the connection's whole exchange bound or within a budget;
/// or between requests.
#[derive(Clone, Copy)]
pub(crate) enum Serving<'a> {
    Request(&'a LocalStream),
    Within(&'a LocalStream, Duration),
    BetweenRequests,
}

/// The Keeper process this Worker answers for: the child it started, or the recorded Keeper it
/// adopted, held open on its exact identity.
enum Owner {
    Started(RetainedChild),
    Adopted(ExactProcess),
}

/// The Session's Keeper and this Worker's one connection to it.
pub(crate) struct SessionKeeper {
    owner: Owner,
    process: KeeperProcess,
    slot: KeeperSlot,
    endpoint_id: [u8; 16],
    /// None after a request that failed: a late reply or a cut frame may be left on its connection.
    client: Option<KeeperClient>,
    /// Whether it may hold a program: this Worker had a Host attach it, or adopted it.
    offered: bool,
    /// The programs its last status named, each terminal's and each background one.
    programs: Vec<KeeperProcess>,
    /// A live Keeper an adoption found in the other slot, which this Worker retires.
    other: Option<RetiringKeeper>,
}

/// A `TypedFailure` a Host sent for a handover request.
#[derive(Debug)]
pub(crate) struct HostRefusal(pub(crate) HandoverRefusal);

impl std::fmt::Display for HostRefusal {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match &self.0.reason {
            Some(reason) => write!(formatter, "the Host refused: {} ({reason})", self.0.code),
            None => write!(formatter, "the Host refused: {}", self.0.code),
        }
    }
}

impl Error for HostRefusal {}

impl HostRefusal {
    /// Whether `error` is a Host's refusal because a terminal of it still moves.
    fn moving(error: &(dyn Error + 'static)) -> bool {
        error.downcast_ref::<Self>().is_some_and(|refusal| {
            refusal.0.code == "move-passing" && refusal.0.reason.as_deref() == Some("moving")
        })
    }
}

impl SessionKeeper {
    /// Whether the Session record at `runtime` already names this Worker, which alone may start a
    /// Keeper: a restart's successor Worker waits for its Server to commit the restart. A record
    /// this Worker cannot read lets the start go ahead, which then fails as it would have.
    #[cfg(windows)]
    pub(crate) fn may_start(runtime: &Path) -> bool {
        data_root()
            .and_then(|root| orchbee_local_runtime::worker_recorded(&root, runtime))
            .unwrap_or(true)
    }

    /// Starts the Session's Keeper in `slot` from `executable`, the Terminal Host's program, as
    /// this Worker's registered child, and connects to it.
    ///
    /// # Errors
    ///
    /// Returns an error when the start or the connection fails; a Keeper started but not
    /// connected is ended first.
    pub(crate) fn start(
        runtime: &Path,
        slot: KeeperSlot,
        executable: &Path,
    ) -> Result<Self, Box<dyn Error>> {
        Self::start_by(runtime, slot, executable, None)
    }

    /// Starts the Keeper as [`SessionKeeper::start`] does, for a Server request that waits for it
    /// only until `by` when given. One still starting then is answered without a connection, as one
    /// that left the Worker unanswered, so it is asked again instead of ended.
    fn start_by(
        runtime: &Path,
        slot: KeeperSlot,
        executable: &Path,
        by: Option<Instant>,
    ) -> Result<Self, Box<dyn Error>> {
        let deadline = Instant::now() + CONNECT_BUDGET;
        let deadline = by.map_or(deadline, |by| deadline.min(by));
        let root = data_root()?;
        let (child, (pid, created)) =
            orchbee_local_runtime::start_keeper(&root, runtime, slot, executable, deadline)?;
        let mut owner = Owner::Started(child);
        let client = match connect(runtime, slot, deadline) {
            Ok(client) => Some(client),
            Err(_starting) if passed(by) => None,
            Err(error) => {
                // A Keeper no Host attached holds nothing, so ending it ends no program.
                owner.end(Instant::now() + END_BOUND);
                return Err(error);
            }
        };
        Ok(Self {
            owner,
            process: KeeperProcess { pid, created },
            slot,
            endpoint_id: endpoint_id(runtime, slot)?,
            client,
            offered: false,
            programs: Vec::new(),
            other: None,
        })
    }

    /// Adopts a live Keeper the Session record names, which must be `expected` when the caller
    /// names one, and connects to it; `None` when the record names no live Keeper. Without
    /// `expected` it adopts the current Keeper, or the one live Keeper left in the other slot,
    /// which it then makes current. A live Keeper in the slot not adopted is kept to retire.
    ///
    /// # Errors
    ///
    /// Returns an error when the record cannot be read or written, names no live Keeper that is
    /// `expected`, or the Keeper does not answer.
    pub(crate) fn adopt(
        runtime: &Path,
        expected: Option<(u32, u64)>,
    ) -> Result<Option<Self>, Box<dyn Error>> {
        Self::adopt_within(runtime, expected, CONNECT_BUDGET)
    }

    /// Adopts a live Keeper as [`SessionKeeper::adopt`] does without a name, but between Server
    /// requests, so one that is still slow keeps the next request waiting only briefly.
    ///
    /// # Errors
    ///
    /// As for [`SessionKeeper::adopt`].
    pub(crate) fn adopt_again(runtime: &Path) -> Result<Option<Self>, Box<dyn Error>> {
        Self::adopt_within(runtime, None, REDIAL_BUDGET)
    }

    fn adopt_within(
        runtime: &Path,
        expected: Option<(u32, u64)>,
        budget: Duration,
    ) -> Result<Option<Self>, Box<dyn Error>> {
        let root = data_root()?;
        let recorded = orchbee_local_runtime::recorded_keepers(&root, runtime)?;
        let mut live = recorded.live;
        if live.is_empty() {
            return Ok(None);
        }
        let index = match expected {
            Some(expected) => live
                .iter()
                .position(|(_, process)| process.identity() == expected)
                .ok_or_else(|| {
                    io::Error::new(
                        io::ErrorKind::InvalidData,
                        "the Session record names another Keeper",
                    )
                })?,
            None => live
                .iter()
                .position(|(slot, _)| *slot == recorded.current)
                .unwrap_or(0),
        };
        let (slot, process) = live.swap_remove(index);
        let (pid, created) = process.identity();
        let process = process.endable()?;
        let client = connect(runtime, slot, Instant::now() + budget)?;
        if slot != recorded.current {
            orchbee_local_runtime::make_session_keeper_current(
                &root,
                runtime,
                slot,
                (pid, created),
                Instant::now() + RECORD_BUDGET,
            )?;
        }
        let other = live
            .pop()
            .map(|(slot, process)| RetiringKeeper::adopted(slot, process))
            .transpose()?;
        Ok(Some(Self {
            owner: Owner::Adopted(process),
            process: KeeperProcess { pid, created },
            slot,
            endpoint_id: endpoint_id(runtime, slot)?,
            client: Some(client),
            offered: true,
            programs: Vec::new(),
            other,
        }))
    }

    /// The slot of the Session record's current Keeper, where a first Keeper starts.
    ///
    /// # Errors
    ///
    /// Returns an error when the record cannot be read.
    pub(crate) fn current_slot(runtime: &Path) -> Result<KeeperSlot, Box<dyn Error>> {
        Ok(orchbee_local_runtime::recorded_keepers(&data_root()?, runtime)?.current)
    }

    /// The Keeper's slot in the Session record.
    pub(crate) const fn slot(&self) -> KeeperSlot {
        self.slot
    }

    /// Starts the Session's Keeper as [`SessionKeeper::start`] does and has the Host `process`,
    /// which `host` serves, attach it between Server requests. Inside one, the Keeper is waited for
    /// only until `by`; one that is not attached by then stays the Session's, for the care to have
    /// the Host attach later.
    ///
    /// # Errors
    ///
    /// Returns an error when the start or the attachment fails; a Keeper no Host attached is ended
    /// first.
    pub(crate) fn start_attached(
        runtime: &Path,
        slot: KeeperSlot,
        executable: &Path,
        host: &HostBrokerConnection,
        process: (u32, u64),
        by: Option<Instant>,
    ) -> Result<Self, Box<dyn Error>> {
        let mut keeper = Self::start_by(runtime, slot, executable, by)?;
        keeper.answer_by(by);
        if let Err(error) = keeper.attach(host, Serving::BetweenRequests, process)
            && !passed(by)
        {
            // No terminal is held yet, so ending the Keeper ends no program.
            keeper.end(Instant::now() + END_BOUND);
            return Err(error);
        }
        Ok(keeper)
    }

    /// Registers the Host `process`, which `host` serves, and has it attach this Keeper, so it
    /// holds its running terminals here.
    ///
    /// # Errors
    ///
    /// Returns an error when the Keeper refuses the registration or the Host the attachment.
    pub(crate) fn attach(
        &mut self,
        host: &HostBrokerConnection,
        serving: Serving<'_>,
        process: (u32, u64),
    ) -> Result<(), Box<dyn Error>> {
        let (pid, created) = process;
        self.ask(|client| client.register_host(KeeperProcess { pid, created }))?
            .map_err(refusal)?;
        let keeper = self.named()?;
        let attach = HandoverControl::AttachKeeper(AttachKeeper {
            keeper,
            endpoint_id: self.endpoint_id,
        });
        self.offered = true;
        match request(host, serving, &attach)? {
            HandoverControl::KeeperAttached(attached) if attached == keeper => Ok(()),
            _ => Err(unexpected().into()),
        }
    }

    /// Has the Host `process`, whose link to this Keeper failed, detach it and attach it anew
    /// between Server requests. A Host fails its link for good at the first answer it misses, while
    /// the Keeper goes on holding everything of that Host, which holds it again under the same ids.
    ///
    /// # Errors
    ///
    /// Returns an error when the Host refuses the detach, as while a terminal of it moves, or the
    /// attachment fails.
    pub(crate) fn attach_again(
        &mut self,
        host: &HostBrokerConnection,
        process: (u32, u64),
    ) -> Result<(), Box<dyn Error>> {
        detach(host, self.named()?)?;
        self.attach(host, Serving::BetweenRequests, process)
    }

    /// The Keeper's process as a handover request names it.
    pub(crate) fn named(&self) -> io::Result<HandoverProcess> {
        Ok(HandoverProcess {
            pid: NonZeroU32::new(self.process.pid).ok_or_else(unexpected)?,
            creation_time: self.process.created,
        })
    }

    /// Makes one request on the Worker's connection, which a failed one leaves unusable.
    fn ask<T>(
        &mut self,
        request: impl FnOnce(&mut KeeperClient) -> io::Result<T>,
    ) -> io::Result<T> {
        let client = self
            .client
            .as_mut()
            .ok_or_else(|| io::Error::from(io::ErrorKind::NotConnected))?;
        let answered = request(client);
        if answered.is_err() {
            self.client = None;
        }
        answered
    }

    /// Has the Keeper answer whatever it is asked by `by`, for as long as a Server request waits
    /// for it; `None` once none does.
    pub(crate) fn answer_by(&mut self, by: Option<Instant>) {
        if let Some(client) = self.client.as_mut() {
            client.answer_by(by);
        }
    }

    /// Whether the Keeper certainly holds nothing: this Worker started it and, since it never came
    /// up, had no Host attach it.
    pub(crate) const fn unused(&self) -> bool {
        !self.offered
    }

    /// Whether the Worker's connection to the Keeper serves requests.
    pub(crate) const fn connected(&self) -> bool {
        self.client.is_some()
    }

    /// Has the Keeper of the Session at `runtime` answer this Worker now, which connects to it again
    /// first when an earlier request failed.
    ///
    /// # Errors
    ///
    /// Returns an error when the Keeper does not answer.
    pub(crate) fn answer(&mut self, runtime: &Path) -> Result<(), Box<dyn Error>> {
        if self.client.is_none() {
            self.client = Some(connect(runtime, self.slot, Instant::now() + REDIAL_BUDGET)?);
        }
        self.status()?;
        Ok(())
    }

    /// Whether the Keeper's process ended; one that cannot be observed counts as running.
    pub(crate) fn exited(&mut self) -> bool {
        match &mut self.owner {
            Owner::Started(child) => matches!(child.try_wait(), Ok(Some(_))),
            Owner::Adopted(process) => matches!(process.exited(), Ok(true)),
        }
    }

    /// Every holding and registered Host the Keeper reports.
    ///
    /// # Errors
    ///
    /// Returns an error when the Keeper does not answer within its reply bound.
    pub(crate) fn status(&mut self) -> io::Result<KeeperStatus> {
        let status = self.ask(KeeperClient::status)?;
        self.programs = programs(&status).map(|(_, program)| program).collect();
        Ok(status)
    }

    /// The programs the last status named, which a Keeper that stopped answering holds still, but
    /// for what its Hosts released since.
    pub(crate) fn last_programs(&self) -> &[KeeperProcess] {
        &self.programs
    }

    /// Assigns the orphaned `holding` to the registered Host `target` under `mark`.
    ///
    /// # Errors
    ///
    /// Returns an error when the Keeper refuses or does not answer.
    pub(crate) fn assign(
        &mut self,
        holding: [u8; 16],
        target: KeeperProcess,
        mark: [u8; 16],
    ) -> Result<(), Box<dyn Error>> {
        self.ask(|client| client.assign(holding, target, mark))?
            .map_err(refusal)
            .map_err(Into::into)
    }

    /// Discards the orphaned `holding`, which ends its program.
    ///
    /// # Errors
    ///
    /// Returns an error when the Keeper refuses or does not answer.
    pub(crate) fn discard(&mut self, holding: [u8; 16]) -> Result<(), Box<dyn Error>> {
        self.ask(|client| client.discard(holding))?
            .map_err(refusal)
            .map_err(Into::into)
    }

    /// Ends the Keeper and waits until it exited or `deadline` passes. The caller ends it only once
    /// no Host holds a terminal in it, so ending it ends no program.
    pub(crate) fn end(&mut self, deadline: Instant) {
        self.owner.end(deadline);
    }
}

impl SessionKeeper {
    /// The Keeper's process ID and creation time.
    pub(crate) const fn identity(&self) -> (u32, u64) {
        (self.process.pid, self.process.created)
    }

    /// Whether the Keeper runs `executable`: one this Worker started does; an adopted one runs
    /// the program its full image path names. `None` when that path cannot be read.
    pub(crate) fn runs(&self, executable: &Path) -> Option<bool> {
        let Owner::Adopted(process) = &self.owner else {
            return Some(true);
        };
        let image = process.image_path().ok()?;
        let canonical = |path: &Path| std::fs::canonicalize(path).ok();
        Some(canonical(&image)? == canonical(executable)?)
    }
}

#[cfg(unix)]
impl SessionKeeper {
    /// Whether the Keeper can execute another program in its own process.
    pub(crate) fn reexecs(&self) -> bool {
        self.client.as_ref().is_some_and(KeeperClient::reexecs)
    }

    /// Has the Keeper execute `executable` in its own process, which keeps its process, its
    /// holdings, and every connection.
    ///
    /// # Errors
    ///
    /// Returns the outer error when the Keeper does not answer within the update's bound, and
    /// the inner one when it refuses and keeps its program.
    pub(crate) fn reexec(&mut self, executable: &Path) -> io::Result<Result<(), io::Error>> {
        Ok(self
            .ask(|client| client.reexec(executable))?
            .map_err(refusal))
    }
}

/// Every program the Keeper of `status` holds, each terminal's and each background one, with the
/// state of its holding.
pub(crate) fn programs(
    status: &KeeperStatus,
) -> impl Iterator<Item = (HoldingState, KeeperProcess)> + '_ {
    let terminals = status
        .holdings
        .iter()
        .map(|holding| (holding.state, holding.program));
    let background = status
        .programs
        .iter()
        .map(|program| (program.state, program.process));
    terminals.chain(background)
}

impl Owner {
    fn end(&mut self, deadline: Instant) {
        let ended = match self {
            Self::Started(child) => child.terminate_before(deadline).map(drop),
            Self::Adopted(process) => process.end_before(deadline),
        };
        if let Err(error) = ended {
            crate::diagnostic_events::keeper_failed("end", &error);
        }
    }
}

/// Whether a Server request that waits for the Keeper until `by` waits no longer.
fn passed(by: Option<Instant>) -> bool {
    by.is_some_and(|by| Instant::now() >= by)
}

/// Has `host` detach `keeper` between Server requests.
fn detach(host: &HostBrokerConnection, keeper: HandoverProcess) -> Result<(), Box<dyn Error>> {
    match request(
        host,
        Serving::BetweenRequests,
        &HandoverControl::DetachKeeper(keeper),
    )? {
        HandoverControl::KeeperDetached => Ok(()),
        _ => Err(unexpected().into()),
    }
}

/// Sends `host` one handover request and reads its successful answer.
///
/// # Errors
///
/// Returns an error when the exchange fails or the answer is out of contract; a `TypedFailure`
/// is the error's [`HostRefusal`].
pub(crate) fn request(
    host: &HostBrokerConnection,
    serving: Serving<'_>,
    value: &HandoverControl,
) -> Result<HandoverControl, Box<dyn Error>> {
    use orchbee_terminal_protocol::{
        CorrelationId, decode_handover_control, decode_handover_refusal, decode_transport_envelope,
        encode_handover_control,
    };

    let encoded = encode_handover_control(value)?;
    let correlation = CorrelationId::from_bytes(crate::worker_identity::fresh_identity()?)?;
    let record = match serving {
        Serving::Request(server) => crate::host_connection::exchange(
            host,
            server,
            correlation,
            encoded.kind,
            &encoded.payload,
            encoded.payload_encoding,
        )?,
        Serving::Within(server, budget) => crate::host_connection::exchange_within(
            host,
            server,
            budget,
            correlation,
            encoded.kind,
            &encoded.payload,
            encoded.payload_encoding,
        )?,
        Serving::BetweenRequests => crate::host_connection::exchange_between_requests(
            host,
            correlation,
            encoded.kind,
            &encoded.payload,
            encoded.payload_encoding,
            BETWEEN_REQUESTS_BUDGET,
        )?,
    };
    let envelope = decode_transport_envelope(&record)?;
    if envelope.kind == encoded.answer_kind {
        return Ok(decode_handover_control(
            envelope.kind,
            MessageRole::Response,
            envelope.payload,
        )?);
    }
    let refusal = decode_handover_refusal(envelope.kind, envelope.role, envelope.payload)
        .map_err(|_error| unexpected())?;
    Err(Box::new(HostRefusal(refusal)))
}

fn unexpected() -> io::Error {
    io::Error::new(
        io::ErrorKind::InvalidData,
        "the Host answered a handover request with another message",
    )
}

fn connect(
    runtime: &Path,
    slot: KeeperSlot,
    deadline: Instant,
) -> Result<KeeperClient, Box<dyn Error>> {
    let endpoint = ModeCheckedLocalSessionRendezvous::keeper_endpoint_path(runtime, slot);
    let offer = Offer::local(
        ConnectionKind::Keeper,
        ProductVersion::new(env!("CARGO_PKG_VERSION"))?,
        Build {
            commit: crate::host_connection::source_commit(),
            cohort: None,
        },
        EnvironmentName::new(orchbee_local_runtime::environment_stem())?,
    );
    let (client, recovery) = KeeperClient::connect(&endpoint, &offer, deadline)?;
    if !recovery {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "the Keeper does not offer recovery",
        )
        .into());
    }
    Ok(client)
}

/// The Keeper's endpoint id, the 32 hexadecimal digits of its pipe name, as its 16 bytes.
fn endpoint_id(runtime: &Path, slot: KeeperSlot) -> io::Result<[u8; 16]> {
    let text = ModeCheckedLocalSessionRendezvous::keeper_endpoint_id(runtime, slot);
    let digits = text
        .chars()
        .map(|digit| {
            digit
                .to_digit(16)
                .and_then(|value| u8::try_from(value).ok())
        })
        .collect::<Option<Vec<u8>>>()
        .filter(|digits| digits.len() == 32)
        .ok_or_else(|| io::Error::from(io::ErrorKind::InvalidData))?;
    let mut bytes = [0_u8; 16];
    for (byte, pair) in bytes.iter_mut().zip(digits.chunks_exact(2)) {
        if let [high, low] = pair {
            *byte = (*high << 4) | *low;
        }
    }
    Ok(bytes)
}

fn data_root() -> io::Result<DataRoot> {
    DataRoot::resolve(|name| std::env::var_os(name))
        .map_err(|_| io::Error::from(io::ErrorKind::NotFound))
}

fn refusal(refusal: KeeperRefusal) -> io::Error {
    match refusal {
        KeeperRefusal::Refused(reason) => io::Error::new(
            io::ErrorKind::PermissionDenied,
            format!("the Keeper refused: {reason}"),
        ),
        KeeperRefusal::Unsupported => io::Error::new(
            io::ErrorKind::Unsupported,
            "the Keeper does not know the request",
        ),
    }
}
