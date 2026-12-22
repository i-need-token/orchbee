//! Supervises the managed Session's Worker. At a loss it proves the Worker gone through the handle
//! it started that Worker with, then lets an admitted stop go on, has the Server stop itself once
//! nothing of the Session's terminals is left, or replaces the Worker with one that adopts the
//! running Terminal Hosts and recovers the ended ones. The first [`CAP_ATTEMPTS`] attempts in any
//! trailing [`CAP_WINDOW`] follow each other at once; later ones wait, longer each time, but never
//! end while the programs run, since only a replacement gives them back to the person. It records
//! `worker-lost` and `worker-replaced` and states the terminal runtime to Clients. It never ends a
//! Host.

use std::{
    collections::VecDeque,
    ffi::OsStr,
    io,
    process::ExitStatus,
    thread,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptHostFailure, AdoptHostOutcome, AdoptHostPage, AdoptHostPageKey,
    AdoptHostRequest, AdoptHostSlot, AdoptHostTarget, HostEpoch, HostTerminalIdentity,
    MAXIMUM_ADOPT_HOST_PAGE_BINDINGS, OperationId, TerminalId, WorkerGeneration, WorkerId,
};
use orchbee_local_runtime::{LogField, LogLevel, LogValue, RetainedChild};

use super::stop::Owners;
use crate::{
    session_shutdown::SessionShutdown,
    terminal_coordinator::WorkerPlacement,
    terminal_runtime::TerminalRuntimeState,
    worker_obcn_carrier::{
        WorkerOperationRequest, WorkerOperationResult, WorkerRequestError, WorkerRequestHandle,
        WorkerResponseFailure,
    },
};

/// How long a lost Worker has to report its exit before the Server ends it.
const LOSS_EXIT_WAIT: Duration = Duration::from_secs(2);
/// How long a Worker the Server ended has to exit, and its connection's thread to finish.
const END_WAIT: Duration = Duration::from_secs(5);
/// Replacement attempts in any trailing [`CAP_WINDOW`] of one Server process that wait for nothing
/// but [`RETRY_SPACING`].
const CAP_ATTEMPTS: usize = 3;
const CAP_WINDOW: Duration = Duration::from_secs(10 * 60);
/// The pause after a failed attempt before the next one.
const RETRY_SPACING: Duration = Duration::from_secs(1);
/// The first pause before an attempt past the cap, or after a failure no attempt at once would
/// pass, and the longest. Each one in a row doubles it.
const PAUSE: (Duration, Duration) = (Duration::from_secs(5), Duration::from_secs(60));
/// The admission deadline of one replacement, from its creation.
const ADMISSION_BUDGET: Duration = Duration::from_secs(20);
const POLL: Duration = Duration::from_millis(10);

const WORKER_LOST: &str = "worker-lost";
const WORKER_REPLACED: &str = "worker-replaced";
const HANDOVER_TAKE_BACK: &str = "handover-take-back";

/// Why the serving Worker is replaced: it was lost, a restart that did not commit released it, or
/// the attempts before did not replace it.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Cause {
    Loss,
    TakeBack,
    Again,
}

/// The generation whose loss left no serving replacement so far.
#[derive(Clone, Copy)]
struct Unreplaced {
    generation: std::num::NonZeroU64,
    /// When the next attempt begins.
    due: Instant,
}

/// A replacement that will not serve and could not be proven gone, with its connection's thread.
type Leftover = (RetainedChild, Option<thread::JoinHandle<()>>);

/// Supervises the Worker the stop loop serves with, across its replacements.
pub(super) struct Supervision {
    cohort: String,
    /// When each replacement attempt in the cap's window started, oldest first.
    attempts: VecDeque<Instant>,
    unreplaced: Option<Unreplaced>,
    /// How many pauses followed each other without a replacement that serves, and the last failure
    /// recorded of them.
    pauses: u32,
    recorded: Option<&'static str>,
    /// No replacement starts beside one of these.
    leftover: Vec<Leftover>,
}

impl Supervision {
    pub(super) fn new(cohort: &str) -> Self {
        Self {
            cohort: cohort.to_owned(),
            attempts: VecDeque::new(),
            unreplaced: None,
            pauses: 0,
            recorded: None,
            leftover: Vec::new(),
        }
    }

