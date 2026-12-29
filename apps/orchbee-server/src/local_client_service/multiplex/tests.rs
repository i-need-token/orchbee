use super::*;
use orchbee_workbench_protocol::{
    MultiplexStreamId, ProtocolVersion, SnapshotReadIntent, WorkbenchRequest, WorkbenchRequestId,
    read_multiplex_message, write_workbench_request,
};
use std::sync::mpsc;

fn open(id: u64, lane: u64, mode: StreamMode) -> MultiplexMessage {
    let mut request = Vec::new();
    write_workbench_request(
        &mut request,
        &WorkbenchRequest::SnapshotRead(SnapshotReadIntent {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{id:032x}")).unwrap(),
        }),
    )
    .unwrap();
    MultiplexMessage::StreamOpen {
        stream_id: MultiplexStreamId::new(id).unwrap(),
        lane_id: MultiplexLaneId::new(lane).unwrap(),
        mode,
        request,
    }
}
fn no_job_read(_: &ApplicationRequest) -> Result<Vec<u8>, ApplicationConnectionError> {
    panic!("these requests stay on the dispatcher")
}
fn nothing_handed_on(_: MultiplexLaneId, _: ApplicationRequest, _: LateAnswer) {
    panic!("no request here is handed on")
}
fn bounded_pair() -> (LocalStream, LocalStream) {
    let (peer, server) = LocalStream::pair().unwrap();
    peer.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
    peer.set_write_timeout(Some(Duration::from_secs(2)))
        .unwrap();
    (peer, server)
}

#[test]
fn a_drain_refuses_one_intent_stream_while_the_connection_keeps_serving() {
    let (mut peer, server) = bounded_pair();
    let mut executions = 0;
    let task = thread::spawn(move || {
        run(
            &server,
            open(1, 1, StreamMode::Request),
            IntentUnknown::ClosesStream,
            Arc::default(),
            move |_, _| {
                executions += 1;
                if executions == 1 {
                    Err(ApplicationConnectionError::Draining)
                } else {
                    Ok(vec![2])
                }
            },
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            |_| {},
            || Ok(None),
            None,
        )
    });
    assert_eq!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamClose {
            stream_id: MultiplexStreamId::new(1).unwrap(),
            reason: StreamCloseReason::Stopping,
        }
    );
    write_multiplex_message(&mut peer, &open(2, 1, StreamMode::Request)).unwrap();
    let MultiplexMessage::StreamFrame {
        stream_id, record, ..
    } = read_multiplex_message(&mut peer).unwrap()
    else {
        panic!("result frame");
    };
    assert_eq!((stream_id.value(), record), (2, vec![2]));
    drop(peer);
    let _closed = task.join().unwrap();
}

/// One failed read, one undecodable request, one undeliverable record, and one failed subscription
/// update each close only their own stream; the connection keeps serving and the log keeps the
/// failure's class.
#[test]
fn a_failed_stream_closes_alone_while_the_connection_keeps_serving() {
    let (mut peer, server) = bounded_pair();
    let signal = Arc::new(SessionChangeSignal::default());
    let publisher = Arc::clone(&signal);
    let cancelled = Arc::new(AtomicUsize::new(0));
    let cancels = Arc::clone(&cancelled);
    let task = thread::spawn(move || {
        let mut executions = 0;
        crate::fault_records::capture::records(|| {
            run(
                &server,
                open(1, 1, StreamMode::State),
                IntentUnknown::ClosesStream,
                signal,
                move |_, _| {
                    executions += 1;
                    match executions {
                        2 | 4 => Err(ApplicationConnectionError::WorkbenchOutcomeUnknown),
                        3 => Ok(vec![0; MAXIMUM_STREAM_RECORD_BYTES + 1]),
                        value => Ok(vec![value]),
                    }
                },
                Vec::new,
                no_job_read,
                nothing_handed_on,
                |_| {},
                move |_| {
                    cancels.fetch_add(1, Ordering::AcqRel);
                },
                || Ok(None),
                None,
            )
        })
    });
    let closed = |peer: &mut LocalStream, id: u64, reason: StreamCloseReason| {
        assert_eq!(
            read_multiplex_message(peer).unwrap(),
            MultiplexMessage::StreamClose {
                stream_id: MultiplexStreamId::new(id).unwrap(),
                reason,
            }
        );
    };
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamFrame {
            kind: StreamFrameKind::Snapshot,
            ..
        }
    ));
    write_multiplex_message(&mut peer, &open(2, 1, StreamMode::Request)).unwrap();
    closed(&mut peer, 2, StreamCloseReason::Capacity);
    write_multiplex_message(
        &mut peer,
        &MultiplexMessage::StreamOpen {
            stream_id: MultiplexStreamId::new(3).unwrap(),
            lane_id: MultiplexLaneId::new(1).unwrap(),
            mode: StreamMode::Request,
            request: vec![0xff; 16],
        },
    )
    .unwrap();
    closed(&mut peer, 3, StreamCloseReason::InvalidRequest);
    write_multiplex_message(&mut peer, &open(4, 1, StreamMode::Request)).unwrap();
    closed(&mut peer, 4, StreamCloseReason::Capacity);
    publisher.notify();
    closed(&mut peer, 1, StreamCloseReason::Capacity);
    write_multiplex_message(&mut peer, &open(5, 1, StreamMode::Request)).unwrap();
    let MultiplexMessage::StreamFrame {
        stream_id, record, ..
    } = read_multiplex_message(&mut peer).unwrap()
    else {
        panic!("result frame");
    };
    assert_eq!((stream_id.value(), record), (5, vec![5]));
    assert_eq!(
        cancelled.load(Ordering::Acquire),
        1,
        "the failed subscription releases its listener"
    );
    drop(peer);
    let (_closed, records) = task.join().unwrap();
    assert!(records.iter().any(|record| {
        record.event == "client-stream-failed"
            && record
                .fields
                .contains(&("stage", orchbee_local_runtime::LogValue::Token("update")))
            && record.fields.contains(&(
                "failure",
                orchbee_local_runtime::LogValue::Token("workbench-outcome"),
            ))
    }));
}

