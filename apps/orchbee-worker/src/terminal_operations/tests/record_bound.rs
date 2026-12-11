//! Between requests the Worker writes readiness hints and pushed records before it reads the
//! Server's next request, even one already waiting, and that request is read after them. A wait
//! between requests writes hints whether or not a cutoff ends it early; only a prepared handoff
//! holds them.

use orchbee_local_ipc::LocalStream as UnixStream;
use std::{
    fs,
    io::{self, Read, Write},
    thread,
    time::{Duration, Instant},
};

use orchbee_capability_node_protocol::{
    CapabilityNodeMessage, HostTerminalId, OperationId, TerminalViewerAction,
    TerminalViewerRecordPushed, TerminalViewerRequest, ViewerDelivery, WorkerGeneration, WorkerId,
    encode_message, read_message,
};
use orchbee_terminal_protocol::{
    AttachmentId, CreationId, Envelope, HostEpoch, PayloadEncoding, TerminalBell,
    TerminalEffectEvent, TerminalId, TerminalIdentity, TerminalMetadataChanged,
    encode_terminal_effect_event, encode_transport_envelope,
};

use super::super::server_transport;
use super::drain::{TestResult, nz, request, scripted_host_peer};
use crate::host_connection::{HostBrokerConnection, drain_events};

/// A Host title change, which leaves the Worker a title hint to write between requests.
fn title_record(epoch: HostEpoch) -> TestResult<Vec<u8>> {
    let event = encode_terminal_effect_event(&TerminalEffectEvent::MetadataChanged(
        TerminalMetadataChanged {
            identity: TerminalIdentity {
                creation_id: CreationId::from_bytes([5; 16])?,
                host_epoch: epoch,
                terminal_id: TerminalId::from_bytes([6; 16])?,
            },
            revision: nz(1),
            title: Some("title".into()),
            current_directory: None,
        },
    ))?;
    Ok(encode_transport_envelope(&Envelope {
        correlation_id: None,
        host_epoch: Some(epoch),
        kind: event.kind,
        optional_message: false,
        payload: &event.payload,
        payload_encoding: PayloadEncoding::ControlJson,
        protocol: orchbee_terminal_protocol::CURRENT_PROTOCOL_VERSION,
        role: event.role,
    })?)
}

/// A Host event for one viewer, which a viewer whose records are pushed sends as a record.
fn bell_record(epoch: HostEpoch, attachment: [u8; 16]) -> TestResult<Vec<u8>> {
    let event = encode_terminal_effect_event(&TerminalEffectEvent::Bell(TerminalBell {
        attachment_id: AttachmentId::from_bytes(attachment)?,
        sequence: nz(1),
    }))?;
    Ok(encode_transport_envelope(&Envelope {
        correlation_id: None,
        host_epoch: Some(epoch),
        kind: event.kind,
        optional_message: false,
        payload: &event.payload,
        payload_encoding: PayloadEncoding::ControlJson,
        protocol: orchbee_terminal_protocol::CURRENT_PROTOCOL_VERSION,
        role: event.role,
    })?)
}

/// Fills the Worker's outbound buffer, so the next record it writes waits for the Server to read,
/// and returns how many bytes it holds.
fn fill(stream: &UnixStream) -> io::Result<usize> {
    let mut writer = stream;
    let mut filled = 0;
    for chunk in [65_536, 4_096, 256, 1] {
        let bytes = vec![0_u8; chunk];
        loop {
            match writer.write(&bytes) {
                Ok(written) => filled += written,
                Err(error) if error.kind() == io::ErrorKind::WouldBlock => break,
                Err(error) => return Err(error),
            }
        }
    }
    Ok(filled)
}

/// The serving loop of a Worker that cares for a Keeper waits for each request only until the next
/// care, so its waits always have a cutoff. A title change the Host reports during such a wait is
/// hinted at once, and a wait under a prepared handoff holds the hint for the next wait instead.
#[test]
fn a_wait_with_a_cutoff_writes_hints_and_a_prepared_handoff_holds_them() -> TestResult {
    let (connection, _drain, mut host_peer, directory) = scripted_host_peer()?;
    connection.stream().set_nonblocking(true)?;
    let (server, mut server_peer) = UnixStream::pair()?;
    server.set_nonblocking(true)?;
    server_peer.set_read_timeout(Some(Duration::from_millis(300)))?;
    let mut run = || -> TestResult {
        host_peer.write_all(&title_record(connection.host_epoch())?)?;
        let watched = [server_transport::Watched {
            connection: &connection,
            may_end: false,
        }];
        let held = server_transport::receive_among(
            &server,
            &watched,
            Some(Instant::now() + Duration::from_millis(200)),
            server_transport::Hints::Hold,
        )?;
        assert!(held.received.is_none() && held.ended.is_empty());
        let mut byte = [0_u8; 1];
        let Err(error) = server_peer.read(&mut byte) else {
            return Err("a wait under a prepared handoff wrote to the Server".into());
        };
        assert!(
            matches!(
                error.kind(),
                io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut
            ),
            "{error:?}"
        );
        let received = server_transport::receive_until_timed(
            &server,
            Some(&connection),
            Some(Instant::now() + Duration::from_millis(200)),
        )?;
        assert!(received.is_none());
        let hint = read_message(&mut server_peer)?;
        assert!(
            matches!(hint, CapabilityNodeMessage::TerminalTitlesChanged(_)),
            "{hint:?}"
        );
        Ok(())
    };
    let outcome = run();
    drop(host_peer);
    let _ = fs::remove_dir_all(&directory);
    outcome
}

