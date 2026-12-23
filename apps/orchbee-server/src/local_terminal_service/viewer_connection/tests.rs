use orchbee_local_ipc::LocalStream as UnixStream;
use std::{
    collections::VecDeque,
    num::NonZeroU64,
    sync::{
        Arc, Mutex,
        mpsc::{Receiver, Sender, channel},
    },
    thread,
};

use orchbee_capability_node_protocol::{
    CapabilityNodeMessage, OperationId, TerminalViewerOutcome as WorkerOutcome,
    TerminalViewerResult as WorkerResult, WorkerGeneration, WorkerId as CapabilityWorkerId,
    read_message, write_message,
};
use orchbee_local_worker_protocol::WorkerId;
use orchbee_terminal_protocol::{
    AttachmentId, CURRENT_PROTOCOL_VERSION, CorrelationId, Envelope, HistoryAnchorStatus,
    HistoryChanged, HistoryControl, HostEpoch, MessageRole, PayloadEncoding,
    encode_history_control, encode_transport_envelope,
};

use super::*;
use crate::{worker_obcn_carrier::create_worker_carrier, worker_registry::WorkerRegistry};

const WORKER_ID: WorkerId = WorkerId::from_bytes([7; 16]);

pub(super) fn viewer(
    service: &LocalTerminalService,
    handle: WorkerRequestHandle,
) -> ViewerAttachment<'_> {
    let attachment_id = OperationId::from_bytes([2; 16]).unwrap();
    let worker_id = CapabilityWorkerId::from_bytes(WORKER_ID.as_bytes()).unwrap();
    ViewerAttachment {
        ready_route: None,
        sample: None,
        until: None,
        shown: None,
        attachment_id: ViewerId::parse(&format!(
            "{:032x}",
            u128::from_be_bytes(attachment_id.as_bytes())
        ))
        .unwrap(),
        service,
        handle,
        target: BindingViewerTarget {
            terminal_id: orchbee_capability_node_protocol::TerminalId::from_bytes([1; 16]).unwrap(),
            worker: crate::terminal_coordinator::WorkerPlacement {
                worker_id,
                generation: WorkerGeneration::new(NonZeroU64::MIN),
            },
            identity: orchbee_capability_node_protocol::HostTerminalIdentity::new(
                orchbee_capability_node_protocol::HostCreationId::from_bytes([1; 16]).unwrap(),
                orchbee_capability_node_protocol::HostEpoch::from_bytes([3; 16]).unwrap(),
                orchbee_capability_node_protocol::HostTerminalId::from_bytes([4; 16]).unwrap(),
            ),
        },
        controller: None,
        cleanup: Some(WorkerRequest {
            request_id: OperationId::from_bytes([5; 16]).unwrap(),
            worker_id,
            worker_generation: WorkerGeneration::new(NonZeroU64::MIN),
            attachment_id,
            action: WorkerAction::Detach,
        }),
        projection: ViewerProjection::new(
            AttachmentId::from_bytes(attachment_id.as_bytes()).unwrap(),
            HostEpoch::from_bytes([3; 16]).unwrap(),
        ),
    }
}

fn attached_result() -> Result<WorkerOperationResult, WorkerRequestError> {
    Ok(WorkerOperationResult::Viewer(WorkerResult {
        request_id: OperationId::from_bytes([6; 16]).unwrap(),
        attachment_id: OperationId::from_bytes([2; 16]).unwrap(),
        outcome: WorkerOutcome::Attached,
    }))
}

pub(super) fn service() -> LocalTerminalService {
    LocalTerminalService::from_identity(
        Arc::new(Mutex::new(WorkerRegistry::new())),
        Err(std::io::ErrorKind::PermissionDenied.into()),
    )
}

#[test]
fn worker_loss_before_post_ipc_current_check_prevents_attachment_publication() {
    let service = service();
    let mut connection = service.client_connection();
    let carrier = create_worker_carrier(WORKER_ID, NonZeroU64::MIN);
    let handle = carrier.request_handle();
    let candidate = viewer(&service, handle.clone());
    drop(carrier);

    assert!(!handle.is_active());
    assert_eq!(
        connection.publish_attach(candidate, attached_result()),
        unavailable(Unavailable::TerminalRuntimeUnavailable)
    );
    assert!(connection.viewers.iter().all(Option::is_none));
}

#[test]
fn worker_loss_after_attachment_installation_is_observed_on_next_poll() {
    let service = service();
    let mut connection = service.client_connection();
    let carrier = create_worker_carrier(WORKER_ID, NonZeroU64::MIN);
    let handle = carrier.request_handle();
    let candidate = viewer(&service, handle.clone());
    assert!(matches!(
        service.workers.lock().unwrap().admit(WORKER_ID, None),
        crate::worker_registry::WorkerAdmission::Accepted { .. }
    ));
    let owner =
        WorkerRegistry::register_carrier(&service.workers, NonZeroU64::MIN, carrier).unwrap();
    assert!(matches!(
        connection.publish_attach(candidate, attached_result()),
        Outcome::Attached { .. }
    ));
    assert!(connection.viewers.iter().any(Option::is_some));
    drop(owner);
    assert!(!handle.is_active());

    let poll_id = RequestId::parse("77777777777777777777777777777777").unwrap();
    let ServerMessage::TerminalViewerResult(result) =
        connection.execute(ClientMessage::TerminalViewer(TerminalViewerRequest::new(
            poll_id.clone(),
            Action::Poll {
                attachment_id: ViewerId::parse(&format!("{:032x}", u128::from_be_bytes([2; 16])))
                    .unwrap(),
            },
        )))
    else {
        panic!("Poll must produce a viewer result")
    };
    assert_eq!(result.request_id(), &poll_id);
    assert_eq!(
        result.outcome(),
        &unavailable(Unavailable::TerminalRuntimeUnavailable)
    );
    assert!(connection.viewers.iter().all(Option::is_none));
}

