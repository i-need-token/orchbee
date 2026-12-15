use super::*;
use crate::local_client::test_support::server::FakeServer;
use crate::workbench_client::agent_read_lane::Lane;
use crate::workbench_client::agent_read_port::{AgentReadLane, LaneCommand, LaneOutcome};
use orchbee_local_client_protocol::{LocalClientMessage, read_message, write_message};
use orchbee_workbench_protocol::*;
use std::{
    io::{self, Read},
    num::NonZeroU64,
    time::Duration,
};

fn fixture() -> (Snapshot, Source, PaneGraphicsLayer) {
    let context = WorkbenchTerminalContextId::parse(&format!("{:032x}", 2)).unwrap();
    let target = PaneGraphicsTarget {
        panel_id: WorkbenchPanelId::parse(&format!("{:032x}", 4)).unwrap(),
        presentation_id: Some(TerminalPresentationId::parse(&format!("{:032x}", 5)).unwrap()),
    };
    let snapshot = Snapshot {
        protocol_version: ProtocolVersion,
        session_id: SessionId::parse(&format!("{:032x}", 1)).unwrap(),
        revision: WorkbenchRevision::new(5),
        navigation: {
            let fixture_context_id = context.clone();
            let fixture_workspace_id = orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                fixture_context_id.as_str(),
            )
            .unwrap();
            Navigation {
                project_order: Vec::new(),
                directories: Vec::new(),
                workspaces: std::iter::once(orchbee_workbench_protocol::Workspace {
                    layout: None,
                    terminal_directory: None,
                    automatic_label: false,
                    workspace_id: fixture_workspace_id.clone(),
                    terminal_context_id: fixture_context_id.clone(),
                    project_id: None,
                    primary_directory_id: None,
                    label: "Workspace".into(),
                })
                .chain(Vec::new())
                .collect(),
                projects: vec![],
                workspace_order: Vec::new(),
            }
        },
        terminal_contexts: vec![TerminalContext {
            terminal_context_id: context,
            groups: vec![],
            tabs: vec![Tab {
                machine: None,
                automatic_label: false,
                group_id: None,
                label: "Tab".into(),
                pinned: false,
                tab_id: WorkbenchTabId::parse(&format!("{:032x}", 3)).unwrap(),
                root: PanelNode::terminal_panel(
                    target.panel_id.clone(),
                    Presentation {
                        machine: None,
                        presentation_id: target.presentation_id.clone().unwrap(),
                        binding: None,
                        custom_label: None,
                        label: "Panel".into(),
                        launch_failure: None,
                        agent_not_resumed: None,
                        agent_start_failure: None,
                        launch_program: None,
                    },
                    vec![],
                ),
            }],
        }],
    };
    let metadata = PaneGraphicsLayer {
        layer_id: "primary".into(),
        z_index: 0,
        width: 256,
        height: 257,
        placement: PaneGraphicsPlacement::default(),
        resource_revision: WorkbenchRevision::new(1),
        stream_id: None,
    };
    (snapshot, Source::fixture(target), metadata)
}

