use super::*;

fn leaf(n: u64, label: &str) -> Value {
    json!({"kind":"panel","panelId":id(n),
        "primaryPresentation":{"customLabel":null,"presentationId":id(n+100),"label":label,"binding":null},
        "childPresentations":[]})
}
fn split_root(first: u64, second: u64, ratio: f64) -> Value {
    json!({"kind":"split","splitId":id(50),"orientation":"horizontal","ratio":ratio,
        "children":[{"slotId":id(51),"node":leaf(first,"First")},
                    {"slotId":id(52),"node":leaf(second,"Second")}]})
}
fn split_snapshot() -> Snapshot {
    let mut snapshot = snapshot();
    snapshot.terminal_contexts[0].tabs[0].root =
        serde_json::from_value(split_root(6, 8, 0.3)).unwrap();
    snapshot
}
fn outcome(stream: &mut LocalStream, command: &WorkbenchCommand, outcome: WorkbenchCommandOutcome) {
    write_workbench_response(
        stream,
        &WorkbenchResponse::Command(WorkbenchCommandResult {
            protocol_version: ProtocolVersion,
            request_id: command.request_id.clone(),
            outcome,
        }),
    )
    .unwrap();
}

#[test]
fn headless_layout_and_export_only_read_canonical_snapshots() {
    for export in [false, true] {
        let fixture = Fixture::new();
        let listener = LocalListener::bind(fixture.rendezvous().client_socket_path()).unwrap();
        let handler = peer(&fixture, listener, move |mut stream| {
            snapshot_reply(&mut stream, split_snapshot());
            if export {
                snapshot_reply(&mut stream, split_snapshot());
            }
            assert_closed(&mut stream);
        });
        let args = if export {
            vec!["layout", "export", "--tab", "@tab:0x5", "--format=json"]
        } else {
            vec!["panel", "layout", "@panel:0x6", "--format=json"]
        };
        let output = fixture.run(&args);
        handler.join().unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stdout)
        );
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        if export {
            validate(
                &document,
                include_str!("../../src/cli/schemas/orchbee.layout.export.json"),
            );
            assert_eq!(document["version"], 2);
            assert_eq!(document["source"]["scope"], "shared");
            assert!(document["source"]["clientId"].is_null());
            assert!(document["result"]["layout"]["maximized"].is_null());
            assert_eq!(document["result"]["layout"]["root"]["ratio"], 0.3);
        } else {
            validate(
                &document,
                include_str!("../../src/cli/schemas/orchbee.panel.structure.json"),
            );
            assert_eq!(document["result"]["scope"], "shared");
            assert_eq!(document["result"]["root"]["ratio"], 0.3);
        }
    }
}

#[test]
fn headless_ratio_and_pair_swap_submit_once_without_client_discovery() {
    for swap in [false, true] {
        let fixture = Fixture::new();
        let listener = LocalListener::bind(fixture.rendezvous().client_socket_path()).unwrap();
        let handler = peer(&fixture, listener, move |mut stream| {
            snapshot_reply(&mut stream, split_snapshot());
            let WorkbenchRequest::Command(command) = read_workbench_request(&mut stream).unwrap()
            else {
                panic!("canonical command without a Client request")
            };
            assert_eq!(command.expected_revision.value(), 12);
            let revision = WorkbenchRevision::new(13);
            let result = if swap {
                let WorkbenchAction::PanelSwap {
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    target_panel_id,
                } = &command.action
                else {
                    panic!("swap")
                };
                WorkbenchCommandOutcome::PanelSwapped {
                    revision,
                    terminal_context_id: terminal_context_id.clone(),
                    tab_id: tab_id.clone(),
                    panel_id: panel_id.clone(),
                    target_panel_id: target_panel_id.clone(),
                }
            } else {
                let WorkbenchAction::SplitRatioSet {
                    split,
                    previous_ratio,
                    ratio,
                    ..
                } = &command.action
                else {
                    panic!("shared ratio")
                };
                assert_eq!(split.split_id.as_str(), id(50));
                assert_eq!(previous_ratio.value(), 0.3);
                assert_eq!(ratio.value(), 0.7);
                WorkbenchCommandOutcome::SplitRatioConfigured { revision }
            };
            outcome(&mut stream, &command, result);
            assert_closed(&mut stream);
        });
        let args = if swap {
            vec![
                "panel",
                "swap",
                "@panel:0x6",
                "--with",
                "@panel:0x8",
                "--format=json",
            ]
        } else {
            vec![
                "layout",
                "set-split-ratio",
                "--tab",
                "@tab:0x5",
                "--path",
                "root",
                "--ratio",
                "0.7",
                "--format=json",
            ]
        };
        let output = fixture.run(&args);
        handler.join().unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stdout)
        );
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        validate(
            &document,
            if swap {
                include_str!("../../src/cli/schemas/orchbee.panel.swap.json")
            } else {
                include_str!("../../src/cli/schemas/orchbee.layout.ratio.json")
            },
        );
        if swap {
            assert_eq!(document["result"]["outcome"], "swapped");
            assert!(document["result"]["focus"].is_null());
        } else {
            assert_eq!(document["result"]["effect"]["result"]["revision"], "13");
        }
    }
}