// A self-consistent OBRW text-detail window of exactly `bytes` length that
// echoes every routing field the read request pinned, wrapped in a kind-46
// RowWindow record correlated to the Server-issued operation.
fn rows_record(
    request: &WorkerRequest,
    bytes: usize,
    reply_detail: Option<orchbee_capability_node_protocol::ViewerRowDetail>,
) -> Vec<u8> {
    let WorkerAction::ReadRows {
        detail,
        start_row,
        row_count,
        revision,
        generation,
        request_sequence,
        ..
    } = request.action
    else {
        panic!("a row record requires a ReadRows request")
    };
    if reply_detail.is_some() {
        assert_eq!(
            detail,
            orchbee_capability_node_protocol::ViewerRowDetail::Render
        );
    }
    let mut payload = vec![0_u8; bytes];
    payload[..4].copy_from_slice(b"OBRW");
    payload[4] = 1;
    payload[6] = 2;
    payload[8..12].copy_from_slice(&(bytes as u32).to_le_bytes());
    payload[12..14].copy_from_slice(&112_u16.to_le_bytes());
    payload[14..16].copy_from_slice(&80_u16.to_le_bytes());
    payload[16..32].copy_from_slice(&[3; 16]);
    payload[32..48].copy_from_slice(&request.attachment_id.as_bytes());
    payload[48..56].copy_from_slice(&request_sequence.get().to_le_bytes());
    payload[56..64].copy_from_slice(&revision.to_le_bytes());
    payload[64..72].copy_from_slice(&generation.get().to_le_bytes());
    payload[72..80].copy_from_slice(&(start_row + u64::from(row_count)).to_le_bytes());
    payload[80..88].copy_from_slice(&start_row.to_le_bytes());
    payload[88..90].copy_from_slice(&row_count.to_le_bytes());
    payload[96..100].copy_from_slice(&((bytes - 112) as u32).to_le_bytes());
    payload[100] = 0;
    if reply_detail.unwrap_or(detail) == orchbee_capability_node_protocol::ViewerRowDetail::Render {
        payload[6] = 1;
        payload[92..96].copy_from_slice(&(u32::from(row_count) * 80).to_le_bytes());
        payload[101..105].copy_from_slice(&((bytes - 152) as u32).to_le_bytes());
        payload[105..109].copy_from_slice(&40_u32.to_le_bytes());
    }
    encode_transport_envelope(&Envelope {
        correlation_id: Some(CorrelationId::from_bytes(request.request_id.as_bytes()).unwrap()),
        host_epoch: Some(HostEpoch::from_bytes([3; 16]).unwrap()),
        kind: 46,
        optional_message: false,
        payload: &payload,
        payload_encoding: PayloadEncoding::RowWindow,
        protocol: CURRENT_PROTOCOL_VERSION,
        role: MessageRole::Response,
    })
    .unwrap()
}

// The scripted Worker answers every ReadRows with a valid kind-46 record whose
// OBRW payload is exactly `payload_bytes`, reporting the record it sent.
fn rows_peer(
    mut peer: UnixStream,
    payload_bytes: usize,
    sent: Sender<Vec<u8>>,
    reply_detail: Option<orchbee_capability_node_protocol::ViewerRowDetail>,
) {
    loop {
        let message = match read_message(&mut peer) {
            Ok(message) => message,
            Err(_) => return,
        };
        let CapabilityNodeMessage::TerminalViewerRequest(request) = message else {
            return;
        };
        let outcome = match request.action {
            WorkerAction::ReadRows { .. } => {
                let record = rows_record(&request, payload_bytes, reply_detail);
                let _ = sent.send(record.clone());
                WorkerOutcome::Record(record)
            }
            WorkerAction::Detach => WorkerOutcome::Detached,
            _ => WorkerOutcome::Empty,
        };
        let reply = CapabilityNodeMessage::TerminalViewerResult(WorkerResult {
            request_id: request.request_id,
            attachment_id: request.attachment_id,
            outcome,
        });
        if write_message(&mut peer, &reply).is_err() {
            return;
        }
    }
}

type RowsConnection = (
    LocalTerminalService,
    WorkerRequestHandle,
    Receiver<Vec<u8>>,
    thread::JoinHandle<crate::worker_obcn_carrier::WorkerWireExit>,
    thread::JoinHandle<()>,
    UnixStream,
);

fn rows_connection(
    payload_bytes: usize,
    reply_detail: Option<orchbee_capability_node_protocol::ViewerRowDetail>,
) -> RowsConnection {
    let service = service();
    let carrier = create_worker_carrier(WORKER_ID, NonZeroU64::MIN);
    let handle = carrier.request_handle();
    assert!(matches!(
        service.workers.lock().unwrap().admit(WORKER_ID, None),
        crate::worker_registry::WorkerAdmission::Accepted { .. }
    ));
    let owner =
        WorkerRegistry::register_carrier(&service.workers, NonZeroU64::MIN, carrier).unwrap();
    let (server, peer) = UnixStream::pair().unwrap();
    peer.set_read_timeout(Some(std::time::Duration::from_secs(5)))
        .unwrap();
    let stop = server.try_clone().unwrap();
    let owner = thread::spawn(move || owner.run(server));
    let (sent, received) = channel();
    let peer = thread::spawn(move || rows_peer(peer, payload_bytes, sent, reply_detail));
    (service, handle, received, owner, peer, stop)
}

fn read_rows() -> Action {
    Action::ReadRows {
        detail: orchbee_client_server_protocol::ViewerRowDetail::Text,
        attachment_id: ViewerId::parse(&format!("{:032x}", u128::from_be_bytes([2; 16]))).unwrap(),
        start_row: 2,
        row_count: 4,
        revision: 9,
        generation: NonZeroU64::MIN,
        request_sequence: NonZeroU64::MIN,
        maximum_bytes: 4096,
    }
}

#[test]
fn read_rows_record_at_the_requested_budget_is_delivered() {
    let (service, handle, received, owner, peer, stop) = rows_connection(4096, None);
    let mut connection = service.client_connection();
    let candidate = viewer(&service, handle);
    assert!(matches!(
        connection.publish_attach(candidate, attached_result()),
        Outcome::Attached { .. }
    ));
    let ServerMessage::TerminalViewerResult(result) =
        connection.execute(ClientMessage::TerminalViewer(TerminalViewerRequest::new(
            RequestId::parse("88888888888888888888888888888888").unwrap(),
            read_rows(),
        )))
    else {
        panic!("ReadRows must produce a viewer result")
    };
    let Outcome::Record(record) = result.outcome() else {
        panic!("an exact-budget row record must reach the client")
    };
    assert_eq!(*record, received.recv().unwrap());
    drop(connection);
    let _ = stop.shutdown(std::net::Shutdown::Both);
    let _ = owner.join();
    peer.join().unwrap();
}

// A kind-41 snapshot record for the fixture viewer (attachment [2;16], Host
// epoch [3;16]) whose route sequence and revision both equal `sequence`.
fn frame_record(sequence: u64) -> Vec<u8> {
    let mut payload = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../schemas/terminal/v1/fixtures/terminal-frame.bin"
    ))
    .to_vec();
    payload[6] = 1;
    payload[16..32].copy_from_slice(&[3; 16]);
    payload[32..48].copy_from_slice(&[2; 16]);
    payload[48..56].copy_from_slice(&sequence.to_le_bytes());
    payload[56..64].fill(255);
    payload[64..72].copy_from_slice(&sequence.to_le_bytes());
    payload[72..80].copy_from_slice(&1_u64.to_le_bytes());
    encode_transport_envelope(&Envelope {
        correlation_id: None,
        host_epoch: Some(HostEpoch::from_bytes([3; 16]).unwrap()),
        kind: 41,
        optional_message: false,
        payload: &payload,
        payload_encoding: PayloadEncoding::TerminalFrame,
        protocol: CURRENT_PROTOCOL_VERSION,
        role: MessageRole::Event,
    })
    .unwrap()
}

fn history_record(attachment: [u8; 16], sequence: u64) -> Vec<u8> {
    let control = encode_history_control(&HistoryControl::HistoryChanged(HistoryChanged {
        anchor_status: HistoryAnchorStatus::Valid,
        attachment_id: AttachmentId::from_bytes(attachment).unwrap(),
        generation: NonZeroU64::MIN,
        revision: 5,
        sequence: NonZeroU64::new(sequence).unwrap(),
        total_rows: 100,
    }))
    .unwrap();
    encode_transport_envelope(&Envelope {
        correlation_id: None,
        host_epoch: Some(HostEpoch::from_bytes([3; 16]).unwrap()),
        kind: control.kind,
        optional_message: false,
        payload: &control.payload,
        payload_encoding: PayloadEncoding::ControlJson,
        protocol: CURRENT_PROTOCOL_VERSION,
        role: MessageRole::Event,
    })
    .unwrap()
}

