//! Actual native admission and candidate bootstrap through the machine UI owner.
use super::super::*;
use super::{dimensions, profile, setup};
use crate::workbench_client::{ClientContextLocation, ClientContextTarget};
use orchbee_local_client_protocol::{LocalClientMessage, read_message, write_message};
use orchbee_workbench_client::test_support::local_client::{
    multiplex_peer::Peer, server::FakeServer,
};
use orchbee_workbench_client::test_support::machine_picker::PickerTestAccess;
use orchbee_workbench_protocol::*;
use std::{io::Read, num::NonZeroU64, thread};

fn id(n: u8) -> String {
    format!("{n:032x}")
}
fn snapshot(empty: bool) -> Snapshot {
    let standalone = WorkbenchTerminalContextId::parse(&id(1)).unwrap();
    let workspace = WorkbenchTerminalContextId::parse(&id(2)).unwrap();
    let tab = Tab {
        machine: None,
        automatic_label: false,
        group_id: None,
        label: "destination".into(),
        pinned: false,
        tab_id: WorkbenchTabId::parse(&id(3)).unwrap(),
        root: PanelNode::Panel {
            child_presentations: Vec::new(),
            panel_id: WorkbenchPanelId::parse(&id(4)).unwrap(),
            primary_presentation: Presentation {
                machine: None,
                custom_label: None,
                label: "unbound".into(),
                presentation_id: TerminalPresentationId::parse(&id(5)).unwrap(),
                binding: None,
                launch_failure: None,
                agent_not_resumed: None,
                agent_start_failure: None,
                launch_program: None,
            },
        },
    };
    Snapshot {
        protocol_version: ProtocolVersion,
        session_id: SessionId::parse(&id(6)).unwrap(),
        revision: WorkbenchRevision::new(1),
        navigation: {
            let fixture_context_id = standalone.clone();
            let fixture_workspace_id = orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                fixture_context_id.as_str(),
            )
            .unwrap();
            Navigation {
                project_order: Vec::new(),
                directories: Vec::new(),
                workspace_order: std::iter::once(fixture_workspace_id.clone())
                    .chain(vec![WorkbenchWorkspaceId::parse(&id(8)).unwrap()])
                    .collect(),
                projects: vec![Project {
                    project_id: WorkbenchProjectId::parse(&id(7)).unwrap(),
                    label: "project".into(),
                }],
                workspaces: std::iter::once(orchbee_workbench_protocol::Workspace {
                    terminal_directory: None,
                    automatic_label: false,
                    workspace_id: fixture_workspace_id.clone(),
                    terminal_context_id: fixture_context_id.clone(),
                    project_id: None,
                    primary_directory_id: None,
                    label: "Workspace".into(),
                })
                .chain(vec![Workspace {
                    terminal_directory: None,
                    automatic_label: false,
                    project_id: Some(WorkbenchProjectId::parse(&id(7)).unwrap()),
                    workspace_id: WorkbenchWorkspaceId::parse(&id(8)).unwrap(),
                    label: "workspace".into(),
                    primary_directory_id: None,
                    terminal_context_id: workspace.clone(),
                }])
                .collect(),
            }
        },
        terminal_contexts: vec![
            TerminalContext {
                terminal_context_id: standalone,
                tabs: vec![tab.clone()],
                groups: Vec::new(),
            },
            TerminalContext {
                terminal_context_id: workspace,
                tabs: if empty {
                    Vec::new()
                } else {
                    let mut other = tab;
                    other.tab_id = WorkbenchTabId::parse(&id(9)).unwrap();
                    other.root = PanelNode::Panel {
                        child_presentations: Vec::new(),
                        panel_id: WorkbenchPanelId::parse(&id(10)).unwrap(),
                        primary_presentation: Presentation {
                            machine: None,
                            custom_label: None,
                            label: "workspace".into(),
                            presentation_id: TerminalPresentationId::parse(&id(11)).unwrap(),
                            binding: None,
                            launch_failure: None,
                            agent_not_resumed: None,
                            agent_start_failure: None,
                            launch_program: None,
                        },
                    };
                    vec![other]
                },
                groups: Vec::new(),
            },
        ],
    }
}
fn target(snapshot: &Snapshot) -> ClientContextTarget {
    let workspace = &snapshot.navigation.workspaces[1];
    ClientContextTarget {
        session_id: snapshot.session_id.clone(),
        location: ClientContextLocation::Workspace {
            workspace_id: workspace.workspace_id.clone(),
            terminal_context_id: workspace.terminal_context_id.clone(),
        },
    }
}
fn peer(snapshot: Snapshot) -> io::Result<FakeServer> {
    FakeServer::start(move |stream| {
        let mut stream = Peer::primary_lane(stream);
        stream.set_read_timeout(Some(Duration::from_secs(5)))?;
        orchbee_workbench_client::test_support::local_client::handshake::answer_offer(&mut stream)?;
        assert!(matches!(
            read_message(&mut stream).map_err(io::Error::other)?,
            LocalClientMessage::ClientHello
        ));
        write_message(
            &mut stream,
            &LocalClientMessage::ClientAccepted {
                generation: NonZeroU64::new(1).unwrap(),
            },
        )
        .map_err(io::Error::other)?;
        let WorkbenchRequest::SnapshotRead(read) =
            read_workbench_request(&mut stream).map_err(io::Error::other)?
        else {
            panic!("context startup must read before terminal effects");
        };
        write_workbench_response(
            &mut stream,
            &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                protocol_version: ProtocolVersion,
                request_id: read.request_id,
                outcome: WorkbenchSnapshotOutcome::Available { snapshot },
            }),
        )
        .map_err(io::Error::other)?;
        stream.answer_probes();
        // Linux resets a Unix socket that its Client closes with a probe answer still unread.
        let read = match stream.read(&mut [0]) {
            Err(error) if closed_by_client(&error) => 0,
            read => read?,
        };
        assert_eq!(
            read, 0,
            "empty/unbound or refused startup must not create/attach another terminal"
        );
        Ok(())
    })
}
/// Whether a fake peer's write failed only because the Client already closed the connection.
/// Teardown can close a carrier while the peer is answering a request it already read, such as a
/// periodic publication read, or is answering the offer of a lane the Client gave up on; that
/// answer has no reader, and the connection has ended as at end of file.
fn closed_by_client(error: &io::Error) -> bool {
    matches!(
        error.kind(),
        io::ErrorKind::BrokenPipe | io::ErrorKind::ConnectionReset
    )
}
/// Writes one reply on a fake carrier and reports whether the carrier is still open.
fn write_reply(stream: &mut impl io::Write, message: &MultiplexMessage) -> io::Result<bool> {
    match write_multiplex_message(stream, message) {
        Ok(()) => Ok(true),
        Err(error) if closed_by_client(&error) => Ok(false),
        Err(error) => Err(error),
    }
}
fn attempt(server: &FakeServer, context: Option<ClientContextTarget>) -> Attempt {
    let endpoint = server.endpoint().to_path_buf();
    let (task, result) = spawn_attempt(crate::workbench_client::UiWakeup::current(), move || {
        LocalClient::connect_before(
            &endpoint,
            &orchbee_workbench_client::test_support::local_client::handshake::offer(),
            Instant::now() + Duration::from_secs(3),
        )
        .map(PreparedSelection::Connection)
        .map_err(io::Error::other)
    })
    .unwrap();
    Attempt {
        profile: Some(profile()),
        context: context.map(Into::into),
        cancel: Arc::new(OwnedCancellation::new().unwrap()),
        task,
        result,
    }
}
#[test]
fn machine_candidate_supplies_startup_deadline_and_commits_drawable_standalone() -> io::Result<()> {
    let server = peer(snapshot(false))?;
    let (mut manager, mut view, mut surface) = setup();
    view.machines.show();
    manager.selection_scope = view.machines.selection_scope();
    manager.attempt = Some(attempt(&server, None));
    let deadline = Instant::now() + Duration::from_secs(3);
    while view.machines.current == Choice::Local {
        manager.tick(
            &mut surface,
            &mut view,
            dimensions(),
            Instant::now(),
            &mut |_| {},
        );
        assert!(view.machines.error.is_none());
        assert!(Instant::now() < deadline);
        thread::sleep(Duration::from_millis(1));
    }
    assert!(matches!(
        active_context(surface.active()).unwrap().location,
        ClientContextLocation::Workspace { .. }
    ));
    drop(manager);
    drop(surface);
    server.finish()
}
#[test]
fn machine_workspace_candidate_starts_exact_context_including_empty_without_opening_standalone()
-> io::Result<()> {
    for (empty, direct) in [(true, false), (false, false), (true, true), (false, true)] {
        let snapshot = snapshot(empty);
        let target = target(&snapshot);
        let server = peer(snapshot)?;
        let (mut manager, mut view, mut surface) = setup();
        if direct {
            view.machines.observe_agent_sidebar(true);
            view.machines.observe(&[(
                profile().id,
                orchbee_workbench_client::test_support::machine_discovery::Observation::Online(
                    orchbee_workbench_client::test_support::machine_discovery::Overview::from(orchbee_workbench_client::test_support::machine_discovery::OverviewFixture {
                        session: target.session_id.clone(),
                        revision: WorkbenchRevision::new(1),
                        projects: 1,
                        workspaces: 1,
                        tabs: usize::from(!empty),
                        terminals: usize::from(!empty),
                        labels: Vec::new(),
                        contexts: vec![Context {
                            target: target.clone(),
                            project_id: None,
                            project: None,
                            workspace: Some("workspace".into()),
                        }]
                        .into(),
                    }),
                ),
            )]);
            assert!(view.machines.activate_sidebar_workspace(
                &orchbee_workbench_client::test_support::machine_picker::Selection {
                    machine: Choice::Remote(profile().id),
                    context: Some(target.clone().into()),
                }
            ));
            view.machines.request.take();
        } else {
            view.machines.show();
        }
        manager.selection_scope = view.machines.selection_scope();
        manager.attempt = Some(attempt(&server, Some(target.clone())));
        let deadline = Instant::now() + Duration::from_secs(3);
        while view.machines.current == Choice::Local {
            manager.tick(
                &mut surface,
                &mut view,
                dimensions(),
                Instant::now(),
                &mut |_| {},
            );
            assert!(view.machines.error.is_none());
            assert_eq!(
                view.machines.open,
                !direct && view.machines.current == Choice::Local
            );
            assert!(Instant::now() < deadline);
            thread::sleep(Duration::from_millis(1));
        }
        assert_eq!(active_context(surface.active()), Some(target.clone()));
        assert_eq!(manager.cached[0].choice(), Choice::Local);
        assert!(!view.machines.open);
        assert!(surface.active().reusable_machine());
        // The hub reads the remote online, as it does for the connection the attempt made.
        orchbee_workbench_client::test_support::machine_discovery::DiscoveryTestAccess::report(
            &mut manager.discovery,
            &profile().id,
            orchbee_machine_protocol::hub::MachineState::Online,
        );
        assert!(manager.restore(
            &Choice::Local,
            &mut surface,
            &mut view,
            dimensions(),
            true,
            &mut |_| {},
        ));
        assert!(manager.restore(
            &Choice::Remote(profile().id),
            &mut surface,
            &mut view,
            dimensions(),
            true,
            &mut |_| {},
        ));
        assert_eq!(active_context(surface.active()), Some(target));
        drop(manager);
        drop(surface);
        server.finish()?;
    }
    Ok(())
}
#[test]
fn machine_workspace_missing_session_or_membership_refuses_without_fallback() -> io::Result<()> {
    for changed_session in [true, false] {
        let snapshot = snapshot(false);
        let mut target = target(&snapshot);
        if changed_session {
            target.session_id = SessionId::parse(&id(99)).unwrap();
        } else if let ClientContextLocation::Workspace { workspace_id, .. } = &mut target.location {
            *workspace_id = WorkbenchWorkspaceId::parse(&id(99)).unwrap();
        }
        let server = peer(snapshot)?;
        let (mut manager, mut view, mut surface) = setup();
        view.machines.show();
        manager.selection_scope = view.machines.selection_scope();
        manager.attempt = Some(attempt(&server, Some(target)));
        let deadline = Instant::now() + Duration::from_secs(3);
        while view.machines.error.is_none() {
            assert!(
                !manager
                    .tick(
                        &mut surface,
                        &mut view,
                        dimensions(),
                        Instant::now(),
                        &mut |_| {},
                    )
                    .switched
            );
            assert!(Instant::now() < deadline);
            thread::sleep(Duration::from_millis(1));
        }
        assert_eq!(view.machines.current, Choice::Local);
        assert!(manager.cached.is_empty());
        drop(manager);
        drop(surface);
        server.finish()?;
    }
    Ok(())
}

