//! One attached connection: its reader, which hands each frame to the connection's state machine
//! under the connection's own lock and answers a request under the hub state's lock and then the
//! connection's, and its writer, which writes whole frames, up to a batch at a time, until `bye` or
//! the connection's end. A frame wakes only its own connection's threads. A `connect` that has to
//! wait is answered later by its Machine's transition; `claim` and `dismiss` go to the Machine
//! whose login episode they name; `follow` finds the releases of a version the hub holds none of
//! before it takes effect. Every request reaches only the catalog of the connection's Session,
//! which its first `attach` names and the hub reads before answering it.

use super::super::shared_carrier::frames;
use super::{
    catalog::{Machines, saved_everywhere},
    draft_ledger::DraftLedger,
    machine::{Answers, Kind, Machine, Route, Waiter},
    state::{Hub, Line, Shared},
};
use orchbee_connection_handshake::ProductVersion;
use orchbee_local_runtime::SessionName;
use orchbee_machine_hub_client::LocalStream;
use orchbee_machine_protocol::{
    Count, Delivery, FrameDecoder, Id, MachineId, Message,
    hub::{
        Attach, AttachOutcome, CapacityOutcome, ClaimOutcome, Connect, ConnectFailure,
        ConnectOutcome, ConnectResult, DisconnectOutcome, DismissOutcome, Draft, FollowOutcome,
        MachineState, Origin, ReloadOutcome, Reply, Request,
    },
};
use orchbee_workbench_client::application::machines::Connection;
use std::{
    io::{self, Read, Write},
    sync::Arc,
    thread,
};

/// One read of a connection.
const READ_BUFFER_BYTES: usize = 64 * 1024;
/// The reader stops reading while this many frames wait to be written.
const BACKLOG: usize = 256;
/// The most bytes of whole frames one write carries.
const WRITE_BATCH_BYTES: usize = 64 * 1024;

/// Starts the writer of the connection `id`; false when no thread could start.
pub(super) fn start_writer(
    shared: &Arc<Shared>,
    line: &Arc<Line>,
    id: u64,
    stream: LocalStream,
) -> bool {
    let (shared, line) = (shared.clone(), line.clone());
    thread::Builder::new()
        .name("orchbee-hub-writer".into())
        .spawn(move || write(&shared, &line, id, &stream))
        .is_ok()
}

/// The reader of the connection `id`, on the thread that admitted it.
pub(super) fn read(shared: &Arc<Shared>, line: &Line, id: u64, stream: &LocalStream) {
    let mut decoder = FrameDecoder::new();
    let mut buffer = vec![0; READ_BUFFER_BYTES];
    let mut input = stream;
    loop {
        {
            let mut wire = line.lock();
            loop {
                if !wire.open || wire.connection.violation().is_some() {
                    drop(wire);
                    let mut hub = shared.lock();
                    hub.release(id);
                    drop(hub);
                    shared.wake();
                    return;
                }
                if wire.connection.queued_frames() < BACKLOG {
                    break;
                }
                wire = line.wait(wire);
            }
        }
        let read = match input.read(&mut buffer) {
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Ok(read) => read,
            Err(_) => 0,
        };
        let bytes = buffer.get(..read).unwrap_or_default();
        let taken = if read == 0 {
            Ok(false)
        } else {
            frames(&mut decoder, bytes, |frame| {
                receive(shared, line, id, frame)
            })
        };
        match taken {
            Ok(true) => continue,
            // The connection ended, or committed a violation whose `bye` the writer still sends.
            Ok(false) => {
                if read == 0 {
                    shared.lock().close(id);
                }
            }
            Err(_) => {
                let _violation = line.lock().connection.frame_failed();
                line.wake();
            }
        }
        shared.lock().release(id);
        shared.wake();
        return;
    }
}

/// Takes one frame; false once the connection stops reading.
fn receive(
    shared: &Arc<Shared>,
    line: &Line,
    id: u64,
    frame: &orchbee_machine_protocol::Frame,
) -> bool {
    let delivery = {
        let mut wire = line.lock();
        if !wire.open {
            return false;
        }
        match wire.connection.receive(frame) {
            Ok(receipt) => receipt.delivery,
            Err(_) => {
                drop(wire);
                line.wake();
                return false;
            }
        }
    };
    let reading = match delivery {
        Some(delivery) => deliver(shared, line, id, delivery),
        None => true,
    };
    if !reading {
        shared.lock().close(id);
        shared.wake();
    }
    line.wake();
    reading
}