// The scripted Worker answers every non-Detach request with the next scripted
// outcome, so a test can place a record on any action — including the wrong
// one — and observe the route the Server enforces.
fn scripted_peer(mut peer: UnixStream, mut script: VecDeque<WorkerOutcome>) {
    loop {
        let message = match read_message(&mut peer) {
            Ok(message) => message,
            Err(_) => return,
        };
        let CapabilityNodeMessage::TerminalViewerRequest(request) = message else {
            return;
        };
        let outcome = match request.action {
            WorkerAction::Detach => WorkerOutcome::Detached,
            _ => script.pop_front().unwrap_or(WorkerOutcome::Empty),
        };
        let reply = CapabilityNodeMessage::TerminalViewerResult(WorkerResult {
            request_id: request.request_id,
            attachment_id: request.attachment_id,
            outcome,
        });
        if write_message(&mut peer, &reply).is_err() {
            return;
        }
    }
}

type ScriptedConnection = (
    LocalTerminalService,
    WorkerRequestHandle,
    thread::JoinHandle<crate::worker_obcn_carrier::WorkerWireExit>,
    thread::JoinHandle<()>,
    UnixStream,
);

fn scripted_connection(script: VecDeque<WorkerOutcome>) -> ScriptedConnection {
    let service = service();
    let carrier = create_worker_carrier(WORKER_ID, NonZeroU64::MIN);
    let handle = carrier.request_handle();
    assert!(matches!(
        service.workers.lock().unwrap().admit(WORKER_ID, None),
        crate::worker_registry::WorkerAdmission::Accepted { .. }
    ));
    let owner =
        WorkerRegistry::register_carrier(&service.workers, NonZeroU64::MIN, carrier).unwrap();
    let (server, peer) = UnixStream::pair().unwrap();
    peer.set_read_timeout(Some(std::time::Duration::from_secs(5)))
        .unwrap();
    let stop = server.try_clone().unwrap();
    let owner = thread::spawn(move || owner.run(server));
    let peer = thread::spawn(move || scripted_peer(peer, script));
    (service, handle, owner, peer, stop)
}

fn poll() -> Action {
    Action::Poll {
        attachment_id: ViewerId::parse(&format!("{:032x}", u128::from_be_bytes([2; 16]))).unwrap(),
    }
}

fn execute_viewer(
    connection: &mut LocalTerminalConnection<'_>,
    id: &str,
    action: Action,
) -> TerminalViewerResult {
    let ServerMessage::TerminalViewerResult(result) =
        connection.execute(ClientMessage::TerminalViewer(TerminalViewerRequest::new(
            RequestId::parse(id).unwrap(),
            action,
        )))
    else {
        panic!("a viewer action must produce a viewer result")
    };
    result
}

#[test]
fn poll_delivers_a_history_event_while_a_frame_flight_is_pending() {
    let frame = frame_record(1);
    let history = history_record([2; 16], 1);
    let (service, handle, owner, peer, stop) = scripted_connection(VecDeque::from([
        WorkerOutcome::Record(frame),
        WorkerOutcome::Record(history.clone()),
        WorkerOutcome::FeedbackAccepted,
    ]));
    let mut connection = service.client_connection();
    let candidate = viewer(&service, handle);
    assert!(matches!(
        connection.publish_attach(candidate, attached_result()),
        Outcome::Attached { .. }
    ));
    // The frame feeds the projection flight; the pending flight does not
    // short-circuit the next Poll into an Empty.
    assert!(matches!(
        execute_viewer(&mut connection, "88888888888888888888888888888881", poll()).outcome(),
        Outcome::Record(_)
    ));
    let result = execute_viewer(&mut connection, "88888888888888888888888888888882", poll());
    let Outcome::Record(record) = result.outcome() else {
        panic!("a queued history event must deliver during the frame flight")
    };
    assert_eq!(*record, history);
    // The flight was pending the whole time: its exact feedback still settles.
    let feedback = execute_viewer(
        &mut connection,
        "88888888888888888888888888888883",
        Action::FrameApplied {
            attachment_id: poll().attachment_id().unwrap().clone(),
            sequence: NonZeroU64::MIN,
            generation: NonZeroU64::MIN,
            revision: 1,
        },
    );
    assert_eq!(feedback.outcome(), &Outcome::FeedbackAccepted {});
    drop(connection);
    let _ = stop.shutdown(std::net::Shutdown::Both);
    let _ = owner.join();
    peer.join().unwrap();
}

#[test]
fn pausing_projection_retires_its_old_feedback_flight_and_admits_the_next_full_frame() {
    let (service, handle, owner, peer, stop) = scripted_connection(VecDeque::from([
        WorkerOutcome::Record(frame_record(1)),
        WorkerOutcome::FeedbackAccepted,
        WorkerOutcome::FeedbackAccepted,
        WorkerOutcome::Record(frame_record(2)),
        WorkerOutcome::FeedbackAccepted,
    ]));
    let mut connection = service.client_connection();
    let candidate = viewer(&service, handle);
    assert!(matches!(
        connection.publish_attach(candidate, attached_result()),
        Outcome::Attached { .. }
    ));
    let id = "88888888888888888888888888888881";
    let attachment_id = poll().attachment_id().unwrap().clone();
    assert!(matches!(
        execute_viewer(&mut connection, id, poll()).outcome(),
        Outcome::Record(_)
    ));
    let paused = execute_viewer(
        &mut connection,
        id,
        Action::SetProjectionDemand {
            attachment_id: attachment_id.clone(),
            demand: orchbee_client_server_protocol::ProjectionDemand::Paused,
        },
    );
    assert_eq!(paused.outcome(), &Outcome::FeedbackAccepted {});
    let old = execute_viewer(
        &mut connection,
        id,
        Action::FrameApplied {
            attachment_id: attachment_id.clone(),
            sequence: NonZeroU64::MIN,
            generation: NonZeroU64::MIN,
            revision: 1,
        },
    );
    assert_eq!(
        old.outcome(),
        &Outcome::Rejected {
            reason: Rejected::FeedbackMismatch
        },
        "a paused flight cannot still be acknowledged"
    );
    let active = execute_viewer(
        &mut connection,
        id,
        Action::SetProjectionDemand {
            attachment_id: attachment_id.clone(),
            demand: orchbee_client_server_protocol::ProjectionDemand::Active,
        },
    );
    assert_eq!(active.outcome(), &Outcome::FeedbackAccepted {});
    assert!(matches!(
        execute_viewer(&mut connection, id, poll()).outcome(),
        Outcome::Record(_)
    ));
    let fresh = execute_viewer(
        &mut connection,
        id,
        Action::FrameApplied {
            attachment_id,
            sequence: NonZeroU64::new(2).unwrap(),
            generation: NonZeroU64::MIN,
            revision: 2,
        },
    );
    assert_eq!(fresh.outcome(), &Outcome::FeedbackAccepted {});
    drop(connection);
    let _ = stop.shutdown(std::net::Shutdown::Both);
    let _ = owner.join();
    peer.join().unwrap();
}

