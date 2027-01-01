//! Loads admitted checkpoint values into the coordinator, samples current terminal directory facts,
//! and dispatches prepared restoration launches outside the state lock. A Server that adopts its
//! predecessor's running Host binds the terminals that Host kept instead of launching them, and
//! every Server binds the terminals its predecessor's binding record names on a remote node, for
//! that node's next Worker to adopt. A remote node's other terminals start again there once a
//! Worker of the node serves ([`reopen`]). A terminal that had ended before the restart, or that
//! ran a command without an Agent that comes back, is held ended on whichever machine it ran. It
//! does not define the checkpoint format or own filesystem storage publication.

use super::{LocalTerminalService, create_reference, lease_expiry, placement, random_session_id};
use crate::{
    binding_record::{BindingRecord, RecordedTerminal},
    session_coordinator::{JustEnded, SessionCoordinator},
    terminal_coordinator::{
        Completion, CreateInputs, LaunchCapture, PendingOperation, WorkerPlacement,
    },
    worker_obcn_carrier::WorkerRequestHandle,
    worker_registry::WorkerRegistry,
};
use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptMovedBinding, HostTerminalIdentity, LeaseExpiresAtUnixMilliseconds,
    TerminalId, WorkerGeneration,
};
use orchbee_server::{
    TerminalFacts, WorkbenchAuthority, WorkbenchCheckpoint, WorkbenchRestoreTarget,
};
use orchbee_workbench_protocol::{TerminalPresentationId, WorkbenchMachineId, WorkerId};
use std::{
    collections::BTreeMap,
    io,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

mod reopen;
mod riders;
pub(super) use riders::{Riders, attach_held_seed, attach_read_seed};

/// What a Server that adopts its predecessor's running Host restores from: the binding record that
/// Host's terminals are named in, and the adoption that offers them to the Host and answers the
/// offered terminals its inventory lacked and those a move left in another adopted Host.
struct Adoption<'record> {
    record: &'record BindingRecord,
    adopt: Box<dyn FnOnce(Vec<AdoptBinding>) -> io::Result<Offered> + 'record>,
}

/// What an adoption answers for the offered terminals: those the Hosts' inventory lacked, and those
/// a move left in another adopted Host than the record names.
pub(crate) type Offered = (Vec<TerminalId>, Vec<AdoptMovedBinding>);

/// A recorded terminal an adoption offered: whether the inventory lacked it, and the identity it
/// runs as when a move left it in another Host.
type OfferedTerminal<'record> = (
    &'record RecordedTerminal,
    bool,
    Option<HostTerminalIdentity>,
);

/// What a checkpoint holds that can change: the Workbench revision, the count of the changes of the
/// Presentations a machine stopped, the last identity the Session gave out, which a Peek page
/// advances, how many Agents and terminals it counts as still there though they just ended, how
/// often another machine told that an Agent there is in another session, and how often Agents did
/// what may begin or open a conversation; the last five keep that revision.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct CheckpointMark {
    pub(crate) revision: orchbee_workbench_protocol::WorkbenchRevision,
    pub(crate) machine_stops: u64,
    pub(crate) identities: u128,
    pub(crate) just_ended: usize,
    pub(crate) sessions_told: u64,
    pub(crate) agents: u64,
}

pub(crate) struct CheckpointRestore {
    /// Each restored launch and, when replay is on, the kept output its Presentation replays.
    pending: Vec<(PendingOperation, riders::Output)>,
    resumes: riders::Resumes,
    /// Each remote node whose terminals the restore bound, or whose Workspaces keep terminals to
    /// start there again, with the generation they wait under.
    nodes: Vec<(WorkbenchMachineId, WorkerPlacement)>,
}

