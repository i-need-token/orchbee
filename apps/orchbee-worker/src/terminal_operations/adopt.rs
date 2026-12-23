//! A replacement Worker's first phase. Until the Server's AdoptHost pages are complete it serves
//! only those pages and a stop, declining every other request; it then adopts the Hosts of the
//! Worker it replaces, or none, and continues in the loop of that state: the admitted loop with
//! the kernel imported from every Host's inventory, or the lazy pre-Host loop. That is up to one
//! Host per slot, each adopted, or recovered into a recovery Host when it ended, with the Session's
//! Keeper adopted once for all of them. A Host that hangs is ended first once the Keeper holds
//! everything it runs. A failed adoption is answered, then ends the Worker, and the Server tries
//! another. It starts no Host but a recovery Host and never ends itself before an adoption fails.

use std::{
    cell::RefCell,
    error::Error,
    io,
    num::NonZeroU64,
    path::Path,
    rc::Rc,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    AdoptHostFailure, AdoptHostKind, AdoptHostOutcome, AdoptHostPageKey, AdoptHostResult,
    CapabilityNodeMessage, DeclinedRequestKind, WorkerRequestDeclined, WorkerShutdownOutcome,
    WorkerShutdownResult,
};
use orchbee_local_ipc::LocalStream as UnixStream;
use orchbee_local_runtime::{Cohort, HostSlot};
use orchbee_local_worker_protocol::WorkerId;
use orchbee_terminal_protocol::CorrelationId;

use super::{background_jobs::BackgroundJobs, server_transport, shutdown};
use crate::{
    agent_drain::AgentDrain,
    default_interactive_launch::SystemShell,
    diagnostic_events::{AdoptionRecord, DeclineCause, ExitCause, Peer, Reason, ServingSite, Site},
    host_adoption as host,
    host_connection::HostBrokerConnection,
    terminal_authorization::AuthorizedHostOperationKernel,
};

mod pages;
mod pairs;
#[cfg(test)]
mod tests;

/// How long after the last page arrives its answer is written at the latest, inside the Server's
/// 20 s window.
const ADOPTION_BUDGET: Duration = Duration::from_secs(18);

/// Where the first phase left this Worker.
enum Phase {
    /// A stop completed before any adoption.
    Stopped,
    /// The Worker it replaces had no Host.
    NoHost,
    /// The Hosts were adopted and their bindings imported.
    Host(Box<Adopted>),
}

struct Adopted {
    found: Vec<Found>,
    keeper: Option<crate::session_keeper::SessionKeeper>,
    kernel: AuthorizedHostOperationKernel,
}

pub(crate) fn run(
    server: UnixStream,
    worker_id: WorkerId,
    generation: NonZeroU64,
    cohort: &Cohort,
    runtime: &Path,
    system_shell: &SystemShell,
) -> Result<(), Box<dyn Error>> {
    server.set_nonblocking(true)?;
    // The Agent Drain queue belongs to the admitted Server connection and exists before the Host
    // connection that appends to it.
    let drain = Rc::new(RefCell::new(AgentDrain::new()));
    let worktree_slot = crate::worktree_discovery_job::WorktreeDiscoverySlot::new();
    let agent_integrations = crate::agent_integration_jobs::AgentIntegrationJobs::new();
    let agent_probes = crate::agent_probe_jobs::AgentProbeJobs::new();
    let plugin_jobs = crate::plugin_jobs::PluginJobs::new();
    let mutation_slot =
        crate::worktree_mutation_job::WorktreeMutationSlot::new(crate::worktree_mutation_git::run);
    let files = crate::files_process::FilesProcess::new(Some(cohort));
    let jobs = || BackgroundJobs {
        discovery: &worktree_slot,
        integrations: &agent_integrations,
        probes: &agent_probes,
        mutations: &mutation_slot,
        plugins: &plugin_jobs,
    };
    let site = ServingSite::new(Site::ServerReceive);
    let phase = serve_until_adopted(
        &server,
        worker_id,
        generation,
        cohort,
        runtime,
        &drain,
        jobs(),
        &site,
    )
    .map_err(|error| super::exit_cause::attach_without_host(error, site.get()));
    let outcome = match phase {
        // No job ran before adoption, and the lazy loop owns its own.
        Ok(Phase::NoHost) => {
            return super::lazy::run(server, worker_id, generation, cohort, runtime, system_shell);
        }
        Ok(Phase::Stopped) => Ok(()),
        Ok(Phase::Host(adopted)) => {
            let adopted = *adopted;
            let mut hosts = super::host_set::HostSet::managed(super::host_set::Starter {
                cohort,
                runtime,
                drain: Rc::clone(&drain),
            });
            for found in adopted.found {
                // The background programs each Host still runs for the Worker this one replaces.
                if let Some(programs) =
                    crate::host_programs::HostPrograms::between_requests(&found.host)
                {
                    plugin_jobs.adopt(&programs);
                }
                hosts.add(found.slot, found.host, found.managed, found.attached);
            }
            hosts.keep(adopted.keeper);
            super::run_admitted_with_handoff(
                server,
                hosts,
                worker_id,
                generation,
                adopted.kernel,
                super::AdmittedAux {
                    drain: &drain,
                    system_shell,
                    worktree_slot: &worktree_slot,
                    agent_integrations: &agent_integrations,
                    agent_probes: &agent_probes,
                    mutation_slot: &mutation_slot,
                    plugin_jobs: &plugin_jobs,
                    files: &files,
                    session_runtime: Some(runtime),
                },
                #[cfg(windows)]
                super::handoff::Handoff::new(Some(runtime)),
            )
        }
        Err(error) => Err(error),
    };
    jobs().settle_exit(outcome)
}