#[test]
fn a_history_record_on_any_action_but_poll_is_a_strict_route_violation() {
    let (service, handle, owner, peer, stop) = scripted_connection(VecDeque::from([
        WorkerOutcome::Record(frame_record(1)),
        WorkerOutcome::Record(history_record([2; 16], 1)),
    ]));
    let mut connection = service.client_connection();
    let candidate = viewer(&service, handle);
    assert!(matches!(
        connection.publish_attach(candidate, attached_result()),
        Outcome::Attached { .. }
    ));
    execute_viewer(&mut connection, "88888888888888888888888888888884", poll());
    // FrameApplied never admits a record: the kind-53 reply goes through the
    // frame-only projection, fails, and retires the viewer.
    let result = execute_viewer(
        &mut connection,
        "88888888888888888888888888888885",
        Action::FrameApplied {
            attachment_id: poll().attachment_id().unwrap().clone(),
            sequence: NonZeroU64::MIN,
            generation: NonZeroU64::MIN,
            revision: 1,
        },
    );
    assert_eq!(
        result.outcome(),
        &unavailable(Unavailable::TerminalRuntimeUnavailable)
    );
    assert!(connection.viewers.iter().all(Option::is_none));
    drop(connection);
    let _ = stop.shutdown(std::net::Shutdown::Both);
    let _ = owner.join();
    peer.join().unwrap();
}

#[test]
fn a_history_event_for_another_attachment_is_a_strict_route_violation() {
    let (service, handle, owner, peer, stop) =
        scripted_connection(VecDeque::from([WorkerOutcome::Record(history_record(
            [9; 16], 1,
        ))]));
    let mut connection = service.client_connection();
    let candidate = viewer(&service, handle);
    assert!(matches!(
        connection.publish_attach(candidate, attached_result()),
        Outcome::Attached { .. }
    ));
    let result = execute_viewer(&mut connection, "88888888888888888888888888888886", poll());
    assert_eq!(
        result.outcome(),
        &unavailable(Unavailable::TerminalRuntimeUnavailable)
    );
    assert!(connection.viewers.iter().all(Option::is_none));
    drop(connection);
    let _ = stop.shutdown(std::net::Shutdown::Both);
    let _ = owner.join();
    peer.join().unwrap();
}

#[test]
fn history_observed_acknowledgement_leaves_the_frame_flight_untouched() {
    let (service, handle, owner, peer, stop) = scripted_connection(VecDeque::from([
        WorkerOutcome::Record(frame_record(1)),
        WorkerOutcome::FeedbackAccepted,
        WorkerOutcome::FeedbackAccepted,
    ]));
    let mut connection = service.client_connection();
    let candidate = viewer(&service, handle);
    assert!(matches!(
        connection.publish_attach(candidate, attached_result()),
        Outcome::Attached { .. }
    ));
    execute_viewer(&mut connection, "88888888888888888888888888888887", poll());
    let observed = execute_viewer(
        &mut connection,
        "88888888888888888888888888888888",
        Action::HistoryObserved {
            attachment_id: poll().attachment_id().unwrap().clone(),
            sequence: NonZeroU64::MIN,
            generation: NonZeroU64::MIN,
            revision: 5,
        },
    );
    assert_eq!(observed.outcome(), &Outcome::FeedbackAccepted {});
    // HistoryObserved is its own flight: had it completed the frame
    // acknowledgement, this exact FrameApplied would now be FeedbackMismatch.
    let applied = execute_viewer(
        &mut connection,
        "88888888888888888888888888888889",
        Action::FrameApplied {
            attachment_id: poll().attachment_id().unwrap().clone(),
            sequence: NonZeroU64::MIN,
            generation: NonZeroU64::MIN,
            revision: 1,
        },
    );
    assert_eq!(applied.outcome(), &Outcome::FeedbackAccepted {});
    drop(connection);
    let _ = stop.shutdown(std::net::Shutdown::Both);
    let _ = owner.join();
    peer.join().unwrap();
}

fn frame_applied() -> Action {
    Action::FrameApplied {
        attachment_id: poll().attachment_id().unwrap().clone(),
        sequence: NonZeroU64::MIN,
        generation: NonZeroU64::MIN,
        revision: 1,
    }
}

#[test]
fn a_busy_worker_keeps_the_viewer_and_serves_the_request_sent_again() {
    let (service, handle, owner, peer, stop) = scripted_connection(VecDeque::from([
        WorkerOutcome::Record(frame_record(1)),
        WorkerOutcome::Rejected(ViewerRejection::HostBusy),
        WorkerOutcome::FeedbackAccepted,
    ]));
    let mut connection = service.client_connection();
    let candidate = viewer(&service, handle);
    assert!(matches!(
        connection.publish_attach(candidate, attached_result()),
        Outcome::Attached { .. }
    ));
    execute_viewer(&mut connection, "88888888888888888888888888888891", poll());
    let busy = execute_viewer(
        &mut connection,
        "88888888888888888888888888888892",
        frame_applied(),
    );
    assert_eq!(busy.outcome(), &unavailable(Unavailable::ServerBusy));
    assert!(connection.viewers.iter().any(Option::is_some));
    // The busy answer left the frame flight waiting for this same feedback.
    let again = execute_viewer(
        &mut connection,
        "88888888888888888888888888888893",
        frame_applied(),
    );
    assert_eq!(again.outcome(), &Outcome::FeedbackAccepted {});
    drop(connection);
    let _ = stop.shutdown(std::net::Shutdown::Both);
    let _ = owner.join();
    peer.join().unwrap();
}

#[test]
fn a_host_rejected_frame_feedback_keeps_its_category_and_releases_the_viewer() {
    let (service, handle, owner, peer, stop) = scripted_connection(VecDeque::from([
        WorkerOutcome::Record(frame_record(1)),
        WorkerOutcome::Rejected(ViewerRejection::HostRejected),
    ]));
    let mut connection = service.client_connection();
    let candidate = viewer(&service, handle);
    assert!(matches!(
        connection.publish_attach(candidate, attached_result()),
        Outcome::Attached { .. }
    ));
    execute_viewer(&mut connection, "88888888888888888888888888888894", poll());
    let refused = execute_viewer(
        &mut connection,
        "88888888888888888888888888888895",
        frame_applied(),
    );
    assert_eq!(
        refused.outcome(),
        &Outcome::Rejected {
            reason: Rejected::HostRejected
        }
    );
    assert!(connection.viewers.iter().all(Option::is_none));
    assert_eq!(
        execute_viewer(&mut connection, "88888888888888888888888888888896", poll()).outcome(),
        &Outcome::Rejected {
            reason: Rejected::TerminalUnavailable
        }
    );
    drop(connection);
    let _ = stop.shutdown(std::net::Shutdown::Both);
    let _ = owner.join();
    peer.join().unwrap();
}