impl CheckpointRestore {
    /// The remote nodes whose terminals this restore bound under a Worker generation no Worker
    /// serves, or whose Workspaces keep terminals to start there again, each with that generation,
    /// which the Server reaches again as after a loss. Taking them leaves none behind.
    pub(crate) fn take_restored_nodes(&mut self) -> Vec<(WorkbenchMachineId, WorkerPlacement)> {
        std::mem::take(&mut self.nodes)
    }

    /// The Presentations whose retained Agent session reference survived startup, in restoration
    /// order. Taking them leaves none behind.
    pub(crate) fn take_agent_resume(&mut self) -> super::agent_resume::AgentResumeCandidates {
        std::mem::take(&mut self.resumes)
    }
}

#[cfg(test)]
mod tests;

impl LocalTerminalService {
    pub(crate) fn checkpoint_mark(&self) -> io::Result<CheckpointMark> {
        let coordinator = self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("coordinator failed"))?;
        Ok(CheckpointMark {
            revision: coordinator.checkpoint_revision()?,
            machine_stops: coordinator.machine_stop_changes(),
            identities: coordinator.identity_mark(),
            just_ended: coordinator.just_ended(),
            sessions_told: self.agent_files.sessions_told(),
            agents: coordinator.agent_changes(),
        })
    }

    /// Build a bounded configuration from committed state and cached observations. The caller
    /// performs disk publication only after every Session/Worker gate below has been released. A
    /// restart's exact capture builds it too, while its hold keeps every request from the Worker,
    /// so the placement it checks is the held Worker's. For a background save what just ended
    /// counts as still there, since a computer that goes down may end Orchbee without a word; a
    /// Server that hands over names every end.
    pub(crate) fn cached_checkpoint(
        &self,
        worker: &WorkerId,
        just_ended: JustEnded,
    ) -> io::Result<(CheckpointMark, Vec<u8>)> {
        let riders = Riders::current(self);
        // Counted before the sessions are read: what Agents do and machines tell meanwhile is then
        // saved again.
        let before = self.checkpoint_mark()?;
        let entries = riders.entries(self);
        let workers = self
            .workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry failed"))?;
        let placement = placement(workers.capture_handle().as_ref());
        let mut coordinator = self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("coordinator failed"))?;
        let (revision, targets) = coordinator.checkpoint_observation_targets()?;
        if targets
            .iter()
            .any(|target| Some(target.target.worker) != placement)
        {
            return Err(io::Error::other("checkpoint Worker changed"));
        }
        let directories = coordinator.cached_checkpoint_directories(&targets);
        // Counted first: what stops counting while this save is made is then saved again.
        let counted = coordinator.just_ended();
        let observed = riders::Observed {
            targets: &targets,
            directories: &directories,
            entries: &entries,
            just_ended,
        };
        let bytes = riders.checkpoint(self, &mut coordinator, worker, &observed)?;
        let mark = CheckpointMark {
            revision,
            machine_stops: coordinator.machine_stop_changes(),
            identities: coordinator.identity_mark(),
            just_ended: counted,
            ..before
        };
        Ok((mark, bytes))
    }

    /// Has other machines tell which sessions the Agents there hold, before what reads their files
    /// stops for the Session's end, so that its final save names them. Where no Agent runs on
    /// another machine it waits for nothing.
    pub(crate) fn hear_agent_sessions(&self) {
        Riders::current(self).hear_entries(self);
    }

    /// What the binding record says that can change, for the saver to compare between looks.
    pub(crate) fn binding_observation(
        &self,
    ) -> io::Result<crate::session_coordinator::BindingObservation> {
        let mut observation = self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("coordinator failed"))?
            .binding_observation();
        observation.forwards = self.port_forwards.current();
        Ok(observation)
    }

    /// What the binding record keeps of Session Worker `worker`'s terminals, with the observation it
    /// matches, from one coordinator acquisition.
    pub(crate) fn binding_capture(
        &self,
        worker: &WorkerId,
    ) -> io::Result<(
        crate::session_coordinator::BindingObservation,
        crate::binding_record::Capture,
    )> {
        let worker = u128::from_str_radix(worker.as_str(), 16)
            .ok()
            .and_then(|worker| {
                orchbee_capability_node_protocol::WorkerId::from_bytes(worker.to_be_bytes()).ok()
            })
            .ok_or_else(|| io::Error::other("invalid Worker"))?;
        let nodes = self
            .remote_nodes
            .get()
            .map(|nodes| nodes.node_workers())
            .unwrap_or_default();
        let forwards = self.port_forwards.current();
        let coordinator = self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("coordinator failed"))?;
        let mut observation = coordinator.binding_observation();
        let mut capture = coordinator.binding_capture(worker, nodes);
        observation.forwards.clone_from(&forwards);
        capture.forwards = forwards;
        Ok((observation, capture))
    }

    /// Captures kept terminal output for the next background save within `budget`, where output
    /// replay is on.
    pub(crate) fn capture_kept_output_within(&self, budget: Duration) {
        riders::capture_background(self, budget);
    }

    /// Settles what a committed save no longer names, such as kept output it dropped.
    pub(crate) fn after_checkpoint_save(&self, bytes: &[u8]) {
        riders::after_save(self, bytes);
    }

    /// Keeps how the Host settled `target`'s end, which a viewer has just validated, for the
    /// checkpoint to name.
    pub(super) fn note_terminal_end(
        &self,
        target: crate::terminal_coordinator::BindingViewerTarget,
        end: orchbee_workbench_protocol::PresentationTerminalEnd,
    ) {
        if let Ok(mut coordinator) = self.coordinator.lock() {
            coordinator.note_terminal_end(target, end);
        }
    }

    /// Reconstructs and reserves every terminal before any request can launch a Host. Restored
    /// launches take their settings from `configuration`, the Session's startup read that later
    /// becomes its configuration, so they capture the same values as the first later creation.
    /// `kept`, the binding record the generation before this one left, names the terminals the
    /// Session's remote nodes may keep running; this computer's terminals in it are not adopted.
    pub(crate) fn from_checkpoint(
        workers: Arc<Mutex<WorkerRegistry>>,
        checkpoint: Option<WorkbenchCheckpoint>,
        configuration: &orchbee_local_runtime::UserSettingsLoad,
        kept: Option<&BindingRecord>,
    ) -> io::Result<(Self, CheckpointRestore)> {
        let handle = workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry failed"))?
            .request_handle()
            .ok_or_else(|| io::Error::other("Worker unavailable"))?;
        Self::restore(workers, &handle, checkpoint, configuration, None, kept)
    }

    /// [`Self::from_checkpoint`] for a Server that adopts the Host its predecessor left running,
    /// through the Worker adopting it. Each terminal `record` names that a restored Presentation
    /// shows is offered to `adopt`, which answers the offered terminals the Host's inventory lacked
    /// and those a move left in another adopted Host, which are rebound to where they run; every
    /// Presentation of an offered terminal shows it again without a launch, a kept-output
    /// replay or an Agent resume. Every other Presentation restores as at any start, and no
    /// identity the predecessor may have issued is issued again.
    pub(crate) fn adopting_checkpoint(
        workers: Arc<Mutex<WorkerRegistry>>,
        checkpoint: Option<WorkbenchCheckpoint>,
        configuration: &orchbee_local_runtime::UserSettingsLoad,
        record: &BindingRecord,
        adopt: impl FnOnce(Vec<AdoptBinding>) -> io::Result<Offered>,
    ) -> io::Result<(Self, CheckpointRestore)> {
        let handle = workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry failed"))?
            .adopting_handle()
            .ok_or_else(|| io::Error::other("Worker unavailable"))?;
        let adoption = Adoption {
            record,
            adopt: Box::new(adopt),
        };
        Self::restore(
            workers,
            &handle,
            checkpoint,
            configuration,
            Some(adoption),
            Some(record),
        )
    }

    /// `kept` is the binding record whose remote nodes' terminals are bound again.
    fn restore(
        workers: Arc<Mutex<WorkerRegistry>>,
        handle: &WorkerRequestHandle,
        checkpoint: Option<WorkbenchCheckpoint>,
        configuration: &orchbee_local_runtime::UserSettingsLoad,
        adoption: Option<Adoption<'_>>,
        kept: Option<&BindingRecord>,
    ) -> io::Result<(Self, CheckpointRestore)> {
        let worker = placement(Some(handle)).ok_or_else(|| io::Error::other("invalid Worker"))?;
        let recognitions = kept.map_or(&[][..], |record| record.agents.as_slice());
        let starts = kept.map_or(&[][..], |record| record.starts.as_slice());
        let owner = WorkerId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(worker.worker_id.as_bytes())
        ))
        .map_err(io::Error::other)?;
        let session = random_session_id()?;
        let recent = checkpoint
            .as_ref()
            .map(|checkpoint| checkpoint.recent_agents().to_vec());
        let authority = match checkpoint {
            Some(checkpoint) => checkpoint
                .reconstruct(session, &owner)
                .map_err(io::Error::other)?,
            None => WorkbenchAuthority::new(session).map_err(io::Error::other)?,
        };
        let targets = authority
            .restoration_targets(&owner)
            .map_err(io::Error::other)?;
        let forwards = kept.map_or(&[][..], |record| record.forwards.as_slice());
        let kept = kept.filter(|record| !record.nodes.is_empty());
        let node_targets = match kept {
            Some(record) => record
                .nodes
                .iter()
                .map(|node| {
                    let worker = WorkerId::parse(&format!(
                        "{:032x}",
                        u128::from_be_bytes(node.worker_id.as_bytes())
                    ))
                    .map_err(io::Error::other)?;
                    authority
                        .node_restoration_targets(
                            &node.machine,
                            &worker,
                            &[],
                            &TerminalFacts::default(),
                        )
                        .map_err(io::Error::other)
                })
                .collect::<io::Result<Vec<_>>>()?,
            None => Vec::new(),
        };
        let registry = Arc::clone(&workers);
        let mut service = Self::from_workbench(workers, Some(authority));
        service.port_forwards = Arc::new(super::port_forwards::PortForwards::recorded(forwards));
        // The Agent catalog owns Recent; the checkpoint only carried it.
        if let Some(recent) = &recent {
            service
                .workers
                .lock()
                .map_err(|_| io::Error::other("Worker registry failed"))?
                .agent_catalogs()
                .restore_recent(recent);
        }
        let values = &configuration.settings.values;
        // The settings decide resuming and replay once, from the startup read; with replay off the
        // first save removes the kept output.
        let riders = Riders::startup(values);
        // One read serves every restored launch.
        let capture = super::settings::launch_capture(&configuration.settings);
        let coordinator = service
            .coordinator
            .get_mut()
            .map_err(|_| io::Error::other("coordinator failed"))?;
        let expiry = lease_expiry().ok_or_else(|| io::Error::other("restore lease unavailable"))?;
        // A remote node's terminals keep the identities the record's writer issued, so none of them
        // is issued again.
        if let Some(record) = kept {
            coordinator.raise_identity_floor(record.identity_floor());
        }
        let mut adopted = match adoption {
            Some(adoption) => offer_recorded(coordinator, &targets, adoption)?,
            None => BTreeMap::new(),
        };
        let mut pending = Vec::with_capacity(targets.len());
        let mut resumes = riders::resumes();
        for target in targets {
            if let Some((terminal, missing, moved)) = adopted.remove(target.presentation_id()) {
                coordinator.adopt_recorded_terminal(
                    &target, terminal, missing, worker, expiry, &capture,
                )?;
                if let Some(to) = moved {
                    coordinator.rebind_moved(
                        worker,
                        terminal.binding.terminal_id,
                        terminal.binding.identity,
                        to,
                    );
                }
                continue;
            }
            // No Agent resumes where the terminal had ended before the restart.
            if target.restored_end().is_some() {
                riders.drop_agent(coordinator, &target);
            }
            let unavailable = target
                .working_directory()
                .filter(|p| !std::path::Path::new(p.as_str()).is_dir())
                .cloned();
            let agent = match unavailable {
                Some(_) => riders.hold_agent(coordinator, &target),
                None => riders.restore_agent(coordinator, &target, &mut resumes),
            };
            // A Presentation whose terminal had ended before the restart stays ended: unbound in
            // its place, naming how it ended and keeping its folder and output for a shell the
            // person reopens. So does one whose terminal ran a command, which never runs again and
            // which no default shell stands in for, unless its Agent resumes there.
            if let Some(end) = target.held_end().filter(|_| !agent) {
                coordinator.hold_ended_terminal(&target, end)?;
                continue;
            }
            // A Presentation whose directory is unavailable stays unbound in its place, keeping
            // its retained directory and, when resuming is on, its Agent reference until the
            // person retries there or starts elsewhere. Nothing retries on its own.
            if let Some(directory) = unavailable {
                coordinator.hold_checkpoint_terminal(&target, directory, agent)?;
                continue;
            }
            let reference = create_reference()
                .ok_or_else(|| io::Error::other("restore request identity unavailable"))?;
            let cwd = target
                .working_directory()
                .map(|p| orchbee_client_server_protocol::WorkingDirectory::parse(p.as_str()))
                .transpose()
                .map_err(io::Error::other)?;
            let inputs = CreateInputs::admitted_by(
                Some(reference),
                Some(expiry),
                Some(handle),
                capture.clone(),
            );
            let output = riders.restored_output(&target, agent);
            pending.push((
                *coordinator.prepare_checkpoint_terminal(&target, inputs, cwd)?,
                output,
            ));
        }
        let mut nodes = match kept {
            Some(record) => restore_nodes(
                coordinator,
                &registry,
                record,
                &node_targets,
                expiry,
                &capture,
            )?,
            None => Vec::new(),
        };
        coordinator.hold_ended_node_terminals(&owner, riders.resumes_agents())?;
        // The Agents its writer recognised keep their recognition here while each runs on.
        coordinator.carry_agent_recognitions(recognitions);
        coordinator.carry_agent_starts(starts);
        reach_to_reopen(coordinator, &registry, &mut nodes)?;
        Ok((
            service,
            CheckpointRestore {
                pending,
                resumes,
                nodes,
            },
        ))
    }

    pub(crate) fn launch_checkpoint_terminals(
        &self,
        restore: CheckpointRestore,
        deadline: Instant,
    ) -> io::Result<()> {
        let handle = self
            .workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry failed"))?
            .request_handle();
        for (mut terminal, output) in restore.pending {
            // The kept output reaches the Host with the launch, before the program's first byte;
            // a file that cannot replay here is never attached elsewhere.
            riders::attach_seed(self, &mut terminal, output);
            let completion = if Instant::now() >= deadline {
                Completion::Unavailable
            } else {
                handle.as_ref().map_or(Completion::Unavailable, |handle| {
                    self.submit(handle, terminal.command())
                })
            };
            let workers = self
                .workers
                .lock()
                .map_err(|_| io::Error::other("Worker registry failed"))?;
            let mut coordinator = self
                .coordinator
                .lock()
                .map_err(|_| io::Error::other("coordinator failed"))?;
            coordinator
                .complete(
                    Box::new(terminal),
                    completion,
                    placement(workers.request_handle().as_ref()),
                )
                .map_err(|_| io::Error::other("restore settlement failed"))?;
        }
        Ok(())
    }

    pub(crate) fn checkpoint(&self, worker: &WorkerId, deadline: Instant) -> io::Result<Vec<u8>> {
        let riders = Riders::current(self);
        let (revision, targets) = self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("coordinator failed"))?
            .checkpoint_observation_targets()?;
        let presentations = riders.presentations(self)?;
        self.settle_checkpoint_viewer(None)?;
        let mut directories = Vec::new();
        let mut output = riders.final_output(presentations, deadline);
        for target in &targets {
            if Instant::now() >= deadline {
                return Err(io::ErrorKind::TimedOut.into());
            }
            let (directory, pending) = self.sample_checkpoint_directory(target);
            self.settle_checkpoint_viewer(pending)?;
            if let Some(directory) = directory {
                directories.push((target.binding.clone(), directory));
            }
            output.capture(self, target)?;
        }
        let entries = riders.entries(self);
        let workers = self
            .workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry failed"))?;
        let placement = placement(workers.request_handle().as_ref());
        if targets.iter().any(|t| Some(t.target.worker) != placement) || Instant::now() >= deadline
        {
            return Err(io::Error::other("checkpoint observation expired"));
        }
        let mut coordinator = self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("coordinator failed"))?;
        if coordinator.checkpoint_observation_targets()? != (revision, targets.clone()) {
            return Err(io::Error::other("checkpoint physical membership changed"));
        }
        let observed = riders::Observed {
            targets: &targets,
            directories: &directories,
            entries: &entries,
            just_ended: JustEnded::Ended,
        };
        riders.checkpoint(self, &mut coordinator, worker, &observed)
    }

    /// The final checkpoint once the Worker has exited. Nothing can sample a directory any more, so
    /// each terminal keeps its last sample, fenced to its exact generation as a background save
    /// fences it, and otherwise its restart directory. No placement fence applies: the Worker those
    /// samples name is the one that exited. Unreadable membership keeps only restart directories
    /// rather than leaving the Session unable to stop.
    pub(crate) fn checkpoint_without_worker(&self, worker: &WorkerId) -> io::Result<Vec<u8>> {
        let riders = Riders::current(self);
        let entries = riders.entries(self);
        let mut coordinator = self
            .coordinator
            .lock()
            .map_err(|_| io::Error::other("coordinator failed"))?;
        let targets = coordinator
            .checkpoint_observation_targets()
            .map(|(_, targets)| targets)
            .unwrap_or_default();
        let directories = coordinator.cached_checkpoint_directories(&targets);
        // Output kept from earlier saves still names the exited terminals' files. The Worker may
        // have ended with its computer, and what just ended before it too.
        let observed = riders::Observed {
            targets: &targets,
            directories: &directories,
            entries: &entries,
            just_ended: JustEnded::StillThere,
        };
        riders.checkpoint(self, &mut coordinator, worker, &observed)
    }
}

