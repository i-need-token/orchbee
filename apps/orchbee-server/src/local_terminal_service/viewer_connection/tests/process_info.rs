use super::*;
use orchbee_terminal_protocol::{
    ConnectionControl, ProcessInfoControl, TerminalId, TerminalLaunchKind, TerminalProcessInfo,
    TerminalResumeReport, TypedFailure, decode_connection_control, decode_process_info_control,
    encode_connection_control, encode_process_info_control,
};

#[derive(Clone, Copy, Debug)]
enum Reply {
    Observed,
    ManagedFish,
    Unavailable,
    WrongEpoch,
    WrongCorrelation,
    WrongAttachment,
    WrongTerminal,
    Malformed,
    Empty,
}

fn answer(request: WorkerRequest, reply: Reply) -> WorkerOutcome {
    if matches!(reply, Reply::Empty) {
        return WorkerOutcome::Empty;
    }
    let mut epoch = HostEpoch::from_bytes([3; 16]).unwrap();
    let mut correlation = CorrelationId::from_bytes(request.request_id.as_bytes()).unwrap();
    let mut info = TerminalProcessInfo {
        attachment_id: AttachmentId::from_bytes(request.attachment_id.as_bytes()).unwrap(),
        terminal_id: TerminalId::from_bytes([4; 16]).unwrap(),
        root_pid: 41,
        processes: vec![],
        launch_kind: None,
        resume_evidence: Default::default(),
    };
    match reply {
        Reply::WrongEpoch => epoch = HostEpoch::from_bytes([90; 16]).unwrap(),
        Reply::WrongCorrelation => correlation = CorrelationId::from_bytes([90; 16]).unwrap(),
        Reply::WrongAttachment => info.attachment_id = AttachmentId::from_bytes([90; 16]).unwrap(),
        Reply::WrongTerminal => info.terminal_id = TerminalId::from_bytes([90; 16]).unwrap(),
        Reply::ManagedFish => {
            info.launch_kind = Some(TerminalLaunchKind::ManagedFish);
            info.resume_evidence.reports = vec![TerminalResumeReport {
                pid: info.root_pid,
                command: None,
            }];
            info.resume_evidence.enter_times = vec![1_900_000_000_000];
        }
        _ => {}
    }
    let (kind, payload) = if matches!(reply, Reply::Unavailable) {
        let value = encode_connection_control(&ConnectionControl::TypedFailure(TypedFailure {
            code: "process-sample-unavailable".into(),
            message: "OS observation failed".into(),
            retryable: false,
            reason: None,
        }))
        .unwrap();
        (value.kind, value.payload)
    } else {
        let value = encode_process_info_control(&ProcessInfoControl::ProcessInfo(info)).unwrap();
        (
            value.kind,
            if matches!(reply, Reply::Malformed) {
                b"{}".to_vec()
            } else {
                value.payload
            },
        )
    };
    WorkerOutcome::Record(
        encode_transport_envelope(&Envelope {
            correlation_id: Some(correlation),
            host_epoch: Some(epoch),
            kind,
            optional_message: false,
            payload: &payload,
            payload_encoding: PayloadEncoding::ControlJson,
            protocol: CURRENT_PROTOCOL_VERSION,
            role: MessageRole::Response,
        })
        .unwrap(),
    )
}

fn process_connection(reply: Reply) -> ScriptedConnection {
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
    let peer = thread::spawn(move || {
        while let Ok(CapabilityNodeMessage::TerminalViewerRequest(request)) =
            read_message(&mut peer)
        {
            let outcome = match request.action {
                WorkerAction::ReadProcessInfo => answer(request, reply),
                WorkerAction::Detach => WorkerOutcome::Detached,
                _ => panic!("process query must not send projection feedback or another action"),
            };
            if write_message(
                &mut peer,
                &CapabilityNodeMessage::TerminalViewerResult(WorkerResult {
                    request_id: request.request_id,
                    attachment_id: request.attachment_id,
                    outcome,
                }),
            )
            .is_err()
            {
                break;
            }
        }
    });
    (service, handle, owner, peer, stop)
}

#[test]
fn process_reads_keep_typed_failures_and_reject_wrong_routes_without_projection_feedback() {
    for reply in [
        Reply::Observed,
        Reply::Unavailable,
        Reply::WrongEpoch,
        Reply::WrongCorrelation,
        Reply::WrongAttachment,
        Reply::WrongTerminal,
        Reply::Malformed,
        Reply::Empty,
    ] {
        let (service, handle, owner, peer, stop) = process_connection(reply);
        let mut connection = service.client_connection();
        assert!(matches!(
            connection.publish_attach(viewer(&service, handle), attached_result()),
            Outcome::Attached { .. }
        ));
        let result = execute_viewer(
            &mut connection,
            "88888888888888888888888888888884",
            Action::ReadProcessInfo {
                attachment_id: poll().attachment_id().unwrap().clone(),
            },
        );
        let accepted = matches!(reply, Reply::Observed | Reply::Unavailable);
        assert_eq!(
            matches!(result.outcome(), Outcome::Record(_)),
            accepted,
            "{reply:?}"
        );
        assert_eq!(
            connection.viewers.iter().any(Option::is_some),
            accepted,
            "{reply:?}"
        );
        if matches!(reply, Reply::Unavailable) {
            let Outcome::Record(record) = result.outcome() else {
                panic!("typed failure lost")
            };
            let envelope = orchbee_terminal_protocol::decode_transport_envelope(record).unwrap();
            assert!(
                matches!(decode_connection_control(envelope.kind, envelope.role, envelope.payload),
                Ok(ConnectionControl::TypedFailure(failure)) if failure.code == "process-sample-unavailable")
            );
        }
        drop(connection);
        let _ = stop.shutdown(std::net::Shutdown::Both);
        let _ = owner.join();
        peer.join().unwrap();
    }
}

/// A Client from before the launch kind refuses a sample that names it, so it reads another
/// program's terminal, in which it starts no Agent. None reads what the processes told their
/// terminal about coming back, which one of an earlier release refuses as well.
#[test]
fn a_client_reads_only_what_its_release_knows_of_a_sample() {
    for (negotiated, kind) in [
        (true, TerminalLaunchKind::ManagedFish),
        (false, TerminalLaunchKind::Other),
    ] {
        let (service, handle, owner, peer, stop) = process_connection(Reply::ManagedFish);
        let mut connection = service.client_connection().naming_managed_fish(negotiated);
        assert!(matches!(
            connection.publish_attach(viewer(&service, handle), attached_result()),
            Outcome::Attached { .. }
        ));
        let result = execute_viewer(
            &mut connection,
            "88888888888888888888888888888884",
            Action::ReadProcessInfo {
                attachment_id: poll().attachment_id().unwrap().clone(),
            },
        );
        let Outcome::Record(record) = result.outcome() else {
            panic!("process sample lost")
        };
        let envelope = orchbee_terminal_protocol::decode_transport_envelope(record).unwrap();
        assert!(matches!(
            decode_process_info_control(envelope.kind, envelope.role, envelope.payload),
            Ok(ProcessInfoControl::ProcessInfo(info))
                if info.launch_kind == Some(kind) && info.resume_evidence == Default::default()
        ));
        drop(connection);
        let _ = stop.shutdown(std::net::Shutdown::Both);
        let _ = owner.join();
        peer.join().unwrap();
    }
}
