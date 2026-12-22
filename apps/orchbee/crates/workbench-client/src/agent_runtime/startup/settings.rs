//! One read of the launch settings a start's Agent has in the Session, on the admitted Client.
use crate::local_client::{
    LocalClient,
    workbench::metadata_exchange::{MetadataExchangeError, MetadataExchangeReason},
};
use orchbee_local_ipc::LocalIo;
use orchbee_workbench_protocol::{
    AgentStartSelector, SettingsOperation, SettingsOutcome, SettingsRequest, Snapshot,
    UserAgentLaunch, WorkbenchRequestId,
};
use std::time::Instant;

/// The Session's settings could not be read, so what the person set stays unknown.
#[derive(Debug)]
pub(crate) enum Error {
    Exchange(MetadataExchangeReason),
    /// The Session answered that it holds no settings.
    Unavailable,
}

/// Reads what the person set for every new start of `provider`, as the Session holds it now: the
/// Server passes the same settings to a start in a new terminal.
///
/// # Errors
/// Keeps the failed exchange stage. The read changes nothing, so a failed one is safe to repeat.
pub(crate) fn launch(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    request_id: WorkbenchRequestId,
    provider: AgentStartSelector,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Result<UserAgentLaunch, Error> {
    let request = SettingsRequest {
        protocol_version: snapshot.protocol_version,
        request_id,
        session_id: snapshot.session_id.clone(),
        operation: SettingsOperation::Read {},
    };
    let outcome = client
        .settings(request, deadline, wake)
        .map_err(|MetadataExchangeError { reason, .. }| Error::Exchange(reason))?
        .outcome;
    let SettingsOutcome::Current { snapshot } = outcome else {
        return Err(Error::Unavailable);
    };
    Ok(orchbee_user_settings::values::snapshot_values(&snapshot)
        .agent_launch
        .remove(&provider)
        .unwrap_or_default())
}