/// Binds each terminal a remote node of `record` keeps running to the restored Presentation in
/// `targets` that showed it, and enters each stop recorded there, under a Worker generation
/// `workers` admits no Worker with, so the node's next Worker adopts them as after a loss. A
/// terminal whose Presentation is gone is not entered, as an adoption here leaves it. Answers each
/// node entered, with that generation.
fn restore_nodes(
    coordinator: &mut SessionCoordinator,
    workers: &Mutex<WorkerRegistry>,
    record: &BindingRecord,
    targets: &[Vec<WorkbenchRestoreTarget>],
    expiry: LeaseExpiresAtUnixMilliseconds,
    capture: &LaunchCapture,
) -> io::Result<Vec<(WorkbenchMachineId, WorkerPlacement)>> {
    let mut restored = Vec::new();
    for (node, targets) in record.nodes.iter().zip(targets) {
        let generation = workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry failed"))?
            .reserve_generation()
            .ok_or_else(|| io::Error::other("Worker generations exhausted"))?;
        let placement = WorkerPlacement {
            worker_id: node.worker_id,
            generation: WorkerGeneration::new(generation),
        };
        let mut entered = false;
        for terminal in &node.terminals {
            let Some(target) = targets
                .iter()
                .find(|target| target.presentation_id() == &terminal.presentation_id)
            else {
                continue;
            };
            coordinator
                .adopt_recorded_terminal(target, terminal, false, placement, expiry, capture)?;
            entered = true;
        }
        for stop in &node.stops {
            coordinator.adopt_recorded_stop(
                &stop.recorded_binding(placement),
                placement,
                expiry,
            )?;
            entered = true;
        }
        if entered {
            restored.push((node.machine.clone(), placement));
        }
    }
    Ok(restored)
}

