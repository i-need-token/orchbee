//! Exact source-context reads through actual Windows CLI processes.
use super::*;

fn member(snapshot: &Snapshot, presentation: u64) -> (WorkbenchPanelId, Presentation) {
    fn find(node: &PanelNode, id: &str) -> Option<(WorkbenchPanelId, Presentation)> {
        match node {
            PanelNode::Panel(panel) => panel
                .presentations()
                .find(|p| p.presentation_id.as_str() == id)
                .map(|p| (panel.panel_id.clone(), p.clone())),
            PanelNode::Split { children, .. } => children.iter().find_map(|s| find(&s.node, id)),
        }
    }
    snapshot
        .terminal_contexts
        .iter()
        .flat_map(|c| &c.tabs)
        .find_map(|t| find(&t.root, &id(presentation)))
        .unwrap()
}

fn passive_member(
    stream: &mut LocalStream,
    source: &Value,
    snapshot: &Snapshot,
    presentation: u64,
) {
    let request = view_request(stream);
    let ClientViewAction::Submit { command } = &request.action else {
        panic!("passive source member")
    };
    assert_eq!(
        json!(command.intent),
        json!({"kind":"presentation","panelId":member(snapshot, presentation).0})
    );
    assert_eq!(
        json!(command.expected_view_revision),
        source["viewRevision"]
    );
    let (panel, selected) = member(snapshot, presentation);
    let physical = selected.binding.map(|binding| json!({"presentationId":id(presentation),"binding":binding,"attachmentGeneration":"7","incarnation":0,"viewport":{"state":"unavailable","reason":"frame-unavailable"}}));
    let selected = physical
        .unwrap_or_else(|| json!({"presentationId":id(presentation),"selectionGeneration":"1"}));
    view_reply(
        stream,
        &request,
        json!({"kind":"operation","operation":{"command":command,"status":{"kind":"presentation-read","view":source["view"],"presentation":{"workbenchRevision":"12", "panelId":panel,"presentation":selected}}}}),
    );
}

fn source_reports(
    stream: &mut LocalStream,
    panel: &WorkbenchPanelId,
    presentation: u64,
    binding: Option<PresentationBinding>,
    fence: bool,
) {
    let WorkbenchRequest::PanelMetadata(request) = read_workbench_request(stream).unwrap() else {
        panic!("read metadata")
    };
    assert_eq!(
        json!(request.action),
        if fence {
            json!({"kind":"read","panelIds":[]})
        } else {
            json!({"kind":"read-presentations","presentationIds":[id(presentation)]})
        }
    );
    let outcome = if fence {
        json!({"kind":"read","workbenchRevision":"12","metadataRevision":"5","panels":[]})
    } else {
        json!({"kind":"presentations-read","workbenchRevision":"12","metadataRevision":"5","presentations":[{"presentationId":id(presentation),"panel":{"panelId":panel,"binding":binding,"tokens":{},"presentations":[]}}]})
    };
    write_workbench_response(
        stream,
        &WorkbenchResponse::PanelMetadata(PanelMetadataResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome: serde_json::from_value(outcome).unwrap(),
        }),
    )
    .unwrap();
    let WorkbenchRequest::PanelAgent(request) = read_workbench_request(stream).unwrap() else {
        panic!("read Agent report")
    };
    assert_eq!(
        json!(request.action),
        if fence {
            json!({"kind":"read","panelIds":[]})
        } else {
            json!({"kind":"read-presentations","presentationIds":[id(presentation)]})
        }
    );
    let report=binding.as_ref().map(|_|json!({"agent":"codex","state":"blocked","authoritySource":"selected-hook","message":"waiting"}));
    let outcome = if fence {
        json!({"kind":"read","workbenchRevision":"12","reportRevision":"5","panels":[]})
    } else {
        json!({"kind":"presentations-read","workbenchRevision":"12","reportRevision":"5","presentations":[{"presentationId":id(presentation),"panel":{"panelId":panel,"binding":binding,"report":report}}]})
    };
    write_workbench_response(
        stream,
        &WorkbenchResponse::PanelAgent(PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome: serde_json::from_value(outcome).unwrap(),
        }),
    )
    .unwrap();
}