#[expect(
    clippy::too_many_arguments,
    reason = "the wait before an adoption takes the admitted Worker's owners one by one, as its caller holds them"
)]
fn serve_until_adopted(
    server: &UnixStream,
    worker_id: WorkerId,
    generation: NonZeroU64,
    cohort: &Cohort,
    runtime: &Path,
    drain: &Rc<RefCell<AgentDrain>>,
    jobs: BackgroundJobs<'_>,
    site: &ServingSite,
) -> Result<Phase, Box<dyn Error>> {
    let mut pages = pages::Pages::default();
    loop {
        site.set(Site::ServerReceive);
        let (request, arrived) = server_transport::receive_timed(server, None)?;
        let request = match request {
            CapabilityNodeMessage::AdoptHostRequest(request) => request,
            CapabilityNodeMessage::WorkerShutdownRequest(request) => {
                site.set(Site::Shutdown);
                if let Some(reason) = shutdown::refusal(request, worker_id, generation, true) {
                    let _no_host = server_transport::send(
                        server,
                        None,
                        &CapabilityNodeMessage::WorkerShutdownResult(WorkerShutdownResult {
                            request,
                            outcome: WorkerShutdownOutcome::Refused(reason),
                        }),
                    )?;
                    continue;
                }
                shutdown::run(server, request, worker_id, generation, jobs, None)?;
                return Ok(Phase::Stopped);
            }
            // Nothing is bound before the adoption, so nothing else can be served.
            request => {
                super::decline(server, None, &request, DeclineCause::Unavailable)?;
                continue;
            }
        };
        site.set(Site::Adopt);
        let key = request.key();
        match pages.accept(request, worker_id, generation) {
            Err(pages::Refused) => super::send_decline(
                server,
                None,
                WorkerRequestDeclined::operation(DeclinedRequestKind::AdoptHost, key.adoption_id),
                DeclineCause::Unavailable,
            )?,
            Ok(pages::Accepted::Page) => {
                let _no_host = answer(server, None, key, AdoptHostOutcome::PageAccepted)?;
            }
            Ok(pages::Accepted::Complete { target, bindings }) => {
                let adoption = Adoption {
                    server,
                    key,
                    arrived,
                    worker_id,
                    generation,
                };
                if target.slots().is_empty() {
                    return adoption.no_host(Vec::new());
                }
                let correlation = CorrelationId::from_bytes(key.adoption_id.as_bytes())?;
                let mut keeper = KeeperAdoption {
                    runtime,
                    named: target.keeper(),
                    keeper: None,
                    tried: false,
                    failed: false,
                };
                let mut found = Vec::with_capacity(target.slots().len());
                let mut unregistered = 0;
                let epochs = served_epochs(runtime, target.slots());
                for (slot, epoch) in target.slots().iter().zip(&epochs) {
                    let own = may_own(*epoch, &epochs, &bindings);
                    let channel = host::Channel {
                        server,
                        correlation,
                        drain: Rc::clone(drain),
                        deadline: arrived + ADOPTION_BUDGET,
                    };
                    match adopt_slot(slot, cohort, runtime, channel, &mut keeper, &own) {
                        Ok(Taken::Host(adopted)) => found.push(*adopted),
                        Ok(Taken::Freed) => {}
                        Ok(Taken::Unregistered) => unregistered += 1,
                        Err(failed) => return Err(adoption.fail(failed)),
                    }
                }
                // No slot registers a Host, so the Host the bindings name is gone, as it is when
                // the target names only the slot it ran in.
                if unregistered == target.slots().len() {
                    return Err(adoption.fail(no_host_runs()));
                }
                // Every Host the target named ended on its own, and with it every terminal.
                if found.is_empty() {
                    let missing = bindings.iter().map(|binding| binding.terminal_id).collect();
                    return adoption.no_host(missing);
                }
                return adoption.import(found, keeper.keeper, &bindings);
            }
        }
    }
}

/// The epoch each Host of `slots` served, where known: the one the target names or, for a slot
/// that names no process, the one this Worker's record does.
fn served_epochs(
    runtime: &Path,
    slots: &[orchbee_capability_node_protocol::AdoptHostSlot],
) -> Vec<Option<orchbee_capability_node_protocol::HostEpoch>> {
    let recorded = |slot| recorded_host(runtime, HostSlot::new(slot)?)?.epoch;
    slots
        .iter()
        .map(|slot| match slot.kind {
            AdoptHostKind::Host { process: None } => slot.epoch.or_else(|| recorded(slot.slot)),
            _ => slot.epoch,
        })
        .collect()
}

