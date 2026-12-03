//! `machine remove` where remote nodes run: the Session whose catalog saves the machine releases it
//! before its record goes, ending the Session's terminals there while the machine's node serves,
//! and reaches the machine no more. A Session that does not run has none running there, and a
//! Server that cannot release a machine leaves them as removing the record always did. A release
//! that fails keeps the record; once the Session released the machine, the record goes whatever
//! interrupts the command, since the Session no longer reaches the machine.
use super::{Context, Error, Report};
use crate::machines::{Edit, ProfileId, Store};
use orchbee_connection_handshake::MACHINE_RELEASE;
use orchbee_workbench_protocol::{
    MachineReleaseOutcome, ProtocolVersion, WorkbenchMachineId, WorkbenchMachineReleaseRequest,
};
use std::time::{Duration, Instant};

/// The Server spends up to fifteen seconds ending the terminals; the rest admits and carries.
const RELEASE: Duration = Duration::from_secs(25);

/// What the Session said when it released the machine.
pub(super) struct Released {
    /// The machine's name, as the catalog saved it.
    pub(super) label: String,
    /// How many of the Session's terminals ran there.
    pub(super) terminals: u32,
    /// Whether none of them runs there any more.
    pub(super) ended: bool,
}

/// Releases the machine `selector` names in the Session, then removes its record.
pub(super) fn remove(
    store: &Store,
    selector: &str,
    context: &mut Context,
    report: &mut Report,
) -> Result<(), Error> {
    context.check()?;
    let catalog = store.read().map_err(Error::Catalog)?;
    let profile = catalog.resolve(selector).map_err(Error::Catalog)?;
    let (id, label) = (profile.id.clone(), profile.draft.label.clone());
    report.released = release(&id, label, context)?;
    let removed = store
        .commit(&Edit::Remove(id.clone()))
        .map(|(catalog, changed)| (catalog, changed, id));
    super::settle(removed, context, report)
}

/// The Session's answer, or `None` where no Session runs or its Server cannot release a machine.
fn release(id: &ProfileId, label: String, context: &Context) -> Result<Option<Released>, Error> {
    let machine = WorkbenchMachineId::parse(id.as_str()).map_err(|_| Error::Internal)?;
    let deadline = context.deadline.min(Instant::now() + RELEASE);
    let Some(mut client) =
        crate::cli::query::running_session_until(deadline).map_err(|_| Error::ReleaseFailed)?
    else {
        return Ok(None);
    };
    if !client.server_serves(MACHINE_RELEASE) {
        return Ok(None);
    }
    let request = WorkbenchMachineReleaseRequest {
        protocol_version: ProtocolVersion,
        request_id: crate::cli::query::request_id().map_err(|_| Error::Internal)?,
        machine,
    };
    match client
        .machine_release_before(request, deadline)
        .map(|result| result.outcome)
    {
        Ok(MachineReleaseOutcome::Released { terminals, ended }) => Ok(Some(Released {
            label,
            terminals,
            ended,
        })),
        Ok(MachineReleaseOutcome::Unavailable {}) => Ok(None),
        Ok(MachineReleaseOutcome::Denied {}) | Err(_) => Err(Error::ReleaseFailed),
    }
}
