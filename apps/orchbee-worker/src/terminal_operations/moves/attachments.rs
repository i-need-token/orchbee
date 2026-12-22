//! What follows a move's claim in the two Hosts' attachments and in the old Host, which learns of
//! the claim at once and ends its copy from the next turn on
//! (`proposals/platform/host-handover.md`, The steps of a move). Each controller grant becomes
//! a controller attachment in the new Host with the same viewer, identities, and consumed sequence,
//! so input the Server held during the move still passes; each viewer closes there for its Client
//! to attach again, since a Client checks the Host epoch of every projection record.

use std::{error::Error, time::Duration};

use orchbee_capability_node_protocol::{HostTerminalId, HostTerminalIdentity, OperationId};
use orchbee_local_ipc::LocalStream as UnixStream;
use orchbee_terminal_protocol::{
    AttachTerminal, AttachmentCapabilityState, AttachmentControl, AttachmentId, AttachmentTarget,
    CorrelationId, LifecycleControl, PayloadEncoding, ProjectionDemand, TerminalId, TerminalTarget,
    decode_attachment_control, decode_lifecycle_control, decode_transport_envelope,
    encode_attachment_control, encode_lifecycle_control,
};

use super::steps::KEEPER_BUDGET;
use crate::{
    host_connection::{
        HostBrokerConnection, LeftCopy, NotStarted, Standing, UnexpectedAnswer, exchange_within,
    },
    terminal_operations::old_copies::{self, OldCopy, ask},
    worker_identity::fresh_identity,
};

/// Each attachment step, a Detach or an Attach, and a settled copy's disposal.
const STEP_BUDGET: Duration = Duration::from_secs(2);

/// Moves the attachments of the terminal that ran as `from` in `old` to `new`, where it runs as
/// `to`. An attachment step this request has no room for is left to cleanup, and a controller
/// the new Host does not take is gone, so its Client acquires control again once it attached.
pub(super) fn transfer(
    old: &HostBrokerConnection,
    new: &HostBrokerConnection,
    server: &UnixStream,
    from: HostTerminalId,
    to: HostTerminalId,
) -> Result<(), Box<dyn Error>> {
    let viewers = old.viewers.borrow().target_ids(from)?;
    for id in viewers.into_iter().flatten() {
        let grant = old.controllers.borrow().for_viewer(id);
        let open = old.viewers.borrow().open(id);
        let demand = old
            .viewers
            .borrow()
            .demand(id)
            .unwrap_or(ProjectionDemand::Paused);
        if let Some(grant) = grant {
            detach(old, server, grant.controller_id)?;
            old.forget_controller(grant.controller_id);
        }
        detach(old, server, id)?;
        old.forget_viewer(id);
        if !open
            || new
                .viewers
                .borrow_mut()
                .adopt_moved(id, to, demand)
                .is_err()
        {
            continue;
        }
        let Some(grant) = grant.filter(|grant| grant.capability_revision.is_some()) else {
            continue;
        };
        let Some(revision) = attach_controller(new, server, grant.controller_id, to)? else {
            continue;
        };
        if !new
            .controllers
            .borrow_mut()
            .adopt_moved(grant, to, revision)
        {
            detach(new, server, grant.controller_id)?;
        }
    }
    Ok(())
}

/// Has the old Host learn that the terminal it holds as `from` runs in another Host now, before the
/// Keeper forgets the claim: a terminal that ends in its new Host is released there, after which a
/// Host that has not learned of the claim, and reads the Keeper's answer as none, could not be told.
/// The copy itself stays for [`end_old_copy`], unless that Host lost its Keeper, when it may only
/// drop the copy.
pub(super) fn show_claim(
    old: &HostBrokerConnection,
    server: &UnixStream,
    from: HostTerminalIdentity,
) -> Result<OldCopy, Box<dyn Error>> {
    let terminal = TerminalId::from_bytes(from.terminal_id().as_bytes())?;
    old_copies::learn(terminal, false, &mut |control| {
        ask(old, server, KEEPER_BUDGET, control)
    })
}