/// The `bindings` that the Host which served `epoch` may have run. One whose epoch nobody recorded,
/// which a start that failed before it served leaves too, never ran a terminal of one of `epochs`,
/// those of the target's Hosts: a recovery for it must not serve another Host's epoch again.
fn may_own<'a>(
    epoch: Option<orchbee_capability_node_protocol::HostEpoch>,
    epochs: &[Option<orchbee_capability_node_protocol::HostEpoch>],
    bindings: &'a [orchbee_capability_node_protocol::AdoptBinding],
) -> std::borrow::Cow<'a, [orchbee_capability_node_protocol::AdoptBinding]> {
    if epoch.is_some() {
        return bindings.into();
    }
    bindings
        .iter()
        .filter(|binding| !epochs.contains(&Some(binding.identity.host_epoch())))
        .cloned()
        .collect()
}

/// What one slot of an adoption target came to.
enum Taken {
    /// Its Host, adopted, or recovered into a recovery Host.
    Host(Box<Found>),
    /// A Host whose slot is freed: on Windows one that refused this Worker as `stopping` and then
    /// ended, and on every platform one that ended on its own while it held nothing a person can
    /// reach, as an empty Host ends with the Worker before this one.
    Freed,
    /// A slot that names no process, in which this Worker's record registers no Host.
    Unregistered,
}

/// Adopts the Host in one slot of the target, or recovers the terminals of one that ended into a
/// recovery Host this Worker starts in that slot: for a recovery target, and for a Host that ended
/// since the Server named it, or that a remote node's Server, which cannot read the node's record,
/// could not know had ended, while the Session's Keeper runs. One that hangs is ended for that.
/// `bindings` are those that Host [`may_own`].
fn adopt_slot(
    slot: &orchbee_capability_node_protocol::AdoptHostSlot,
    cohort: &Cohort,
    runtime: &Path,
    channel: host::Channel<'_>,
    keeper: &mut KeeperAdoption<'_>,
    bindings: &[orchbee_capability_node_protocol::AdoptBinding],
) -> Result<Taken, host::Failed> {
    let refused = |error: &str| host::Failed {
        failure: AdoptHostFailure::HostRefused,
        restarts: 0,
        error: error.into(),
    };
    let Some(host_slot) = HostSlot::new(slot.slot) else {
        return Err(refused("no such Host slot"));
    };
    let keeper_channel = (channel.server, channel.correlation, channel.deadline);
    let deadline = channel.deadline;
    let found = match slot.kind {
        AdoptHostKind::Host { process } => {
            let until = |deadline| host::Channel {
                server: channel.server,
                correlation: channel.correlation,
                drain: Rc::clone(&channel.drain),
                deadline,
            };
            // A slot that names no process takes the Host this Worker's record registers there,
            // with the epoch that Host recorded.
            let (recorded, epoch) = match process {
                Some(process) => (Ok(Some(process)), slot.epoch),
                None => match recorded_host(runtime, host_slot) {
                    Some(recorded) => (recorded.process, slot.epoch.or(recorded.epoch)),
                    None => return Ok(Taken::Unregistered),
                },
            };
            let named = Named {
                process: recorded.as_ref().ok().copied().flatten(),
                gone: recorded.is_err(),
            };
            let asked = Instant::now();
            let bound = bound_in(epoch, bindings);
            let patience = patience(bound);
            let mut adopted = recorded.and_then(|process| {
                let patient = (asked + patience).min(deadline);
                adopt_host(runtime, host_slot, process, epoch, until(patient))
            });
            // One that was told to end and runs nothing is waited for no longer.
            let lingers = matches!(&adopted, Err(failed) if !bound && stopping(failed));
            if let Err(failed) = &adopted
                && (lingers || left_unanswered(failed))
                && let Some(process) = named.process
            {
                // One asked too late for its whole patience stays, and the Server tries again.
                if !lingers && (asked.elapsed() < patience || host::turns(runtime, host_slot)) {
                    adopted = adopt_host(runtime, host_slot, Some(process), epoch, until(deadline));
                } else if end_hung(
                    runtime,
                    host_slot,
                    process,
                    epoch,
                    keeper,
                    bindings,
                    asked.elapsed(),
                ) {
                    adopted = Err(no_host_runs());
                }
            }
            match adopted {
                Err(lost)
                    if named
                        .ended_unbound(runtime, host_slot, &lost, epoch, bindings, deadline)
                        && free_empty(
                            runtime,
                            host_slot,
                            named.process,
                            epoch,
                            keeper,
                            bindings,
                        ) =>
                {
                    return Ok(Taken::Freed);
                }
                Err(gone) if gone.failure == AdoptHostFailure::HostGone => {
                    // The Keeper kept the lost Host's programs; one that runs but cannot be adopted
                    // fails the adoption so that the Server tries again, and never starts the
                    // terminals afresh beside it.
                    if let Some(held) = keeper.adopted() {
                        return super::recovery::recover(
                            cohort,
                            runtime,
                            host_slot,
                            held,
                            epoch,
                            bindings,
                            until(deadline),
                        )
                        .map(|recovered| {
                            Taken::Host(Box::new(Found::recovered(host_slot, recovered)))
                        });
                    }
                    return Err(if keeper.failed {
                        host::Failed {
                            failure: AdoptHostFailure::RecoveryFailed,
                            restarts: 0,
                            error: "the Session's Keeper could not be adopted".into(),
                        }
                    } else {
                        gone
                    });
                }
                Ok(Some(found)) => Ok(Found::adopted(host_slot, found)),
                Ok(None) => return Ok(Taken::Freed),
                Err(failed) => Err(failed),
            }
        }
        AdoptHostKind::Recovery => {
            // A Host that ended holding nothing leaves nothing to recover.
            if keeper.named.is_some()
                && free_empty(runtime, host_slot, None, slot.epoch, keeper, bindings)
            {
                return Ok(Taken::Freed);
            }
            let held = if keeper.named.is_some() {
                keeper.adopted()
            } else {
                None
            };
            match held {
                Some(held) => super::recovery::recover(
                    cohort, runtime, host_slot, held, slot.epoch, bindings, channel,
                )
                .map(|recovered| Found::recovered(host_slot, recovered)),
                None => Err(host::Failed {
                    failure: AdoptHostFailure::RecoveryFailed,
                    restarts: 0,
                    error: if keeper.named.is_some() {
                        "the Session's Keeper is gone".into()
                    } else {
                        "a recovery names no Keeper".into()
                    },
                }),
            }
        }
    }?;
    if matches!(slot.kind, AdoptHostKind::Host { .. }) {
        return with_keeper(found, keeper, keeper_channel, bindings)
            .map(|found| Taken::Host(Box::new(found)));
    }
    Ok(Taken::Host(Box::new(found)))
}