#[test]
fn machine_local_workspace_selection_reuses_local_origin_and_replaces_only_after_drawable()
-> io::Result<()> {
    use orchbee_agent_observation_protocol::{
        AGENT_MAGIC, AgentChangesRequest, AgentRequest, read_agent_request,
    };

    #[derive(Debug, PartialEq, Eq)]
    enum DecodedAttention {
        Semantic,
        Physical,
    }

    let snapshot = snapshot(true);
    let destination = target(&snapshot);
    let retained = Arc::new(std::sync::Mutex::new(Vec::with_capacity(1)));
    let handler_retained = Arc::clone(&retained);
    let (decoded_attention, attention_receipts) = std::sync::mpsc::sync_channel(2);
    // Origin, destination, Agent snapshot, Agent watch, and both native attention lanes.
    let server = FakeServer::start_optional_connections(6, move |index, mut stream| {
        stream.set_read_timeout(Some(Duration::from_secs(5)))?;
        match orchbee_workbench_client::test_support::local_client::handshake::answer_offer(
            &mut stream,
        ) {
            Ok(()) => {}
            Err(error) if closed_by_client(&error) => return Ok(()),
            Err(error) => {
                eprintln!("machine-local-workspace lane={index} stage=offer-answer: {error:?}");
                return Err(error);
            }
        }
        assert!(matches!(
            read_message(&mut stream)
                .inspect_err(|error| {
                    eprintln!("machine-local-workspace lane={index} stage=hello-read: {error:?}");
                })
                .map_err(io::Error::other)?,
            LocalClientMessage::ClientHello
        ));
        write_message(
            &mut stream,
            &LocalClientMessage::ClientAccepted {
                generation: NonZeroU64::new(1).unwrap(),
            },
        )
        .inspect_err(|error| {
            eprintln!("machine-local-workspace lane={index} stage=accepted-write: {error:?}");
        })
        .map_err(io::Error::other)?;
        if index == 0 {
            handler_retained
                .lock()
                .map_err(|_| io::Error::other("retained origin lock poisoned"))?
                .push(stream);
            return Ok(());
        }
        // Every later connection is one multiplexed carrier. Its logical streams are dispatched
        // by request; observations stay pending until teardown closes the carrier.
        loop {
            let (stream_id, mode, request) = match read_multiplex_message(&mut stream) {
                Ok(MultiplexMessage::StreamOpen {
                    stream_id,
                    mode,
                    request,
                    ..
                }) => (stream_id, mode, request),
                Ok(
                    MultiplexMessage::LaneOpen { .. }
                    | MultiplexMessage::LaneClose { .. }
                    | MultiplexMessage::StreamClose { .. },
                ) => continue,
                Ok(MultiplexMessage::Disconnect { .. }) => return Ok(()),
                Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(()),
                other => {
                    eprintln!("machine-local-workspace lane={index} stage=carrier-read: {other:?}");
                    return Err(io::Error::other("unexpected carrier message"));
                }
            };
            if request.starts_with(&AGENT_MAGIC) {
                let request = read_agent_request(&mut io::Cursor::new(&request))
                    .inspect_err(|error| {
                        eprintln!(
                            "machine-local-workspace lane={index} stage=attention-read: {error:?}"
                        );
                    })
                    .map_err(io::Error::other)?;
                assert!(matches!(
                    request,
                    AgentRequest::Changes(AgentChangesRequest::Read { cursor: None, .. })
                ));
                decoded_attention
                    .send(DecodedAttention::Semantic)
                    .map_err(io::Error::other)?;
                continue;
            }
            let request = read_workbench_request(&mut io::Cursor::new(&request))
                .inspect_err(|error| {
                    eprintln!("machine-local-workspace lane={index} stage=request-read: {error:?}");
                })
                .map_err(io::Error::other)?;
            match request {
                WorkbenchRequest::SnapshotRead(read) => {
                    let mut record = Vec::new();
                    write_workbench_response(
                        &mut record,
                        &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                            protocol_version: ProtocolVersion,
                            request_id: read.request_id,
                            outcome: WorkbenchSnapshotOutcome::Available {
                                snapshot: snapshot.clone(),
                            },
                        }),
                    )
                    .map_err(io::Error::other)?;
                    let open = write_reply(
                        &mut stream,
                        &MultiplexMessage::StreamFrame {
                            stream_id,
                            sequence: NonZeroU64::MIN,
                            kind: if mode == StreamMode::Request {
                                StreamFrameKind::Result
                            } else {
                                StreamFrameKind::Snapshot
                            },
                            record,
                        },
                    )
                    .inspect_err(|error| {
                        eprintln!(
                            "machine-local-workspace lane={index} stage=snapshot-write: {error:?}"
                        );
                    })?;
                    if !open {
                        return Ok(());
                    }
                }
                // A periodic refresh finds the destination unchanged.
                WorkbenchRequest::PublicationRead(read) => {
                    let mut record = Vec::new();
                    write_workbench_response(
                        &mut record,
                        &WorkbenchResponse::Publication(WorkbenchPublicationResult {
                            protocol_version: ProtocolVersion,
                            request_id: read.request_id,
                            outcome: WorkbenchPublicationOutcome::Current {
                                revision: snapshot.revision,
                            },
                        }),
                    )
                    .map_err(io::Error::other)?;
                    let open = write_reply(
                        &mut stream,
                        &MultiplexMessage::StreamFrame {
                            stream_id,
                            sequence: NonZeroU64::MIN,
                            kind: StreamFrameKind::Result,
                            record,
                        },
                    )
                    .inspect_err(|error| {
                        eprintln!(
                            "machine-local-workspace lane={index} stage=publication-write: {error:?}"
                        );
                    })?;
                    if !open {
                        return Ok(());
                    }
                }
                // Native physical attention reads the same Session's presentation states.
                WorkbenchRequest::PanelAgent(PanelAgentRequest {
                    session_id,
                    action: PanelAgentAction::States { presentation_ids },
                    ..
                }) => {
                    assert_eq!(session_id, snapshot.session_id);
                    assert_eq!(
                        presentation_ids,
                        vec![TerminalPresentationId::parse(&id(5)).unwrap()]
                    );
                    decoded_attention
                        .send(DecodedAttention::Physical)
                        .map_err(io::Error::other)?;
                }
                // The Windows Tab strip observes the attached machine's Agents while the Sidebar
                // is hidden.
                WorkbenchRequest::AgentView(AgentViewRequest {
                    action: AgentViewAction::Read {},
                    ..
                }) => {}
                WorkbenchRequest::Events(SemanticEventsRequest {
                    session_id,
                    action: SemanticEventsAction::Subscribe { .. },
                    ..
                }) => assert_eq!(session_id, snapshot.session_id),
                WorkbenchRequest::WorkspaceMetadata(WorkspaceMetadataRequest {
                    action: WorkspaceMetadataAction::Read { workspace_ids },
                    ..
                }) => assert_eq!(
                    workspace_ids,
                    vec![snapshot.navigation.workspaces[1].workspace_id.clone()]
                ),
                // Settings and Panel metadata are read-only observations of the destination.
                WorkbenchRequest::Settings(SettingsRequest {
                    session_id,
                    operation: SettingsOperation::Read {},
                    ..
                }) => assert_eq!(session_id, snapshot.session_id),
                // The Start Agent picker follows the destination Session's Agent catalog.
                WorkbenchRequest::AgentCatalog(AgentCatalogRequest {
                    session_id,
                    action: AgentCatalogAction::Current {},
                    ..
                }) => assert_eq!(session_id, snapshot.session_id),
                // The terminal-runtime read observes the destination Session's Worker state.
                WorkbenchRequest::TerminalRuntime(TerminalRuntimeRequest {
                    session_id, ..
                }) => {
                    assert_eq!(session_id, snapshot.session_id)
                }
                WorkbenchRequest::PanelMetadata(PanelMetadataRequest {
                    action:
                        PanelMetadataAction::Read { .. } | PanelMetadataAction::ReadPresentations { .. },
                    ..
                }) => {}
                other => panic!("unexpected request on the destination carrier: {other:?}"),
            }
        }
    })?;
    let deadline = Instant::now() + Duration::from_secs(3);
    let client = LocalClient::connect_before(
        server.endpoint(),
        &orchbee_workbench_client::test_support::local_client::handshake::offer(),
        deadline,
    )
    .inspect_err(|error| {
        eprintln!("machine-local-workspace lane=0 stage=origin-connect: {error:?}");
    })
    .map_err(io::Error::other)?;
    // An admitted local origin is sufficient to reopen a native lane. Keep the
    // source inert; the replacement native UI owns both attention readers,
    // independently of sidebar visibility. Preserve the peer and original
    // connection until every consumer finishes.
    struct SourceSurface(
        crate::local_client::LocalClientOrigin,
        crate::local_client::LocalOperationClock,
    );
    impl crate::terminal_input::TerminalInputPort for SourceSurface {
        fn forward(
            &mut self,
            _bytes: &[u8],
        ) -> Result<
            (),
            orchbee_workbench_client::test_support::terminal_input::TerminalInputUnavailable,
        > {
            Ok(())
        }
    }
    impl TerminalSurface for SourceSurface {
        fn machine_source(
            &self,
        ) -> Option<(
            crate::local_client::LocalClientOrigin,
            crate::local_client::LocalOperationClock,
        )> {
            Some((self.0.clone(), self.1.clone()))
        }
    }
    let (mut manager, mut view, mut surface) = setup();
    drop(surface.replace(Box::new(SourceSurface(
        client.origin(),
        client.operation_clock(),
    ))));
    view.machines.show();
    assert!(!view.machines.wants_agents());
    assert!(!view.machines.wants_spaces());
    view.machines.request = Some(
        orchbee_workbench_client::test_support::machine_picker::Selection {
            machine: Choice::Local,
            context: Some(destination.clone().into()),
        },
    );
    assert!(
        !manager
            .tick(
                &mut surface,
                &mut view,
                dimensions(),
                Instant::now(),
                &mut |_| {},
            )
            .switched
    );
    assert_eq!(active_context(surface.active()), None);
    loop {
        let change = manager.tick(
            &mut surface,
            &mut view,
            dimensions(),
            Instant::now(),
            &mut |_| {},
        );
        if change.switched {
            break;
        }
        let now = Instant::now();
        let error = view.machines.error;
        let candidate = manager.candidate.as_ref().map(|candidate| {
            (
                candidate.session.status(),
                candidate.deadline.saturating_duration_since(now),
            )
        });
        assert!(
            error.is_none(),
            "machine error={error:?}; test budget={:?}; phase queued={} attempt={} candidate={candidate:?}; active={:?}; destination={destination:?}",
            deadline.saturating_duration_since(now),
            manager.queued.is_some(),
            manager.attempt.is_some(),
            active_context(surface.active()),
        );
        assert!(Instant::now() < deadline);
        thread::sleep(Duration::from_millis(1));
    }
    assert_eq!(active_context(surface.active()), Some(destination));
    assert_eq!(view.machines.current, Choice::Local);
    assert!(manager.cached.is_empty());
    eprintln!("machine-local-workspace stage=switched-before-teardown");
    // Each receipt proves a complete decoded request whose only remaining peer
    // operation is an EOF read. It does not assert that the kernel is blocking.
    let first_attention = attention_receipts
        .recv_timeout(deadline.saturating_duration_since(Instant::now()))
        .map_err(io::Error::other)?;
    let second_attention = attention_receipts
        .recv_timeout(deadline.saturating_duration_since(Instant::now()))
        .map_err(io::Error::other)?;
    assert_ne!(
        first_attention, second_attention,
        "each native attention request kind must be decoded exactly once"
    );
    drop(manager);
    drop(surface);
    drop(client);
    retained
        .lock()
        .map_err(|_| io::Error::other("retained origin lock poisoned"))?
        .clear();
    server.finish().inspect_err(|error| {
        eprintln!("machine-local-workspace stage=finish: {error:?}");
    })
}

