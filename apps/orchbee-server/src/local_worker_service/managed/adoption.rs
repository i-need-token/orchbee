//! Starts a Session generation that kept the Terminal Hosts its predecessor left running:
//! its Session record carries their registrations and the binding record names each, so the Worker
//! this Server starts adopts them in the replacement adopt mode before any job is served, and each
//! Presentation the record names shows its running terminal again. A Host that has ended is
//! recovered by the Worker from the Session's Keeper, or freed when nothing of it is left, beside
//! the others or alone (`gone_host`). A start that cannot adopt the Hosts fails and leaves them and their
//! terminals running for the next activation. It records `host-adopted`.

use std::{
    io,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    AdoptBinding, AdoptHostTarget, AdoptMovedBinding, HostEpoch, TerminalId,
};
use orchbee_local_runtime::{HostPresence, LogField, LogLevel, LogValue, RetainedSessionRecord};

use super::{
    checkpoint::Kept,
    gone_host::{self, KeeperSeen, RECORD_WAIT},
    replacement::{self, Adoption},
};
use crate::{
    binding_record::BindingRecord,
    local_terminal_service::{CheckpointRestore, LocalTerminalService},
    worker_obcn_carrier::WorkerRequestHandle,
    worker_registry::WorkerRegistry,
};

const HOST_ADOPTED: &str = "host-adopted";

/// The running Hosts a starting generation adopts, as its Session record registered them, and the
/// binding record that names them.
pub(super) struct Adopting {
    record: BindingRecord,
    target: AdoptHostTarget,
    started: Instant,
}

impl Adopting {
    /// The Hosts this generation adopts: none when its Session record registered no Host, as every
    /// generation that kept none starts, unless a Keeper runs that may hold the terminals the binding
    /// record names. A kept Host that has ended goes as [`gone_host::found`] decides over those
    /// terminals. One that cannot be observed, or a running one the binding record does not name,
    /// fails the start, and so does a record that names terminals once no Host is left to adopt or
    /// recover.
    pub(super) fn find(
        session: &RetainedSessionRecord,
        kept: Option<&Kept>,
    ) -> io::Result<Option<Self>> {
        let started = Instant::now();
        let unavailable = || {
            failed_record("host", started.elapsed());
            io::Error::other("a kept Terminal Host is unavailable")
        };
        let mut hosts = session.hosts()?;
        let keeper = gone_host::session_keeper(session);
        let names_terminals = || {
            kept.and_then(Kept::recorded)
                .is_some_and(|record| !record.terminals.is_empty())
        };
        if hosts
            .iter()
            .all(|host| matches!(host.presence, HostPresence::NotStarted))
            && (keeper == KeeperSeen::None || !names_terminals())
        {
            return Ok(None);
        }
        let record = match kept.map(Kept::adopted_record) {
            Some(Ok(record)) => record,
            Some(Err(error)) => {
                failed_record("record", started.elapsed());
                return Err(error);
            }
            None => {
                failed_record("record", started.elapsed());
                return Err(io::Error::other("this Session keeps no binding record"));
            }
        };
        for host in &mut hosts {
            let process = match host.presence {
                HostPresence::Running(process) => process
                    .and_then(crate::binding_record::registered_process)
                    .ok_or_else(unavailable)?,
                // No Worker of this generation ran yet, so none was starting a Host.
                HostPresence::Spawning => return Err(unavailable()),
                _ => continue,
            };
            let Some(named) = record
                .hosts
                .iter()
                .find(|named| named.process == Some(process))
            else {
                failed_record("record", started.elapsed());
                return Err(io::Error::other(
                    "the binding record does not name a kept Terminal Host",
                ));
            };
            host.epoch = named.epoch.map(|epoch| epoch.as_bytes());
        }
        let bound: Vec<HostEpoch> = record
            .terminals
            .iter()
            .map(|terminal| terminal.binding.identity.host_epoch())
            .collect();
        let found = gone_host::found(&hosts, &bound, keeper).ok_or_else(unavailable)?;
        // With no Host left, nothing runs a terminal the record names.
        if found.slots.is_empty() && !record.terminals.is_empty() {
            return Err(unavailable());
        }
        for slot in found.ended {
            if !session
                .release_gone_host(slot, Instant::now() + RECORD_WAIT)
                .unwrap_or(false)
            {
                return Err(unavailable());
            }
        }
        let target = AdoptHostTarget::new(found.slots, found.keeper).map_err(|_| {
            failed_record("record", started.elapsed());
            io::Error::other("the binding record names its Terminal Hosts inconsistently")
        })?;
        Ok(Some(Self {
            record,
            target,
            started,
        }))
    }