/// Takes a delivery that depends on the hub state, under its lock and then the connection's.
fn deliver(
    shared: &Arc<Shared>,
    line: &Line,
    id: u64,
    delivery: Delivery<orchbee_machine_protocol::hub::Hub>,
) -> bool {
    match delivery {
        Delivery::Message(Message::Request {
            id: request,
            request: Request::Reload,
            ..
        }) => {
            reload(shared, line, id, request);
            true
        }
        Delivery::Message(Message::Request {
            id: request,
            request: Request::Attach(attach),
            ..
        }) => {
            let attached = attach_request(shared, line, id, request, attach);
            // The lifetime may have changed, or a carrier may wait to start.
            shared.wake();
            attached
        }
        Delivery::Message(Message::Request {
            id: request,
            request: Request::Connect(connect),
            ..
        }) => {
            connect_request(shared, line, id, request, connect);
            // The lifetime may have changed, or a carrier may wait to start.
            shared.wake();
            true
        }
        Delivery::Message(Message::Request {
            id: request,
            request: Request::Follow { version },
            ..
        }) => {
            follow_request(shared, line, id, request, version);
            // A carrier may wait to start.
            shared.wake();
            true
        }
        Delivery::Message(Message::Request {
            id: request,
            request: Request::Capacity { machine },
            ..
        }) => {
            let answered = shared.lock().capacity_request(id, request, machine);
            if let Some(outcome) = answered {
                let _replied = line
                    .lock()
                    .connection
                    .reply(request, Reply::Capacity(outcome));
            }
            // A wait began, which the supervisor bounds.
            shared.wake();
            true
        }
        Delivery::Message(Message::Request {
            id: request,
            request: body,
            ..
        }) => {
            let mut hub = shared.lock();
            answer(&mut hub, line, id, request, body);
            drop(hub);
            // The lifetime may have changed, or a carrier may wait to start.
            shared.wake();
            true
        }
        Delivery::Message(Message::Bye { .. }) => false,
        Delivery::Open { channel, open, .. } => {
            shared.lock().open_channel(id, channel, &open);
            true
        }
        Delivery::Data { channel, bytes } => {
            shared.lock().client_data(id, channel, &bytes);
            true
        }
        Delivery::Writable { channel } => {
            let finished = shared.lock().client_writable(id, channel);
            // The last route ending lets an expired hub close.
            if finished {
                shared.wake();
            }
            true
        }
        Delivery::End { channel } => {
            shared.lock().client_end(id, channel);
            true
        }
        // The state machine already reset a `too-large` request toward the client.
        Delivery::Reset { channel, .. } | Delivery::TooLarge { channel } => {
            let mut hub = shared.lock();
            hub.client_reset(id, channel);
            drop(hub);
            // A closing hub waits for its routes to end.
            shared.wake();
            true
        }
        // The state machine answered an unknown request itself; a client sends no other frame.
        _ => true,
    }
}

/// Answers `follow`. The releases of a version the hub holds none of are read from disk outside
/// every lock; the follow then takes effect under the hub's lock, which queues the `machine`
/// events it causes before the answer. A closing hub follows nothing new.
fn follow_request(
    shared: &Arc<Shared>,
    line: &Line,
    id: u64,
    request: Id,
    version: Option<ProductVersion>,
) {
    let releases = match version {
        Some(version) => {
            let hub = shared.lock();
            if hub.lifetime.is_closing() {
                drop(hub);
                let _replied = line
                    .lock()
                    .connection
                    .reply(request, Reply::Follow(FollowOutcome::Stopping));
                return;
            }
            let (held, finder) = (hub.held_releases(&version), hub.finder());
            drop(hub);
            Some(held.unwrap_or_else(|| Arc::new(finder.find(version))))
        }
        None => None,
    };
    let mut hub = shared.lock();
    let outcome = hub.follow(id, releases);
    let _replied = line
        .lock()
        .connection
        .reply(request, Reply::Follow(outcome));
}