/// Answers one admitted carrier the way a live Server does for a Workbench Client: snapshot and
/// publication reads complete, every other observation stays pending until the carrier closes.
/// The carrier end is reported so a test can tell a handoff close from teardown.
fn serve_reused_carrier(
    mut stream: orchbee_local_ipc::LocalStream,
    snapshot: &Snapshot,
    ended: &std::sync::mpsc::Sender<&'static str>,
) -> io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    orchbee_workbench_client::test_support::local_client::handshake::answer_offer(&mut stream)?;
    assert!(matches!(
        read_message(&mut stream).map_err(io::Error::other)?,
        LocalClientMessage::ClientHello
    ));
    write_message(
        &mut stream,
        &LocalClientMessage::ClientAccepted {
            generation: NonZeroU64::new(1).unwrap(),
        },
    )
    .map_err(io::Error::other)?;
    loop {
        let (stream_id, mode, request) = match read_multiplex_message(&mut stream) {
            Ok(MultiplexMessage::StreamOpen {
                stream_id,
                mode,
                request,
                ..
            }) => (stream_id, mode, request),
            Ok(MultiplexMessage::Disconnect { .. }) => {
                let _sent = ended.send("disconnect");
                return Ok(());
            }
            Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => {
                let _sent = ended.send("eof");
                return Ok(());
            }
            Ok(_) => continue,
            Err(error) => return Err(error),
        };
        let Ok(request) = read_workbench_request(&mut io::Cursor::new(&request)) else {
            // Agent observation reads stay pending like any other live observation.
            continue;
        };
        let (response, kind) = match request {
            WorkbenchRequest::SnapshotRead(read) => (
                WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                    protocol_version: ProtocolVersion,
                    request_id: read.request_id,
                    outcome: WorkbenchSnapshotOutcome::Available {
                        snapshot: snapshot.clone(),
                    },
                }),
                if mode == StreamMode::Request {
                    StreamFrameKind::Result
                } else {
                    StreamFrameKind::Snapshot
                },
            ),
            WorkbenchRequest::PublicationRead(read) => (
                WorkbenchResponse::Publication(WorkbenchPublicationResult {
                    protocol_version: ProtocolVersion,
                    request_id: read.request_id,
                    outcome: WorkbenchPublicationOutcome::Current {
                        revision: snapshot.revision,
                    },
                }),
                StreamFrameKind::Result,
            ),
            _ => continue,
        };
        let mut record = Vec::new();
        write_workbench_response(&mut record, &response).map_err(io::Error::other)?;
        let open = write_reply(
            &mut stream,
            &MultiplexMessage::StreamFrame {
                stream_id,
                sequence: NonZeroU64::MIN,
                kind,
                record,
            },
        )?;
        if !open {
            let _sent = ended.send("eof");
            return Ok(());
        }
    }
}