/// A read record whose reservation exceeds the connection budget closes its stream alone, and the
/// log names the budget. The connection keeps serving the requests around it.
#[test]
fn a_record_whose_reservation_exceeds_the_budget_closes_alone() {
    // Three times this length exceeds the 32 MiB connection budget, so no budget state admits it.
    const NEVER_DELIVERABLE: usize = 11_184_811;
    let (mut peer, server) = bounded_pair();
    let task = thread::spawn(move || {
        let mut executions = 0;
        crate::fault_records::capture::records(|| {
            run(
                &server,
                open(1, 1, StreamMode::Request),
                IntentUnknown::ClosesStream,
                Arc::default(),
                move |_, _| {
                    executions += 1;
                    if executions == 1 {
                        Ok(vec![0; NEVER_DELIVERABLE])
                    } else {
                        Ok(vec![executions])
                    }
                },
                Vec::new,
                no_job_read,
                nothing_handed_on,
                |_| {},
                |_| {},
                || Ok(None),
                None,
            )
        })
    });
    assert_eq!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamClose {
            stream_id: MultiplexStreamId::new(1).unwrap(),
            reason: StreamCloseReason::Capacity,
        }
    );
    write_multiplex_message(&mut peer, &open(2, 1, StreamMode::Request)).unwrap();
    let MultiplexMessage::StreamFrame {
        stream_id, record, ..
    } = read_multiplex_message(&mut peer).unwrap()
    else {
        panic!("result frame");
    };
    assert_eq!((stream_id.value(), record), (2, vec![2]));
    drop(peer);
    let (_closed, records) = task.join().unwrap();
    assert!(records.iter().any(|record| {
        record.event == "client-stream-failed"
            && record
                .fields
                .contains(&("stage", orchbee_local_runtime::LogValue::Token("open")))
            && record
                .fields
                .contains(&("failure", orchbee_local_runtime::LogValue::Token("budget")))
    }));
}

/// While the dispatcher is busy, a stream open the budget can never take and every open past a
/// full backlog are each refused alone with `Capacity`. Every stream queued before them still
/// runs, and the connection keeps serving once the dispatcher drains.
#[test]
fn a_stream_the_input_cannot_take_is_refused_alone() {
    let (mut peer, server) = bounded_pair();
    let signal = Arc::new(SessionChangeSignal::default());
    let observed = Arc::clone(&signal);
    let (started, running) = mpsc::channel();
    let (release, released) = mpsc::channel::<()>();
    let task = thread::spawn(move || {
        let mut executions = 0u64;
        crate::fault_records::capture::records(|| {
            run(
                &server,
                open(1, 1, StreamMode::Request),
                IntentUnknown::ClosesStream,
                signal,
                move |_, _| {
                    executions += 1;
                    if executions == 1 {
                        started.send(()).unwrap();
                        released.recv().unwrap();
                    }
                    Ok(executions.to_be_bytes().to_vec())
                },
                Vec::new,
                no_job_read,
                nothing_handed_on,
                |_| {},
                |_| {},
                || Ok(None),
                None,
            )
        })
    });
    running.recv().unwrap();
    let base = observed.wake_revision();
    // Three times this request's length exceeds the connection budget even with nothing queued.
    write_multiplex_message(
        &mut peer,
        &MultiplexMessage::StreamOpen {
            stream_id: MultiplexStreamId::new(2).unwrap(),
            lane_id: MultiplexLaneId::ROOT,
            mode: StreamMode::Request,
            request: vec![0; MAXIMUM_MULTIPLEX_BYTES / 3],
        },
    )
    .unwrap();
    // The refused open holds one backlog entry, these fill the rest, and the last two find it full.
    let last = 2 + INPUT_RECORDS as u64 + 1;
    for id in 3..=last {
        write_multiplex_message(&mut peer, &open(id, 1, StreamMode::Request)).unwrap();
    }
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        let current = observed.wake_revision();
        if current.wrapping_sub(base) >= last - 1 {
            break;
        }
        assert!(Instant::now() < deadline, "the reader queues every open");
        observed.wait(current, Some(Duration::from_millis(100)));
    }
    release.send(()).unwrap();
    let mut refused = BTreeSet::new();
    let mut answered = BTreeSet::new();
    while refused.len() + answered.len() < last as usize {
        match read_multiplex_message(&mut peer).unwrap() {
            MultiplexMessage::StreamFrame { stream_id, .. } => answered.insert(stream_id.value()),
            MultiplexMessage::StreamClose {
                stream_id,
                reason: StreamCloseReason::Capacity,
            } => refused.insert(stream_id.value()),
            other => panic!("unexpected {other:?}"),
        };
    }
    assert_eq!(refused, BTreeSet::from([2, last - 1, last]));
    assert_eq!(
        answered,
        (1..=last)
            .filter(|id| !refused.contains(id))
            .collect::<BTreeSet<_>>()
    );
    write_multiplex_message(&mut peer, &open(last + 1, 1, StreamMode::Request)).unwrap();
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamFrame { stream_id, .. } if stream_id.value() == last + 1
    ));
    drop(peer);
    let (_closed, records) = task.join().unwrap();
    for failure in ["budget", "backlog"] {
        assert!(records.iter().any(|record| {
            record.event == "client-stream-failed"
                && record
                    .fields
                    .contains(&("stage", orchbee_local_runtime::LogValue::Token("admit")))
                && record
                    .fields
                    .contains(&("failure", orchbee_local_runtime::LogValue::Token(failure)))
        }));
    }
}

fn reload(id: u64) -> MultiplexMessage {
    use orchbee_workbench_protocol::{ConfigurationAction, ConfigurationRequest, SessionId};
    let mut request = Vec::new();
    write_workbench_request(
        &mut request,
        &WorkbenchRequest::Configuration(ConfigurationRequest {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{id:032x}")).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 9)).unwrap(),
            action: ConfigurationAction::Reload,
        }),
    )
    .unwrap();
    MultiplexMessage::StreamOpen {
        stream_id: MultiplexStreamId::new(id).unwrap(),
        lane_id: MultiplexLaneId::ROOT,
        mode: StreamMode::Request,
        request,
    }
}

/// Reads one message as a Client whose handshake answer listed `stream-outcome-unknown`.
fn read_admitted(peer: &mut LocalStream) -> MultiplexMessage {
    use orchbee_workbench_protocol::{MultiplexCapabilities, MultiplexDecoder};
    use std::io::Read;
    let mut header = [0; 12];
    peer.read_exact(&mut header).unwrap();
    let mut payload = vec![0; u32::from_be_bytes(header[8..].try_into().unwrap()) as usize];
    peer.read_exact(&mut payload).unwrap();
    let mut decoder = MultiplexDecoder::admitting(MultiplexCapabilities {
        stream_outcome_unknown: true,
        ..MultiplexCapabilities::default()
    });
    decoder.push(&header).unwrap();
    decoder.push(&payload).unwrap();
    decoder.next_message().unwrap().unwrap()
}