/// How long a Host may leave this Worker unanswered before it is checked for a hang and ended.
/// Ending one costs the terminals `bound` to it their screens and history, and one that only is
/// slow comes back, so it gets about twenty seconds in all, with those of the exchange that ended
/// the Worker before this one. One no binding names costs nobody anything.
fn patience(bound: bool) -> Duration {
    Duration::from_secs(if bound { 10 } else { 2 })
}
/// How long after a Host could not be reached it is asked again.
const ASK_AGAIN: Duration = Duration::from_millis(100);

/// Whether the adoption failed because its Host runs but did not answer in time, or not whole.
fn left_unanswered(failed: &host::Failed) -> bool {
    matches!(
        failed.failure,
        AdoptHostFailure::HostUnreachable | AdoptHostFailure::InventoryFailed
    )
}

/// Whether the Host refused this Worker because it ends.
fn stopping(failed: &host::Failed) -> bool {
    failed.error.is::<crate::host_connection::HostStopping>()
}

/// Ends the Host `process` in `slot`, whose dispatch does not turn or which does not finish its own
/// end, after `silent`, once the Session's Keeper holds every program it runs, so that they are
/// recovered in its place; whether it ended. A bound terminal the Keeper does not hold may have
/// ended or may run unheld, which only that Host could tell, so it stays and the Server tries again.
fn end_hung(
    runtime: &Path,
    slot: HostSlot,
    process: orchbee_capability_node_protocol::AdoptHostProcess,
    epoch: Option<orchbee_capability_node_protocol::HostEpoch>,
    keeper: &mut KeeperAdoption<'_>,
    bindings: &[orchbee_capability_node_protocol::AdoptBinding],
    silent: Duration,
) -> bool {
    use orchbee_capability_node_protocol::AdoptBindingState;
    let Some(Ok(status)) = keeper
        .adopted()
        .map(crate::session_keeper::SessionKeeper::status)
    else {
        return false;
    };
    let running = bindings
        .iter()
        .filter(|binding| {
            binding.state == AdoptBindingState::Started
                && epoch.is_none_or(|epoch| binding.identity.host_epoch() == epoch)
        })
        .map(|binding| &binding.identity);
    let identity = (process.process_id.get(), process.creation_time.get());
    let ended = super::keeper_care::holds_every_program(identity, running, &status)
        && host::end(runtime, slot, process, Instant::now() + ENDED_BOUND);
    crate::diagnostic_events::host_hung(ended, silent);
    ended
}