    /// One look of the stop loop. A loss of the serving Worker is handled here, which may block
    /// for one replacement's attempts; a stop or an `exit` ends a replacement at its next step
    /// boundary. Returns whether the Server should begin its own stop: a Worker lost without a
    /// serving replacement whose Host is gone, with no Keeper left that keeps its programs and none
    /// of the Session's terminals on another machine.
    pub(super) fn look(&mut self, owners: &mut Owners, shutdown: &SessionShutdown) -> bool {
        let generation = owners.handle.generation();
        if let Some(unreplaced) = self
            .unreplaced
            .filter(|unreplaced| unreplaced.generation == generation)
        {
            if super::stop::host_absent(owners)
                && super::stop::keeper_absent(owners)
                && owners.terminals.machine_terminals().is_empty()
            {
                return true;
            }
            if shutdown.stopping() || Instant::now() < unreplaced.due {
                return false;
            }
            return self.lost(owners, shutdown, Cause::Again);
        }
        if owners.handle.is_active() && !owners.carrier.is_finished() {
            return false;
        }
        self.lost(owners, shutdown, Cause::Loss)
    }

    /// Takes the Session back after a restart that did not commit: the Worker this Server released
    /// to the successor ended by its own Keep shutdown, so a replacement adopts its Host as after a
    /// loss. The first attempt counts against no cap, and it is recorded as `handover-take-back`,
    /// not as a loss. Returns whether the Server should begin its own stop.
    pub(super) fn take_back(&mut self, owners: &mut Owners, shutdown: &SessionShutdown) -> bool {
        self.lost(owners, shutdown, Cause::TakeBack)
    }

    fn lost(&mut self, owners: &mut Owners, shutdown: &SessionShutdown, cause: Cause) -> bool {
        self.unreplaced = Some(Unreplaced {
            generation: owners.handle.generation(),
            due: Instant::now(),
        });
        owners.serving.set(None);
        // Clients show Reconnecting from the loss itself, not after the seconds that proving the
        // Worker gone may take; failed attempts then turn it to GivenUp until one serves, and a
        // stop ends the Session.
        if cause != Cause::Again && !shutdown.stopping() {
            owners
                .terminals
                .terminal_runtime()
                .set(TerminalRuntimeState::Reconnecting);
        }
        let mut proof = prove_gone(&mut owners.worker, &owners.carrier);
        if !self.leftover_gone() {
            proof = Proof::NotGone;
        }
        self.prune(Instant::now());
        let lost = WorkerPlacement::of(&owners.handle);
        let decision = match (shutdown.stopping(), proof, lost) {
            (true, ..) => Decision::Stop(Reason::StopAdmitted),
            (false, Proof::NotGone, _) | (false, _, None) => Decision::Wait(Reason::WorkerNotGone),
            (false, Proof::Gone { .. }, Some(lost)) => match host_target(owners, lost) {
                Err(decision) => decision,
                Ok(_) if cause == Cause::Loss && self.attempts.len() >= CAP_ATTEMPTS => {
                    Decision::Wait(Reason::CapReached)
                }
                Ok(target) => Decision::Replace(lost, target),
            },
        };
        if cause != Cause::Again {
            lost_record(
                owners.handle.generation(),
                proof,
                self.attempts.len(),
                &decision,
                cause,
            );
        }
        match decision {
            // The admitted stop goes on without a Worker.
            Decision::Stop(Reason::StopAdmitted) => false,
            Decision::Stop(_) => true,
            Decision::Wait(reason) => {
                // No attempt has failed yet when only the cap holds the next one back.
                if !matches!(reason, Reason::CapReached) {
                    state_given_up(owners);
                }
                self.pause();
                false
            }
            Decision::Replace(lost, target) => self.replace(owners, shutdown, lost, target, cause),
        }
    }

    /// Runs replacement attempts one at a time, the first at once and each later one
    /// [`RETRY_SPACING`] after the previous failure, until one serves, the cap or a failure leaves
    /// the next to a later look, no terminal is left, or a stop or an `exit` ends the replacement.
    /// Returns whether the Server should begin its own stop.
    fn replace(
        &mut self,
        owners: &mut Owners,
        shutdown: &SessionShutdown,
        lost: WorkerPlacement,
        target: AdoptHostTarget,
        cause: Cause,
    ) -> bool {
        // A take-back's first attempt counts against no cap; every later one does.
        let mut counted = cause != Cause::TakeBack;
        let mut target = target;
        loop {
            if shutdown.ending() {
                return false;
            }
            if counted {
                self.attempts.push_back(Instant::now());
            }
            counted = true;
            let failure = match self.attempt(owners, shutdown, lost, target.clone()) {
                Attempt::Adopted => {
                    self.unreplaced = None;
                    self.pauses = 0;
                    self.recorded = None;
                    return false;
                }
                Attempt::Ended => return false,
                Attempt::Failed(failure) => failure,
            };
            self.prune(Instant::now());
            let next =
                if matches!(failure.class, Class::Wait) || self.attempts.len() >= CAP_ATTEMPTS {
                    Next::Wait
                } else {
                    Next::Retry
                };
            // The same failure again and again is recorded once.
            if cause != Cause::Again || self.recorded != Some(failure.failure) {
                replaced_failed_record(&failure, next);
                self.recorded = Some(failure.failure);
            }
            // A failed recovery leaves its recovery Host running, which the next attempt adopts
            // with the orphans still in the Keeper; a Host gone since is recovered, or freed.
            match (next, host_target(owners, lost)) {
                (_, Err(Decision::Stop(_))) => return true,
                (Next::Retry, Ok(again)) => target = again,
                (Next::Wait, _) | (Next::Retry, Err(_)) => {
                    state_given_up(owners);
                    self.pause();
                    return false;
                }
            }
            let resume = Instant::now() + RETRY_SPACING;
            while Instant::now() < resume {
                if shutdown.ending() {
                    return false;
                }
                thread::sleep(POLL);
            }
        }
    }