/// An intent that ran but whose outcome cannot be reported closes only its stream as unknown for a
/// Client whose answer admits that close, and ends the connection for one that would read any
/// other close as never submitted.
#[test]
fn an_intent_with_an_unknown_outcome_closes_alone_only_when_the_client_reads_that_close() {
    let serve = |unknown: IntentUnknown| {
        let (mut peer, server) = bounded_pair();
        let task = thread::spawn(move || {
            let mut executions = 0;
            crate::fault_records::capture::records(|| {
                run(
                    &server,
                    reload(1),
                    unknown,
                    Arc::default(),
                    move |_, _| {
                        executions += 1;
                        // Its own failure class: another test's record of the same site within the
                        // minute would hide this one.
                        match executions {
                            1 => Err(ApplicationConnectionError::Write(
                                orchbee_client_server_protocol::WriteMessageError::Io(
                                    io::ErrorKind::BrokenPipe.into(),
                                ),
                            )),
                            2 => Ok(vec![0; MAXIMUM_STREAM_RECORD_BYTES + 1]),
                            value => Ok(vec![value]),
                        }
                    },
                    Vec::new,
                    no_job_read,
                    nothing_handed_on,
                    |_| {},
                    |_| {},
                    || Ok(None),
                    None,
                )
            })
        });
        let first = read_admitted(&mut peer);
        (peer, first, task)
    };
    let unknown_close = |id: u64| MultiplexMessage::StreamClose {
        stream_id: MultiplexStreamId::new(id).unwrap(),
        reason: StreamCloseReason::OutcomeUnknown,
    };

    let (mut peer, first, task) = serve(IntentUnknown::ClosesStream);
    assert_eq!(first, unknown_close(1));
    write_multiplex_message(&mut peer, &reload(2)).unwrap();
    assert_eq!(read_admitted(&mut peer), unknown_close(2));
    write_multiplex_message(&mut peer, &reload(3)).unwrap();
    let MultiplexMessage::StreamFrame {
        stream_id, record, ..
    } = read_admitted(&mut peer)
    else {
        panic!("result frame");
    };
    assert_eq!((stream_id.value(), record), (3, vec![3]));
    drop(peer);
    let (_closed, records) = task.join().unwrap();
    assert!(records.iter().any(|record| {
        record.event == "client-stream-failed"
            && record.fields.contains(&(
                "failure",
                orchbee_local_runtime::LogValue::Token("terminal-write"),
            ))
            && record.fields.contains(&(
                "close",
                orchbee_local_runtime::LogValue::Token("outcome-unknown"),
            ))
    }));

    let (_peer, first, task) = serve(IntentUnknown::EndsConnection);
    assert_eq!(
        first,
        MultiplexMessage::Disconnect {
            reason: MultiplexDisconnectReason::Unavailable,
        }
    );
    let (closed, _) = task.join().unwrap();
    assert!(closed.is_err());
}

#[test]
fn a_waiting_job_read_never_delays_another_request_on_the_connection() {
    use orchbee_workbench_protocol::{SessionId, WorkbenchWorkspaceId, WorkspaceGitRequest};
    let (mut peer, server) = bounded_pair();
    let (release, released) = mpsc::channel::<()>();
    let released = Mutex::new(released);
    let mut git = Vec::new();
    write_workbench_request(
        &mut git,
        &WorkbenchRequest::WorkspaceGit(WorkspaceGitRequest {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 1)).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 2)).unwrap(),
            workspace_id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 3)).unwrap(),
        }),
    )
    .unwrap();
    let task = thread::spawn(move || {
        run(
            &server,
            MultiplexMessage::StreamOpen {
                stream_id: MultiplexStreamId::new(1).unwrap(),
                lane_id: MultiplexLaneId::ROOT,
                mode: StreamMode::Request,
                request: git,
            },
            IntentUnknown::ClosesStream,
            Arc::default(),
            |_, _| Ok(vec![2]),
            Vec::new,
            |_| {
                released.lock().unwrap().recv().unwrap();
                Ok(vec![1])
            },
            nothing_handed_on,
            |_| {},
            |_| {},
            || Ok(None),
            None,
        )
    });
    write_multiplex_message(&mut peer, &open(2, 1, StreamMode::Request)).unwrap();
    let MultiplexMessage::StreamFrame {
        stream_id, record, ..
    } = read_multiplex_message(&mut peer).unwrap()
    else {
        panic!("result frame");
    };
    assert_eq!((stream_id.value(), record), (2, vec![2]));
    release.send(()).unwrap();
    let MultiplexMessage::StreamFrame {
        stream_id,
        kind,
        record,
        ..
    } = read_multiplex_message(&mut peer).unwrap()
    else {
        panic!("job result frame");
    };
    assert_eq!(
        (stream_id.value(), kind, record),
        (1, StreamFrameKind::Result, vec![1])
    );
    drop(peer);
    let _closed = task.join().unwrap();
}