#[test]
fn read_rows_record_one_byte_over_budget_is_rejected_before_delivery() {
    let (service, handle, _received, owner, peer, stop) = rows_connection(4096 + 1, None);
    let mut connection = service.client_connection();
    let candidate = viewer(&service, handle);
    assert!(matches!(
        connection.publish_attach(candidate, attached_result()),
        Outcome::Attached { .. }
    ));
    let ServerMessage::TerminalViewerResult(result) =
        connection.execute(ClientMessage::TerminalViewer(TerminalViewerRequest::new(
            RequestId::parse("88888888888888888888888888888888").unwrap(),
            read_rows(),
        )))
    else {
        panic!("ReadRows must produce a viewer result")
    };
    assert_eq!(
        result.outcome(),
        &unavailable(Unavailable::TerminalRuntimeUnavailable)
    );
    // The oversized record was never accepted: the viewer is gone rather than
    // holding a delivered record or a fed projection.
    assert!(connection.viewers.iter().all(Option::is_none));
    drop(connection);
    let _ = stop.shutdown(std::net::Shutdown::Both);
    let _ = owner.join();
    peer.join().unwrap();
}

mod clear;
mod effects;
mod file_chunk;
mod fixture;
mod process_info;
mod selection;
mod starting;
mod stateful;

#[test]
fn render_row_read_forwards_detail_and_rejects_a_text_reply() {
    use orchbee_capability_node_protocol::ViewerRowDetail as WorkerDetail;
    use orchbee_client_server_protocol::ViewerRowDetail;
    for reply_detail in [WorkerDetail::Render, WorkerDetail::Text] {
        let (service, handle, received, owner, peer, stop) =
            rows_connection(4096, Some(reply_detail));
        let mut connection = service.client_connection();
        assert!(matches!(
            connection.publish_attach(viewer(&service, handle), attached_result()),
            Outcome::Attached { .. }
        ));
        let mut action = read_rows();
        let Action::ReadRows { detail, .. } = &mut action else {
            unreachable!()
        };
        *detail = ViewerRowDetail::Render;
        let ServerMessage::TerminalViewerResult(result) =
            connection.execute(ClientMessage::TerminalViewer(TerminalViewerRequest::new(
                RequestId::parse("88888888888888888888888888888888").unwrap(),
                action,
            )))
        else {
            panic!("viewer result")
        };
        assert_eq!(
            matches!(result.outcome(), Outcome::Record(_)),
            reply_detail == WorkerDetail::Render
        );
        received.recv().unwrap();
        drop(connection);
        let _ = stop.shutdown(std::net::Shutdown::Both);
        let _ = owner.join();
        peer.join().unwrap();
    }
}

#[test]
fn explicit_takeover_transfers_cleanup_and_old_connection_cannot_dispatch_effects() {
    use orchbee_capability_node_protocol::{
        TerminalControlAction as WAction, TerminalControlOutcome as WOutcome, TerminalControlResult,
    };
    use orchbee_client_server_protocol::{
        ControlInput, ControlRejectedReason, TerminalControlAction as CAction,
        TerminalControlOutcome as COutcome, TerminalControlRequest,
    };
    for refuse in [false, true] {
        let service = service();
        let carrier = create_worker_carrier(WORKER_ID, NonZeroU64::MIN);
        let handle = carrier.request_handle();
        assert!(matches!(
            service.workers.lock().unwrap().admit(WORKER_ID, None),
            crate::worker_registry::WorkerAdmission::Accepted { .. }
        ));
        let owner =
            WorkerRegistry::register_carrier(&service.workers, NonZeroU64::MIN, carrier).unwrap();
        let (server, mut peer) = UnixStream::pair().unwrap();
        peer.set_read_timeout(Some(std::time::Duration::from_secs(2)))
            .unwrap();
        let (checks_done, checks_finished) = std::sync::mpsc::channel::<()>();
        thread::scope(|scope| {
            let server_thread = scope.spawn(move || owner.run(server));
            let worker=scope.spawn(move || {
                let mut incumbent=None;
                let mut replacement=None;
                for step in 0..if refuse {3} else {4} {
                    let CapabilityNodeMessage::TerminalControlRequest(request)=read_message(&mut peer).unwrap() else {panic!("expected control")};
                    let outcome=match step {
                        0=>{
                            assert!(matches!(request.action,WAction::Acquire));
                            incumbent=Some(request.controller_id);
                            WOutcome::Acquired
                        },
                        1=>{
                            assert_eq!(request.action,WAction::Takeover {previous_controller_id:incumbent.unwrap()});
                            assert_ne!(Some(request.controller_id),incumbent);
                            replacement=Some(request.controller_id);
                            if refuse {WOutcome::Rejected(orchbee_capability_node_protocol::ControlRejection::HostRejected)} else {WOutcome::Acquired}
                        },
                        2 if !refuse => {
                            assert_eq!(request.action,WAction::Takeover {previous_controller_id:replacement.unwrap()});
                            assert_ne!(Some(request.controller_id),replacement);
                            incumbent=Some(request.controller_id);
                            WOutcome::Acquired
                        },
                        _=>{
                            assert!(matches!(request.action,WAction::Release));
                            assert_eq!(Some(request.controller_id),incumbent);
                            WOutcome::Released
                        },
                    };
                    write_message(&mut peer,&CapabilityNodeMessage::TerminalControlResult(TerminalControlResult {request_id:request.request_id,viewer_id:request.viewer_id,controller_id:request.controller_id,outcome})).unwrap();
                }
                let _finished = checks_finished.recv();
            });
            let mut old = viewer(&service, handle.clone());
            let mut new = viewer(&service, handle.clone());
            let new_viewer = OperationId::from_bytes([20; 16]).unwrap();
            new.attachment_id = ViewerId::parse(&format!(
                "{:032x}",
                u128::from_be_bytes(new_viewer.as_bytes())
            ))
            .unwrap();
            new.cleanup.as_mut().unwrap().attachment_id = new_viewer;
            fn run<'a>(
                service: &'a LocalTerminalService,
                v: &mut ViewerAttachment<'a>,
                action: CAction,
            ) -> COutcome {
                super::super::controller_connection::execute(
                    service,
                    Some(v),
                    &TerminalControlRequest::new(
                        RequestId::parse("99999999999999999999999999999999").unwrap(),
                        action,
                    ),
                )
            }
            let old_action = CAction::Acquire {
                attachment_id: old.attachment_id.clone(),
            };
            let COutcome::Acquired { controller_id } = run(&service, &mut old, old_action) else {
                panic!("old acquire")
            };
            let geometry = orchbee_client_server_protocol::Geometry::new(80, 24, 8, 16).unwrap();
            let activation = CAction::Activate {
                attachment_id: old.attachment_id.clone(),
                geometry,
            };
            let COutcome::Observed { state } = run(&service, &mut old, activation) else {
                panic!("published owner");
            };
            assert_eq!(state.controller.as_ref(), Some(&old.attachment_id));
            assert_eq!(state.controller_id.as_ref(), Some(&controller_id));
            let observe = CAction::Observe {
                attachment_id: new.attachment_id.clone(),
            };
            let COutcome::Observed { state } = run(&service, &mut new, observe) else {
                panic!("peer read");
            };
            assert_eq!(state.controller.as_ref(), Some(&old.attachment_id));
            assert!(
                state.controller_id.is_none(),
                "reading a peer never discloses its grant"
            );
            assert_eq!(state.recent_focus, [old.attachment_id.clone()]);
            let activate = CAction::Activate {
                attachment_id: new.attachment_id.clone(),
                geometry,
            };
            let COutcome::Observed { state } = run(&service, &mut new, activate) else {
                panic!("focus order");
            };
            assert_eq!(
                state.recent_focus,
                [new.attachment_id.clone(), old.attachment_id.clone()]
            );
            assert_eq!(
                state.controller.as_ref(),
                Some(&old.attachment_id),
                "activation itself does not acquire"
            );
            let new_action = CAction::Takeover {
                attachment_id: new.attachment_id.clone(),
            };
            let result = run(&service, &mut new, new_action);
            if refuse {
                assert_eq!(
                    result,
                    COutcome::Rejected {
                        reason: ControlRejectedReason::HostRejected
                    }
                );
            } else {
                assert!(matches!(result, COutcome::Acquired { .. }));
            }
            let input = CAction::Input {
                attachment_id: old.attachment_id.clone(),
                controller_id,
                sequence: NonZeroU64::MIN,
                bytes: ControlInput::new(b"old".to_vec()).unwrap(),
            };
            assert_eq!(
                run(&service, &mut old, input),
                COutcome::Rejected {
                    reason: ControlRejectedReason::NotController
                }
            );
            if !refuse {
                let take_back = CAction::Takeover {
                    attachment_id: old.attachment_id.clone(),
                };
                let retaken = run(&service, &mut old, take_back);
                assert!(
                    matches!(retaken, COutcome::Acquired { .. }),
                    "same old Viewer must retake: {retaken:?}"
                );
            }
            // These manually seeded viewers have no Host viewing attachment; only controller cleanup is exercised.
            old.cleanup = None;
            new.cleanup = None;
            drop(old);
            drop(new);
            assert!(service.controllers.lock().unwrap().is_empty());
            drop(checks_done);
            worker.join().unwrap();
            let _exit = server_thread.join().unwrap();
        });
    }
}