    /// Leaves the next attempt to a later look: [`PAUSE`] says when, longer with every attempt past
    /// the cap and every pause in a row.
    fn pause(&mut self) {
        let past = u32::try_from(self.attempts.len().saturating_sub(CAP_ATTEMPTS)).unwrap_or(16);
        let doublings = past.max(self.pauses).min(16);
        self.pauses = self.pauses.saturating_add(1);
        if let Some(unreplaced) = &mut self.unreplaced {
            unreplaced.due = Instant::now() + PAUSE.0.saturating_mul(1 << doublings).min(PAUSE.1);
        }
    }

    /// Ends a replacement that will not serve through the Server's handle, and waits for its
    /// connection's thread. Returns whether it is proven gone; one that is not is kept, so that no
    /// other starts beside it.
    fn end_replacement(
        &mut self,
        child: RetainedChild,
        carrier: Option<thread::JoinHandle<()>>,
    ) -> bool {
        let gone = ended(child, carrier);
        let proven = gone.is_ok();
        self.leftover.extend(gone.err());
        proven
    }

    /// Whether every replacement [`Self::end_replacement`] kept is gone by now.
    fn leftover_gone(&mut self) -> bool {
        self.leftover = std::mem::take(&mut self.leftover)
            .into_iter()
            .filter_map(|(child, carrier)| ended(child, carrier).err())
            .collect();
        self.leftover.is_empty()
    }

    /// One replacement attempt: creation, admission and adoption. Once it adopts, the Session's
    /// bindings move to it, the jobs use it and it takes the lost Worker's place in `owners`.
    fn attempt(
        &mut self,
        owners: &mut Owners,
        shutdown: &SessionShutdown,
        lost: WorkerPlacement,
        target: AdoptHostTarget,
    ) -> Attempt {
        let started = Instant::now();
        let failed = |stage, failure, class, generation| {
            Attempt::Failed(Failure {
                stage,
                failure,
                class,
                generation,
                elapsed: started.elapsed(),
            })
        };
        let mut child = match spawn(owners, lost.worker_id, started + ADMISSION_BUDGET) {
            Ok(child) => child,
            Err(error) => {
                return failed(Stage::Create, io_token(error.kind()), Class::Retry, None);
            }
        };
        let (carrier, handle) = match self.admit(owners, shutdown, &mut child, started) {
            Admission::Admitted(carrier, handle) => (carrier, handle),
            Admission::Ended => {
                self.end_replacement(child, None);
                return Attempt::Ended;
            }
            Admission::Failed(failure) => {
                let class = if self.end_replacement(child, None) {
                    Class::Retry
                } else {
                    Class::Wait
                };
                return failed(Stage::Admit, failure, class, None);
            }
        };
        let generation = handle.generation();
        let adopted = adopt(owners, shutdown, &handle, lost, target);
        let (sent, outcome) = match adopted {
            Adoption::Ended => {
                self.end_replacement(child, Some(carrier));
                return Attempt::Ended;
            }
            Adoption::Failed(failure, class) => {
                let class = if self.end_replacement(child, Some(carrier)) {
                    class
                } else {
                    Class::Wait
                };
                return failed(Stage::Adopt, failure, class, Some(generation));
            }
            Adoption::Adopted { sent, outcome } => (sent, outcome),
        };
        // A stop or `exit` admitted while the answer was owed ends the replacement here.
        if shutdown.ending() {
            self.end_replacement(child, Some(carrier));
            return Attempt::Ended;
        }
        let served = owners
            .terminals
            .serve_replacement(lost, generation, &sent, &outcome.missing);
        if !matches!(served, Ok(Some(_))) {
            let class = if self.end_replacement(child, Some(carrier)) {
                Class::Retry
            } else {
                Class::Wait
            };
            return failed(Stage::Adopt, "unavailable", class, Some(generation));
        }
        // A binding closed since the loss keeps nothing to rebind, and a poisoned coordinator
        // fails every later operation.
        if let Some(placement) = WorkerPlacement::of(&handle) {
            for moved in &outcome.moved {
                let _ = owners.terminals.rebind_moved(
                    placement,
                    moved.terminal_id,
                    moved.from,
                    moved.to,
                );
            }
        }
        let lost_worker = std::mem::replace(&mut owners.worker, child);
        let lost_carrier = std::mem::replace(&mut owners.carrier, carrier);
        owners.handle = handle;
        // The lost Worker's connection thread finished before the Worker was proven gone.
        let _ = lost_carrier.join();
        drop(lost_worker);
        owners.serving.set(owners.worker.id());
        owners
            .terminals
            .terminal_runtime()
            .set(TerminalRuntimeState::Serving);
        if let (Some(kept), Ok(worker)) = (
            &mut owners.checkpoint,
            super::stop::checkpoint_worker(&owners.handle),
        ) {
            kept.start_turns(&owners.terminals, &owners.handle, worker);
        }
        adopted_record(generation, &outcome, started.elapsed());
        Attempt::Adopted
    }