/// A Workspace's idle terminals that go along to its new machine start there a few at a time, while
/// the connection serves everything else.
#[test]
fn terminals_move_several_at_a_time_and_never_delay_another_request() {
    use orchbee_workbench_protocol::{
        SessionId, WorkbenchAction, WorkbenchCommand, WorkbenchPanelId, WorkbenchPlacement,
        WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchTerminalGeometry,
    };
    let identity = |id: u64| format!("{id:032x}");
    let set_machine = |id: u64| {
        let mut request = Vec::new();
        write_workbench_request(
            &mut request,
            &WorkbenchRequest::Command(WorkbenchCommand {
                protocol_version: ProtocolVersion,
                request_id: WorkbenchRequestId::parse(&identity(id)).unwrap(),
                session_id: SessionId::parse(&identity(90)).unwrap(),
                expected_revision: WorkbenchRevision::new(1),
                action: WorkbenchAction::PanelSetMachineIfIdle {
                    terminal_context_id: WorkbenchTerminalContextId::parse(&identity(91)).unwrap(),
                    tab_id: WorkbenchTabId::parse(&identity(92)).unwrap(),
                    panel_id: WorkbenchPanelId::parse(&identity(id)).unwrap(),
                    presentation_id: None,
                    machine: WorkbenchPlacement::Local,
                    geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
                },
            }),
        )
        .unwrap();
        MultiplexMessage::StreamOpen {
            stream_id: MultiplexStreamId::new(id).unwrap(),
            lane_id: MultiplexLaneId::ROOT,
            mode: StreamMode::Request,
            request,
        }
    };
    let (mut peer, server) = bounded_pair();
    let (began, begun) = mpsc::channel::<()>();
    let (release, released) = mpsc::channel::<()>();
    let released = Mutex::new(released);
    let first = set_machine(1);
    let task = thread::spawn(move || {
        run(
            &server,
            first,
            IntentUnknown::ClosesStream,
            Arc::default(),
            |_, _| Ok(vec![9]),
            Vec::new,
            |_| {
                began.send(()).unwrap();
                released.lock().unwrap().recv().unwrap();
                Ok(vec![1])
            },
            nothing_handed_on,
            |_| {},
            |_| {},
            || Ok(None),
            None,
        )
    });
    let moves = TERMINAL_MOVES as u64 + 1;
    for id in 2..=moves {
        write_multiplex_message(&mut peer, &set_machine(id)).unwrap();
    }
    let soon = Duration::from_secs(2);
    for _ in 0..TERMINAL_MOVES {
        begun.recv_timeout(soon).unwrap();
    }
    let read = moves + 1;
    write_multiplex_message(&mut peer, &open(read, 1, StreamMode::Request)).unwrap();
    let answer = |peer: &mut LocalStream| {
        let MultiplexMessage::StreamFrame {
            stream_id, record, ..
        } = read_multiplex_message(peer).unwrap()
        else {
            panic!("result frame");
        };
        (stream_id.value(), record)
    };
    assert_eq!(answer(&mut peer), (read, vec![9]));
    // One more waits until another is done.
    assert!(begun.try_recv().is_err());
    release.send(()).unwrap();
    begun.recv_timeout(soon).unwrap();
    for _ in 1..moves {
        release.send(()).unwrap();
    }
    let moved: BTreeSet<_> = (0..moves).map(|_| answer(&mut peer).0).collect();
    assert_eq!(moved, (1..=moves).collect());
    drop(peer);
    let _closed = task.join().unwrap();
}

#[test]
fn a_files_chunk_never_delays_another_request_on_the_connection() {
    use orchbee_client_server_protocol::{
        ClientMessage, FileTransferId, RequestId, TerminalFileRequest, ViewerId,
        write_client_message,
    };
    let (mut peer, server) = bounded_pair();
    let id = format!("{:032x}", 1);
    let mut chunk = Vec::new();
    write_client_message(
        &mut chunk,
        &ClientMessage::TerminalFile(
            TerminalFileRequest::new(
                RequestId::parse(&id).unwrap(),
                ViewerId::parse(&id).unwrap(),
                FileTransferId::parse(&id).unwrap(),
                0,
                1,
                String::new(),
                String::new(),
                vec![7],
            )
            .unwrap(),
        ),
    )
    .unwrap();
    let (hand_on, handed_on) = mpsc::channel();
    let task = thread::spawn(move || {
        run(
            &server,
            MultiplexMessage::StreamOpen {
                stream_id: MultiplexStreamId::new(1).unwrap(),
                lane_id: MultiplexLaneId::ROOT,
                mode: StreamMode::Request,
                request: chunk,
            },
            IntentUnknown::ClosesStream,
            Arc::default(),
            |_, _| Ok(vec![2]),
            Vec::new,
            no_job_read,
            |_, _, answer| hand_on.send(answer).unwrap(),
            |_| {},
            |_| {},
            || Ok(None),
            None,
        )
    });
    write_multiplex_message(&mut peer, &open(2, 1, StreamMode::Request)).unwrap();
    let MultiplexMessage::StreamFrame {
        stream_id, record, ..
    } = read_multiplex_message(&mut peer).unwrap()
    else {
        panic!("result frame");
    };
    assert_eq!((stream_id.value(), record), (2, vec![2]));
    handed_on.recv().unwrap().give(Ok(vec![1]));
    let MultiplexMessage::StreamFrame {
        stream_id,
        kind,
        record,
        ..
    } = read_multiplex_message(&mut peer).unwrap()
    else {
        panic!("chunk result frame");
    };
    assert_eq!(
        (stream_id.value(), kind, record),
        (1, StreamFrameKind::Result, vec![1])
    );
    drop(peer);
    let _closed = task.join().unwrap();
}