#[test]
fn actual_read_connection_stages_every_chunk_and_rejects_catalog_source_and_offset_changes() {
    // 0 full resource, 1 wrong offset, 2 changed catalog, 3 changed binding,
    // 4 wrong Session, 5 shared cached resource, 6 unrelated Session graphics revision advance.
    for fault in 0..=6 {
        let server = FakeServer::start_connections(2, move |index, mut stream| {
            crate::local_client::test_support::handshake::answer_offer(&mut stream)?;
            assert!(matches!(
                read_message(&mut stream).map_err(io::Error::other)?,
                LocalClientMessage::ClientHello
            ));
            write_message(
                &mut stream,
                &LocalClientMessage::ClientAccepted {
                    generation: NonZeroU64::MIN,
                },
            )
            .map_err(io::Error::other)?;
            if index == 0 {
                return Ok(());
            }
            let (snapshot, source, metadata) = fixture();
            let (mut snapshots, mut catalogs, mut chunks) = (0, 0, 0);
            loop {
                let request = read_workbench_request(&mut stream).map_err(io::Error::other)?;
                let mut last = false;
                let response = match request {
                    WorkbenchRequest::SnapshotRead(request) => {
                        snapshots += 1;
                        last = snapshots == 2 || fault == 4;
                        let mut snapshot = snapshot.clone();
                        if fault == 4 {
                            snapshot.session_id =
                                SessionId::parse(&format!("{:032x}", 99)).unwrap();
                        }
                        if fault == 3 && snapshots == 2 {
                            let PanelNode::Panel(found_panel) =
                                &mut snapshot.terminal_contexts[0].tabs[0].root
                            else {
                                unreachable!()
                            };
                            let Some(found_terminal) = found_panel
                                .contents
                                .iter_mut()
                                .find_map(orchbee_workbench_protocol::PanelContent::terminal_mut)
                            else {
                                unreachable!()
                            };
                            let primary_presentation = &mut found_terminal.primary_presentation;
                            primary_presentation.binding = Some(PresentationBinding {
                                worker_id: WorkerId::parse(&format!("{:032x}", 7)).unwrap(),
                                terminal_id: TerminalId::parse(&format!("{:032x}", 8)).unwrap(),
                            });
                        }
                        WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                            protocol_version: ProtocolVersion,
                            request_id: request.request_id,
                            outcome: WorkbenchSnapshotOutcome::Available { snapshot },
                        })
                    }
                    WorkbenchRequest::PaneGraphics(request) => {
                        let outcome = match request.action {
                            Action::Catalog { target } => {
                                assert_eq!(target, source.target);
                                catalogs += 1;
                                if fault == 2 && catalogs == 2 {
                                    last = true;
                                }
                                Outcome::Catalog {
                                    target,
                                    revision: WorkbenchRevision::new(
                                        if (fault == 2 || fault == 6) && catalogs == 2 {
                                            2
                                        } else {
                                            1
                                        },
                                    ),
                                    layers: vec![if fault == 2 && catalogs == 2 {
                                        PaneGraphicsLayer {
                                            resource_revision: WorkbenchRevision::new(2),
                                            ..metadata.clone()
                                        }
                                    } else {
                                        metadata.clone()
                                    }],
                                }
                            }
                            Action::Pixels {
                                target,
                                layer_id,
                                resource_revision,
                                offset,
                                maximum_bytes,
                            } => {
                                assert_eq!(target, source.target);
                                assert_eq!(resource_revision, metadata.resource_revision);
                                assert_eq!(maximum_bytes as usize, MAXIMUM_GRAPHICS_CHUNK_BYTES);
                                assert_eq!(offset as usize, chunks * MAXIMUM_GRAPHICS_CHUNK_BYTES);
                                chunks += 1;
                                let total =
                                    graphics_rgba_bytes(metadata.width, metadata.height).unwrap();
                                let count =
                                    MAXIMUM_GRAPHICS_CHUNK_BYTES.min(total - offset as usize);
                                if fault == 1 {
                                    last = true;
                                }
                                Outcome::Pixels {
                                    target,
                                    layer_id,
                                    resource_revision,
                                    width: metadata.width,
                                    height: metadata.height,
                                    offset: if fault == 1 { offset + 4 } else { offset },
                                    total_bytes: total as u32,
                                    data_base64: base64::engine::general_purpose::STANDARD
                                        .encode(vec![7; count]),
                                    complete: offset as usize + count == total,
                                }
                            }
                            _ => panic!(
                                "read lane cannot upload, observe or change terminal ownership"
                            ),
                        };
                        WorkbenchResponse::PaneGraphics(PaneGraphicsResult {
                            protocol_version: ProtocolVersion,
                            request_id: request.request_id,
                            session_id: request.session_id,
                            outcome,
                        })
                    }
                    _ => panic!("only canonical and graphics reads"),
                };
                write_workbench_response(&mut stream, &response).map_err(io::Error::other)?;
                if last {
                    break;
                }
            }
            if fault == 0 {
                assert_eq!(chunks, 2);
            }
            if fault == 5 {
                assert_eq!(chunks, 0);
            }
            assert_eq!(stream.read(&mut [0])?, 0);
            Ok(())
        })
        .unwrap();
        let client = LocalClient::connect(server.endpoint()).unwrap();
        let origin = client.origin();
        let clock = client.operation_clock();
        drop(client);
        let (snapshot, source, metadata) = fixture();
        let old = Layer::new(
            metadata.clone(),
            vec![7; graphics_rgba_bytes(metadata.width, metadata.height).unwrap()],
        )
        .unwrap();
        let mut previous = BTreeMap::new();
        if fault == 5 {
            previous.insert(
                source.target.panel_id.clone(),
                Canvas::new(source.clone(), WorkbenchRevision::new(1), vec![old.clone()]).unwrap(),
            );
        }
        let mut lane = Box::new(Lane::spawn(origin, clock.clone()).unwrap());
        assert!(lane.send(LaneCommand::Graphics {
            epoch: 7,
            deadline: clock.now() + Duration::from_secs(5),
            job: Job {
                scope: crate::workbench_client::agent_read_port::pane_graphics::Scope {
                    session: snapshot.session_id,
                    revision: snapshot.revision,
                    sources: vec![source.clone()]
                },
                previous
            }
        }));
        let LaneOutcome::Graphics { epoch, result } =
            lane.outcomes.recv_timeout(Duration::from_secs(4)).unwrap()
        else {
            panic!("graphics completion");
        };
        assert_eq!(epoch, 7);
        if fault == 0 || fault == 5 || fault == 6 {
            let round = result.unwrap();
            let layer = &round.rows[&source.target.panel_id].layers()[0];
            crate::pane_canvas::test_support::assert_same_pixels(layer, &old, fault == 5);
        } else {
            assert!(result.is_err());
        }
        lane.interrupt();
        lane.close();
        server.finish().unwrap();
    }
}