    /// Accepts Worker connections until the replacement `child` is admitted with the lost
    /// Worker's id, within [`ADMISSION_BUDGET`] of `started`.
    fn admit(
        &self,
        owners: &Owners,
        shutdown: &SessionShutdown,
        child: &mut RetainedChild,
        started: Instant,
    ) -> Admission {
        let deadline = started + ADMISSION_BUDGET;
        let expected = owners.handle.worker_id();
        let mut carrier = None;
        loop {
            // An admitted replacement is the attempt's from here on, so a stop ends it with its
            // connection's thread.
            if let Some(carrier) = carrier.take() {
                let handle = owners
                    .registry
                    .lock()
                    .ok()
                    .and_then(|registry| registry.adopting_handle());
                match handle {
                    Some(handle) => return Admission::Admitted(carrier, handle),
                    None => return Admission::Failed("unavailable"),
                }
            }
            if shutdown.ending() {
                return Admission::Ended;
            }
            if !matches!(child.try_wait(), Ok(None)) {
                return Admission::Failed("exited");
            }
            if Instant::now() >= deadline {
                return Admission::Failed("timed-out");
            }
            match owners.listener.accept() {
                Ok((stream, _)) => {
                    carrier = super::super::admit_candidate(
                        stream,
                        &owners.registry,
                        &self.cohort,
                        Some(&owners.agents),
                        child.id(),
                        Some(expected),
                        Some(super::wake_on_end(&owners.waker)),
                    );
                }
                Err(error) if error.kind() == io::ErrorKind::WouldBlock => thread::sleep(POLL),
                Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
                Err(_) => thread::sleep(POLL),
            }
        }
    }

    fn prune(&mut self, now: Instant) {
        while self
            .attempts
            .front()
            .is_some_and(|started| now.saturating_duration_since(*started) >= CAP_WINDOW)
        {
            self.attempts.pop_front();
        }
    }
}

/// Starts the replacement Worker with the Session's Worker id: on Windows through the Session
/// record's replacement transition, which only the recorded Server takes and which keeps the
/// Host's registration.
fn spawn(owners: &Owners, worker_id: WorkerId, deadline: Instant) -> io::Result<RetainedChild> {
    let runtime = owners.session.runtime_directory();
    let worker_id = format!("{:032x}", u128::from_be_bytes(worker_id.as_bytes()));
    let arguments = [
        OsStr::new("--runtime-directory"),
        runtime.as_os_str(),
        OsStr::new("--worker-id"),
        OsStr::new(&worker_id),
    ];
    // A Server a restart started serves the Worker endpoint its ticket names.
    let ticket = owners.worker_ticket.map(|ticket| ticket.to_string());
    let arguments: Vec<&OsStr> = arguments
        .into_iter()
        .chain(
            ticket
                .iter()
                .flat_map(|ticket| [OsStr::new("--ticket"), OsStr::new(ticket.as_str())]),
        )
        .collect();
    orchbee_local_runtime::spawn_session_child(
        &orchbee_local_runtime::DataRoot::resolve(|name| std::env::var_os(name))
            .map_err(|_| io::Error::from(io::ErrorKind::NotFound))?,
        runtime,
        orchbee_local_runtime::SessionChild::ReplacementWorker,
        &owners.worker_executable,
        &arguments,
        deadline,
    )
}