/// The real TUI source is a running Workbench Client on a multiplexed carrier, so a local
/// selection derives its candidate as one more lane on that same carrier. Replacing the source
/// must leave the reused carrier serving the installed surface.
#[test]
fn machine_local_workspace_selection_retains_the_reused_carrier_after_install() -> io::Result<()> {
    let snapshot = snapshot(true);
    let destination = target(&snapshot);
    let served = snapshot.clone();
    let (ended, carrier_ends) = std::sync::mpsc::channel();
    let ended = std::sync::Mutex::new(ended);
    let server = FakeServer::start_optional_connections(2, move |_index, stream| {
        let ended = ended
            .lock()
            .map_err(|_| io::Error::other("carrier end lock poisoned"))?
            .clone();
        serve_reused_carrier(stream, &served, &ended)
    })?;
    let deadline = Instant::now() + Duration::from_secs(5);
    let (mut manager, mut view, mut surface) = setup();
    let geometry = terminal_geometry(dimensions(), &view)?
        .ok_or_else(|| io::Error::other("test viewport presents no pane"))?;
    let mut client = LocalClient::connect_before(
        server.endpoint(),
        &orchbee_workbench_client::test_support::local_client::handshake::offer(),
        deadline,
    )
    .map_err(io::Error::other)?;
    // Start the source exactly as the TUI does: bounded startup, then a drawable source.
    client.set_submission_deadline(Some(deadline));
    let mut source = WorkbenchClient::start(client, geometry)?;
    while !source.startup_draw_ready() {
        assert!(
            Instant::now() < deadline,
            "the source never became drawable"
        );
        thread::sleep(Duration::from_millis(1));
    }
    drop(surface.replace(Box::new(source)));
    view.machines.show();
    view.machines.request = Some(
        orchbee_workbench_client::test_support::machine_picker::Selection {
            machine: Choice::Local,
            context: Some(destination.clone().into()),
        },
    );
    loop {
        surface.active().tick();
        let change = manager.tick(
            &mut surface,
            &mut view,
            dimensions(),
            Instant::now(),
            &mut |_| {},
        );
        if change.switched {
            break;
        }
        assert!(
            view.machines.error.is_none(),
            "machine error={:?}; queued={} attempt={} candidate={:?}",
            view.machines.error,
            manager.queued.is_some(),
            manager.attempt.is_some(),
            manager
                .candidate
                .as_ref()
                .map(|candidate| candidate.session.status()),
        );
        assert!(
            Instant::now() < deadline,
            "the candidate never became drawable"
        );
        thread::sleep(Duration::from_millis(1));
    }
    assert_eq!(active_context(surface.active()), Some(destination));
    assert!(
        manager.cached.is_empty(),
        "a local selection replaces its source"
    );
    let (origin, clock) = surface
        .active()
        .machine_source()
        .ok_or_else(|| io::Error::other("installed surface has no origin"))?;
    assert!(
        matches!(
            carrier_ends.try_recv(),
            Err(std::sync::mpsc::TryRecvError::Empty)
        ),
        "replacing the source closed the carrier the installed surface reuses"
    );
    assert!(
        origin.is_current(Instant::now()),
        "the installed surface's carrier stopped during the handoff"
    );
    let mut lane = origin
        .lane_before(deadline, clock)
        .map_err(io::Error::other)?;
    let cancel = OwnedCancellation::new()?;
    assert_eq!(
        crate::machine_observation::snapshot(&mut lane, deadline, cancel.borrow()),
        Ok(snapshot),
        "the reused carrier must keep serving the installed surface"
    );
    drop(lane);
    drop(manager);
    drop(surface);
    drop(origin);
    carrier_ends
        .recv_timeout(deadline.saturating_duration_since(Instant::now()))
        .map_err(io::Error::other)?;
    server.finish()
}