#[test]
fn same_tab_move_uses_one_placement_and_preserves_unchanged_receipts() {
    for unchanged in [false, true] {
        let fixture = Fixture::new();
        let listener = LocalListener::bind(fixture.rendezvous().client_socket_path()).unwrap();
        let handler = peer(&fixture, listener, move |mut stream| {
            let mut current = split_snapshot();
            snapshot_reply(&mut stream, current.clone());
            let WorkbenchRequest::ClientView(request) =
                read_workbench_request(&mut stream).unwrap()
            else {
                panic!("one Client selection read")
            };
            assert!(matches!(request.action, ClientViewAction::List {}));
            view_reply(&mut stream, &request, json!({"kind":"listed","clients":[]}));
            let WorkbenchRequest::Command(command) = read_workbench_request(&mut stream).unwrap()
            else {
                panic!("one same-Tab placement")
            };
            let WorkbenchAction::PanelMove {
                terminal_context_id,
                tab_id,
                panel_id,
                target_panel_id,
                direction,
            } = &command.action
            else {
                panic!("same-Tab placement retains the current action")
            };
            assert_eq!(command.expected_revision.value(), 12);
            assert_eq!(terminal_context_id.as_str(), id(4));
            assert_eq!(tab_id.as_str(), id(5));
            assert_eq!(panel_id.as_str(), id(6));
            assert_eq!(target_panel_id.as_str(), id(8));
            assert_eq!(*direction, WorkbenchPanelSplitDirection::Right);
            let result = if unchanged {
                WorkbenchCommandOutcome::Unchanged {
                    revision: current.revision,
                }
            } else {
                current.revision = WorkbenchRevision::new(13);
                current.terminal_contexts[0].tabs[0].root =
                    serde_json::from_value(split_root(8, 6, 0.5)).unwrap();
                WorkbenchCommandOutcome::PanelMoved {
                    revision: current.revision,
                    terminal_context_id: terminal_context_id.clone(),
                    tab_id: tab_id.clone(),
                    panel_id: panel_id.clone(),
                    target_panel_id: target_panel_id.clone(),
                }
            };
            outcome(&mut stream, &command, result);
            snapshot_reply(&mut stream, current);
            assert_closed(&mut stream);
        });
        let output = fixture.run(&[
            "panel",
            "move",
            "@panel:0x6",
            "--into-tab",
            "@tab:0x5",
            "--target-panel",
            "@panel:0x8",
            "--direction",
            "right",
            "--no-focus",
            "--format=json",
        ]);
        handler.join().unwrap();
        assert!(
            output.status.success(),
            "{}",
            String::from_utf8_lossy(&output.stdout)
        );
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        validate(
            &document,
            include_str!("../../src/cli/schemas/orchbee.panel.move.json"),
        );
        assert_eq!(document["result"]["outcome"], "completed");
        assert_eq!(
            document["result"]["movement"]["result"]["action"],
            "panel.move"
        );
        assert_eq!(
            document["result"]["movement"]["result"]["outcome"],
            if unchanged { "unchanged" } else { "committed" }
        );
        assert!(document["result"]["focus"].is_null());
    }
}