/// A terminal nobody controls keeps its size until a Client acquires or takes it over. A poll only
/// reads, even from the terminal's most recently focused Viewer, so the Client a person leaves never
/// hands the terminal to another Client's size.
#[test]
fn a_poll_never_acquires_or_resizes_a_vacant_terminal() {
    use orchbee_capability_node_protocol::{
        ControlRejection, TerminalControlOutcome as WOutcome, TerminalControlResult,
    };
    use orchbee_client_server_protocol::{
        Geometry, TerminalControlAction as CAction, TerminalControlOutcome as COutcome,
        TerminalControlRequest,
    };
    fn control(
        connection: &mut LocalTerminalConnection<'_>,
        id: &str,
        action: CAction,
    ) -> COutcome {
        let ServerMessage::TerminalControlResult(result) =
            connection.execute(ClientMessage::TerminalControl(TerminalControlRequest::new(
                RequestId::parse(id).unwrap(),
                action,
            )))
        else {
            panic!("a control action must produce a control result")
        };
        result.into_outcome()
    }
    let service = service();
    let carrier = create_worker_carrier(WORKER_ID, NonZeroU64::MIN);
    let handle = carrier.request_handle();
    assert!(matches!(
        service.workers.lock().unwrap().admit(WORKER_ID, None),
        crate::worker_registry::WorkerAdmission::Accepted { .. }
    ));
    let owner =
        WorkerRegistry::register_carrier(&service.workers, NonZeroU64::MIN, carrier).unwrap();
    let (server, mut peer) = UnixStream::pair().unwrap();
    peer.set_read_timeout(Some(std::time::Duration::from_secs(5)))
        .unwrap();
    let stop = server.try_clone().unwrap();
    let owner = thread::spawn(move || owner.run(server));
    // The Worker finds nothing new for a viewer read and refuses control, reporting each request.
    let (asked, requests) = channel::<Option<String>>();
    let peer = thread::spawn(move || {
        while let Ok(message) = read_message(&mut peer) {
            let reply = match message {
                CapabilityNodeMessage::TerminalViewerRequest(request) => {
                    let _ = asked.send(None);
                    let outcome = match request.action {
                        WorkerAction::Detach => WorkerOutcome::Detached,
                        _ => WorkerOutcome::Empty,
                    };
                    CapabilityNodeMessage::TerminalViewerResult(WorkerResult {
                        request_id: request.request_id,
                        attachment_id: request.attachment_id,
                        outcome,
                    })
                }
                CapabilityNodeMessage::TerminalControlRequest(request) => {
                    let _ = asked.send(Some(format!("{:?}", request.action)));
                    CapabilityNodeMessage::TerminalControlResult(TerminalControlResult {
                        request_id: request.request_id,
                        viewer_id: request.viewer_id,
                        controller_id: request.controller_id,
                        outcome: WOutcome::Rejected(ControlRejection::HostRejected),
                    })
                }
                _ => return,
            };
            if write_message(&mut peer, &reply).is_err() {
                return;
            }
        }
    });
    let mut connection = service.client_connection();
    assert!(matches!(
        connection.publish_attach(viewer(&service, handle), attached_result()),
        Outcome::Attached { .. }
    ));
    let attachment_id = poll().attachment_id().unwrap().clone();
    let activate = CAction::Activate {
        attachment_id: attachment_id.clone(),
        geometry: Geometry::new(56, 37, 8, 16).unwrap(),
    };
    let COutcome::Observed { state } = control(
        &mut connection,
        "77777777777777777777777777777771",
        activate,
    ) else {
        panic!("an activation observes the terminal")
    };
    assert_eq!(state.controller, None);
    assert_eq!(state.recent_focus, std::slice::from_ref(&attachment_id));
    for id in [
        "77777777777777777777777777777772",
        "77777777777777777777777777777773",
    ] {
        assert_eq!(
            execute_viewer(&mut connection, id, poll()).outcome(),
            &Outcome::Empty {}
        );
    }
    let observe = CAction::Observe { attachment_id };
    let COutcome::Observed { state } =
        control(&mut connection, "77777777777777777777777777777774", observe)
    else {
        panic!("an observation reads the terminal")
    };
    assert_eq!(state.controller, None);
    drop(connection);
    let _ = stop.shutdown(std::net::Shutdown::Both);
    let _ = owner.join();
    peer.join().unwrap();
    let control_requests: Vec<_> = requests.try_iter().flatten().collect();
    assert!(
        control_requests.is_empty(),
        "a poll asked the Worker for control: {control_requests:?}"
    );
}