/// Adds to `nodes` each remote node that owes the Session terminals to start again there and that
/// the binding record entered none for, under a Worker generation `workers` admits no Worker with,
/// so the Server reaches it as after a loss with nothing to adopt: the Session's stop ended its
/// terminals there. A machine no Directory names, where only terminals of the Session ran, is
/// reached under a fresh Worker id.
fn reach_to_reopen(
    coordinator: &SessionCoordinator,
    workers: &Mutex<WorkerRegistry>,
    nodes: &mut Vec<(WorkbenchMachineId, WorkerPlacement)>,
) -> io::Result<()> {
    for (machine, worker) in coordinator.nodes_to_reopen() {
        if nodes.iter().any(|(entered, _)| *entered == machine) {
            continue;
        }
        let id = match worker {
            Some(worker) => u128::from_str_radix(worker.as_str(), 16).ok(),
            None => fresh_worker_id(),
        };
        let worker_id = id
            .and_then(|id| {
                orchbee_capability_node_protocol::WorkerId::from_bytes(id.to_be_bytes()).ok()
            })
            .ok_or_else(|| io::Error::other("node Worker identity invalid"))?;
        let generation = workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry failed"))?
            .reserve_generation()
            .ok_or_else(|| io::Error::other("Worker generations exhausted"))?;
        nodes.push((
            machine,
            WorkerPlacement {
                worker_id,
                generation: WorkerGeneration::new(generation),
            },
        ));
    }
    Ok(())
}