#[test]
fn headless_apply_builds_and_exports_the_shared_tree_in_one_session() {
    let fixture = Fixture::new();
    let file = fixture.0.join("headless-layout.json");
    std::fs::write(
        &file,
        json!({"type":"split","direction":"right","ratio":0.7,
            "first":{"type":"panel","primary":{"name":"First","start":false},"children":[]},
            "second":{"type":"panel","primary":{"name":"Second","start":false},"children":[]}
        })
        .to_string(),
    )
    .unwrap();
    let listener = LocalListener::bind(fixture.rendezvous().client_socket_path()).unwrap();
    let handler = peer(&fixture, listener, move |mut stream| {
        let mut current = snapshot();
        let mut creates = 0;
        let mut ratios = 0;
        for _ in 0..24 {
            let Ok(request) = read_workbench_request(&mut stream) else {
                break;
            };
            match request {
                WorkbenchRequest::SnapshotRead(request) => {
                    write_workbench_response(
                        &mut stream,
                        &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                            protocol_version: ProtocolVersion,
                            request_id: request.request_id,
                            outcome: WorkbenchSnapshotOutcome::Available {
                                snapshot: current.clone(),
                            },
                        }),
                    )
                    .unwrap();
                }
                WorkbenchRequest::Command(command) => match &command.action {
                    WorkbenchAction::TabCreateLayout {
                        label,
                        automatic_label,
                        ..
                    } => {
                        creates += 1;
                        assert_eq!(creates, 1);
                        current.revision = WorkbenchRevision::new(13);
                        current.terminal_contexts[0].tabs.push(
                            serde_json::from_value(json!({
                                "tabId":id(11),"label":label,"automaticLabel":automatic_label,
                                "pinned":false,"groupId":null,"root":split_root(12,14,0.5),
                            }))
                            .unwrap(),
                        );
                        outcome(
                            &mut stream,
                            &command,
                            WorkbenchCommandOutcome::TabLayoutCreated {
                                revision: current.revision,
                                terminal_context_id: WorkbenchTerminalContextId::parse(&id(4))
                                    .unwrap(),
                                tab_id: WorkbenchTabId::parse(&id(11)).unwrap(),
                            },
                        );
                    }
                    WorkbenchAction::SplitRatioSet {
                        ratio,
                        previous_ratio,
                        ..
                    } => {
                        ratios += 1;
                        assert_eq!(ratios, 1);
                        assert_eq!(previous_ratio.value(), 0.5);
                        assert_eq!(ratio.value(), 0.7);
                        current.revision = WorkbenchRevision::new(14);
                        current.terminal_contexts[0].tabs[1].root =
                            serde_json::from_value(split_root(12, 14, 0.7)).unwrap();
                        outcome(
                            &mut stream,
                            &command,
                            WorkbenchCommandOutcome::SplitRatioConfigured {
                                revision: current.revision,
                            },
                        );
                    }
                    _ => {
                        panic!("no launch, focus or compensating mutation for this unbound layout")
                    }
                },
                _ => panic!("no Client discovery or geometry request"),
            }
        }
        assert_eq!((creates, ratios), (1, 1));
    });
    let output = fixture.run(&[
        "layout",
        "apply",
        "--file",
        file.to_str().unwrap(),
        "--workspace",
        "Workspace",
        "--format=json",
    ]);
    handler.join().unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stdout)
    );
    let document: Value = serde_json::from_slice(&output.stdout).unwrap();
    validate(
        &document,
        include_str!("../../src/cli/schemas/orchbee.layout.apply.json"),
    );
    assert_eq!(document["version"], 1);
    assert_eq!(document["result"]["outcome"], "completed");
    assert_eq!(document["result"]["layout"]["root"]["ratio"], 0.7);
    assert!(document["source"]["clientId"].is_null());
}

/// A Desktop window that shows Tab 11 with `panel` focused. It answers no `layout` read.
fn desktop(revision: u64, panel: u64) -> Value {
    json!({"clientId":id(7),"heartbeat":"1","viewRevision":revision.to_string(),
        "availability":"current","clientKind":"desktop","view":desktop_view(revision, panel)})
}
fn desktop_view(revision: u64, panel: u64) -> Value {
    json!({"workbenchRevision":revision.to_string(),"phase":"ready","selection":{
        "terminalContextId":id(4),"tabId":id(11),"panelId":id(panel),"zoomed":false,
        "panelCount":if revision == 12 { 2 } else { 3 }}})
}

