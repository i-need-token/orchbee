//! The Session's entry points to its Agent catalogs, one for each machine asked about: Session
//! composition starts and stops the probe pumps, and the `workbench.agent-catalog` read and refresh
//! answer from the catalog of the machine they name. A refresh for a machine whose node does not serve
//! reaches the node first, on a thread of its own; a read never does.
//!
//! A State stream of the read follows the catalogs' own change count, never commits or terminal
//! output: a catalog wakes every watching Client connection after each revision it publishes,
//! and the connection's dispatcher then reads the catalog once and sends the frame only when its
//! bytes changed. Revisions that arrive while a slow Client's dispatcher is busy coalesce into one
//! pass, so that Client receives the latest catalog, never a queue of the ones in between. A
//! watcher is held weakly, so a closed connection leaves nothing behind, and publishing never
//! waits on one.
use super::LocalTerminalService;
use crate::agent_catalog::{AgentCatalog, AgentCatalogSnapshot, AgentRowState, LookupStatus};
use orchbee_capability_node_protocol::WorkerId;
use orchbee_machine_protocol::MachineId;
use orchbee_server::SessionChangeSignal;
use orchbee_workbench_protocol::{
    AgentCatalogAction as Action, AgentCatalogEntry, AgentCatalogEntryState,
    AgentCatalogFailure as Failure, AgentCatalogLookup, AgentCatalogLookupStatus,
    AgentCatalogOutcome as Outcome, AgentCatalogRequest, AgentCatalogResult, AgentStartSelector,
    ProtocolVersion, WorkbenchAgentCatalog, WorkbenchPlacement, WorkbenchRevision,
};
use std::{io, sync::Arc, time::Instant};

impl LocalTerminalService {
    /// Starts looking up the registered Workers' Agents. Only Session composition starts it.
    pub(crate) fn start_agent_catalogs(&self) -> io::Result<()> {
        let catalogs = self
            .workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry poisoned"))?
            .agent_catalogs();
        catalogs.start_probes(Arc::downgrade(&self.workers))
    }

    /// Stops the probe pumps and joins their threads within the Session owner's deadline.
    pub(crate) fn stop_agent_catalogs_before(&self, deadline: Instant) -> io::Result<()> {
        let catalogs = self
            .workers
            .lock()
            .map_err(|_| io::Error::other("Worker registry poisoned"))?
            .agent_catalogs();
        catalogs.stop_probes_before(deadline)
    }

    /// Wakes `signal` after every catalog revision and whenever the catalog becomes readable or
    /// stops being readable.
    pub(crate) fn watch_agent_catalog(&self, signal: &Arc<SessionChangeSignal>) {
        if let Ok(workers) = self.workers.lock() {
            workers.agent_catalogs().watch(signal);
        }
    }

    pub(crate) fn execute_agent_catalog(&self, request: AgentCatalogRequest) -> AgentCatalogResult {
        let machine = request.machine.as_ref();
        let machine = machine.unwrap_or(&WorkbenchPlacement::Local);
        let outcome = match self.workbench_session_matches(&request.session_id) {
            Some(true) => (self.agent_catalog(machine))
                .and_then(|catalog| match request.action {
                    Action::Current {} => catalog.read(),
                    Action::Refresh {} => self.refresh_agent_catalog(machine, &catalog),
                })
                .as_ref()
                .and_then(wire)
                .map_or(
                    Outcome::Failed {
                        reason: Failure::Unavailable,
                    },
                    |catalog| Outcome::Current { catalog },
                ),
            Some(false) => Outcome::Failed {
                reason: Failure::Denied,
            },
            None => Outcome::Failed {
                reason: Failure::Unavailable,
            },
        };
        AgentCatalogResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome,
        }
    }

    /// The catalog of `machine`; `None` for a machine the Session cannot keep one of.
    fn agent_catalog(&self, machine: &WorkbenchPlacement) -> Option<Arc<AgentCatalog>> {
        let workers = self.workers.lock().ok()?;
        let catalogs = workers.agent_catalogs();
        let Some(machine) = machine.machine() else {
            return Some(Arc::clone(catalogs.here()));
        };
        let machine = MachineId::new(machine.as_str()).ok()?;
        let serving = workers.node_handle(&machine).and_then(|node| {
            let worker = WorkerId::from_bytes(node.worker_id().as_bytes()).ok()?;
            Some((worker, node.generation()))
        });
        catalogs.of(&machine, serving)
    }

    /// Asks for a new lookup, which the schedule of `catalog`, that of `machine`, may absorb or ignore,
    /// and answers with the catalog as it stands.
    fn refresh_agent_catalog(
        &self,
        machine: &WorkbenchPlacement,
        catalog: &Arc<AgentCatalog>,
    ) -> Option<AgentCatalogSnapshot> {
        if catalog.reaches() {
            let waiting = Arc::clone(catalog);
            let reaching = self.when_reached(machine, move |reached| {
                // A Worker that registers begins the lookup by itself.
                if reached.is_err() {
                    waiting.unreached();
                }
            });
            if reaching.is_err() {
                catalog.unreached();
            }
        }
        catalog.refresh(Instant::now())
    }
}

/// The wire form of a snapshot. Every id comes from the startable catalog, so `None` cannot occur
/// in practice; it answers `unavailable` rather than a catalog missing a row.
fn wire(snapshot: &AgentCatalogSnapshot) -> Option<WorkbenchAgentCatalog> {
    Some(WorkbenchAgentCatalog {
        revision: WorkbenchRevision::new(snapshot.revision.get()),
        startable: snapshot.startable,
        lookup: AgentCatalogLookup {
            status: match snapshot.status {
                LookupStatus::Running => AgentCatalogLookupStatus::Running,
                LookupStatus::Complete => AgentCatalogLookupStatus::Complete,
                LookupStatus::Failed => AgentCatalogLookupStatus::Failed,
                LookupStatus::Unsupported => AgentCatalogLookupStatus::Unsupported,
            },
            checked_at: snapshot.checked_at,
        },
        recent: snapshot
            .recent
            .iter()
            .map(|id| AgentStartSelector::parse(id))
            .collect::<Option<_>>()?,
        agents: snapshot
            .agents
            .iter()
            .map(|row| {
                Some(AgentCatalogEntry {
                    provider_id: AgentStartSelector::parse(row.provider_id)?,
                    product_name: row.product_name.to_owned(),
                    command: row.command.clone(),
                    state: match row.state {
                        AgentRowState::Found => AgentCatalogEntryState::Found,
                        AgentRowState::NotFound => AgentCatalogEntryState::NotFound,
                        AgentRowState::CantCheck => AgentCatalogEntryState::CantCheck,
                        AgentRowState::Checking => AgentCatalogEntryState::Checking,
                        AgentRowState::Unknown => AgentCatalogEntryState::Unknown,
                    },
                })
            })
            .collect::<Option<_>>()?,
    })
}