pub(super) fn read(
    stream: &mut LocalStream,
    snapshot: &Snapshot,
    source: Option<&Value>,
    presentation: u64,
    original_client: bool,
    changed: bool,
) {
    observe(stream, snapshot, source, presentation);
    if let Some(source) = source {
        // The final member re-read addresses the Client's current view.
        found(stream, source);
        passive_member(stream, source, snapshot, presentation);
        if original_client {
            let request = view_request(stream);
            assert!(matches!(request.action, ClientViewAction::Get { .. }));
            let mut fresh = source.clone();
            if changed {
                // Only a selection change moves the source; a bare revision step re-addresses it.
                fresh["viewRevision"] = json!("3");
                fresh["view"]["selection"]["panelId"] = json!(id(20));
            }
            view_reply(stream, &request, json!({"kind":"found","client":fresh}));
        }
    }
}

/// Replays a real Session in which the Client's view moves under the source reads. The source's
/// own terminal-metadata read commits a read-only viewer on the Server; every TUI refreshes, and
/// that refresh's ready-busy-ready step advances the view revision by two while the selection
/// stays put. Output in another Workspace (`ping -t`) keeps stepping it, so the Server refuses the
/// final member re-read as stale even at the revision the CLI just read. The CLI re-reads the
/// Client and repeats the read at the Client's current revision; it returns that last record.
pub(super) fn read_stepped(
    stream: &mut LocalStream,
    snapshot: &Snapshot,
    source: &Value,
    presentation: u64,
) -> Value {
    observe(stream, snapshot, Some(source), presentation);
    let moved = stepped(source);
    found(stream, &moved);
    refuse_stale(stream, &moved);
    let current = stepped(&moved);
    found(stream, &current);
    passive_member(stream, &current, snapshot, presentation);
    current
}

/// Answers one Client re-read with `record`.
pub(super) fn found(stream: &mut LocalStream, record: &Value) {
    let request = view_request(stream);
    assert_eq!(
        json!(request.action),
        json!({"kind":"get","clientId":record["clientId"]}),
        "a step re-reads the Client before it addresses the Client's current view"
    );
    view_reply(stream, &request, json!({"kind":"found","client":record}));
}

/// Refuses one control step addressed at `record`'s view revision as stale, as the Server does
/// once the Client's view moved again.
pub(super) fn refuse_stale(stream: &mut LocalStream, record: &Value) {
    let request = view_request(stream);
    let ClientViewAction::Submit { command } = &request.action else {
        panic!("one control step")
    };
    assert_eq!(
        json!(command.expected_view_revision),
        record["viewRevision"]
    );
    view_reply(
        stream,
        &request,
        json!({"kind":"operation","operation":{"command":command,"status":{"kind":"rejected","reason":"stale-view"}}}),
    );
}

/// The same Client two view revisions later, with an unchanged selection.
pub(super) fn stepped(source: &Value) -> Value {
    let revision: u64 = source["viewRevision"].as_str().unwrap().parse().unwrap();
    let mut stepped = source.clone();
    stepped["viewRevision"] = json!((revision + 2).to_string());
    stepped
}

/// Every source read before the final member re-read.
fn observe(
    stream: &mut LocalStream,
    snapshot: &Snapshot,
    source: Option<&Value>,
    presentation: u64,
) {
    use orchbee_agent_observation_protocol::{
        AgentRequest, AgentResult, read_agent_request, write_agent_result,
    };
    if let Some(source) = source {
        let request = view_request(stream);
        assert!(matches!(request.action, ClientViewAction::List {}));
        view_reply(
            stream,
            &request,
            json!({"kind":"listed","clients":[source]}),
        );
        passive_member(stream, source, snapshot, presentation);
    }
    let AgentRequest::Read(request) = read_agent_request(stream).unwrap() else {
        panic!("read-only Agent list")
    };
    assert_eq!(json!(request)["kind"], "agent.session.list.request");
    write_agent_result(stream,&AgentResult::Read(serde_json::from_value(json!({"kind":"agent.session.list.result","requestId":request.request_id(),"result":{"outcome":{"kind":"listed","revision":3,"items":[],"nextCursor":null}}})).unwrap())).unwrap();
    // The Agents in every terminal, read as `agent list` reads them: none.
    crate::peer_support::AgentProjectionFixture::summaries(snapshot.clone(), 3, Vec::new())
        .read(stream, false);
    let (panel, selected) = member(snapshot, presentation);
    let binding = selected.binding;
    if let Some(binding) = &binding {
        terminal_metadata_peer::sample_for(
            stream,
            "stable",
            "C:\\cmd.exe",
            Some(binding.terminal_id.as_str()),
        );
    }
    source_reports(stream, &panel, presentation, binding, false);
    source_reports(stream, &panel, presentation, None, true);
    snapshot_reply(stream, snapshot.clone());
}