/// Attaches a viewer whose records the Worker pushes.
fn attach_pushed(connection: &HostBrokerConnection, attachment: [u8; 16]) -> TestResult {
    connection
        .viewers
        .borrow_mut()
        .admit(&TerminalViewerRequest {
            request_id: OperationId::from_bytes([8; 16])?,
            attachment_id: OperationId::from_bytes(attachment)?,
            worker_id: WorkerId::from_bytes([1; 16])?,
            worker_generation: WorkerGeneration::new(nz(1)),
            action: TerminalViewerAction::Attach {
                host_epoch: orchbee_capability_node_protocol::HostEpoch::from_bytes(
                    *connection.host_epoch().as_bytes(),
                )?,
                terminal_id: HostTerminalId::from_bytes([6; 16])?,
                delivery: ViewerDelivery::Pushed,
            },
        })
        .map_err(|rejection| format!("{rejection:?}"))?;
    Ok(())
}

/// The Server writes its next request before the last is answered. A record ready at the boundary
/// still goes out before that waiting request is read, so a stream of requests never holds a
/// pushed viewer's records back.
#[test]
fn a_record_ready_at_the_boundary_goes_out_before_a_waiting_request() -> TestResult {
    let (connection, _drain, mut host_peer, directory) = scripted_host_peer()?;
    connection.stream().set_nonblocking(true)?;
    let attachment = [9; 16];
    let mut run = || -> TestResult {
        attach_pushed(&connection, attachment)?;
        let bell = bell_record(connection.host_epoch(), attachment)?;
        host_peer.write_all(&bell)?;
        // The Worker read the event while it served the last request.
        drain_events(&connection, 1)?;
        let (server, mut server_peer) = UnixStream::pair()?;
        server.set_nonblocking(true)?;
        server_peer.set_read_timeout(Some(Duration::from_secs(5)))?;
        let request = CapabilityNodeMessage::AgentDrainRequest(request(1, 0));
        server_peer.write_all(&encode_message(&request)?)?;
        let received = server_transport::receive_until_timed(&server, Some(&connection), None)?;
        assert_eq!(
            read_message(&mut server_peer)?,
            CapabilityNodeMessage::TerminalViewerRecordPushed(TerminalViewerRecordPushed {
                attachment_id: OperationId::from_bytes(attachment)?,
                record: bell,
            })
        );
        assert_eq!(received.map(|(message, _readable)| message), Some(request));
        Ok(())
    };
    let outcome = run();
    drop(host_peer);
    let _ = fs::remove_dir_all(&directory);
    outcome
}

/// A request arriving while a record is pushed is no error: the record is written whole, and the
/// request read after it.
#[test]
fn a_request_arriving_while_a_record_is_pushed_is_read_after_it() -> TestResult {
    let (connection, _drain, mut host_peer, directory) = scripted_host_peer()?;
    connection.stream().set_nonblocking(true)?;
    let attachment = [9; 16];
    attach_pushed(&connection, attachment)?;
    let bell = bell_record(connection.host_epoch(), attachment)?;
    host_peer.write_all(&bell)?;
    let (server, mut server_peer) = UnixStream::pair()?;
    server.set_nonblocking(true)?;
    server_peer.set_read_timeout(Some(Duration::from_secs(5)))?;
    let filled = fill(&server)?;
    let request = CapabilityNodeMessage::AgentDrainRequest(request(1, 0));
    let encoded = encode_message(&request)?;
    let driver = thread::spawn(
        move || -> Result<(CapabilityNodeMessage, UnixStream), String> {
            let mut run = || -> TestResult<CapabilityNodeMessage> {
                thread::sleep(Duration::from_millis(200));
                server_peer.write_all(&encoded)?;
                thread::sleep(Duration::from_millis(300));
                let mut held = vec![0_u8; filled];
                server_peer.read_exact(&mut held)?;
                Ok(read_message(&mut server_peer)?)
            };
            let pushed = run().map_err(|error| error.to_string())?;
            Ok((pushed, server_peer))
        },
    );
    let received = server_transport::receive_until_timed(&server, Some(&connection), None);
    let joined = driver.join().map_err(|_| "Server driver panicked")?;
    drop(host_peer);
    let _ = fs::remove_dir_all(&directory);
    let (pushed, _server_peer) = joined?;
    assert_eq!(
        pushed,
        CapabilityNodeMessage::TerminalViewerRecordPushed(TerminalViewerRecordPushed {
            attachment_id: OperationId::from_bytes(attachment)?,
            record: bell,
        })
    );
    let Some((message, _readable)) = received? else {
        return Err("the request was not read".into());
    };
    assert_eq!(message, request);
    Ok(())
}