/// Adopts the Host in `slot`, the process `named`: the one the target names, or the one this
/// Worker's runtime record registers there when the target names none. One that runs but cannot be
/// reached is asked again until `channel`'s deadline. Elsewhere than on Windows the Host lock
/// proves the Host, and the process only says which program it runs, which process a hang check
/// ends, and which Host the Keeper admits. `None` names a Host that refused this Worker as
/// `stopping` and then ended on its own.
fn adopt_host(
    runtime: &Path,
    slot: HostSlot,
    named: Option<orchbee_capability_node_protocol::AdoptHostProcess>,
    epoch: Option<orchbee_capability_node_protocol::HostEpoch>,
    channel: host::Channel<'_>,
) -> Result<Option<host::Found>, host::Failed> {
    let deadline = channel.deadline;
    loop {
        let adopted = host::adopt(runtime, slot, named, epoch, channel.clone());
        let left = deadline.saturating_duration_since(Instant::now());
        match adopted {
            Err(failed)
                if stopping(&failed) && ended_on_its_own(runtime, slot, named, deadline) =>
            {
                return Ok(None);
            }
            Err(failed)
                if failed.failure == AdoptHostFailure::HostUnreachable && !left.is_zero() =>
            {
                std::thread::sleep(left.min(ASK_AGAIN));
            }
            adopted => return adopted.map(Some),
        }
    }
}

/// What this Worker's runtime record registers in `slot`, for a target that names no process, as a
/// remote node's Server, which cannot read the node's record, sends for every slot: `None` when no
/// Host was started there or its slot was freed, and otherwise the Host's process with the epoch it
/// recorded. A Host that is gone, or never ran, fails the adoption as `host-gone`; a record that
/// cannot be read leaves verification to refuse as it would without one.
fn recorded_host(runtime: &Path, slot: HostSlot) -> Option<Recorded> {
    use orchbee_local_runtime::HostPresence;
    let Some(recorded) = orchbee_local_runtime::DataRoot::resolve(|name| std::env::var_os(name))
        .ok()
        .and_then(|root| orchbee_local_runtime::recorded_host(&root, runtime, slot).ok())
    else {
        return Some(Recorded {
            process: Ok(None),
            epoch: None,
        });
    };
    let epoch = recorded
        .epoch
        .and_then(|epoch| orchbee_capability_node_protocol::HostEpoch::from_bytes(epoch).ok());
    let process = match recorded.presence {
        HostPresence::NotStarted => return None,
        HostPresence::Running(Some((pid, creation))) => Ok(std::num::NonZeroU32::new(pid)
            .zip(NonZeroU64::new(creation))
            .map(|(process_id, creation_time)| {
                orchbee_capability_node_protocol::AdoptHostProcess {
                    process_id,
                    creation_time,
                }
            })),
        HostPresence::Spawning | HostPresence::Gone => Err(no_host_runs()),
        HostPresence::Running(None) | HostPresence::Unknown => Ok(None),
    };
    Some(Recorded { process, epoch })
}

/// The Host process a record registers in a slot, `host-gone` when that Host is gone, with the
/// epoch it recorded.
struct Recorded {
    process: Result<Option<orchbee_capability_node_protocol::AdoptHostProcess>, host::Failed>,
    epoch: Option<orchbee_capability_node_protocol::HostEpoch>,
}

/// The adoption's failure when a slot it names runs no Host.
fn no_host_runs() -> host::Failed {
    host::Failed {
        failure: AdoptHostFailure::HostGone,
        restarts: 0,
        error: "no Host runs in the slot".into(),
    }
}

/// Frees `slot` of a Host that refused this Worker as `stopping` once its process ended within
/// [`ENDED_BOUND`] and `deadline`: the Worker before drained it, or it stopped, and no Worker can
/// reach its terminals any more.
fn ended_on_its_own(
    runtime: &Path,
    slot: HostSlot,
    process: Option<orchbee_capability_node_protocol::AdoptHostProcess>,
    deadline: Instant,
) -> bool {
    let Some(process) = process else {
        return false;
    };
    if !host::ended_before(process, deadline.min(Instant::now() + ENDED_BOUND)) {
        return false;
    }
    let released = host::release_slot(
        runtime,
        slot,
        (process.process_id.get(), process.creation_time.get()),
    );
    crate::diagnostic_events::host_drained(slot.index(), released);
    true
}

/// How long an adoption waits for a Host that refused it as `stopping`, or that it lost as gone or
/// unreachable, to end.
const ENDED_BOUND: Duration = Duration::from_secs(2);

/// The Host a `Host` slot names, as far as proving its end goes: its process, when known, and
/// whether this Worker's record already shows it gone.
struct Named {
    process: Option<orchbee_capability_node_protocol::AdoptHostProcess>,
    gone: bool,
}

impl Named {
    /// Whether the adoption lost the Host in `slot` as gone or unreachable because it ended while
    /// no binding names its epoch: by the record, or within [`ENDED_BOUND`] and `deadline`.
    fn ended_unbound(
        &self,
        runtime: &Path,
        slot: HostSlot,
        lost: &host::Failed,
        epoch: Option<orchbee_capability_node_protocol::HostEpoch>,
        bindings: &[orchbee_capability_node_protocol::AdoptBinding],
        deadline: Instant,
    ) -> bool {
        matches!(
            lost.failure,
            AdoptHostFailure::HostGone | AdoptHostFailure::HostUnreachable
        ) && !bound_in(epoch, bindings)
            && (self.gone
                || host::slot_host_ended(
                    runtime,
                    slot,
                    self.process,
                    deadline.min(Instant::now() + ENDED_BOUND),
                ))
    }
}