/// Answers `attach`. The first one on a connection fixes its Session, and the hub rereads that
/// Session's catalog outside every lock before it answers, so the client finds the Machines its
/// Session saves now, also after the Session was deleted and made again. False when the connection
/// ends: it named a Session this computer cannot have.
fn attach_request(shared: &Arc<Shared>, line: &Line, id: u64, request: Id, attach: Attach) -> bool {
    let mut hub = shared.lock();
    let Some(peer) = hub.peers.get(&id) else {
        return false;
    };
    let first = !peer.has_session();
    let named = match attach.session.as_ref().filter(|_| peer.names_session) {
        Some(session) => match SessionName::parse(session.as_str()) {
            Ok(session) => Some(session),
            Err(_) => return false,
        },
        None => None,
    };
    let session = hub.session_of(id, named);
    let mut sweep = Vec::new();
    if first && !hub.lifetime.is_closing() {
        let (order, orphans) = hub.begin_reload();
        let root = hub.root.clone();
        drop(hub);
        let read = Machines::read(&root, &session, order);
        let saved = if orphans {
            saved_everywhere(&root)
        } else {
            None
        };
        hub = shared.lock();
        match read {
            _ if hub.lifetime.is_closing() => hub.abandon_reload(),
            Ok(read) => sweep = hub.finish_reload(&session, read, saved),
            // A catalog that cannot be read leaves the one in use, or is served empty until a
            // reload reads it.
            Err(_) if hub.machines.knows(&session) => hub.abandon_reload(),
            Err(_) => sweep = hub.finish_reload(&session, Machines::unread(order), None),
        }
    }
    answer(&mut hub, line, id, request, Request::Attach(attach));
    drop(hub);
    DraftLedger::spawn_sweep(Arc::clone(shared), sweep);
    true
}

/// Answers `connect`, flushing a newly recorded draft ledger off lock before starting a carrier.
fn connect_request(shared: &Arc<Shared>, line: &Line, id: u64, request: Id, connect: Connect) {
    let mut hub = shared.lock();
    let session = hub.session_of(id, None);
    let closing = hub.lifetime.is_closing();
    if let Some(reply) = connect_reply(hub.machines.of(&session), &connect, id, closing) {
        drop(hub);
        let _replied = line.lock().connection.reply(request, reply);
        return;
    }
    let answers = match connect.origin {
        Origin::User => Answers::User,
        Origin::Command { answers: true } => Answers::Command,
        Origin::Command { answers: false } => Answers::Never,
    };
    let drafted = |hub: &Hub| {
        hub.machines.of(&session).is_some_and(|machines| {
            machines.state(&connect.machine).is_none() && machines.draft(&connect.machine).is_none()
        })
    };
    if let Some(route) = connect.draft.as_ref().and_then(route)
        && drafted(&hub)
    {
        if let Some(older) = hub
            .machines
            .of(&session)
            .and_then(|machines| machines.owned_draft(id).cloned())
        {
            hub.drop_draft(&session, &older, |machine, _| machine.remove());
        }
        hub.add_draft(&session, Machine::draft(connect.machine.clone(), route, id));
        let persister = hub.drafts.persister();
        drop(hub);
        persister.flush();
        hub = shared.lock();
        let closing = hub.lifetime.is_closing();
        if let Some(reply) = connect_reply(hub.machines.of(&session), &connect, id, closing) {
            drop(hub);
            let _replied = line.lock().connection.reply(request, reply);
            return;
        }
    }
    // A consent to install counts once the Machine lacks this computer's release.
    let waiter = Waiter::new(id, request, answers).with_install(connect.install);
    hub.machine(&session, &connect.machine, |machine, cx| {
        machine.connect(waiter, cx)
    });
}