#[test]
fn plugin_pane_source_context_tracks_child_observations_and_fails_before_creation_on_source_change()
{
    for case in [
        "caller-child",
        "client-child",
        "changed",
        "overlay-member-changed",
    ] {
        let fixture = Fixture::new();
        let manifest = fixture.0.join("orchbee-plugin.toml");
        std::fs::write(&manifest,"id='tools'\nname='Tools'\nversion='1'\n[[panels]]\nid='dashboard'\ntitle='Dashboard'\nplacement='tab'\ncommand=['cmd.exe']\n").unwrap();
        assert!(
            fixture
                .run(&[
                    "plugin",
                    "link",
                    manifest.to_str().unwrap(),
                    "--format=json"
                ])
                .status
                .success()
        );
        let listener = LocalListener::bind(fixture.rendezvous().client_socket_path()).unwrap();
        let handler = peer(&fixture, listener, move |mut stream| {
            let mut before = snapshot(false, false);
            let PanelNode::Split { children, .. } = &mut before.terminal_contexts[0].tabs[0].root
            else {
                panic!()
            };
            let PanelNode::Panel(found_panel) = &mut children[0].node else {
                panic!()
            };
            let Some(found_terminal) = found_panel
                .contents
                .iter_mut()
                .find_map(orchbee_workbench_protocol::PanelContent::terminal_mut)
            else {
                panic!()
            };
            let primary_presentation = &mut found_terminal.primary_presentation;
            let child_presentations = &mut found_terminal.child_presentations;
            primary_presentation.binding = Some(PresentationBinding {
                worker_id: WorkerId::parse("6f7263686265652d6c6f63616c2d7631").unwrap(),
                terminal_id: TerminalId::parse(&id(206)).unwrap(),
            });
            child_presentations.push(Presentation {
                machine: None,
                presentation_id: TerminalPresentationId::parse(&id(306)).unwrap(),
                label: "child".into(),
                custom_label: None,
                binding: Some(PresentationBinding {
                    worker_id: WorkerId::parse("6f7263686265652d6c6f63616c2d7631").unwrap(),
                    terminal_id: TerminalId::parse(&id(406)).unwrap(),
                }),
                launch_failure: None,
                agent_not_resumed: None,
                agent_start_failure: None,
                launch_program: None,
            });
            snapshot_reply(&mut stream, before.clone());
            let selected = record(false, false, false);
            if case != "caller-child" {
                let request = view_request(&mut stream);
                assert!(matches!(request.action, ClientViewAction::List {}));
                view_reply(
                    &mut stream,
                    &request,
                    json!({"kind":"listed","clients":[selected]}),
                );
            }
            if case == "overlay-member-changed" {
                passive_member(&mut stream, &selected, &before, 106);
            }
            read(
                &mut stream,
                &before,
                (case != "caller-child").then_some(&selected),
                306,
                !matches!(case, "caller-child" | "overlay-member-changed"),
                case == "changed",
            );
            if matches!(case, "changed" | "overlay-member-changed") {
                assert_closed(&mut stream);
                return;
            }
            let WorkbenchRequest::Command(command) = read_workbench_request(&mut stream).unwrap()
            else {
                panic!("one creation")
            };
            let WorkbenchAction::TabCreate { options, .. } = &command.action else {
                panic!()
            };
            let context = options.plugin_context.as_ref().unwrap();
            assert_eq!(context.focused_panel_id.as_deref(), Some(id(6).as_str()));
            assert_eq!(context.focused_panel_cwd.as_deref(), Some(r"C:\frame 项目"));
            assert_eq!(context.focused_panel_agent.as_deref(), Some("codex"));
            assert_eq!(context.focused_panel_status.as_deref(), Some("blocked"));
            assert!(context.selected_text.is_none());
            assert!(options.cwd.is_none());
            write_workbench_response(&mut stream,&WorkbenchResponse::Command(WorkbenchCommandResult {protocol_version:ProtocolVersion,request_id:command.request_id,outcome:serde_json::from_value(json!({"kind":"tab-create-pending","revision":"13","terminalContextId":id(4),"tabId":id(19),"panelId":id(20),"presentationId":id(120)})).unwrap()})).unwrap();
            assert_closed(&mut stream);
        });
        let terminal = id(406);
        let mut args = vec![
            "plugin",
            "panel",
            "open",
            "--plugin",
            "tools",
            "--entrypoint",
            "dashboard",
            "--no-focus",
            "--format=json",
        ];
        if case == "overlay-member-changed" {
            args.extend(["--placement", "overlay"]);
        }
        let output = fixture.run_with_caller(
            &args,
            (case == "caller-child").then_some(terminal.as_str()),
            (case == "caller-child").then_some("6f7263686265652d6c6f63616c2d7631"),
        );
        handler.join().unwrap();
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        if matches!(case, "changed" | "overlay-member-changed") {
            assert!(!output.status.success(), "{document}");
            assert!(document.get("result").is_none());
            assert_eq!(document["failure"]["details"]["reason"], "client-changed");
        } else {
            assert!(output.status.success(), "{document}");
            validate(
                &document,
                include_str!("../../../src/cli/schemas/orchbee.creation.result.json"),
            );
            assert_eq!(document["version"], 1);
        }
    }
}