/// Frees `slot` of a Host that ended holding nothing a person can reach, which the Session's
/// Keeper, adopted for it when one runs, confirms by holding nothing of it either, and records
/// `host-drained`. A Keeper that cannot be adopted or does not answer proves nothing, so the slot
/// stays to be recovered or to fail the adoption as before.
fn free_empty(
    runtime: &Path,
    slot: HostSlot,
    process: Option<orchbee_capability_node_protocol::AdoptHostProcess>,
    epoch: Option<orchbee_capability_node_protocol::HostEpoch>,
    keeper: &mut KeeperAdoption<'_>,
    bindings: &[orchbee_capability_node_protocol::AdoptBinding],
) -> bool {
    let status = match keeper
        .adopted()
        .map(crate::session_keeper::SessionKeeper::status)
    {
        Some(Ok(status)) => Some(status),
        Some(Err(_)) => return false,
        None if keeper.failed => return false,
        None => None,
    };
    if !held_nothing(epoch, process, bindings, status.as_ref()) {
        return false;
    }
    let released = match process {
        Some(process) => host::release_slot(
            runtime,
            slot,
            (process.process_id.get(), process.creation_time.get()),
        ),
        None => host::release_gone_slot(runtime, slot),
    };
    crate::diagnostic_events::host_drained(slot.index(), released);
    true
}

/// Whether a Host that ended, serving `epoch` as `process` where known, held nothing a person can
/// reach: no binding names its epoch, and `keeper`, the status of the Session's Keeper when one
/// runs, holds no terminal of that epoch or that Host, no program of that Host, and no orphan that
/// may be its.
fn held_nothing(
    epoch: Option<orchbee_capability_node_protocol::HostEpoch>,
    process: Option<orchbee_capability_node_protocol::AdoptHostProcess>,
    bindings: &[orchbee_capability_node_protocol::AdoptBinding],
    keeper: Option<&orchbee_local_runtime::KeeperStatus>,
) -> bool {
    use orchbee_local_runtime::{HoldingState, KeeperProcess};
    if bound_in(epoch, bindings) {
        return false;
    }
    let Some(status) = keeper else {
        return true;
    };
    let owner = process.map(|process| KeeperProcess {
        pid: process.process_id.get(),
        created: process.creation_time.get(),
    });
    let epoch = epoch.map(|epoch| epoch.as_bytes());
    let holds_terminal = status.holdings.iter().any(|holding| {
        Some(holding.terminal.host_epoch) == epoch
            || Some(holding.owner) == owner
            || (epoch.is_none() && holding.state == HoldingState::Orphaned)
    });
    let holds_program = status
        .programs
        .iter()
        .any(|program| Some(program.owner) == owner || program.state == HoldingState::Orphaned);
    !holds_terminal && !holds_program
}

/// Whether one of `bindings`, those the Host that served `epoch` [`may_own`], names a terminal of
/// it; with the epoch unknown, each might.
fn bound_in(
    epoch: Option<orchbee_capability_node_protocol::HostEpoch>,
    bindings: &[orchbee_capability_node_protocol::AdoptBinding],
) -> bool {
    match epoch {
        Some(epoch) => bindings
            .iter()
            .any(|binding| binding.identity.host_epoch() == epoch),
        None => !bindings.is_empty(),
    }
}

/// What an adoption imports from one slot: the Host, how this Worker owns it, and the Host's
/// complete inventory.
struct Found {
    target: &'static str,
    slot: HostSlot,
    host: HostBrokerConnection,
    managed: shutdown::ManagedHost,
    /// Whether the Host attached the Session's Keeper during the adoption.
    attached: bool,
    inventory: Vec<crate::terminal_authorization::InventoryTerminal>,
    restarts: u32,
}

impl Found {
    fn adopted(slot: HostSlot, found: host::Found) -> Self {
        Self {
            target: "host",
            slot,
            host: found.host,
            managed: shutdown::ManagedHost::adopted(found.owner),
            attached: false,
            inventory: found.inventory,
            restarts: found.restarts,
        }
    }

    fn recovered(slot: HostSlot, recovered: super::recovery::Recovered) -> Self {
        Self {
            target: "recovery",
            slot,
            host: recovered.host,
            managed: shutdown::ManagedHost::new(recovered.child),
            attached: true,
            inventory: recovered.inventory,
            restarts: recovered.restarts,
        }
    }
}

/// The Session's Keeper an adoption answers for, adopted once, when the first Host that holds in
/// one needs it: the one the target names, or any the Session record names when it names none.
struct KeeperAdoption<'a> {
    runtime: &'a Path,
    named: Option<orchbee_capability_node_protocol::AdoptHostProcess>,
    keeper: Option<crate::session_keeper::SessionKeeper>,
    tried: bool,
    /// Whether the adoption failed, which leaves a Keeper the record may name running.
    failed: bool,
}