/// Ends `copy`, the old copy of a terminal that moved: a running one is dropped, which ends no
/// program, and a settled one disposed. Detaches no earlier request had room for go first, since a
/// drop needs every attachment gone. `None` when this turn could not try, or when a settled copy
/// waits for its Host to publish its outcome.
pub(super) fn end_old_copy(
    old: &HostBrokerConnection,
    server: &UnixStream,
    copy: LeftCopy,
) -> Result<Option<OldCopy>, Box<dyn Error>> {
    if NotStarted::optional(crate::terminal_viewer_operation::settle_deferred_detaches(
        old, server,
    ))?
    .is_none()
    {
        return Ok(None);
    }
    let terminal = TerminalId::from_bytes(copy.identity.terminal_id().as_bytes())?;
    if copy.standing == (Standing::Moved { settled: true }) {
        return Ok(dispose(old, server, terminal)?.then_some(OldCopy::Gone));
    }
    let stranded = copy.standing == Standing::Stranded;
    old_copies::end(terminal, stranded, &mut |control| {
        ask(old, server, KEEPER_BUDGET, control)
    })
    .map(Some)
}

/// Disposes a settled terminal's old copy; whether the Host accepted.
fn dispose(
    host: &HostBrokerConnection,
    server: &UnixStream,
    terminal: TerminalId,
) -> Result<bool, Box<dyn Error>> {
    let target = TerminalTarget {
        terminal_id: terminal,
    };
    let command = encode_lifecycle_control(&LifecycleControl::DisposeTerminal(target))?;
    let response = match exchange_within(
        host,
        server,
        STEP_BUDGET,
        CorrelationId::from_bytes(fresh_identity()?)?,
        command.kind,
        &command.payload,
        PayloadEncoding::ControlJson,
    ) {
        Ok(response) => response,
        Err(error) if NotStarted::is(error.as_ref()) || error.is::<UnexpectedAnswer>() => {
            return Ok(false);
        }
        Err(error) => return Err(error),
    };
    let envelope = decode_transport_envelope(&response)?;
    Ok(
        decode_lifecycle_control(envelope.kind, envelope.role, envelope.payload).ok()
            == Some(LifecycleControl::DisposeTerminalAccepted(target)),
    )
}

/// Attaches a controller to `terminal` in `host` under the moved grant's identity; the capability
/// revision the Host granted, or `None` when it refused or the request has no room.
fn attach_controller(
    host: &HostBrokerConnection,
    server: &UnixStream,
    controller: OperationId,
    terminal: HostTerminalId,
) -> Result<Option<std::num::NonZeroU64>, Box<dyn Error>> {
    let attachment_id = AttachmentId::from_bytes(controller.as_bytes())?;
    let terminal_id = TerminalId::from_bytes(terminal.as_bytes())?;
    let capabilities = AttachmentCapabilityState {
        read: false,
        input: true,
        resize: true,
    };
    let command = encode_attachment_control(&AttachmentControl::AttachTerminal(AttachTerminal {
        attachment_id,
        terminal_id,
        capabilities,
        request_resize_lease: true,
    }))?;
    let response = match exchange_within(
        host,
        server,
        STEP_BUDGET,
        CorrelationId::from_bytes(fresh_identity()?)?,
        command.kind,
        &command.payload,
        PayloadEncoding::ControlJson,
    ) {
        Ok(response) => response,
        Err(error) if NotStarted::is(error.as_ref()) || error.is::<UnexpectedAnswer>() => {
            return Ok(None);
        }
        Err(error) => return Err(error),
    };
    let envelope = decode_transport_envelope(&response)?;
    let Ok(AttachmentControl::AttachmentCapabilities(accepted)) =
        decode_attachment_control(envelope.kind, envelope.role, envelope.payload)
    else {
        return Ok(None);
    };
    if accepted.attachment_id != attachment_id
        || accepted.terminal_id != terminal_id
        || accepted.capabilities != capabilities
        || !accepted.resize_lease
    {
        // A grant that disagrees with what was asked is never used.
        detach(host, server, controller)?;
        return Ok(None);
    }
    Ok(Some(accepted.capability_revision))
}

/// Detaches attachment `id` from `host`: any correlated answer ends it, and one this request has
/// no room for is left to cleanup.
fn detach(
    host: &HostBrokerConnection,
    server: &UnixStream,
    id: OperationId,
) -> Result<(), Box<dyn Error>> {
    let target = AttachmentTarget {
        attachment_id: AttachmentId::from_bytes(id.as_bytes())?,
    };
    let command = encode_attachment_control(&AttachmentControl::DetachTerminal(target))?;
    match exchange_within(
        host,
        server,
        STEP_BUDGET,
        CorrelationId::from_bytes(fresh_identity()?)?,
        command.kind,
        &command.payload,
        PayloadEncoding::ControlJson,
    ) {
        Ok(_) => Ok(()),
        Err(error) if NotStarted::is(error.as_ref()) => {
            host.defer_detach(id.as_bytes());
            Ok(())
        }
        Err(error) if error.is::<UnexpectedAnswer>() => Ok(()),
        Err(error) => Err(error),
    }
}