/// Whether the endpoint of a Host gone from `slot` is gone too: on macOS and Linux the socket of a
/// Host killed before its stop outlives it and is removed; a Windows pipe ends with its Host.
fn endpoint_removed(owners: &Owners, slot: orchbee_local_runtime::HostSlot) -> bool {
    #[cfg(unix)]
    {
        owners
            .session
            .remove_host_endpoint(&owners.lifetime, slot)
            .is_ok()
    }
    #[cfg(windows)]
    {
        let _ = (owners, slot);
        true
    }
}

/// What the next Worker takes over of the Hosts the Session record names now, once the Worker
/// `lost` is gone, as [`super::gone_host::found`] decides over the bindings that Worker settled. The
/// slots of Hosts that ended and leave nothing to recover are freed, with their sockets on macOS and
/// Linux, so a Host may start there again, and the terminals such a Host took with it become
/// unavailable. Without any Host left to adopt or recover, such an end stops the Session, whose next
/// start restores its layout, unless it runs terminals on other machines.
fn host_target(owners: &Owners, lost: WorkerPlacement) -> Result<AdoptHostTarget, Decision> {
    use super::gone_host::{self, RECORD_WAIT};
    let unverified = || Decision::Wait(Reason::HostUnverified);
    let hosts = owners.session_record.hosts().map_err(|_| unverified())?;
    let bindings = owners
        .terminals
        .adoption_bindings(lost)
        .map_err(|_| unverified())?;
    let bound: Vec<HostEpoch> = bindings
        .iter()
        .map(|binding| binding.identity.host_epoch())
        .collect();
    let keeper = gone_host::session_keeper(&owners.session_record);
    let found = gone_host::found(&hosts, &bound, keeper).ok_or_else(unverified)?;
    if found.slots.is_empty() && found.lost && owners.terminals.machine_terminals().is_empty() {
        return Err(Decision::Stop(Reason::HostGone));
    }
    for slot in &found.ended {
        let freed = owners
            .session_record
            .release_gone_host(*slot, Instant::now() + RECORD_WAIT)
            .unwrap_or(false);
        if !freed || !endpoint_removed(owners, *slot) {
            return Err(unverified());
        }
    }
    // A slot without an epoch may be the one of any binding, whose terminal the Host's inventory
    // then shows or lacks.
    if found.lost && found.slots.iter().all(|slot| slot.epoch.is_some()) {
        let gone: Vec<TerminalId> = bindings
            .iter()
            .filter(|binding| {
                let epoch = Some(binding.identity.host_epoch());
                found.slots.iter().all(|slot| slot.epoch != epoch)
            })
            .map(|binding| binding.terminal_id)
            .collect();
        let _ = owners.terminals.lose_unadopted(lost, &gone);
    }
    AdoptHostTarget::new(found.slots, found.keeper).map_err(|_| unverified())
}

/// Sends the replacement its `AdoptHost` pages, its first requests, and reads the last page's
/// answer. A stop or an `exit` ends the replacement before the next page.
fn adopt(
    owners: &Owners,
    shutdown: &SessionShutdown,
    handle: &WorkerRequestHandle,
    lost: WorkerPlacement,
    target: AdoptHostTarget,
) -> Adoption {
    let Ok(bindings) = owners.terminals.adoption_bindings(lost) else {
        return Adoption::Failed("unavailable", Class::Retry);
    };
    let (target, bindings) = adoptable(target, bindings);
    send_pages(handle, target, bindings, || shutdown.ending())
}

/// What an adoption of `target` sends of `bindings`. A target that names no Host carries no
/// binding. A lone slot whose Worker recorded no epoch names the epoch its bindings share as they
/// stand now; once every slot names one, a binding of an epoch no slot serves runs in no Host and
/// is left out.
pub(super) fn adoptable(
    target: AdoptHostTarget,
    mut bindings: Vec<AdoptBinding>,
) -> (AdoptHostTarget, Vec<AdoptBinding>) {
    if target.is_none() {
        return (target, Vec::new());
    }
    let target = match target.slots() {
        [slot] if slot.epoch.is_none() => AdoptHostTarget::new(
            vec![AdoptHostSlot {
                epoch: shared_epoch(&bindings),
                ..*slot
            }],
            target.keeper(),
        )
        .unwrap_or(target),
        _ => target,
    };
    let epochs: Option<Vec<HostEpoch>> = target.slots().iter().map(|slot| slot.epoch).collect();
    if let Some(epochs) = epochs {
        bindings.retain(|binding| epochs.contains(&binding.identity.host_epoch()));
    }
    (target, bindings)
}