impl KeeperAdoption<'_> {
    /// The adopted Keeper; a failed adoption is recorded once and leaves none.
    fn adopted(&mut self) -> Option<&mut crate::session_keeper::SessionKeeper> {
        if !std::mem::replace(&mut self.tried, true) {
            let expected = self
                .named
                .map(|keeper| (keeper.process_id.get(), keeper.creation_time.get()));
            match crate::session_keeper::SessionKeeper::adopt(self.runtime, expected) {
                Ok(keeper) => self.keeper = keeper,
                Err(error) => {
                    self.failed = true;
                    crate::diagnostic_events::keeper_failed("adopt", error.as_ref());
                }
            }
        }
        self.keeper.as_mut()
    }
}

/// An adopted Host with the Session's Keeper, where the record names a live one: the Host holds in
/// it, and the orphans of the Host's epoch a binding names are recovered into it before its
/// inventory is read again. A Keeper that does not answer leaves the adoption going on without it,
/// for the care to have the Host attach it later, unless the Host lacks a bound terminal, which
/// that Keeper may hold: then the adoption fails, as when a recovery fails.
fn with_keeper(
    mut adopted: Found,
    keeper: &mut KeeperAdoption<'_>,
    channel: (&UnixStream, CorrelationId, Instant),
    bindings: &[orchbee_capability_node_protocol::AdoptBinding],
) -> Result<Found, host::Failed> {
    let (server, correlation, deadline) = channel;
    if !adopted.host.keeper() {
        return Ok(adopted);
    }
    let restarts = adopted.restarts;
    let failed = |error: Box<dyn Error>| host::Failed {
        failure: AdoptHostFailure::RecoveryFailed,
        restarts,
        error,
    };
    let lacks_bound = lacks_bound(&adopted, bindings);
    let Some(held) = keeper.adopted() else {
        if lacks_bound && keeper.failed {
            return Err(failed("the Session's Keeper could not be adopted".into()));
        }
        return Ok(adopted);
    };
    let attached = adopted
        .managed
        .host_identity()
        .map_err(Box::<dyn Error>::from)
        .and_then(|process| {
            held.attach(
                &adopted.host,
                crate::session_keeper::Serving::Request(server),
                process,
            )?;
            Ok(process)
        });
    let process = match attached {
        Ok(process) => process,
        Err(error) => {
            crate::diagnostic_events::keeper_failed("attach", error.as_ref());
            if lacks_bound {
                return Err(failed(error));
            }
            return Ok(adopted);
        }
    };
    adopted.attached = true;
    let into = super::recovery::Into {
        host: &adopted.host,
        process,
        serves: !adopted.inventory.is_empty(),
    };
    let recovered =
        super::recovery::recover_orphans(held, into, server, bindings, deadline).map_err(failed)?;
    if recovered > 0 {
        let (inventory, more) = host::read_inventory(&adopted.host, server, correlation, deadline)?;
        adopted.inventory = inventory;
        adopted.restarts += more;
    }
    Ok(adopted)
}

/// Whether a binding names a terminal of the epoch `adopted` serves that its inventory lacks, as an
/// orphan of a recovery that was cut short is.
fn lacks_bound(
    adopted: &Found,
    bindings: &[orchbee_capability_node_protocol::AdoptBinding],
) -> bool {
    let epoch = *adopted.host.host_epoch().as_bytes();
    bindings.iter().any(|binding| {
        binding.identity.host_epoch().as_bytes() == epoch
            && adopted
                .inventory
                .iter()
                .all(|terminal| terminal.identity != binding.identity)
    })
}

/// The completed pages of one adoption, answered once.
struct Adoption<'a> {
    server: &'a UnixStream,
    key: AdoptHostPageKey,
    arrived: Instant,
    worker_id: WorkerId,
    generation: NonZeroU64,
}