#[cfg(windows)]
#[test]
fn idle_metadata_expiry_rearms_after_a_same_value_report_without_client_polling() {
    use crate::{
        local_terminal_service::LocalTerminalService,
        workbench_service::{WorkbenchExecution, WorkbenchPolicy, WorkbenchService},
        worker_registry::WorkerRegistry,
    };
    use orchbee_workbench_protocol::{
        MetadataSource, MetadataTokenKey, MetadataTokenPatch, MetadataTokenValue,
        WorkbenchResponse, WorkbenchSnapshotOutcome, WorkspaceMetadataAction,
        WorkspaceMetadataOutcome, WorkspaceMetadataRequest, write_workbench_response,
    };
    let service = Arc::new(WorkbenchService::new(
        WorkbenchPolicy {
            read: true,
            manage_navigation: true,
            associate_directory: false,
            create_terminal: false,
            manage_terminal_lifecycle: false,
        },
        Arc::new(LocalTerminalService::workspace_fixture(Arc::new(
            Mutex::new(WorkerRegistry::new()),
        ))),
    ));
    let WorkbenchExecution::Response(WorkbenchResponse::Snapshot(snapshot)) =
        service.execute(WorkbenchRequest::SnapshotRead(SnapshotReadIntent {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 1)).unwrap(),
        }))
    else {
        panic!("snapshot");
    };
    let WorkbenchSnapshotOutcome::Available { snapshot } = snapshot.outcome else {
        panic!("available");
    };
    let workspace = snapshot.navigation.workspaces[0].workspace_id.clone();
    let report = |ttl| {
        WorkbenchRequest::WorkspaceMetadata(WorkspaceMetadataRequest {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 2)).unwrap(),
            session_id: snapshot.session_id.clone(),
            action: WorkspaceMetadataAction::Report {
                workspace_id: workspace.clone(),
                source: MetadataSource::parse("ttl-witness").unwrap(),
                tokens: MetadataTokenPatch::new(
                    [(
                        MetadataTokenKey::parse("summary").unwrap(),
                        Some(MetadataTokenValue::parse("same").unwrap()),
                    )]
                    .into(),
                )
                .unwrap(),
                sequence: None,
                ttl_milliseconds: Some(ttl),
            },
        })
    };
    let publisher = service.client_connection(NonZeroU64::new(2).unwrap());
    assert!(
        matches!(publisher.execute(report(10_000)), WorkbenchExecution::Response(WorkbenchResponse::WorkspaceMetadata(result)) if matches!(result.outcome, WorkspaceMetadataOutcome::Reported { .. }))
    );
    let (mut peer, server) = bounded_pair();
    peer.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
    let reader_service = Arc::clone(&service);
    let signal = Arc::new(SessionChangeSignal::default());
    let observer = Arc::clone(&signal);
    let task = thread::spawn(move || {
        let connection = reader_service.client_connection(NonZeroU64::MIN);
        connection.watch_changes(&observer);
        run(
            &server,
            open(1, 1, StreamMode::Invalidations),
            IntentUnknown::ClosesStream,
            observer,
            |_, request| {
                let WorkbenchExecution::Response(response) =
                    connection.execute(request.workbench().unwrap().clone())
                else {
                    panic!("read outcome");
                };
                let mut bytes = Vec::new();
                write_workbench_response(&mut bytes, &response)
                    .map_err(ApplicationConnectionError::Workbench)?;
                Ok(bytes)
            },
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            |_| {},
            || connection.maintain_subscription_deadline(),
            None,
        )
    });
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamFrame {
            kind: StreamFrameKind::Snapshot,
            ..
        }
    ));
    let before = signal.revision();
    // Values do not change, so the semantic journal intentionally does not publish a token
    // event. The service's generic report notification must still rearm the earlier expiry.
    assert!(
        matches!(publisher.execute(report(500)), WorkbenchExecution::Response(WorkbenchResponse::WorkspaceMetadata(result)) if matches!(result.outcome, WorkspaceMetadataOutcome::Reported { .. }))
    );
    assert!(signal.revision() > before);
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamFrame {
            kind: StreamFrameKind::Update,
            ..
        }
    ));
    // No more peer request, health probe, or metadata read occurs before this expiry update.
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamFrame {
            kind: StreamFrameKind::Update,
            ..
        }
    ));
    let WorkbenchExecution::Response(WorkbenchResponse::WorkspaceMetadata(result)) = publisher
        .execute(WorkbenchRequest::WorkspaceMetadata(
            WorkspaceMetadataRequest {
                protocol_version: ProtocolVersion,
                request_id: WorkbenchRequestId::parse(&format!("{:032x}", 3)).unwrap(),
                session_id: snapshot.session_id,
                action: WorkspaceMetadataAction::Read {
                    workspace_ids: vec![workspace],
                },
            },
        ))
    else {
        panic!("metadata");
    };
    assert!(
        matches!(result.outcome, WorkspaceMetadataOutcome::Read { workspaces, .. } if workspaces[0].tokens.as_map().is_empty())
    );
    assert_eq!(publisher.maintain_subscription_deadline().unwrap(), None);
    peer.shutdown(std::net::Shutdown::Both).unwrap();
    let _closed = task.join().unwrap();
}

#[test]
fn maintenance_failure_closes_instead_of_retrying_a_past_deadline() {
    let (mut peer, server) = bounded_pair();
    let calls = Arc::new(AtomicUsize::new(0));
    let count = Arc::clone(&calls);
    let task = thread::spawn(move || {
        run(
            &server,
            open(1, 1, StreamMode::State),
            IntentUnknown::ClosesStream,
            Arc::default(),
            |_, _| Ok(vec![1]),
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            |_| {},
            || {
                if count.fetch_add(1, Ordering::AcqRel) == 0 {
                    Ok(Some(Instant::now()))
                } else {
                    Err(io::ErrorKind::ConnectionAborted.into())
                }
            },
            None,
        )
    });
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamFrame {
            kind: StreamFrameKind::Snapshot,
            ..
        }
    ));
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::Disconnect {
            reason: MultiplexDisconnectReason::Unavailable
        }
    ));
    assert!(task.join().unwrap().is_err());
    assert_eq!(calls.load(Ordering::Acquire), 2);
}

#[test]
fn late_scope_completion_is_reclaimed_without_releasing_a_sibling_owner() {
    let (mut peer, server) = bounded_pair();
    let owners = Arc::new(Mutex::new(BTreeSet::new()));
    let capture = Arc::clone(&owners);
    let release = Arc::clone(&owners);
    let (started, executing) = mpsc::sync_channel(1);
    let (resume, completed) = mpsc::sync_channel(1);
    let (closed, cancelled) = mpsc::sync_channel(1);
    let task = thread::spawn(move || {
        run(
            &server,
            MultiplexMessage::LaneOpen {
                lane_id: MultiplexLaneId::new(2).unwrap(),
            },
            IntentUnknown::ClosesStream,
            Arc::default(),
            move |lane, _| {
                if lane.value() == 2 {
                    started.send(()).unwrap();
                    completed.recv_timeout(Duration::from_secs(2)).unwrap();
                }
                capture.lock().unwrap().insert(lane);
                Ok(vec![1])
            },
            Vec::new,
            no_job_read,
            nothing_handed_on,
            move |lane| {
                release.lock().unwrap().remove(&lane);
                closed.send(lane).unwrap();
            },
            |_| {},
            || Ok(None),
            None,
        )
    });
    write_multiplex_message(&mut peer, &open(1, 2, StreamMode::Request)).unwrap();
    executing.recv_timeout(Duration::from_secs(2)).unwrap();
    write_multiplex_message(
        &mut peer,
        &MultiplexMessage::LaneOpen {
            lane_id: MultiplexLaneId::new(3).unwrap(),
        },
    )
    .unwrap();
    write_multiplex_message(&mut peer, &open(2, 3, StreamMode::Request)).unwrap();
    write_multiplex_message(
        &mut peer,
        &MultiplexMessage::LaneClose {
            lane_id: MultiplexLaneId::new(2).unwrap(),
        },
    )
    .unwrap();
    resume.send(()).unwrap();
    assert!(
        matches!(read_multiplex_message(&mut peer).unwrap(), MultiplexMessage::StreamFrame { stream_id, .. } if stream_id.value() == 1)
    );
    assert!(
        matches!(read_multiplex_message(&mut peer).unwrap(), MultiplexMessage::StreamFrame { stream_id, .. } if stream_id.value() == 2)
    );
    assert_eq!(
        cancelled
            .recv_timeout(Duration::from_secs(2))
            .unwrap()
            .value(),
        2
    );
    assert_eq!(
        *owners.lock().unwrap(),
        BTreeSet::from([MultiplexLaneId::new(3).unwrap()])
    );
    write_multiplex_message(&mut peer, &open(3, 2, StreamMode::Request)).unwrap();
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::Disconnect {
            reason: MultiplexDisconnectReason::InvalidStream
        }
    ));
    assert_eq!(
        *owners.lock().unwrap(),
        BTreeSet::from([MultiplexLaneId::new(3).unwrap()]),
        "a late request cannot resurrect the closed lane"
    );
    // macOS reports NotConnected once the Server has already closed; Linux shuts down quietly.
    match peer.shutdown(std::net::Shutdown::Both) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotConnected => {}
        Err(error) => panic!("peer shutdown: {error}"),
    }
    let _closed = task.join().unwrap();
}