#[test]
fn machine_workspace_escape_cancels_pending_native_read_and_retains_current_surface()
-> io::Result<()> {
    let (sent, received) = std::sync::mpsc::sync_channel(1);
    let server = FakeServer::start(move |stream| {
        let mut stream = Peer::primary_lane(stream);
        orchbee_workbench_client::test_support::local_client::handshake::answer_offer(&mut stream)?;
        assert!(matches!(
            read_message(&mut stream).map_err(io::Error::other)?,
            LocalClientMessage::ClientHello
        ));
        write_message(
            &mut stream,
            &LocalClientMessage::ClientAccepted {
                generation: NonZeroU64::new(1).unwrap(),
            },
        )
        .map_err(io::Error::other)?;
        assert!(matches!(
            read_workbench_request(&mut stream).map_err(io::Error::other)?,
            WorkbenchRequest::SnapshotRead(_)
        ));
        sent.send(()).map_err(io::Error::other)?;
        assert_eq!(stream.read(&mut [0])?, 0);
        Ok(())
    })?;
    let (mut manager, mut view, mut surface) = setup();
    view.machines.show();
    manager.selection_scope = view.machines.selection_scope();
    manager.attempt = Some(attempt(&server, Some(target(&snapshot(true)))));
    let deadline = Instant::now() + Duration::from_secs(3);
    while received.try_recv().is_err() {
        assert!(
            !manager
                .tick(
                    &mut surface,
                    &mut view,
                    dimensions(),
                    Instant::now(),
                    &mut |_| {},
                )
                .switched
        );
        assert!(Instant::now() < deadline);
        thread::sleep(Duration::from_millis(1));
    }
    view.machines.open = false;
    assert!(
        !manager
            .tick(
                &mut surface,
                &mut view,
                dimensions(),
                Instant::now(),
                &mut |_| {},
            )
            .switched
    );
    assert!(manager.candidate.is_none());
    assert_eq!(view.machines.current, Choice::Local);
    drop(manager);
    drop(surface);
    server.finish()
}