/// Answers every request other than `reload`, `connect` and `capacity`, under the hub lock,
/// within the connection's Session; an `attach` after the hub read that Session's catalog.
fn answer(hub: &mut Hub, line: &Line, id: u64, request: Id, body: Request) {
    let closing = hub.lifetime.is_closing();
    let session = hub.session_of(id, None);
    let saved = |hub: &Hub, machine: &MachineId| {
        hub.machines
            .of(&session)
            .and_then(|machines| machines.state(machine))
            .is_some()
    };
    let reply = match body {
        Request::Attach(_) if closing => Reply::Attach(AttachOutcome::Stopping),
        Request::Attach(attach) => {
            let Some(peer) = hub.peers.get_mut(&id) else {
                return;
            };
            // A client whose version does not show offered logins never asks, whatever it states.
            let asks = attach.asks && peer.shows_offers;
            let gained = attach.presence && !peer.presence;
            let dropped = !attach.presence && peer.presence;
            let watching = attach.watch && !peer.watch;
            let asking = asks && !peer.asks;
            let unasked = !asks && peer.asks;
            peer.presence = attach.presence;
            peer.asks = asks;
            peer.watch = attach.watch;
            let changed = if gained {
                hub.lifetime.attach()
            } else {
                if dropped {
                    hub.lifetime.detach();
                }
                false
            };
            let state = hub.lifetime.state();
            {
                let mut wire = line.lock();
                let _replied = wire.connection.reply(
                    request,
                    Reply::Attach(AttachOutcome::Attached { hub: state }),
                );
            }
            if changed {
                hub.announce();
            }
            if gained {
                hub.machines(&session, |machine, cx| machine.attach(cx));
            }
            // A connection that starts asking is offered the running `command` episodes; one
            // that stops no longer is, and an episode it claimed is offered to the others again.
            if asking {
                hub.machines(&session, |machine, _| machine.asking(id));
            }
            if unasked {
                hub.machines(&session, |machine, cx| machine.stopped_asking(id, cx));
            }
            if watching {
                let events = hub
                    .machines
                    .of(&session)
                    .map(|machines| machines.events(id))
                    .unwrap_or_default();
                let (catalog_parts, install, follow) =
                    hub.peers.get(&id).map_or((false, false, false), |peer| {
                        (peer.catalog_parts, peer.install, peer.follow)
                    });
                let mut wire = line.lock();
                for event in events {
                    wire.queue(catalog_parts, install, follow, event);
                }
            }
            return;
        }
        Request::Disconnect { .. } if closing => Reply::Disconnect(DisconnectOutcome::Stopping),
        // Disconnecting a draft drops it; another connection's draft is not there for this one.
        Request::Disconnect { machine } if !saved(hub, &machine) => {
            if hub
                .machines
                .of(&session)
                .and_then(|machines| machines.draft(&machine))
                .is_some_and(|draft| draft.owner() == Some(id))
            {
                hub.drop_draft(&session, &machine, |machine, _| machine.disconnect());
                Reply::Disconnect(DisconnectOutcome::Disconnected)
            } else {
                Reply::Disconnect(DisconnectOutcome::NotFound)
            }
        }
        Request::Disconnect { machine } => {
            hub.machine(&session, &machine, |machine, _| machine.disconnect());
            Reply::Disconnect(DisconnectOutcome::Disconnected)
        }
        Request::Claim { .. } if closing => Reply::Claim(ClaimOutcome::Stopping),
        Request::Claim { login } => {
            let mut outcome = ClaimOutcome::Ended;
            if let Some(machine) = hub
                .machines
                .of(&session)
                .and_then(|machines| machines.login_owner(login, id))
                .map(|machine| machine.id().clone())
            {
                hub.machine(&session, &machine, |machine, cx| {
                    let (claimed, effects) = machine.claim(id, login, cx);
                    outcome = claimed;
                    effects
                });
            }
            Reply::Claim(outcome)
        }
        Request::Dismiss { .. } if closing => Reply::Dismiss(DismissOutcome::Stopping),
        Request::Dismiss { login } => {
            let mut outcome = DismissOutcome::Ended;
            if let Some(machine) = hub
                .machines
                .of(&session)
                .and_then(|machines| machines.login_owner(login, id))
                .map(|machine| machine.id().clone())
            {
                hub.machine(&session, &machine, |machine, cx| {
                    let (dismissed, effects) = machine.dismiss(id, login, cx);
                    outcome = dismissed;
                    effects
                });
            }
            Reply::Dismiss(outcome)
        }
        // This hub starts no Session on a Machine; only an earlier release's interface asks it to
        // stop one.
        Request::StopSession { .. } => {
            let _answered = line.lock().connection.unsupported(request);
            return;
        }
        // `deliver` hands `reload`, `connect` and `capacity` to their own paths.
        Request::Connect(_) => Reply::Connect(ConnectResult {
            outcome: ConnectOutcome::NotOnline(ConnectFailure::Stopping),
            state: None,
            install: None,
            tried: Vec::new(),
        }),
        Request::Reload => Reply::Reload(ReloadOutcome::Stopping),
        Request::Follow { .. } => Reply::Follow(FollowOutcome::Stopping),
        Request::Capacity { .. } => Reply::Capacity(CapacityOutcome::Stopping),
    };
    let _answered = line.lock().connection.reply(request, reply);
}

/// Where a draft goes, when its target passes the catalog record's own rules.
fn route(draft: &Draft) -> Option<Route> {
    Connection::with_options(draft.target.as_str(), draft.options.clone()).map(|_| Route {
        target: draft.target.as_str().to_owned(),
        options: draft.options.clone(),
        session: draft.session.clone(),
    })
}