/// The Server's controller lease mirrors the Worker's grant. A refusal meaning the Worker released
/// the grant (it met a contradictory Host answer, a demand its cleanup could not set, or a viewer it
/// closed) also ends the lease and frees its reservation: a stale effect is refused without
/// reaching the Worker, nothing is replayed, and the same viewer's next Acquire or Takeover reaches
/// the Worker for a fresh grant. A refusal under a grant the Worker kept leaves the lease, and the
/// next effect reaches the Worker under that same grant.
#[test]
fn a_controller_lease_ends_exactly_when_the_worker_releases_its_grant() {
    use orchbee_capability_node_protocol::{
        ControlRejection, TerminalControlAction as WAction, TerminalControlOutcome as WOutcome,
        TerminalControlResult,
    };
    use orchbee_client_server_protocol::{
        ControlInput, ControlRejectedReason, Geometry, TerminalControlAction as CAction,
        TerminalControlOutcome as COutcome, TerminalControlRequest,
    };
    /// What the viewer does after the refused effect.
    #[derive(Clone, Copy, PartialEq)]
    enum Then {
        /// The grant is gone; the viewer asks again by Takeover.
        Takeover,
        /// The grant is gone; the viewer asks again by Acquire.
        Acquire,
        /// The grant went with a viewer the Worker closed; nothing more is asked of the Worker.
        Nothing,
        /// The grant is kept; the viewer's next effect goes ahead under it.
        Kept,
    }
    fn run<'a>(
        service: &'a LocalTerminalService,
        viewer: &mut ViewerAttachment<'a>,
        action: CAction,
    ) -> COutcome {
        super::super::controller_connection::execute(
            service,
            Some(viewer),
            &TerminalControlRequest::new(
                RequestId::parse("99999999999999999999999999999999").unwrap(),
                action,
            ),
        )
    }
    // The effect, the Worker's refusal of it, and the reason the Client receives.
    let cases = [
        // A demand its cleanup could not set released the grant before this input.
        (
            "input",
            ControlRejection::NotController,
            ControlRejectedReason::NotController,
            Then::Takeover,
        ),
        // A contradictory resize acknowledgement released the grant.
        (
            "resize",
            ControlRejection::NotController,
            ControlRejectedReason::NotController,
            Then::Acquire,
        ),
        (
            "input",
            ControlRejection::ViewerUnavailable,
            ControlRejectedReason::ViewerUnavailable,
            Then::Nothing,
        ),
        // A typed Host refusal, or a resize with no room to start, keeps the grant.
        (
            "input",
            ControlRejection::HostRejected,
            ControlRejectedReason::HostRejected,
            Then::Kept,
        ),
        (
            "resize",
            ControlRejection::HostRejected,
            ControlRejectedReason::HostRejected,
            Then::Kept,
        ),
    ];
    let geometry = Geometry::new(80, 24, 8, 16).unwrap();
    for (effect_kind, refusal, reason, then) in cases {
        let service = service();
        let carrier = create_worker_carrier(WORKER_ID, NonZeroU64::MIN);
        let handle = carrier.request_handle();
        assert!(matches!(
            service.workers.lock().unwrap().admit(WORKER_ID, None),
            crate::worker_registry::WorkerAdmission::Accepted { .. }
        ));
        let owner =
            WorkerRegistry::register_carrier(&service.workers, NonZeroU64::MIN, carrier).unwrap();
        let (server, mut peer) = UnixStream::pair().unwrap();
        peer.set_read_timeout(Some(std::time::Duration::from_secs(2)))
            .unwrap();
        let (checks_done, checks_finished) = channel::<()>();
        thread::scope(|scope| {
            let server_thread = scope.spawn(move || owner.run(server));
            let worker = scope.spawn(move || {
                // The grant, the refused effect, then: that grant's release, a fresh grant and its
                // release at teardown; that grant's release alone; or the next effect and the
                // release at teardown.
                let requests = match then {
                    Then::Takeover | Then::Acquire => 5,
                    Then::Nothing => 3,
                    Then::Kept => 4,
                };
                let mut seen = Vec::new();
                let mut effects = 0;
                for _ in 0..requests {
                    let CapabilityNodeMessage::TerminalControlRequest(request) =
                        read_message(&mut peer).unwrap()
                    else {
                        panic!("expected control")
                    };
                    let (kind, outcome) = match request.action {
                        WAction::Acquire => ("acquire", WOutcome::Acquired),
                        WAction::Release => ("release", WOutcome::Released),
                        WAction::Input { .. } => {
                            effects += 1;
                            let outcome = if effects == 1 {
                                WOutcome::Rejected(refusal)
                            } else {
                                WOutcome::InputAccepted
                            };
                            ("input", outcome)
                        }
                        WAction::Resize { geometry, .. } => {
                            effects += 1;
                            let outcome = if effects == 1 {
                                WOutcome::Rejected(refusal)
                            } else {
                                WOutcome::Resized(geometry)
                            };
                            ("resize", outcome)
                        }
                        _ => panic!("unexpected control action"),
                    };
                    seen.push((kind, request.viewer_id, request.controller_id));
                    write_message(
                        &mut peer,
                        &CapabilityNodeMessage::TerminalControlResult(TerminalControlResult {
                            request_id: request.request_id,
                            viewer_id: request.viewer_id,
                            controller_id: request.controller_id,
                            outcome,
                        }),
                    )
                    .unwrap();
                }
                let _finished = checks_finished.recv();
                seen
            });
            let mut viewer = viewer(&service, handle.clone());
            let acquire = CAction::Acquire {
                attachment_id: viewer.attachment_id.clone(),
            };
            let COutcome::Acquired { controller_id } = run(&service, &mut viewer, acquire) else {
                panic!("first grant")
            };
            let effect = |sequence| {
                if effect_kind == "resize" {
                    CAction::Resize {
                        attachment_id: viewer.attachment_id.clone(),
                        controller_id: controller_id.clone(),
                        sequence,
                        geometry,
                    }
                } else {
                    CAction::Input {
                        attachment_id: viewer.attachment_id.clone(),
                        controller_id: controller_id.clone(),
                        sequence,
                        bytes: ControlInput::new(b"ls".to_vec()).unwrap(),
                    }
                }
            };
            let first = effect(NonZeroU64::MIN);
            let next = effect(NonZeroU64::new(2).unwrap());
            assert_eq!(
                run(&service, &mut viewer, first),
                COutcome::Rejected { reason }
            );
            if then == Then::Kept {
                assert!(viewer.controller.is_some());
                assert_eq!(service.controllers.lock().unwrap().len(), 1);
                let accepted = run(&service, &mut viewer, next);
                if effect_kind == "resize" {
                    assert_eq!(accepted, COutcome::Resized { geometry });
                } else {
                    assert_eq!(accepted, COutcome::InputAccepted {});
                }
            } else {
                assert!(viewer.controller.is_none());
                assert!(service.controllers.lock().unwrap().is_empty());
                assert_eq!(
                    run(&service, &mut viewer, next),
                    COutcome::Rejected {
                        reason: ControlRejectedReason::NotController
                    }
                );
                let again = match then {
                    Then::Takeover => Some(CAction::Takeover {
                        attachment_id: viewer.attachment_id.clone(),
                    }),
                    Then::Acquire => Some(CAction::Acquire {
                        attachment_id: viewer.attachment_id.clone(),
                    }),
                    Then::Nothing | Then::Kept => None,
                };
                if let Some(again) = again {
                    let COutcome::Acquired {
                        controller_id: fresh,
                    } = run(&service, &mut viewer, again)
                    else {
                        panic!("the same viewer acquires again")
                    };
                    assert_ne!(fresh, controller_id);
                }
            }
            // This manually seeded viewer has no Host viewing attachment; only controller cleanup
            // is exercised.
            viewer.cleanup = None;
            drop(viewer);
            assert!(service.controllers.lock().unwrap().is_empty());
            drop(checks_done);
            let seen = worker.join().unwrap();
            let kinds: Vec<_> = seen.iter().map(|(kind, ..)| *kind).collect();
            let first_grant = seen[0].2;
            match then {
                Then::Takeover | Then::Acquire => {
                    assert_eq!(
                        kinds,
                        ["acquire", effect_kind, "release", "acquire", "release"]
                    );
                    // The release ends the very grant the effect was refused under, and the
                    // fresh grant is a new one.
                    assert_eq!(seen[2].2, first_grant);
                    assert_ne!(seen[3].2, first_grant);
                    assert_eq!(seen[4].2, seen[3].2);
                }
                Then::Nothing => {
                    assert_eq!(kinds, ["acquire", effect_kind, "release"]);
                    assert_eq!(seen[2].2, first_grant);
                }
                Then::Kept => {
                    assert_eq!(kinds, ["acquire", effect_kind, effect_kind, "release"]);
                    assert!(seen.iter().all(|(.., grant)| *grant == first_grant));
                }
            }
            let viewer_id = OperationId::from_bytes([2; 16]).unwrap();
            assert!(seen.iter().all(|(_, viewer, _)| *viewer == viewer_id));
            let _exit = server_thread.join().unwrap();
        });
    }
}