#[test]
fn a_slow_writer_cannot_hide_a_commit_during_another_clients_snapshot_capture() {
    let source = Arc::new(orchbee_server::SessionChangeSource::default());
    let slow_signal = Arc::new(SessionChangeSignal::default());
    let fast_signal = Arc::new(SessionChangeSignal::default());
    source.watch(&slow_signal);
    source.watch(&fast_signal);
    let (slow_peer, slow_server) = bounded_pair();
    let (mut fast_peer, fast_server) = bounded_pair();
    let (entered, captured) = mpsc::sync_channel(1);
    let slow = thread::spawn(move || {
        run(
            &slow_server,
            open(1, 1, StreamMode::State),
            IntentUnknown::ClosesStream,
            slow_signal,
            |_, _| {
                entered.send(()).unwrap();
                Ok(vec![0; 4 * 1024 * 1024])
            },
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            |_| {},
            || Ok(None),
            None,
        )
    });
    captured.recv_timeout(Duration::from_secs(2)).unwrap();
    let publisher = Arc::clone(&source);
    let fast = thread::spawn(move || {
        let mut revision = 0u8;
        run(
            &fast_server,
            open(1, 1, StreamMode::State),
            IntentUnknown::ClosesStream,
            fast_signal,
            |_, _| {
                let captured = revision;
                if revision == 0 {
                    revision = 1;
                    publisher.notify();
                }
                Ok(vec![captured])
            },
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            |_| {},
            || Ok(None),
            None,
        )
    });
    assert!(
        matches!(read_multiplex_message(&mut fast_peer).unwrap(), MultiplexMessage::StreamFrame { kind: StreamFrameKind::Snapshot, record, .. } if record == [0])
    );
    assert!(
        matches!(read_multiplex_message(&mut fast_peer).unwrap(), MultiplexMessage::StreamFrame { kind: StreamFrameKind::Update, record, .. } if record == [1])
    );
    // The slow carrier is still undrained. Both readers are stopped before their owners join.
    slow_peer.shutdown(std::net::Shutdown::Both).unwrap();
    fast_peer.shutdown(std::net::Shutdown::Both).unwrap();
    let _closed = slow.join().unwrap();
    let _closed = fast.join().unwrap();
}

#[test]
fn terminal_output_wakes_value_streams_without_an_invalidation_hint() {
    let (mut peer, server) = bounded_pair();
    let signal = Arc::new(SessionChangeSignal::default());
    let publisher = Arc::clone(&signal);
    let task = thread::spawn(move || {
        let mut value = 0u8;
        run(
            &server,
            open(1, 1, StreamMode::Invalidations),
            IntentUnknown::ClosesStream,
            signal,
            |_, _| {
                value += 1;
                Ok(vec![value])
            },
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            |_| {},
            || Ok(None),
            None,
        )
    });
    fn frame(peer: &mut LocalStream) -> (u64, StreamFrameKind, Vec<u8>) {
        let MultiplexMessage::StreamFrame {
            stream_id,
            kind,
            record,
            ..
        } = read_multiplex_message(peer).unwrap()
        else {
            panic!("stream frame");
        };
        (stream_id.value(), kind, record)
    }
    assert!(matches!(
        frame(&mut peer),
        (1, StreamFrameKind::Snapshot, _)
    ));
    write_multiplex_message(&mut peer, &open(2, 1, StreamMode::State)).unwrap();
    assert!(matches!(
        frame(&mut peer),
        (2, StreamFrameKind::Snapshot, _)
    ));
    // Streams evaluate in identity order: reaching the value stream first proves the invalidation
    // stream was evaluated and had nothing to say.
    publisher.notify_output();
    assert!(matches!(frame(&mut peer), (2, StreamFrameKind::Update, _)));
    // A pass already past the invalidation stream reports the commit on the value stream first.
    publisher.notify();
    let mut commit = [frame(&mut peer), frame(&mut peer)];
    commit.sort_by_key(|(stream, ..)| *stream);
    let [hint, value] = commit;
    assert_eq!(
        hint,
        (1, StreamFrameKind::Update, 1_u64.to_be_bytes().to_vec()),
        "the hint counts commits, not output frames"
    );
    assert!(matches!(value, (2, StreamFrameKind::Update, _)));
    peer.shutdown(std::net::Shutdown::Both).unwrap();
    let _closed = task.join().unwrap();
}