/// Sends the adopting Worker `handle` its `AdoptHost` pages for `bindings` and `target`, its first
/// requests, and reads the last page's answer. `ending` ends the adoption before the next page. A
/// Server that adopts its predecessor's Host at startup sends the same pages.
pub(super) fn send_pages(
    handle: &WorkerRequestHandle,
    target: AdoptHostTarget,
    bindings: Vec<AdoptBinding>,
    ending: impl Fn() -> bool,
) -> Adoption {
    let (Ok(adoption_id), Ok(worker_id)) = (
        random_operation(),
        WorkerId::from_bytes(handle.worker_id().as_bytes()),
    ) else {
        return Adoption::Failed("unavailable", Class::Retry);
    };
    let pages: Vec<&[AdoptBinding]> = if bindings.is_empty() {
        vec![&[]]
    } else {
        bindings.chunks(MAXIMUM_ADOPT_HOST_PAGE_BINDINGS).collect()
    };
    let count = pages.len();
    for (index, page) in pages.into_iter().enumerate() {
        if ending() {
            return Adoption::Ended;
        }
        let last = index + 1 == count;
        let Ok(index) = u16::try_from(index) else {
            return Adoption::Failed("unavailable", Class::Retry);
        };
        let key = AdoptHostPageKey {
            adoption_id,
            worker_id,
            worker_generation: WorkerGeneration::new(handle.generation()),
            page: AdoptHostPage { index, last },
        };
        let Ok(request) = AdoptHostRequest::new(key, target.clone(), page.to_vec()) else {
            return Adoption::Failed("unavailable", Class::Retry);
        };
        let outcome = match handle.request(WorkerOperationRequest::AdoptHost(request)) {
            Ok(WorkerOperationResult::AdoptHost(result)) => result.into_outcome(),
            Ok(_) => return Adoption::Failed("protocol", Class::Retry),
            Err(WorkerRequestError::Declined) => return Adoption::Failed("declined", Class::Retry),
            Err(WorkerRequestError::PostDeliveryOutcomeUnknown(
                WorkerResponseFailure::TimedOut,
            )) => {
                return Adoption::Failed("timed-out", Class::Retry);
            }
            Err(_) => return Adoption::Failed("unavailable", Class::Retry),
        };
        match outcome {
            AdoptHostOutcome::PageAccepted if !last => {}
            AdoptHostOutcome::Adopted {
                imported,
                quarantined,
                missing,
                moved,
            } if last => {
                // Each moved binding names one this adoption sent, from the identity it was sent
                // with.
                let Some(moved) = moved
                    .into_iter()
                    .map(|moved| {
                        let sent = bindings
                            .iter()
                            .find(|binding| binding.terminal_id == moved.terminal_id)?;
                        Some(Moved {
                            terminal_id: moved.terminal_id,
                            from: sent.identity,
                            to: moved.identity,
                        })
                    })
                    .collect::<Option<Vec<_>>>()
                else {
                    return Adoption::Failed("protocol", Class::Retry);
                };
                return Adoption::Adopted {
                    sent: bindings.iter().map(|binding| binding.terminal_id).collect(),
                    outcome: Adopted {
                        imported,
                        quarantined,
                        missing,
                        moved,
                    },
                };
            }
            AdoptHostOutcome::Failed(failure) => {
                let class = match failure {
                    AdoptHostFailure::HostGone => Class::HostGone,
                    AdoptHostFailure::HostUnverified
                    | AdoptHostFailure::HostMismatch
                    | AdoptHostFailure::HostRefused => Class::Wait,
                    AdoptHostFailure::HostUnreachable
                    | AdoptHostFailure::InventoryFailed
                    | AdoptHostFailure::RecoveryFailed => Class::Retry,
                };
                return Adoption::Failed(adopt_failure_token(failure), class);
            }
            AdoptHostOutcome::PageAccepted | AdoptHostOutcome::Adopted { .. } => {
                return Adoption::Failed("protocol", Class::Retry);
            }
        }
    }
    Adoption::Failed("protocol", Class::Retry)
}

/// Proves a lost Worker gone through the handle the Server started it with: up to
/// [`LOSS_EXIT_WAIT`] for its exit, then ended through that handle and up to [`END_WAIT`] more.
/// Its connection's thread, which retires its registration, must finish within the same wait.
fn prove_gone(worker: &mut RetainedChild, carrier: &thread::JoinHandle<()>) -> Proof {
    let waited = Instant::now() + LOSS_EXIT_WAIT;
    let mut exited = None;
    while exited.is_none() && Instant::now() < waited {
        match worker.try_wait() {
            Ok(Some(status)) => exited = Some(status),
            Ok(None) => thread::sleep(POLL),
            Err(_) => break,
        }
    }
    let proof = match exited {
        Some(status) => Proof::Gone {
            disconnected: false,
            status: Some(status),
        },
        None => match worker.terminate_before(Instant::now() + END_WAIT) {
            Ok(status) => Proof::Gone {
                disconnected: true,
                status: Some(status),
            },
            Err(_) => return Proof::NotGone,
        },
    };
    let finished = Instant::now() + END_WAIT;
    while !carrier.is_finished() {
        if Instant::now() >= finished {
            return Proof::NotGone;
        }
        thread::sleep(POLL);
    }
    proof
}