    /// What a restart's successor adopts from a Session that runs no Host: no slot, beside the
    /// binding record `kept` names, whose remote nodes come back as at any adoption. A record that
    /// names a terminal on this computer fails, since no Host is left to run it.
    pub(super) fn nothing(kept: &Kept) -> io::Result<Self> {
        let started = Instant::now();
        let record = kept.adopted_record().inspect_err(|_| {
            failed_record("record", started.elapsed());
        })?;
        if !record.terminals.is_empty() {
            failed_record("host", started.elapsed());
            return Err(io::Error::other("a kept Terminal Host is unavailable"));
        }
        Ok(Self {
            record,
            target: AdoptHostTarget::none(),
            started,
        })
    }

    /// The Session Worker id the adopting Worker keeps, as its admission expects it.
    pub(super) fn worker_id(&self) -> orchbee_local_worker_protocol::WorkerId {
        orchbee_local_worker_protocol::WorkerId::from_bytes(self.record.worker_id.as_bytes())
    }

    /// The same id as the Worker's `--worker-id` argument.
    pub(super) fn worker_argument(&self) -> String {
        format!(
            "{:032x}",
            u128::from_be_bytes(self.record.worker_id.as_bytes())
        )
    }

    /// The Session's terminal service once the admitted Worker adopted the Host: every Presentation
    /// the record names shows the terminal the Host kept, every other one restores as at any start,
    /// and only then does the Worker serve the Session's jobs.
    pub(super) fn restore(
        &self,
        registry: &Arc<Mutex<WorkerRegistry>>,
        checkpoint: Option<orchbee_server::WorkbenchCheckpoint>,
        configuration: &orchbee_local_runtime::UserSettingsLoad,
    ) -> io::Result<(WorkerRequestHandle, LocalTerminalService, CheckpointRestore)> {
        let handle = registry
            .lock()
            .map_err(|_| io::Error::other("Worker registry failed"))?
            .adopting_handle()
            .ok_or_else(|| io::Error::other("Worker carrier disappeared"))?;
        let (terminals, restore) = LocalTerminalService::adopting_checkpoint(
            Arc::clone(registry),
            checkpoint,
            configuration,
            &self.record,
            |bindings| self.adopt(&handle, bindings),
        )?;
        let serving = registry
            .lock()
            .map_err(|_| io::Error::other("Worker registry failed"))?
            .serve_adopted(handle.generation());
        if !serving {
            return Err(io::Error::other("Worker carrier disappeared"));
        }
        Ok((handle, terminals, restore))
    }

    /// Sends the adopting Worker `handle` the `AdoptHost` pages for `bindings` and answers the
    /// offered terminals no Host runs any more and those a move left in another adopted Host; any
    /// failure fails the start. One attempt: a failed start leaves the Host to the next activation.
    fn adopt(
        &self,
        handle: &WorkerRequestHandle,
        bindings: Vec<AdoptBinding>,
    ) -> io::Result<crate::local_terminal_service::Offered> {
        let offered: Vec<TerminalId> = bindings.iter().map(|binding| binding.terminal_id).collect();
        let (target, bindings) = replacement::adoptable(self.target.clone(), bindings);
        match replacement::send_pages(handle, target, bindings, || false) {
            Adoption::Adopted { sent, outcome } => {
                // A terminal left out ended with its Host.
                let mut missing = outcome.missing;
                missing.extend(offered.into_iter().filter(|id| !sent.contains(id)));
                let fields: [LogField; 5] = [
                    ("outcome", LogValue::Token("adopted")),
                    ("imported", LogValue::Count(u64::from(outcome.imported))),
                    (
                        "quarantined",
                        LogValue::Count(u64::from(outcome.quarantined)),
                    ),
                    ("missing", LogValue::Count(missing.len() as u64)),
                    ("elapsedMs", LogValue::Count(milliseconds(self.started))),
                ];
                orchbee_local_runtime::log_event(LogLevel::Info, HOST_ADOPTED, &fields);
                let moved = outcome
                    .moved
                    .iter()
                    .map(|moved| AdoptMovedBinding {
                        terminal_id: moved.terminal_id,
                        identity: moved.to,
                    })
                    .collect();
                Ok((missing, moved))
            }
            Adoption::Failed(failure, _) => {
                failed_record(failure, self.started.elapsed());
                Err(io::Error::other("the Terminal Host was not adopted"))
            }
            Adoption::Ended => {
                failed_record("unavailable", self.started.elapsed());
                Err(io::Error::other("the Terminal Host was not adopted"))
            }
        }
    }
}

fn failed_record(failure: &'static str, elapsed: Duration) {
    let fields: [LogField; 3] = [
        ("outcome", LogValue::Token("failed")),
        ("failure", LogValue::Token(failure)),
        (
            "elapsedMs",
            LogValue::Count(u64::try_from(elapsed.as_millis()).unwrap_or(u64::MAX)),
        ),
    ];
    orchbee_local_runtime::log_event(LogLevel::Error, HOST_ADOPTED, &fields);
}

fn milliseconds(started: Instant) -> u64 {
    u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)
}