#[test]
fn plugin_pane_explicit_destination_preserves_headless_and_empty_workspace_source() {
    for headless in [true, false] {
        let fixture = Fixture::new();
        let manifest = fixture.0.join("orchbee-plugin.toml");
        std::fs::write(&manifest,"id='tools'\nname='Tools'\nversion='1'\n[[panels]]\nid='dashboard'\ntitle='Dashboard'\nplacement='tab'\ncommand=['cmd.exe']\n").unwrap();
        assert!(
            fixture
                .run(&[
                    "plugin",
                    "link",
                    manifest.to_str().unwrap(),
                    "--format=json"
                ])
                .status
                .success()
        );
        let listener = LocalListener::bind(fixture.rendezvous().client_socket_path()).unwrap();
        let handler = peer(&fixture, listener, move |mut stream| {
            let mut before = snapshot(false, false);
            before.navigation.projects.push(
                serde_json::from_value(json!({"projectId":id(13),"label":"project"})).unwrap(),
            );
            before.navigation.workspaces.push(serde_json::from_value(json!({"workspaceId":id(12),"projectId":id(13),"terminalContextId":id(11),"label":"empty source","primaryDirectoryId":null})).unwrap());
            before.terminal_contexts.push(
                serde_json::from_value(json!({"terminalContextId":id(11),"groups":[],"tabs":[]}))
                    .unwrap(),
            );
            snapshot_reply(&mut stream, before.clone());
            let mut source = record(false, false, false);
            source["view"]["selection"] = json!({"terminalContextId":id(11),"tabId":null,"panelId":null,"zoomed":false,"panelCount":0});
            let request = view_request(&mut stream);
            assert!(matches!(request.action, ClientViewAction::List {}));
            view_reply(
                &mut stream,
                &request,
                json!({"kind":"listed","clients":if headless {vec![]} else {vec![source.clone()]}}),
            );
            snapshot_reply(&mut stream, before);
            if !headless {
                let request = view_request(&mut stream);
                assert!(matches!(request.action, ClientViewAction::Get { .. }));
                view_reply(
                    &mut stream,
                    &request,
                    json!({"kind":"found","client":source}),
                );
            }
            let WorkbenchRequest::Command(command) = read_workbench_request(&mut stream).unwrap()
            else {
                panic!("one creation")
            };
            let WorkbenchAction::TabCreate {
                terminal_context_id,
                options,
                ..
            } = &command.action
            else {
                panic!()
            };
            assert_eq!(terminal_context_id.as_str(), id(11));
            let context = options.plugin_context.as_ref().unwrap();
            assert_eq!(context.workspace_id.as_deref(), Some(id(12)).as_deref());
            assert_eq!(context.workspace_label.as_deref(), Some("empty source"));
            assert!(
                context.tab_id.is_none()
                    && context.focused_panel_id.is_none()
                    && context.focused_panel_cwd.is_none()
                    && context.focused_panel_agent.is_none()
                    && context.focused_panel_status.is_none()
                    && context.selected_text.is_none()
            );
            write_workbench_response(&mut stream,&WorkbenchResponse::Command(WorkbenchCommandResult {protocol_version:ProtocolVersion,request_id:command.request_id,outcome:serde_json::from_value(json!({"kind":"tab-create-pending","revision":"13","terminalContextId":id(11),"tabId":id(19),"panelId":id(20),"presentationId":id(120)})).unwrap()})).unwrap();
            assert_closed(&mut stream);
        });
        let workspace = id(12);
        let output = fixture.run(&[
            "plugin",
            "panel",
            "open",
            "--plugin",
            "tools",
            "--entrypoint",
            "dashboard",
            "--workspace",
            &workspace,
            "--no-focus",
            "--format=json",
        ]);
        handler.join().unwrap();
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        assert!(output.status.success(), "{document}");
        validate(
            &document,
            include_str!("../../../src/cli/schemas/orchbee.creation.result.json"),
        );
        assert_eq!(document["version"], 1);
    }
}