/// A Desktop window has no layout to give, so its view of the Workspace names the Panel the move
/// lands beside. A window that refuses the read for a reason of its own stops the move, which says
/// so.
#[test]
fn a_move_follows_the_focus_of_a_window_that_gives_no_layout() {
    for refusal in ["unsupported", "modal-open"] {
        let fixture = Fixture::new();
        let listener = LocalListener::bind(fixture.rendezvous().client_socket_path()).unwrap();
        let handler = peer(&fixture, listener, move |mut stream| {
            let split = |split: u64, first: Value, second: Value| {
                json!({"kind":"split","splitId":id(split),"orientation":"horizontal","ratio":0.5,
                    "children":[{"slotId":id(split+1),"node":first},
                                {"slotId":id(split+2),"node":second}]})
            };
            let mut current = split_snapshot();
            current.terminal_contexts[0].tabs.push(
                serde_json::from_value(json!({"tabId":id(11),"label":"Two","pinned":false,
                    "groupId":null,"root":split(60, leaf(12, "Third"), leaf(14, "Fourth"))}))
                .unwrap(),
            );
            let mut focused = 14;
            while let Ok(request) = read_workbench_request(&mut stream) {
                let revision = current.revision.value();
                match request {
                    WorkbenchRequest::SnapshotRead(request) => write_workbench_response(
                        &mut stream,
                        &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                            protocol_version: ProtocolVersion,
                            request_id: request.request_id,
                            outcome: WorkbenchSnapshotOutcome::Available {
                                snapshot: current.clone(),
                            },
                        }),
                    )
                    .unwrap(),
                    WorkbenchRequest::ClientView(request) => {
                        let answer = match &request.action {
                            ClientViewAction::List {} => {
                                json!({"kind":"listed","clients":[desktop(revision, focused)]})
                            }
                            ClientViewAction::Get { .. } => {
                                json!({"kind":"found","client":desktop(revision, focused)})
                            }
                            ClientViewAction::Submit { command } => {
                                let status = match &command.intent {
                                    ClientViewIntent::Layout { .. } => {
                                        json!({"kind":"rejected","reason":refusal})
                                    }
                                    ClientViewIntent::WorkspaceView { .. } => json!({
                                        "kind":"workspace-view-read",
                                        "workspace":{"workspaceId":id(4),
                                            "workbenchRevision":revision.to_string(),"shown":true,
                                            "window":null,
                                            "focus":{"kind":"area","terminalContextId":id(4)},
                                            "areas":[{"terminalContextId":id(4),
                                                "shownTabId":id(11),"visibility":"visible",
                                                "maximized":false,"focusedPanelId":id(focused),
                                                "maximizedPanelId":null,"terminals":[]}],
                                            "fileBar":{"visibility":"hidden","view":"explorer",
                                                "followsPresentationId":null},
                                            "peek":{"state":"none"}},
                                        "view":desktop_view(revision, focused)}),
                                    ClientViewIntent::Panel { panel_id, .. } => {
                                        assert_eq!(panel_id.as_str(), id(8));
                                        focused = 8;
                                        json!({"kind":"applied","view":desktop_view(revision, 8)})
                                    }
                                    other => panic!("no other control: {other:?}"),
                                };
                                json!({"kind":"operation",
                                    "operation":{"command":command,"status":status}})
                            }
                            other => panic!("every control settles at once: {other:?}"),
                        };
                        view_reply(&mut stream, &request, answer);
                    }
                    WorkbenchRequest::Command(command) => {
                        let WorkbenchAction::PanelRelocate { destination, .. } = &command.action
                        else {
                            panic!("one move between Tabs")
                        };
                        assert!(matches!(destination,
                            WorkbenchPanelRelocateDestination::Tab { target_panel_id: Some(target), .. }
                                if target.as_str() == id(14)));
                        current.revision = WorkbenchRevision::new(13);
                        let tabs = &mut current.terminal_contexts[0].tabs;
                        tabs[0].root = serde_json::from_value(leaf(6, "First")).unwrap();
                        tabs[1].root = serde_json::from_value(split(
                            60,
                            leaf(12, "Third"),
                            split(70, leaf(14, "Fourth"), leaf(8, "Second")),
                        ))
                        .unwrap();
                        let result = json!({"kind":"panel-relocated","revision":"13",
                            "terminalContextId":id(4),"tabId":id(5),"panelId":id(8),
                            "targetTabId":id(11),"splitId":id(70),"firstSlotId":id(71),
                            "secondSlotId":id(72)});
                        outcome(
                            &mut stream,
                            &command,
                            serde_json::from_value(result).unwrap(),
                        );
                    }
                    other => panic!("no other request: {other:?}"),
                }
            }
        });
        let output = fixture.run(&[
            "panel",
            "move",
            "@panel:0x8",
            "--into-tab",
            "@tab:0xb",
            "--direction",
            "right",
            "--format=json",
        ]);
        handler.join().unwrap();
        let printed = String::from_utf8_lossy(&output.stdout);
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        validate(
            &document,
            include_str!("../../src/cli/schemas/orchbee.panel.move.json"),
        );
        let result = &document["result"];
        if refusal == "unsupported" {
            assert!(output.status.success(), "{printed}");
            assert_eq!(result["outcome"], "completed", "{printed}");
            assert_eq!(result["movement"]["result"]["targetTabId"], id(11));
            assert_eq!(result["sourceLayout"], Value::Null);
        } else {
            assert_eq!(output.status.code(), Some(3), "{printed}");
            assert_eq!(result["movement"], Value::Null, "{printed}");
            let failure = &result["failure"];
            assert_eq!(failure["details"]["clientReason"], refusal, "{printed}");
            validate(
                &json!({"schema":failure["schema"],"version":failure["version"],
                    "failure":{"kind":failure["kind"],"details":failure["details"]}}),
                include_str!("../../src/cli/schemas/orchbee.cli.failure.panel-move.json"),
            );
        }
    }
}