/// A published-title read follows title changes and commits; every other stream ignores title
/// changes, and output never reevaluates the title read.
#[test]
fn title_changes_wake_only_the_published_title_read() {
    use orchbee_workbench_protocol::{
        PanelAgentAction, PanelAgentRequest, SessionId, TerminalPresentationId,
    };
    let (mut peer, server) = bounded_pair();
    let signal = Arc::new(SessionChangeSignal::default());
    let waker = Arc::clone(&signal);
    let (changes, pending) = std::sync::mpsc::channel::<fn(&SessionChangeSignal)>();
    let task = thread::spawn(move || {
        let mut value = 0u8;
        let publisher = Arc::clone(&signal);
        run(
            &server,
            open(1, 1, StreamMode::State),
            IntentUnknown::ClosesStream,
            signal,
            |_, _| {
                value += 1;
                Ok(vec![value])
            },
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            |_| {},
            // A change is published as a pass begins, before any stream is evaluated, so one
            // pass sees it whole whenever the test asks for it.
            || {
                for publish in pending.try_iter() {
                    publish(&publisher);
                }
                Ok(None)
            },
            None,
        )
    });
    let publish = |change: fn(&SessionChangeSignal)| {
        changes.send(change).unwrap();
        waker.wake();
    };
    fn frame(peer: &mut LocalStream, expected: u64, kind: StreamFrameKind) {
        let MultiplexMessage::StreamFrame {
            stream_id,
            kind: found,
            ..
        } = read_multiplex_message(peer).unwrap()
        else {
            panic!("stream frame");
        };
        assert_eq!((stream_id.value(), found), (expected, kind));
    }
    frame(&mut peer, 1, StreamFrameKind::Snapshot);
    let mut request = Vec::new();
    write_workbench_request(
        &mut request,
        &WorkbenchRequest::PanelAgent(PanelAgentRequest {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 2)).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 3)).unwrap(),
            action: PanelAgentAction::PresentationTitles {
                presentation_ids: vec![
                    TerminalPresentationId::parse(&format!("{:032x}", 4)).unwrap(),
                ],
            },
        }),
    )
    .unwrap();
    write_multiplex_message(
        &mut peer,
        &MultiplexMessage::StreamOpen {
            stream_id: MultiplexStreamId::new(2).unwrap(),
            lane_id: MultiplexLaneId::new(1).unwrap(),
            mode: StreamMode::State,
            request,
        },
    )
    .unwrap();
    frame(&mut peer, 2, StreamFrameKind::Snapshot);
    // Streams evaluate in identity order and every evaluation yields a new value, so the first
    // frame after each change names the first stream that reevaluated. A change published while
    // a pass still evaluates later streams waits for the next pass instead of reaching only them.
    publish(SessionChangeSignal::notify_titles);
    frame(&mut peer, 2, StreamFrameKind::Update);
    publish(SessionChangeSignal::notify_output);
    frame(&mut peer, 1, StreamFrameKind::Update);
    publish(SessionChangeSignal::notify);
    frame(&mut peer, 1, StreamFrameKind::Update);
    frame(&mut peer, 2, StreamFrameKind::Update);
    peer.shutdown(std::net::Shutdown::Both).unwrap();
    let _closed = task.join().unwrap();
}

#[test]
fn sustained_event_overrun_disconnects_only_its_carrier_with_a_typed_reason() {
    let (mut peer, server) = bounded_pair();
    let task = thread::spawn(move || {
        run(
            &server,
            open(1, 1, StreamMode::Events),
            IntentUnknown::ClosesStream,
            Arc::default(),
            |_, _| Ok(vec![1]),
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            |_| {},
            || Ok(None),
            None,
        )
    });
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamFrame {
            kind: StreamFrameKind::Snapshot,
            ..
        }
    ));
    let stream_id = MultiplexStreamId::new(1).unwrap();
    for _ in 0..2 {
        write_multiplex_message(&mut peer, &MultiplexMessage::Resnapshot { stream_id }).unwrap();
        assert!(matches!(
            read_multiplex_message(&mut peer).unwrap(),
            MultiplexMessage::Gap { .. }
        ));
        assert!(matches!(
            read_multiplex_message(&mut peer).unwrap(),
            MultiplexMessage::StreamFrame {
                kind: StreamFrameKind::Snapshot,
                ..
            }
        ));
    }
    write_multiplex_message(&mut peer, &MultiplexMessage::Resnapshot { stream_id }).unwrap();
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::Disconnect {
            reason: MultiplexDisconnectReason::SlowConsumer
        }
    ));
    let _closed = task.join().unwrap();
}

#[test]
fn an_active_event_cursor_rejects_competing_streams_and_one_shot_reads() {
    use orchbee_workbench_protocol::{
        SemanticEventFilter, SemanticEventKind, SemanticEventMatch, SemanticEventScope,
        SemanticEventsAction, SemanticEventsRequest, SessionId,
    };
    let definition = WorkbenchRequestId::parse("00000000000000000000000000000007").unwrap();
    let encode = |id, mode, action| {
        let mut request = Vec::new();
        write_workbench_request(
            &mut request,
            &WorkbenchRequest::Events(SemanticEventsRequest {
                protocol_version: ProtocolVersion,
                request_id: WorkbenchRequestId::parse(&format!("{id:032x}")).unwrap(),
                session_id: SessionId::parse("00000000000000000000000000000001").unwrap(),
                action,
            }),
        )
        .unwrap();
        MultiplexMessage::StreamOpen {
            stream_id: MultiplexStreamId::new(id).unwrap(),
            lane_id: MultiplexLaneId::ROOT,
            mode,
            request,
        }
    };
    let subscribe = SemanticEventsAction::Subscribe {
        subscription_id: definition.clone(),
        filters: vec![SemanticEventFilter::Event {
            event: SemanticEventKind::WorkspaceCreated,
            scope: SemanticEventScope::All {},
            condition: SemanticEventMatch::Any {},
        }],
        after: None,
    };
    let first = encode(1, StreamMode::Events, subscribe.clone());
    let (mut peer, server) = bounded_pair();
    let executions = Arc::new(AtomicUsize::new(0));
    let executed = Arc::clone(&executions);
    let task = thread::spawn(move || {
        run(
            &server,
            first,
            IntentUnknown::ClosesStream,
            Arc::default(),
            |_, _| {
                executed.fetch_add(1, Ordering::AcqRel);
                Ok(vec![1])
            },
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            |_| {},
            || Ok(None),
            None,
        )
    });
    assert!(matches!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamFrame {
            kind: StreamFrameKind::Snapshot,
            ..
        }
    ));
    for (id, mode, action) in [
        (2, StreamMode::Events, subscribe),
        (
            3,
            StreamMode::Request,
            SemanticEventsAction::Read {
                subscription_id: definition,
                limit: 1,
            },
        ),
    ] {
        write_multiplex_message(&mut peer, &encode(id, mode, action)).unwrap();
        assert!(matches!(read_multiplex_message(&mut peer).unwrap(),
            MultiplexMessage::StreamClose { stream_id, reason: StreamCloseReason::InvalidRequest }
                if stream_id.value() == id));
    }
    assert_eq!(executions.load(Ordering::Acquire), 1);
    peer.shutdown(std::net::Shutdown::Both).unwrap();
    let _closed = task.join().unwrap();
}

/// A one-shot page read of request `id` on the stream `stream`.
fn page_read(stream: u64, id: u64) -> MultiplexMessage {
    use orchbee_workbench_protocol::{
        PageOperation, PageOperationRequest, PageReadSource, SessionId, WorkbenchContentId,
    };
    let mut request = Vec::new();
    write_workbench_request(
        &mut request,
        &WorkbenchRequest::PageOperation(PageOperationRequest {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{id:032x}")).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 9)).unwrap(),
            content_id: WorkbenchContentId::parse(&format!("{:032x}", 7)).unwrap(),
            caller: None,
            timeout_ms: 1_000,
            operation: PageOperation::Read {
                source: PageReadSource::Text,
            },
        }),
    )
    .unwrap();
    MultiplexMessage::StreamOpen {
        stream_id: MultiplexStreamId::new(stream).unwrap(),
        lane_id: MultiplexLaneId::ROOT,
        mode: StreamMode::Request,
        request,
    }
}