/// A random Worker id, never zero.
pub(super) fn fresh_worker_id() -> Option<u128> {
    let mut bytes = [0; 16];
    while bytes == [0; 16] {
        getrandom::fill(&mut bytes).ok()?;
    }
    Some(u128::from_be_bytes(bytes))
}

/// Raises `coordinator`'s identity floor past every identity the record's writer may have issued,
/// then offers the Host each recorded terminal a restored Presentation in `targets` shows, keyed by
/// that Presentation with whether the Host's inventory lacked it and where a move left it. A Close
/// the record shows in
/// flight is not offered: no one holds that Close to finish it, and a Worker that imported it would
/// refuse the person's next Close of that terminal.
fn offer_recorded<'record>(
    coordinator: &mut SessionCoordinator,
    targets: &[WorkbenchRestoreTarget],
    adoption: Adoption<'record>,
) -> io::Result<BTreeMap<TerminalPresentationId, OfferedTerminal<'record>>> {
    coordinator.raise_identity_floor(adoption.record.identity_floor());
    let offered: Vec<&RecordedTerminal> = adoption
        .record
        .terminals
        .iter()
        .filter(|terminal| {
            targets
                .iter()
                .any(|target| target.presentation_id() == &terminal.presentation_id)
        })
        .collect();
    let (missing, moved) = (adoption.adopt)(
        offered
            .iter()
            .map(|terminal| AdoptBinding {
                close: None,
                ..terminal.binding
            })
            .collect(),
    )?;
    Ok(offered
        .into_iter()
        .map(|terminal| {
            let lacked = missing.contains(&terminal.binding.terminal_id);
            let to = moved
                .iter()
                .find(|moved| moved.terminal_id == terminal.binding.terminal_id)
                .map(|moved| moved.identity);
            (terminal.presentation_id.clone(), (terminal, lacked, to))
        })
        .collect())
}