/// A Takeover by the viewer whose lease still names the Active reservation asks the Worker about
/// that grant, which it may have released without telling the Server. Confirmed, the same grant
/// comes back and the next effect goes ahead under its consumed sequence. Refused, the lease and
/// its reservation go, the Client gets the Worker's answer, and the next Takeover reaches the
/// Worker for a fresh grant.
#[test]
fn a_same_viewer_takeover_follows_the_workers_answer_about_its_grant() {
    use orchbee_capability_node_protocol::{
        ControlRejection, TerminalControlAction as WAction, TerminalControlOutcome as WOutcome,
        TerminalControlResult,
    };
    use orchbee_client_server_protocol::{
        ControlInput, ControlRejectedReason, TerminalControlAction as CAction,
        TerminalControlOutcome as COutcome, TerminalControlRequest,
    };
    fn run<'a>(
        service: &'a LocalTerminalService,
        viewer: &mut ViewerAttachment<'a>,
        action: CAction,
    ) -> COutcome {
        super::super::controller_connection::execute(
            service,
            Some(viewer),
            &TerminalControlRequest::new(
                RequestId::parse("99999999999999999999999999999999").unwrap(),
                action,
            ),
        )
    }
    for kept in [true, false] {
        let service = service();
        let carrier = create_worker_carrier(WORKER_ID, NonZeroU64::MIN);
        let handle = carrier.request_handle();
        assert!(matches!(
            service.workers.lock().unwrap().admit(WORKER_ID, None),
            crate::worker_registry::WorkerAdmission::Accepted { .. }
        ));
        let owner =
            WorkerRegistry::register_carrier(&service.workers, NonZeroU64::MIN, carrier).unwrap();
        let (server, mut peer) = UnixStream::pair().unwrap();
        peer.set_read_timeout(Some(std::time::Duration::from_secs(2)))
            .unwrap();
        let (checks_done, checks_finished) = channel::<()>();
        thread::scope(|scope| {
            let server_thread = scope.spawn(move || owner.run(server));
            let worker = scope.spawn(move || {
                // The grant, an input and the Takeover; then the next input and the release at
                // teardown, or that grant's release, a fresh grant and its release at teardown.
                let requests = if kept { 5 } else { 6 };
                let mut seen = Vec::new();
                for _ in 0..requests {
                    let CapabilityNodeMessage::TerminalControlRequest(request) =
                        read_message(&mut peer).unwrap()
                    else {
                        panic!("expected control")
                    };
                    let (kind, previous, outcome) = match request.action {
                        WAction::Acquire => ("acquire", None, WOutcome::Acquired),
                        WAction::Input { .. } => ("input", None, WOutcome::InputAccepted),
                        WAction::Takeover {
                            previous_controller_id,
                        } => (
                            "takeover",
                            Some(previous_controller_id),
                            if kept {
                                WOutcome::Acquired
                            } else {
                                WOutcome::Rejected(ControlRejection::NotController)
                            },
                        ),
                        WAction::Release => ("release", None, WOutcome::Released),
                        _ => panic!("unexpected control action"),
                    };
                    seen.push((kind, previous, request.controller_id));
                    write_message(
                        &mut peer,
                        &CapabilityNodeMessage::TerminalControlResult(TerminalControlResult {
                            request_id: request.request_id,
                            viewer_id: request.viewer_id,
                            controller_id: request.controller_id,
                            outcome,
                        }),
                    )
                    .unwrap();
                }
                let _finished = checks_finished.recv();
                seen
            });
            let mut viewer = viewer(&service, handle.clone());
            let acquire = CAction::Acquire {
                attachment_id: viewer.attachment_id.clone(),
            };
            let COutcome::Acquired { controller_id } = run(&service, &mut viewer, acquire) else {
                panic!("first grant")
            };
            let input = |sequence| CAction::Input {
                attachment_id: viewer.attachment_id.clone(),
                controller_id: controller_id.clone(),
                sequence: NonZeroU64::new(sequence).unwrap(),
                bytes: ControlInput::new(b"ls".to_vec()).unwrap(),
            };
            let (first, replayed, next) = (input(1), input(1), input(2));
            let takeover = CAction::Takeover {
                attachment_id: viewer.attachment_id.clone(),
            };
            assert_eq!(
                run(&service, &mut viewer, first),
                COutcome::InputAccepted {}
            );
            if kept {
                assert_eq!(
                    run(&service, &mut viewer, takeover),
                    COutcome::Acquired {
                        controller_id: controller_id.clone()
                    }
                );
                assert_eq!(
                    run(&service, &mut viewer, replayed),
                    COutcome::Rejected {
                        reason: ControlRejectedReason::SequenceMismatch
                    }
                );
                assert_eq!(run(&service, &mut viewer, next), COutcome::InputAccepted {});
            } else {
                assert_eq!(
                    run(&service, &mut viewer, takeover.clone()),
                    COutcome::Rejected {
                        reason: ControlRejectedReason::NotController
                    }
                );
                assert!(viewer.controller.is_none());
                assert!(service.controllers.lock().unwrap().is_empty());
                let COutcome::Acquired {
                    controller_id: fresh,
                } = run(&service, &mut viewer, takeover)
                else {
                    panic!("the same viewer acquires again")
                };
                assert_ne!(fresh, controller_id);
            }
            // This manually seeded viewer has no Host viewing attachment; only controller cleanup
            // is exercised.
            viewer.cleanup = None;
            drop(viewer);
            assert!(service.controllers.lock().unwrap().is_empty());
            drop(checks_done);
            let seen = worker.join().unwrap();
            let grant = seen[0].2;
            // The Takeover names the held grant as both incumbent and replacement.
            assert_eq!(seen[2], ("takeover", Some(grant), grant));
            if kept {
                assert_eq!(
                    seen[3..],
                    [("input", None, grant), ("release", None, grant)]
                );
            } else {
                assert_eq!(seen[3], ("release", None, grant));
                let fresh = seen[4].2;
                assert_ne!(fresh, grant);
                assert_eq!(
                    seen[4..],
                    [("acquire", None, fresh), ("release", None, fresh)]
                );
            }
            let _exit = server_thread.join().unwrap();
        });
    }
}

#[cfg(windows)]
mod pane_graphics;
#[cfg(windows)]
mod plugin_overlays;
#[cfg(windows)]
mod process_sampling;

#[cfg(windows)]
mod plugin_popup;