/// A page operation whose answer waits on the page host leaves the connection serving, answers
/// once the page registry changes, and a close withdraws it, so it never answers.
#[test]
fn an_awaited_page_operation_answers_after_the_pages_change_and_a_close_withdraws_it() {
    let (mut peer, server) = bounded_pair();
    let signal = Arc::new(SessionChangeSignal::default());
    let pages = Arc::clone(&signal);
    let (cancels, cancelled) = mpsc::channel();
    let task = thread::spawn(move || {
        let answered = Arc::clone(&signal);
        run(
            &server,
            page_read(1, 1),
            IntentUnknown::ClosesStream,
            signal,
            move |_, request| match request.workbench() {
                Some(WorkbenchRequest::PageOperation(_)) if answered.pages_revision() == 0 => {
                    Err(ApplicationConnectionError::Pending)
                }
                Some(WorkbenchRequest::PageOperation(operation)) => {
                    Ok(operation.request_id.as_str().as_bytes().to_vec())
                }
                _ => Ok(vec![2]),
            },
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            move |request: &ApplicationRequest| {
                if let Some(WorkbenchRequest::PageOperation(operation)) = request.workbench() {
                    cancels.send(operation.request_id.clone()).unwrap();
                }
            },
            || Ok(None),
            None,
        )
    });
    let result = |peer: &mut LocalStream| {
        let MultiplexMessage::StreamFrame {
            stream_id,
            kind: StreamFrameKind::Result,
            record,
            ..
        } = read_multiplex_message(peer).unwrap()
        else {
            panic!("result frame");
        };
        (stream_id.value(), record)
    };
    write_multiplex_message(&mut peer, &open(2, 1, StreamMode::Request)).unwrap();
    assert_eq!(result(&mut peer), (2, vec![2]));
    // The same operation is awaited on one stream at a time.
    write_multiplex_message(&mut peer, &page_read(3, 1)).unwrap();
    assert_eq!(
        read_multiplex_message(&mut peer).unwrap(),
        MultiplexMessage::StreamClose {
            stream_id: MultiplexStreamId::new(3).unwrap(),
            reason: StreamCloseReason::InvalidRequest,
        }
    );
    write_multiplex_message(&mut peer, &page_read(4, 4)).unwrap();
    write_multiplex_message(
        &mut peer,
        &MultiplexMessage::StreamClose {
            stream_id: MultiplexStreamId::new(4).unwrap(),
            reason: StreamCloseReason::Cancelled,
        },
    )
    .unwrap();
    assert_eq!(
        cancelled.recv_timeout(Duration::from_secs(2)).unwrap(),
        WorkbenchRequestId::parse(&format!("{:032x}", 4)).unwrap()
    );
    pages.notify_pages();
    assert_eq!(result(&mut peer), (1, format!("{:032x}", 1).into_bytes()));
    write_multiplex_message(&mut peer, &open(5, 1, StreamMode::Request)).unwrap();
    assert_eq!(result(&mut peer), (5, vec![2]));
    drop(peer);
    let _closed = task.join().unwrap();
}

/// A read of the icon choices follows the choices' own changes: a choice reevaluates it and no
/// other stream, and neither a commit nor output reevaluates it, so the Session never reads every
/// picture again for a change that holds none.
#[test]
fn icon_choices_wake_only_their_read() {
    use orchbee_workbench_protocol::{NavigationIconsAction, NavigationIconsRequest, SessionId};
    let (mut peer, server) = bounded_pair();
    let signal = Arc::new(SessionChangeSignal::default());
    let waker = Arc::clone(&signal);
    let (changes, pending) = std::sync::mpsc::channel::<fn(&SessionChangeSignal)>();
    let task = thread::spawn(move || {
        let mut value = 0u8;
        let publisher = Arc::clone(&signal);
        run(
            &server,
            open(1, 1, StreamMode::State),
            IntentUnknown::ClosesStream,
            signal,
            |_, _| {
                value += 1;
                Ok(vec![value])
            },
            Vec::new,
            no_job_read,
            nothing_handed_on,
            |_| {},
            |_| {},
            // A change is published as a pass begins, before any stream is evaluated, so one
            // pass sees it whole whenever the test asks for it.
            || {
                for publish in pending.try_iter() {
                    publish(&publisher);
                }
                Ok(None)
            },
            None,
        )
    });
    let publish = |change: fn(&SessionChangeSignal)| {
        changes.send(change).unwrap();
        waker.wake();
    };
    fn frame(peer: &mut LocalStream, expected: u64, kind: StreamFrameKind) {
        let MultiplexMessage::StreamFrame {
            stream_id,
            kind: found,
            ..
        } = read_multiplex_message(peer).unwrap()
        else {
            panic!("stream frame");
        };
        assert_eq!((stream_id.value(), found), (expected, kind));
    }
    frame(&mut peer, 1, StreamFrameKind::Snapshot);
    let mut request = Vec::new();
    write_workbench_request(
        &mut request,
        &WorkbenchRequest::NavigationIcons(NavigationIconsRequest {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 2)).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 3)).unwrap(),
            action: NavigationIconsAction::Current {},
        }),
    )
    .unwrap();
    write_multiplex_message(
        &mut peer,
        &MultiplexMessage::StreamOpen {
            stream_id: MultiplexStreamId::new(2).unwrap(),
            lane_id: MultiplexLaneId::new(1).unwrap(),
            mode: StreamMode::State,
            request,
        },
    )
    .unwrap();
    frame(&mut peer, 2, StreamFrameKind::Snapshot);
    // Streams evaluate in identity order and every evaluation yields a new value, so each frame
    // names a stream that reevaluated: one that reevaluated without cause would stand before the
    // frame the next change is awaited with.
    publish(SessionChangeSignal::notify_navigation_icons);
    frame(&mut peer, 2, StreamFrameKind::Update);
    publish(SessionChangeSignal::notify);
    frame(&mut peer, 1, StreamFrameKind::Update);
    publish(SessionChangeSignal::notify_output);
    frame(&mut peer, 1, StreamFrameKind::Update);
    publish(SessionChangeSignal::notify);
    frame(&mut peer, 1, StreamFrameKind::Update);
    peer.shutdown(std::net::Shutdown::Both).unwrap();
    let _closed = task.join().unwrap();
}
