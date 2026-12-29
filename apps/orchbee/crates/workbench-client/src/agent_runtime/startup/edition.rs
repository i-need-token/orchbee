//! Which edition of a provider the Session's machine has, read from the Session's Agent catalog on
//! the admitted Client.
use super::{wait_backoff, workbench_request_id};
use crate::local_client::LocalClient;
use orchbee_agent_observation_protocol::StartableAgent;
use orchbee_local_ipc::LocalIo;
use orchbee_workbench_protocol::{
    AgentCatalogAction, AgentCatalogEntryState, AgentCatalogLookupStatus, AgentCatalogOutcome,
    AgentCatalogRequest, Snapshot,
};
use std::time::{Duration, Instant};

/// How often a lookup that still runs is asked about.
const POLL: Duration = Duration::from_millis(100);

/// The command of `provider`'s other edition where the Session's machine has only that one, else
/// nothing: also for a provider with one edition, which asks nothing, and where the Session does
/// not say.
///
/// Like an opened Agent picker, this asks for a new lookup. An edition the last lookup found is
/// taken at once; otherwise the new one is awaited until `deadline`, since the edition may have
/// been installed after the last. What it finds stays in the Session's catalog, from which the
/// Server names the command of a start it delivers.
pub(crate) fn other(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    provider: &str,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Option<&'static str> {
    let agent = StartableAgent::parse(provider)?;
    let other = agent.other_edition()?;
    let mut action = AgentCatalogAction::Refresh {};
    loop {
        let request = AgentCatalogRequest {
            protocol_version: snapshot.protocol_version,
            request_id: workbench_request_id().ok()?,
            session_id: snapshot.session_id.clone(),
            action,
            machine: None,
        };
        let AgentCatalogOutcome::Current { catalog } =
            client.agent_catalog(request, deadline, wake).ok()?.outcome
        else {
            return None;
        };
        let row = catalog
            .agents
            .iter()
            .find(|row| row.provider_id.agent() == agent)?;
        if row.state == AgentCatalogEntryState::Found {
            return (row.command.split(' ').next() == Some(other)).then_some(other);
        }
        if catalog.lookup.status != AgentCatalogLookupStatus::Running
            || Instant::now() + POLL >= deadline
            || wait_backoff(wake, POLL)
        {
            return None;
        }
        action = AgentCatalogAction::Current {};
    }
}