/// Ends a replacement through the Server's handle and waits for its connection's thread, or gives
/// both back when it cannot be proven gone.
fn ended(
    mut child: RetainedChild,
    carrier: Option<thread::JoinHandle<()>>,
) -> Result<(), Leftover> {
    if child.terminate_before(Instant::now() + END_WAIT).is_err() {
        return Err((child, carrier));
    }
    let Some(carrier) = carrier else {
        return Ok(());
    };
    let finished = Instant::now() + END_WAIT;
    while !carrier.is_finished() {
        if Instant::now() >= finished {
            return Err((child, Some(carrier)));
        }
        thread::sleep(POLL);
    }
    // A thread that panicked ended too, and its connection with it.
    let _ = carrier.join();
    Ok(())
}

/// Tells Clients that no replacement served so far. Attempts go on, so a later one may still turn it
/// back to Serving.
fn state_given_up(owners: &Owners) {
    owners
        .terminals
        .terminal_runtime()
        .set(TerminalRuntimeState::GivenUp);
}

/// The Host epoch every binding names, when they agree.
fn shared_epoch(bindings: &[AdoptBinding]) -> Option<HostEpoch> {
    let epoch = bindings.first()?.identity.host_epoch();
    bindings
        .iter()
        .all(|binding| binding.identity.host_epoch() == epoch)
        .then_some(epoch)
}

fn random_operation() -> io::Result<OperationId> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).map_err(|error| io::Error::other(error.to_string()))?;
    OperationId::from_bytes(bytes).map_err(io::Error::other)
}

#[derive(Clone, Copy, Debug)]
enum Proof {
    /// `disconnected` when the process still ran after its connection ended, and the Server ended
    /// it.
    Gone {
        disconnected: bool,
        status: Option<ExitStatus>,
    },
    NotGone,
}

#[derive(Clone, Copy, Debug)]
enum Reason {
    StopAdmitted,
    WorkerNotGone,
    HostGone,
    HostUnverified,
    CapReached,
}

#[derive(Clone, Debug)]
enum Decision {
    Replace(WorkerPlacement, AdoptHostTarget),
    Stop(Reason),
    /// No attempt now: a later look makes the next one.
    Wait(Reason),
}

enum Attempt {
    Adopted,
    /// A stop or an `exit` ended the replacement; it goes on without a Worker.
    Ended,
    Failed(Failure),
}

enum Admission {
    Admitted(thread::JoinHandle<()>, WorkerRequestHandle),
    Ended,
    Failed(&'static str),
}

pub(super) enum Adoption {
    Adopted {
        sent: Vec<TerminalId>,
        outcome: Adopted,
    },
    Ended,
    Failed(&'static str, Class),
}

pub(super) struct Adopted {
    pub(super) imported: u32,
    pub(super) quarantined: u32,
    pub(super) missing: Vec<TerminalId>,
    /// The bindings whose terminal a move left in another adopted Host than the one they name.
    pub(super) moved: Vec<Moved>,
}

/// A binding the adoption found moved: the identity it was sent with and the one it runs as.
#[derive(Clone, Copy, Debug)]
pub(super) struct Moved {
    pub(super) terminal_id: TerminalId,
    pub(super) from: HostTerminalIdentity,
    pub(super) to: HostTerminalIdentity,
}

#[derive(Clone, Copy, Debug)]
enum Stage {
    Create,
    Admit,
    Adopt,
}

/// What a failure allows next, before the cap is counted.
#[derive(Clone, Copy, Debug)]
pub(super) enum Class {
    Retry,
    /// A Host the target named ended since; the next target leaves it out or recovers it.
    HostGone,
    /// Another attempt at once would fail alike.
    Wait,
}

#[derive(Clone, Copy, Debug)]
enum Next {
    Retry,
    Wait,
}

struct Failure {
    stage: Stage,
    failure: &'static str,
    class: Class,
    /// The replacement's generation, once it was admitted.
    generation: Option<std::num::NonZeroU64>,
    elapsed: Duration,
}

fn adopt_failure_token(failure: AdoptHostFailure) -> &'static str {
    match failure {
        AdoptHostFailure::HostGone => "host-gone",
        AdoptHostFailure::HostUnreachable => "host-unreachable",
        AdoptHostFailure::HostUnverified => "host-unverified",
        AdoptHostFailure::HostMismatch => "host-mismatch",
        AdoptHostFailure::HostRefused => "host-refused",
        AdoptHostFailure::InventoryFailed => "inventory-failed",
        AdoptHostFailure::RecoveryFailed => "recovery-failed",
    }
}

fn io_token(kind: io::ErrorKind) -> &'static str {
    match LogValue::from(kind) {
        LogValue::Token(token) => token,
        LogValue::Count(_) | LogValue::Flag(_) => "other",
    }
}