impl Adoption<'_> {
    /// Answers an adoption that leaves no Host, with `missing` the bindings whose Host ended.
    fn no_host(
        self,
        missing: Vec<orchbee_capability_node_protocol::TerminalId>,
    ) -> Result<Phase, Box<dyn Error>> {
        let _no_host = answer(
            self.server,
            None,
            self.key,
            AdoptHostOutcome::Adopted {
                imported: 0,
                quarantined: 0,
                missing,
                moved: Vec::new(),
            },
        )?;
        crate::diagnostic_events::adoption(self.record("no-host", "adopted", 0));
        Ok(Phase::NoHost)
    }

    /// Imports the bindings against every adopted Host's inventory at once, so each binding finds
    /// its terminal on the Host that serves its epoch, and answers the adoption. The copies moves
    /// left of a terminal are paired first, and a binding that names the copy a move left behind is
    /// answered as moved.
    fn import(
        self,
        mut found: Vec<Found>,
        keeper: Option<crate::session_keeper::SessionKeeper>,
        bindings: &[orchbee_capability_node_protocol::AdoptBinding],
    ) -> Result<Phase, Box<dyn Error>> {
        let target = if found.iter().any(|found| found.target == "recovery") {
            "recovery"
        } else {
            "host"
        };
        let restarts = found
            .iter()
            .fold(0_u32, |sum, found| sum.saturating_add(found.restarts));
        let paired = match pairs::pair(
            &mut found,
            bindings,
            keeper.as_ref().and_then(|keeper| keeper.named().ok()),
            self.server,
            self.arrived + ADOPTION_BUDGET,
        ) {
            Ok(paired) => paired,
            Err(failed) => return Err(self.fail(failed)),
        };
        let bindings = paired.bindings.as_slice();
        let mut inventory = Vec::new();
        for found in &mut found {
            inventory.append(&mut found.inventory);
        }
        let mut kernel = AuthorizedHostOperationKernel::new(self.worker_id, self.generation)?;
        let imported = match kernel.import(bindings, &inventory) {
            Ok(imported) => imported,
            Err(error) => {
                return Err(self.fail(host::Failed {
                    failure: AdoptHostFailure::InventoryFailed,
                    restarts,
                    error: Box::new(error),
                }));
            }
        };
        // A copy a move left is no terminal of its own, so nothing reaches it either.
        let mut quarantined = imported.quarantined;
        quarantined.extend(paired.left());
        for found in &found {
            let epoch = *found.host.host_epoch().as_bytes();
            found.host.quarantine(
                quarantined
                    .iter()
                    .filter(|identity| identity.host_epoch().as_bytes() == epoch)
                    .map(|identity| identity.terminal_id()),
            );
        }
        let quarantined = u32::try_from(quarantined.len())?;
        let missing = u32::try_from(imported.missing.len())?;
        // A rebound binding whose owner the import did not take is missing, not moved.
        let moved = paired
            .moved
            .into_iter()
            .filter(|moved| !imported.missing.contains(&moved.terminal_id))
            .collect();
        let host = &found
            .first()
            .ok_or_else(|| io::Error::other("an adoption without a Host"))?
            .host;
        let host_closed = answer(
            self.server,
            Some(host),
            self.key,
            AdoptHostOutcome::Adopted {
                imported: imported.imported,
                quarantined,
                missing: imported.missing,
                moved,
            },
        );
        match host_closed {
            Ok(false) => {}
            Ok(true) => {
                return Err(super::exit_cause::attach(super::peer_closed().into(), host));
            }
            Err(error) => return Err(super::exit_cause::attach(error, host)),
        }
        crate::diagnostic_events::adoption(AdoptionRecord {
            imported: imported.imported,
            quarantined,
            missing,
            ..self.record(target, "adopted", restarts)
        });
        // An orphan of an adopted Host's epoch that no binding names is discarded once the import
        // succeeded: no person can reach it.
        let mut keeper = keeper;
        if let Some(keeper) = keeper.as_mut() {
            for found in &found {
                super::recovery::discard_unbound(
                    keeper,
                    *found.host.host_epoch().as_bytes(),
                    bindings,
                );
            }
        }
        Ok(Phase::Host(Box::new(Adopted {
            found,
            keeper,
            kernel,
        })))
    }

    /// Answers the failure, then returns the error that ends this Worker at site `adopt`. A
    /// recovery Host or Keeper the attempt started or adopted stays running for the next attempt.
    fn fail(self, failed: host::Failed) -> Box<dyn Error> {
        let _delivery = answer(
            self.server,
            None,
            self.key,
            AdoptHostOutcome::Failed(failed.failure),
        );
        crate::diagnostic_events::adoption(self.record(
            "host",
            failure_token(failed.failure),
            failed.restarts,
        ));
        let reason = match failed.failure {
            AdoptHostFailure::HostGone | AdoptHostFailure::HostUnreachable => Reason::HostClosed,
            AdoptHostFailure::HostUnverified
            | AdoptHostFailure::HostMismatch
            | AdoptHostFailure::HostRefused
            | AdoptHostFailure::InventoryFailed
            | AdoptHostFailure::RecoveryFailed => Reason::HostProtocol,
        };
        Box::new(ExitCause {
            site: Site::Adopt,
            reason,
            peer: Peer::Host,
            waited: None,
            source: failed.error,
        })
    }

    fn record(
        &self,
        target: &'static str,
        outcome: &'static str,
        inventory_restarts: u32,
    ) -> AdoptionRecord {
        AdoptionRecord {
            target,
            outcome,
            imported: 0,
            quarantined: 0,
            missing: 0,
            pages: u32::from(self.key.page.index) + 1,
            inventory_restarts,
            elapsed: self.arrived.elapsed(),
        }
    }
}

fn answer(
    server: &UnixStream,
    host: Option<&HostBrokerConnection>,
    key: AdoptHostPageKey,
    outcome: AdoptHostOutcome,
) -> Result<bool, Box<dyn Error>> {
    let result = AdoptHostResult::new(key, outcome)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error.to_string()))?;
    Ok(server_transport::send(
        server,
        host,
        &CapabilityNodeMessage::AdoptHostResult(result),
    )?)
}

const fn failure_token(failure: AdoptHostFailure) -> &'static str {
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