/// The `connect-result` the hub gives without asking the Machine, or none when the Machine itself
/// answers. A draft is `invalid-draft` when its target breaks the record's rules or its id names
/// a Machine it does not describe, or another connection's draft; a draft the catalog already
/// holds as described connects as that Machine. `machines` is the connection's Session's catalog.
fn connect_reply(
    machines: Option<&Machines>,
    connect: &Connect,
    peer: u64,
    closing: bool,
) -> Option<Reply> {
    let result = |failure, state: Option<&MachineState>| {
        Some(Reply::Connect(ConnectResult {
            outcome: ConnectOutcome::NotOnline(failure),
            state: state.map(MachineState::name),
            install: None,
            tried: Vec::new(),
        }))
    };
    if closing {
        return result(ConnectFailure::Stopping, None);
    }
    let Some(machines) = machines else {
        return result(ConnectFailure::NotFound, None);
    };
    if let Some(draft) = &connect.draft {
        let Some(route) = route(draft) else {
            return result(ConnectFailure::InvalidDraft, None);
        };
        let kind = Kind::Ssh(route);
        let described = match (
            machines.state(&connect.machine),
            machines.draft(&connect.machine),
        ) {
            (Some(_), _) => machines.saved_as(&connect.machine, &kind),
            (None, Some(other)) => other.owner() == Some(peer) && other.drafts(&kind),
            (None, None) => true,
        };
        if !described {
            return result(ConnectFailure::InvalidDraft, None);
        }
        // A draft not yet saved is connected as itself; a saved one goes on as its record.
        machines.state(&connect.machine)?;
    }
    match machines.state(&connect.machine) {
        None => result(ConnectFailure::NotFound, None),
        Some(state @ MachineState::Disabled) => {
            result(ConnectFailure::DisabledMachine, Some(state))
        }
        Some(state @ MachineState::Unsupported { .. }) => {
            result(ConnectFailure::UnsupportedMachine, Some(state))
        }
        Some(_) => None,
    }
}

/// Rereads the `machines.json` of the connection's Session outside every lock and replies with
/// the catalog then in use.
fn reload(shared: &Arc<Shared>, line: &Line, id: u64, request: Id) {
    let mut hub = shared.lock();
    let mut sweep = Vec::new();
    let session = hub.session_of(id, None);
    let outcome = if hub.lifetime.is_closing() {
        ReloadOutcome::Stopping
    } else {
        let (order, orphans) = hub.begin_reload();
        let root = hub.root.clone();
        drop(hub);
        let read = Machines::read(&root, &session, order);
        let saved = if orphans {
            saved_everywhere(&root)
        } else {
            None
        };
        hub = shared.lock();
        match read {
            _ if hub.lifetime.is_closing() => {
                hub.abandon_reload();
                ReloadOutcome::Stopping
            }
            Ok(read) => {
                sweep = hub.finish_reload(&session, read, saved);
                ReloadOutcome::Reloaded {
                    revision: hub
                        .machines
                        .of(&session)
                        .map_or(Count::new(0).expect("zero is a count"), Machines::revision),
                }
            }
            Err(failure) => {
                hub.abandon_reload();
                failure
            }
        }
    };
    let _replied = line
        .lock()
        .connection
        .reply(request, Reply::Reload(outcome));
    drop(hub);
    DraftLedger::spawn_sweep(Arc::clone(shared), sweep);
    // Closing waits for the reads in flight.
    shared.wake();
}

/// The writer of the connection `id`: whole frames in the state machine's order until `bye` is
/// written or the connection is over.
fn write(shared: &Shared, line: &Line, id: u64, stream: &LocalStream) {
    let mut output = stream;
    loop {
        let bytes = {
            let mut wire = line.lock();
            loop {
                let mut bytes = Vec::new();
                while wire.open && bytes.len() < WRITE_BATCH_BYTES {
                    match wire.connection.poll_transmit() {
                        Some(frame) => bytes.extend_from_slice(&frame.encode()),
                        None => break,
                    }
                }
                if !bytes.is_empty() {
                    break Some(bytes);
                }
                if !wire.open || wire.connection.is_finished() {
                    break None;
                }
                wire = line.wait(wire);
            }
        };
        // A reader paused at the backlog may read again.
        line.wake();
        let Some(bytes) = bytes else {
            break;
        };
        if output.write_all(&bytes).is_err() {
            break;
        }
    }
    let mut hub = shared.lock();
    if let Some(peer) = hub.peers.get_mut(&id) {
        peer.writer_done = true;
    }
    hub.close(id);
    hub.release(id);
    drop(hub);
    shared.wake();
}