fn lost_record(
    generation: std::num::NonZeroU64,
    proof: Proof,
    attempts: usize,
    decision: &Decision,
    cause: Cause,
) {
    let mut fields: Vec<LogField> = Vec::with_capacity(7);
    fields.push(("generation", LogValue::Count(generation.get())));
    let status = match proof {
        Proof::Gone {
            disconnected,
            status,
        } => {
            fields.push((
                "cause",
                LogValue::Token(if disconnected {
                    "disconnected"
                } else {
                    "exited"
                }),
            ));
            status
        }
        Proof::NotGone => {
            fields.push(("cause", LogValue::Token("disconnected")));
            None
        }
    };
    if let Some(status) = status {
        push_status(&mut fields, status);
    }
    fields.push(("attempts", LogValue::Count(attempts as u64)));
    let (action, reason) = match decision {
        Decision::Replace(..) => ("replace", None),
        Decision::Stop(reason) => ("stop", Some(*reason)),
        Decision::Wait(reason) => ("wait", Some(*reason)),
    };
    fields.push(("action", LogValue::Token(action)));
    if let Some(reason) = reason {
        fields.push(("reason", LogValue::Token(reason_token(reason))));
    }
    match cause {
        Cause::Loss | Cause::Again => {
            orchbee_local_runtime::log_event(LogLevel::Error, WORKER_LOST, &fields);
        }
        Cause::TakeBack => {
            orchbee_local_runtime::log_event(LogLevel::Warning, HANDOVER_TAKE_BACK, &fields);
        }
    }
}

fn adopted_record(generation: std::num::NonZeroU64, outcome: &Adopted, elapsed: Duration) {
    let fields: [LogField; 6] = [
        ("generation", LogValue::Count(generation.get())),
        ("outcome", LogValue::Token("adopted")),
        ("imported", LogValue::Count(u64::from(outcome.imported))),
        (
            "quarantined",
            LogValue::Count(u64::from(outcome.quarantined)),
        ),
        ("missing", LogValue::Count(outcome.missing.len() as u64)),
        ("elapsedMs", LogValue::Count(milliseconds(elapsed))),
    ];
    orchbee_local_runtime::log_event(LogLevel::Info, WORKER_REPLACED, &fields);
}

fn replaced_failed_record(failure: &Failure, next: Next) {
    let mut fields: Vec<LogField> = Vec::with_capacity(6);
    if let Some(generation) = failure.generation {
        fields.push(("generation", LogValue::Count(generation.get())));
    }
    fields.push(("outcome", LogValue::Token("failed")));
    fields.push((
        "stage",
        LogValue::Token(match failure.stage {
            Stage::Create => "create",
            Stage::Admit => "admit",
            Stage::Adopt => "adopt",
        }),
    ));
    fields.push(("failure", LogValue::Token(failure.failure)));
    fields.push((
        "next",
        LogValue::Token(match next {
            Next::Retry => "retry",
            Next::Wait => "wait",
        }),
    ));
    fields.push(("elapsedMs", LogValue::Count(milliseconds(failure.elapsed))));
    orchbee_local_runtime::log_event(LogLevel::Error, WORKER_REPLACED, &fields);
}

fn reason_token(reason: Reason) -> &'static str {
    match reason {
        Reason::StopAdmitted => "stop-admitted",
        Reason::WorkerNotGone => "worker-not-gone",
        Reason::HostGone => "host-gone",
        Reason::HostUnverified => "host-unverified",
        Reason::CapReached => "cap-reached",
    }
}

fn push_status(fields: &mut Vec<LogField>, status: ExitStatus) {
    let field = match status.code() {
        Some(code) => Some(("exitCode", code)),
        #[cfg(unix)]
        None => std::os::unix::process::ExitStatusExt::signal(&status)
            .map(|signal| ("exitSignal", signal)),
        #[cfg(not(unix))]
        None => None,
    };
    if let Some((name, value)) = field {
        fields.push((name, LogValue::Count(u64::from(value as u32))));
    }
}

fn milliseconds(duration: Duration) -> u64 {
    u64::try_from(duration.as_millis()).unwrap_or(u64::MAX)
}
