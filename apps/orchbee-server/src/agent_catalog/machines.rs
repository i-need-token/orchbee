//! The Agent catalogs of the Session's machines. This computer's is looked up for each registered
//! generation of its Worker. Another machine has one from the first time a Client asks for its
//! Agents, and follows the Workers of that machine's node from then on; nothing is looked up on a
//! machine nobody asked about. Recent is the Session's, so every catalog holds the same list, and one
//! wake serves the watchers of them all.
//!
//! A start and a run mark the row of the machine they ran on. A lookup asked for while no Worker
//! serves that machine starts with reaching its node, which the caller does; until then the catalog
//! reads as looking, and as failed once the node was not reached.
use super::AgentCatalog;
use crate::worker_registry::WorkerRegistry;
use orchbee_agent_observation_protocol::StartableAgent;
use orchbee_capability_node_protocol::WorkerId;
use orchbee_machine_protocol::MachineId;
use orchbee_server::SessionChangeSignal;
use orchbee_workbench_protocol::AgentStartSelector;
use std::{
    collections::BTreeMap,
    io,
    num::NonZeroU64,
    sync::{Arc, Mutex, MutexGuard, PoisonError, Weak},
    time::Instant,
};

/// The most other machines whose Agents are looked up, more than a Session saves.
const MAXIMUM_MACHINES: usize = 64;

/// A machine's serving Worker and its generation.
pub(crate) type Serving = (WorkerId, NonZeroU64);

/// Lock order: the Worker registry, then this, then one catalog.
#[derive(Debug, Default)]
pub(crate) struct AgentCatalogs {
    here: Arc<AgentCatalog>,
    there: Mutex<There>,
}

#[derive(Debug, Default)]
struct There {
    catalogs: BTreeMap<MachineId, Arc<AgentCatalog>>,
    /// The Workers a new catalog's pump asks; none before the pumps start and once they stop.
    workers: Option<Weak<Mutex<WorkerRegistry>>>,
}

impl AgentCatalogs {
    fn there(&self) -> MutexGuard<'_, There> {
        self.there.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// This computer's catalog.
    pub(crate) fn here(&self) -> &Arc<AgentCatalog> {
        &self.here
    }

    /// The catalog of `machine`, which begins with this call where nobody asked for one before, and
    /// follows the Worker that serves the machine now; none for more machines than a Session has, and
    /// once the Session stops.
    pub(crate) fn of(
        &self,
        machine: &MachineId,
        serving: Option<Serving>,
    ) -> Option<Arc<AgentCatalog>> {
        let mut there = self.there();
        let catalog = match there.catalogs.get(machine) {
            Some(catalog) => Arc::clone(catalog),
            None => {
                if there.catalogs.len() >= MAXIMUM_MACHINES {
                    return None;
                }
                let catalog = Arc::new(AgentCatalog::on(
                    machine.clone(),
                    Arc::clone(&self.here.watchers),
                ));
                catalog.restore_recent(&self.here.recent());
                catalog.start_probes(there.workers.clone()?).ok()?;
                there.catalogs.insert(machine.clone(), Arc::clone(&catalog));
                catalog
            }
        };
        drop(there);
        if let Some((worker, generation)) = serving
            && !catalog.follows(generation)
        {
            catalog.begin(worker, generation);
        }
        Some(catalog)
    }

    /// The node of `machine` registered a Worker, which is looked up where somebody asked for that
    /// machine's Agents before.
    pub(crate) fn begin_node(&self, machine: &MachineId, worker: WorkerId, generation: NonZeroU64) {
        let catalog = self.there().catalogs.get(machine).cloned();
        if let Some(catalog) = catalog {
            catalog.begin(worker, generation);
        }
    }

    /// The generation's carrier retired, whichever machine it served.
    pub(crate) fn retire(&self, generation: NonZeroU64) {
        for catalog in self.all() {
            catalog.retire(generation);
        }
    }

    /// Wakes `signal` whenever what a catalog's [`AgentCatalog::read`] answers changes.
    pub(crate) fn watch(&self, signal: &Arc<SessionChangeSignal>) {
        self.here.watchers.watch(signal);
    }

    /// Moves `agent` to the front of Recent.
    pub(crate) fn started(&self, agent: AgentStartSelector) {
        for catalog in self.all() {
            catalog.started(agent);
        }
    }

    /// Replaces Recent with the list a checkpoint saved, newest first.
    pub(crate) fn restore_recent(&self, saved: &[AgentStartSelector]) {
        for catalog in self.all() {
            catalog.restore_recent(saved);
        }
    }

    /// Recent as the checkpoint saves it, newest first.
    pub(crate) fn recent(&self) -> Vec<AgentStartSelector> {
        self.here.recent()
    }

    /// The command a start of `agent` runs on `worker`, as the catalog of its machine names it.
    pub(crate) fn program(&self, agent: StartableAgent, worker: WorkerId) -> &'static str {
        self.looks_up(worker)
            .map_or(agent.executable(), |catalog| catalog.program(agent, worker))
    }

    /// [`AgentCatalog::mark_not_found`] on the machine that `worker` serves.
    pub(crate) fn mark_not_found(&self, agent: StartableAgent, worker: WorkerId) {
        if let Some(catalog) = self.looks_up(worker) {
            catalog.mark_not_found(agent);
        }
    }

    /// [`AgentCatalog::mark_found`] on the machine that `worker` serves.
    pub(crate) fn mark_found(&self, agent: StartableAgent, worker: WorkerId) {
        if let Some(catalog) = self.looks_up(worker) {
            catalog.mark_found(agent);
        }
    }

    fn looks_up(&self, worker: WorkerId) -> Option<Arc<AgentCatalog>> {
        self.all().find(|catalog| catalog.looks_up(worker))
    }

    fn all(&self) -> impl Iterator<Item = Arc<AgentCatalog>> + use<> {
        let there: Vec<_> = self.there().catalogs.values().cloned().collect();
        std::iter::once(Arc::clone(&self.here)).chain(there)
    }

    /// Starts this computer's probe pump, and lets other machines' start as they are asked for. Only
    /// Session composition starts it, once.
    pub(crate) fn start_probes(&self, workers: Weak<Mutex<WorkerRegistry>>) -> io::Result<()> {
        self.here.start_probes(workers.clone())?;
        self.there().workers = Some(workers);
        Ok(())
    }

    /// Stops every probe pump and joins them within the Session owner's deadline.
    pub(crate) fn stop_probes_before(&self, deadline: Instant) -> io::Result<()> {
        self.there().workers = None;
        for catalog in self.all() {
            catalog.stop();
        }
        for catalog in self.all() {
            catalog.stop_probes_before(deadline)?;
        }
        Ok(())
    }
}
