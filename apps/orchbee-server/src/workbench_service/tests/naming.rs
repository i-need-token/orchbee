use super::super::{Naming, WorkbenchExecution, named_for_client};
use orchbee_workbench_protocol::{
    ProtocolVersion, SessionId, TerminalPresentationId, TerminalRuntimeMachine,
    TerminalRuntimeMachineState, TerminalRuntimeOutcome, TerminalRuntimeResult,
    TerminalRuntimeState, TerminalRuntimeStop, TerminalRuntimeStopReason,
    WorkbenchCommandOutcome as Outcome, WorkbenchCommandResult,
    WorkbenchCommandUnavailableReason as Reason, WorkbenchMachineId, WorkbenchRequestId,
    WorkbenchResponse, WorkbenchRevision, WorkbenchTerminalRuntime,
};

/// A Client whose handshake answer lacks a reason's capability, such as a 0.1.0-beta.19 one for
/// `terminal-limit-reached`, cannot decode that reason, so it reads the answer its release gave the
/// same refusal; one that lists it reads the reason, and no other outcome changes for either.
#[test]
fn a_named_reason_reaches_only_a_client_that_negotiated_it() {
    let unavailable = |reason| {
        WorkbenchExecution::Response(WorkbenchResponse::Command(WorkbenchCommandResult {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
            outcome: Outcome::Unavailable { reason },
        }))
    };
    let every = Naming {
        terminal_limit: true,
        machine_disconnected: true,
        runtime_machines: true,
        runtime_machine_updates: true,
        runtime_hub_elevated: true,
        runtime_stops: true,
        unbounded_children: true,
        terminal_focus: true,
        launch_failure_cause: true,
        ended_before_restart: true,
        client_kind: true,
        workspace_git_changes: true,
        agent_provider_doubao: true,
        agent_screen_rows: true,
        agent_exit_hint: true,
        worktrees_path: true,
        worktree_repositories: true,
        worktree_sets: true,
        worktree_branch_removal: true,
        worktree_progress: true,
        workbench_areas: true,
        workbench_web_pages: true,
        workbench_local_pages: true,
        workbench_processes: true,
        workbench_usage: true,
        agent_conversation_record: true,
        agent_conversation_machines: true,
        agent_interface: true,
        agent_start_choices: true,
        agent_start_message: true,
        agent_command_list: true,
        agent_earlier_conversations: true,
        agent_drafts: true,
        agent_new_conversation: true,
        agent_conversation_title: true,
        managed_fish: true,
        agent_state_since: true,
    };
    for (reason, named, older) in [
        (
            Reason::TerminalLimitReached,
            Naming {
                terminal_limit: true,
                ..Naming::default()
            },
            Reason::ServerBusy,
        ),
        (
            Reason::MachineDisconnected,
            Naming {
                machine_disconnected: true,
                ..Naming::default()
            },
            Reason::NoCompatibleWorker,
        ),
    ] {
        assert_eq!(
            named_for_client(unavailable(reason), named),
            unavailable(reason)
        );
        assert_eq!(
            named_for_client(unavailable(reason), Naming::default()),
            unavailable(older)
        );
    }
    for reason in [
        Reason::RequestLedgerFull,
        Reason::NoCompatibleWorker,
        Reason::TerminalBusy,
        Reason::TerminalRuntimeUnavailable,
        Reason::ServerBusy,
        Reason::ServiceUnavailable,
        Reason::DirectoryUnavailable,
        Reason::DirectoryMissing,
        Reason::NotADirectory,
        Reason::DirectoryInaccessible,
    ] {
        for named in [Naming::default(), every] {
            assert_eq!(
                named_for_client(unavailable(reason), named),
                unavailable(reason)
            );
        }
    }
    for named in [Naming::default(), every] {
        assert_eq!(
            named_for_client(WorkbenchExecution::OutcomeUnknown, named),
            WorkbenchExecution::OutcomeUnknown
        );
    }
}

/// A Client whose handshake answer lacks `terminal-runtime-machines` or `terminal-runtime-stops`
/// refuses a runtime that names machines or stops, which would leave it without the Session's
/// state; one that lists each reads that member.
#[test]
fn a_runtime_names_machines_and_stops_only_to_a_client_that_negotiated_them() {
    let runtime = |machines, stops| {
        WorkbenchExecution::Response(WorkbenchResponse::TerminalRuntime(TerminalRuntimeResult {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 8)).unwrap(),
            outcome: TerminalRuntimeOutcome::Current {
                runtime: WorkbenchTerminalRuntime {
                    revision: WorkbenchRevision::new(2),
                    state: TerminalRuntimeState::Serving,
                    machines,
                    stops,
                },
            },
        }))
    };
    let machine = WorkbenchMachineId::parse(&format!("{:032x}", 9)).unwrap();
    let machines = Some(vec![TerminalRuntimeMachine {
        machine: machine.clone(),
        state: TerminalRuntimeMachineState::Disconnected,
        holder: None,
    }]);
    let stops = Some(vec![TerminalRuntimeStop {
        presentation_id: TerminalPresentationId::parse(&format!("{:032x}", 10)).unwrap(),
        machine,
        reason: TerminalRuntimeStopReason::Reclaimed,
    }]);
    for (runtime_machines, runtime_stops) in
        [(true, true), (true, false), (false, true), (false, false)]
    {
        let named = Naming {
            runtime_machines,
            runtime_stops,
            ..Naming::default()
        };
        assert_eq!(
            named_for_client(runtime(machines.clone(), stops.clone()), named),
            runtime(
                machines.clone().filter(|_| runtime_machines),
                stops.clone().filter(|_| runtime_stops)
            )
        );
    }
}

/// A Client whose handshake answer lacks `terminal-runtime-machine-updates`, such as a
/// 0.1.0-beta.30 one, refuses a machine `updating`, `needs-update`, `local-needs-update`,
/// `held-by-session` or `hub-elevated`, and the Session that holds the fourth, so it reads each
/// `reconnecting` as its own release named that node; one that lists it but not
/// `terminal-runtime-hub-elevated`, such as a 0.1.0-beta.32 one, reads only `hub-elevated` so.
/// Every other state, and a Client that lists both, reads as named.
#[test]
fn a_runtime_names_machine_updates_only_to_a_client_that_negotiated_them() {
    use TerminalRuntimeMachineState as State;
    let holder = orchbee_workbench_protocol::TerminalRuntimeHolder::new("0.0.1", Some("work"));
    let runtime = |states: &[State]| {
        WorkbenchExecution::Response(WorkbenchResponse::TerminalRuntime(TerminalRuntimeResult {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 8)).unwrap(),
            outcome: TerminalRuntimeOutcome::Current {
                runtime: WorkbenchTerminalRuntime {
                    revision: WorkbenchRevision::new(2),
                    state: TerminalRuntimeState::Serving,
                    machines: Some(
                        states
                            .iter()
                            .zip(9_u128..)
                            .map(|(state, id)| TerminalRuntimeMachine {
                                machine: WorkbenchMachineId::parse(&format!("{id:032x}")).unwrap(),
                                state: *state,
                                holder: holder.clone().filter(|_| *state == State::HeldBySession),
                            })
                            .collect(),
                    ),
                    stops: None,
                },
            },
        }))
    };
    let named = [
        State::Reconnecting,
        State::Disconnected,
        State::GivenUp,
        State::Updating,
        State::NeedsUpdate,
        State::LocalNeedsUpdate,
        State::HeldBySession,
        State::HubElevated,
    ];
    let updates = [
        State::Reconnecting,
        State::Disconnected,
        State::GivenUp,
        State::Updating,
        State::NeedsUpdate,
        State::LocalNeedsUpdate,
        State::HeldBySession,
        State::Reconnecting,
    ];
    let older = [
        State::Reconnecting,
        State::Disconnected,
        State::GivenUp,
        State::Reconnecting,
        State::Reconnecting,
        State::Reconnecting,
        State::Reconnecting,
        State::Reconnecting,
    ];
    let machines = Naming {
        runtime_machines: true,
        ..Naming::default()
    };
    let with_updates = Naming {
        runtime_machine_updates: true,
        ..machines
    };
    assert_eq!(
        named_for_client(
            runtime(&named),
            Naming {
                runtime_hub_elevated: true,
                ..with_updates
            }
        ),
        runtime(&named)
    );
    assert_eq!(
        named_for_client(runtime(&named), with_updates),
        runtime(&updates)
    );
    assert_eq!(named_for_client(runtime(&named), machines), runtime(&older));
}

/// A Client whose handshake answer lacks `unbounded-child-terminals`, such as a 0.1.0-beta.27 one,
/// refuses a Panel holding more than 16 child terminals, so every projection it reads shows each
/// Panel's first 16 in their order; one that lists it reads every child terminal.
#[test]
fn a_panel_shows_more_than_sixteen_children_only_to_a_client_that_negotiated_it() {
    use orchbee_workbench_protocol::{
        Delta, DeltaChange, PanelNode, PanelOrientation, PanelSlot, Presentation, Tab,
        TerminalContext, WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchPublicationDocument,
        WorkbenchPublicationOutcome, WorkbenchPublicationResult, WorkbenchSplitId, WorkbenchTabId,
        WorkbenchTerminalContextId,
    };
    let id = |n: u32| format!("{n:032x}");
    let presentation = |n: u32| Presentation {
        conversation_title: None,
        new_conversation: None,
        agent_draft: None,
        agent_not_resumed: None,
        agent_start_failure: None,
        binding: None,
        custom_label: None,
        label: n.to_string(),
        launch_failure: None,
        launch_program: None,
        machine: None,
        presentation_id: TerminalPresentationId::parse(&id(n)).unwrap(),
    };
    // Two Panels side by side: one holding 20 child terminals, one holding 3.
    let panel = |panel: u32, children: std::ops::Range<u32>| {
        PanelNode::terminal_panel(
            WorkbenchPanelId::parse(&id(panel)).unwrap(),
            presentation(panel + 1000),
            children.map(presentation).collect(),
        )
    };
    let context = |first: usize, second: usize| TerminalContext {
        groups: Vec::new(),
        tabs: vec![Tab {
            automatic_label: false,
            group_id: None,
            label: "Tab".to_owned(),
            machine: None,
            pinned: false,
            root: PanelNode::Split {
                children: Box::new([
                    PanelSlot {
                        node: panel(1, 100..100 + u32::try_from(first).unwrap()),
                        slot_id: WorkbenchPanelSlotId::parse(&id(3)).unwrap(),
                    },
                    PanelSlot {
                        node: panel(2, 200..200 + u32::try_from(second).unwrap()),
                        slot_id: WorkbenchPanelSlotId::parse(&id(4)).unwrap(),
                    },
                ]),
                orientation: PanelOrientation::Horizontal,
                split_id: WorkbenchSplitId::parse(&id(5)).unwrap(),
                ratio: orchbee_workbench_protocol::WorkbenchSplitRatio::default(),
            },
            tab_id: WorkbenchTabId::parse(&id(6)).unwrap(),
        }],
        terminal_context_id: WorkbenchTerminalContextId::parse(&id(7)).unwrap(),
    };
    let published = |first, second| {
        WorkbenchExecution::Response(WorkbenchResponse::Publication(WorkbenchPublicationResult {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&id(8)).unwrap(),
            outcome: WorkbenchPublicationOutcome::Published {
                publications: vec![WorkbenchPublicationDocument::Delta(Delta {
                    base_revision: WorkbenchRevision::new(1),
                    changes: vec![DeltaChange::TerminalContextUpserted {
                        terminal_context: context(first, second),
                    }],
                    protocol_version: ProtocolVersion,
                    revision: WorkbenchRevision::new(2),
                    session_id: SessionId::parse(&id(9)).unwrap(),
                })],
            },
        }))
    };
    let unbounded = Naming {
        unbounded_children: true,
        ..Naming::default()
    };
    assert_eq!(
        named_for_client(published(20, 3), unbounded),
        published(20, 3)
    );
    assert_eq!(
        named_for_client(published(20, 3), Naming::default()),
        published(16, 3)
    );
}

/// A Client whose handshake answer lacks `launch-failure-cause` refuses a Presentation whose launch
/// failure names its cause, and one that lacks `ended-before-restart` refuses a restore's hold of a
/// terminal that had ended; either would leave it without the Session's projection. Every Snapshot,
/// Delta and layout event it reads carries each failure without its cause and the directory beside
/// it, and the ended terminal's Presentation without a launch failure, as its own release did; one
/// that lists a capability reads what it names.
#[test]
fn a_launch_failure_names_its_cause_and_an_ended_hold_only_to_a_client_that_negotiated_them() {
    use orchbee_workbench_protocol::{
        Delta, DeltaChange, Navigation, SemanticEvent, SemanticEventCursor, SemanticEventData,
        SemanticEventKind, SemanticEventPosition, SemanticEventsOutcome, SemanticEventsResult,
        Snapshot, TerminalContext, WorkbenchPublicationDocument, WorkbenchPublicationOutcome,
        WorkbenchPublicationResult, WorkbenchSnapshotOutcome, WorkbenchSnapshotResult,
    };
    let session = SessionId::parse(&format!("{:032x}", 8)).unwrap();
    let request = WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap();
    // A split whose first Panel's main terminal and second Panel's child terminal both failed in
    // their folder, and whose second Panel's main terminal had ended before a restart.
    let context = |cause: bool, ended: bool| -> TerminalContext {
        let presentation = |id: char, folder: &str| {
            let mut failure = serde_json::json!({
                "executable": null,
                "reason": "terminal-create-failed",
            });
            if cause {
                failure["cause"] = "directory-missing".into();
                failure["directory"] = folder.into();
            }
            serde_json::json!({
                "binding": {
                    "terminalId": id.to_string().repeat(32),
                    "workerId": "b".repeat(32),
                },
                "customLabel": null,
                "label": "Shell",
                "launchFailure": failure,
                "presentationId": id.to_string().repeat(32),
            })
        };
        let panel = |id: char, primary, children: Vec<serde_json::Value>| {
            serde_json::json!({
                "childPresentations": children,
                "kind": "panel",
                "panelId": id.to_string().repeat(32),
                "primaryPresentation": primary,
            })
        };
        let held = |id: char| {
            let mut presentation = serde_json::json!({
                "binding": null,
                "customLabel": null,
                "label": "Shell",
                "presentationId": id.to_string().repeat(32),
            });
            if ended {
                presentation["launchFailure"] = serde_json::json!({
                    "directory": "/home/user/project",
                    "end": { "code": 3, "kind": "exited" },
                    "executable": null,
                    "reason": "ended-before-restart",
                });
            }
            presentation
        };
        serde_json::from_value(serde_json::json!({
            "groups": [],
            "tabs": [{
                "groupId": null,
                "label": "Shell",
                "pinned": false,
                "root": {
                    "children": [
                        {
                            "node": panel('1', presentation('a', "/home/user/project"), vec![]),
                            "slotId": "6".repeat(32),
                        },
                        {
                            "node": panel(
                                '2',
                                held('c'),
                                vec![presentation('d', "/srv/missing")],
                            ),
                            "slotId": "5".repeat(32),
                        },
                    ],
                    "kind": "split",
                    "orientation": "horizontal",
                    "splitId": "7".repeat(32),
                },
                "tabId": "8".repeat(32),
            }],
            "terminalContextId": "3".repeat(32),
        }))
        .unwrap()
    };
    let responses = |cause: bool, ended: bool| {
        let context = context(cause, ended);
        let snapshot = Snapshot {
            navigation: Navigation {
                directories: Vec::new(),
                projects: Vec::new(),
                workspaces: Vec::new(),
                workspace_order: Vec::new(),
                project_order: Vec::new(),
                browser_profiles: Vec::new(),
            },
            protocol_version: ProtocolVersion,
            revision: WorkbenchRevision::new(2),
            session_id: session.clone(),
            terminal_contexts: vec![context.clone()],
        };
        let cursor = SemanticEventCursor {
            epoch: request.clone(),
            sequence: WorkbenchRevision::new(1),
        };
        let event = SemanticEvent {
            workspace_id: None,
            position: SemanticEventPosition::Journal {
                cursor: cursor.clone(),
            },
            workbench_revision: WorkbenchRevision::new(2),
            event: SemanticEventKind::LayoutUpdated,
            data: SemanticEventData::Layout {
                terminal_context_id: context.terminal_context_id.clone(),
                tab_id: context.tabs[0].tab_id.clone(),
                root: Box::new(context.tabs[0].root.clone()),
            },
        };
        let events = |outcome| {
            WorkbenchResponse::Events(SemanticEventsResult {
                protocol_version: ProtocolVersion,
                request_id: request.clone(),
                session_id: session.clone(),
                outcome,
            })
        };
        [
            WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                protocol_version: ProtocolVersion,
                request_id: request.clone(),
                outcome: WorkbenchSnapshotOutcome::Available {
                    snapshot: snapshot.clone(),
                },
            }),
            WorkbenchResponse::Publication(WorkbenchPublicationResult {
                protocol_version: ProtocolVersion,
                request_id: request.clone(),
                outcome: WorkbenchPublicationOutcome::Published {
                    publications: vec![
                        WorkbenchPublicationDocument::Snapshot(snapshot),
                        WorkbenchPublicationDocument::Delta(Delta {
                            base_revision: WorkbenchRevision::new(2),
                            changes: vec![DeltaChange::TerminalContextUpserted {
                                terminal_context: context,
                            }],
                            protocol_version: ProtocolVersion,
                            revision: WorkbenchRevision::new(3),
                            session_id: session.clone(),
                        }),
                    ],
                },
            }),
            events(SemanticEventsOutcome::Events {
                subscription_id: request.clone(),
                cursor: cursor.clone(),
                events: vec![event.clone()],
                gap: None,
                more: false,
            }),
            events(SemanticEventsOutcome::Matched {
                subscription_id: request.clone(),
                cursor,
                event: Box::new(event),
            }),
        ]
    };
    for (cause, ended) in [(true, true), (true, false), (false, true), (false, false)] {
        let named = Naming {
            launch_failure_cause: cause,
            ended_before_restart: ended,
            ..Naming::default()
        };
        for (every, read) in responses(true, true)
            .into_iter()
            .zip(responses(cause, ended))
        {
            assert_eq!(
                named_for_client(WorkbenchExecution::Response(every), named),
                WorkbenchExecution::Response(read),
                "cause {cause}, ended {ended}"
            );
        }
    }
}

/// A Client view record names its Client's kind only to a peer whose handshake answer lists
/// `client-kind`, and its unsaved file contents and every view its shown Tabs only to one that lists
/// `workbench-areas`: one such as 0.1.0-beta.27 refuses a record with a member it does not know, so
/// it reads every record, control status and configured popup's answer without them, and nothing
/// else of the answer changes.
#[test]
fn client_kinds_unsaved_contents_and_shown_tabs_reach_only_a_peer_that_negotiated_them() {
    use orchbee_workbench_protocol::{
        ClientKind, ClientViewAvailability, ClientViewControl, ClientViewControlStatus,
        ClientViewIntent, ClientViewObservation, ClientViewOperation, ClientViewOutcome,
        ClientViewPhase, ClientViewRecord, ClientViewSelection, ClientViewSequence,
        ConfiguredCommandOutcome, ConfiguredCommandResult, ShownTabs, UnsavedContents,
        WorkbenchClientId, WorkbenchClientViewResult, WorkbenchContentId, WorkbenchTabId,
        WorkbenchTerminalContextId,
    };
    let id = |value: u64| format!("{value:032x}");
    let tab = |value| WorkbenchTabId::parse(&id(value)).unwrap();
    let context = WorkbenchTerminalContextId::parse(&id(4)).unwrap();
    let unsaved = |listed: bool| {
        listed.then(|| {
            UnsavedContents::new(vec![WorkbenchContentId::parse(&id(9)).unwrap()]).unwrap()
        })
    };
    let view = |listed: bool| ClientViewObservation {
        workbench_revision: WorkbenchRevision::new(1),
        split_revision: None,
        phase: ClientViewPhase::Ready,
        selection: Some(ClientViewSelection {
            terminal_context_id: context.clone(),
            tab_id: Some(tab(5)),
            panel_id: None,
            zoomed: false,
            panel_count: 1,
        }),
        shown_tab_ids: listed.then(|| ShownTabs::new(vec![tab(5), tab(6)]).unwrap()),
    };
    let record = |client: u64, client_kind, listed| ClientViewRecord {
        client_id: WorkbenchClientId::parse(&id(client)).unwrap(),
        heartbeat: ClientViewSequence::new(1).unwrap(),
        view_revision: ClientViewSequence::new(1).unwrap(),
        view: view(listed),
        availability: ClientViewAvailability::Current,
        client_kind,
        unsaved_contents: unsaved(listed),
    };
    let result = |outcome| WorkbenchClientViewResult {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&id(7)).unwrap(),
        session_id: SessionId::parse(&id(8)).unwrap(),
        outcome,
    };
    let answer =
        |outcome| WorkbenchExecution::Response(WorkbenchResponse::ClientView(result(outcome)));
    let listed = |desktop, tui, listed: bool| {
        answer(ClientViewOutcome::Listed {
            clients: vec![record(2, desktop, listed), record(3, tui, listed)],
        })
    };
    let applied = |listed: bool| ClientViewOutcome::Operation {
        operation: Box::new(ClientViewOperation {
            command: ClientViewControl {
                operation_id: WorkbenchRequestId::parse(&id(10)).unwrap(),
                client_id: WorkbenchClientId::parse(&id(2)).unwrap(),
                expected_view_revision: ClientViewSequence::new(1).unwrap(),
                minimum_workbench_revision: WorkbenchRevision::new(1),
                intent: ClientViewIntent::Tab {
                    terminal_context_id: context.clone(),
                    tab_id: tab(5),
                },
            },
            status: ClientViewControlStatus::Applied { view: view(listed) },
        }),
    };
    let popup = |listed: bool| {
        WorkbenchExecution::Response(WorkbenchResponse::ConfiguredCommand(
            ConfiguredCommandResult {
                protocol_version: ProtocolVersion,
                request_id: WorkbenchRequestId::parse(&id(7)).unwrap(),
                session_id: SessionId::parse(&id(8)).unwrap(),
                outcome: ConfiguredCommandOutcome::PopupControl {
                    command_id: "popup".into(),
                    result: Box::new(result(applied(listed))),
                },
            },
        ))
    };
    let kinds = (Some(ClientKind::Desktop), Some(ClientKind::Tui));
    for (named, read, areas) in [
        (
            Naming {
                client_kind: true,
                workbench_areas: true,
                workbench_web_pages: true,
                ..Naming::default()
            },
            listed(kinds.0, kinds.1, true),
            true,
        ),
        (
            Naming {
                client_kind: true,
                ..Naming::default()
            },
            listed(kinds.0, kinds.1, false),
            false,
        ),
        (Naming::default(), listed(None, None, false), false),
    ] {
        assert_eq!(
            named_for_client(listed(kinds.0, kinds.1, true), named),
            read
        );
        assert_eq!(
            named_for_client(answer(applied(true)), named),
            answer(applied(areas))
        );
        assert_eq!(named_for_client(popup(true), named), popup(areas));
    }
}

/// A layout names the Areas of Tabs beyond its source, and a directional control or command its move
/// across Areas, only to a peer whose handshake answer lists `workbench-areas`: a CLI or window such
/// as 0.1.0-beta.33 refuses a member it does not know, so it reads the layout without them and the
/// move as one that stays in its Tab, and nothing else of the answer changes.
#[test]
fn areas_beyond_and_moves_across_areas_reach_only_a_peer_that_negotiated_them() {
    use orchbee_workbench_protocol::{
        ClientViewControl, ClientViewControlStatus, ClientViewIntent, ClientViewOutcome,
        ClientViewRecord, WorkbenchRequest, parse_workbench_request, parse_workbench_response,
    };
    let corpus: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/workbench-client-view-area-crossing-conformance-v1.json"
    ))
    .unwrap();
    let document = |name: &str| {
        let case = corpus["valid"]
            .as_array()
            .unwrap()
            .iter()
            .find(|case| case["name"] == name)
            .unwrap();
        serde_json::to_vec(&case["document"]).unwrap()
    };
    let answer = |name: &str| {
        WorkbenchExecution::Response(parse_workbench_response(&document(name)).unwrap())
    };
    let WorkbenchRequest::ClientView(submitted) =
        parse_workbench_request(&document("submit-focus-direction-across-areas")).unwrap()
    else {
        panic!("a Client view request")
    };
    let orchbee_workbench_protocol::ClientViewAction::Submit { command } = submitted.action else {
        panic!("a submission")
    };
    let record: ClientViewRecord = serde_json::from_value(serde_json::json!({
        "clientId": command.client_id, "heartbeat": "1", "viewRevision": "2",
        "availability": "current",
        "view": {"workbenchRevision": "12", "phase": "ready", "selection": null}
    }))
    .unwrap();
    let delivered = |control: ClientViewControl| {
        WorkbenchExecution::Response(WorkbenchResponse::ClientView(
            orchbee_workbench_protocol::WorkbenchClientViewResult {
                protocol_version: ProtocolVersion,
                request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
                session_id: SessionId::parse(&format!("{:032x}", 8)).unwrap(),
                outcome: ClientViewOutcome::Synchronized {
                    client: Box::new(record.clone()),
                    control: Some(Box::new(control)),
                },
            },
        ))
    };
    // What a peer without `workbench-areas` reads instead.
    let earlier = |execution: WorkbenchExecution| {
        let WorkbenchExecution::Response(WorkbenchResponse::ClientView(mut result)) = execution
        else {
            panic!("a Client view answer")
        };
        match &mut result.outcome {
            ClientViewOutcome::Synchronized {
                control: Some(control),
                ..
            } => control.intent.stay_in_area(),
            ClientViewOutcome::Operation { operation } => {
                operation.command.intent.stay_in_area();
                if let ClientViewControlStatus::LayoutRead { layout, .. } = &mut operation.status {
                    layout.areas_beyond = None;
                }
            }
            outcome => panic!("{outcome:?}"),
        }
        WorkbenchExecution::Response(WorkbenchResponse::ClientView(result))
    };
    let areas = Naming {
        client_kind: true,
        workbench_areas: true,
        ..Naming::default()
    };
    let crossing = delivered(*command.clone());
    assert!(matches!(
        &command.intent,
        ClientViewIntent::FocusDirection {
            across_areas: true,
            ..
        }
    ));
    for execution in [
        answer("layout-read-areas-beyond"),
        answer("direction-focused-in-tab-across-areas"),
        crossing,
    ] {
        assert_eq!(named_for_client(execution.clone(), areas), execution);
        let earlier = earlier(execution.clone());
        assert_ne!(earlier, execution);
        assert_eq!(named_for_client(execution, Naming::default()), earlier);
    }
}

/// A Workspace's Git answer carries its line counts only to a peer whose handshake answer lists
/// `workspace-git-changes`: one such as 0.1.0-beta.29 refuses an answer with a member it does not
/// know and drops its connection, so it reads the counts as unknown, and nothing else changes.
#[test]
fn workspace_git_changes_reach_only_a_peer_that_negotiated_them() {
    use orchbee_workbench_protocol::{
        GitChanges, GitDivergence, WorkbenchWorkspaceId, WorkspaceGitOutcome, WorkspaceGitResult,
    };
    let answer = |changes| {
        WorkbenchExecution::Response(WorkbenchResponse::WorkspaceGit(WorkspaceGitResult {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 8)).unwrap(),
            workspace_id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 9)).unwrap(),
            outcome: WorkspaceGitOutcome::Observed {
                workbench_revision: WorkbenchRevision::new(1),
                branch: Some("main".into()),
                divergence: Some(GitDivergence {
                    ahead: 1,
                    behind: 0,
                }),
                changes,
                repositories: vec![],
            },
        }))
    };
    let counted = Some(GitChanges {
        added: 12,
        removed: 3,
    });
    let named = Naming {
        workspace_git_changes: true,
        ..Naming::default()
    };
    assert_eq!(named_for_client(answer(counted), named), answer(counted));
    assert_eq!(
        named_for_client(answer(counted), Naming::default()),
        answer(None)
    );
}

/// A Client whose handshake answer lacks `worktree-progress`, such as a 0.1.0-beta.34 one, refuses
/// an operation that counts files or names what was in use, and would lose the operation with its
/// connection, so it reads neither count nor name.
#[test]
fn a_worktree_operation_counts_files_and_names_what_is_in_use_only_to_a_peer_that_reads_it() {
    use orchbee_workbench_protocol::{
        WorkbenchWorkspaceId, WorkbenchWorktreeOutcome, WorkbenchWorktreeResult, WorktreeFileCount,
        WorktreeGitEffect, WorktreeGitError, WorktreeGitStage, WorktreeOperationFailure,
        WorktreeOperationPhase, WorktreeOperationStatus, WorktreeProgress,
        WorktreeShellRestoration, WorktreeWorkspaceDisposition,
    };
    let workspace_id = WorkbenchWorkspaceId::parse(&format!("{:032x}", 9)).unwrap();
    let answer = |status| {
        WorkbenchExecution::Response(WorkbenchResponse::WorktreeOperation(
            WorkbenchWorktreeResult {
                protocol_version: ProtocolVersion,
                request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
                operation_id: WorkbenchRequestId::parse(&format!("{:032x}", 6)).unwrap(),
                outcome: WorkbenchWorktreeOutcome::Available {
                    project_id: None,
                    attempt: 1,
                    status: Box::new(status),
                },
            },
        ))
    };
    let statuses = |files, failure: WorktreeOperationFailure| {
        let progress = |restored| WorktreeProgress {
            path: None,
            checkout: None,
            workspace: WorktreeWorkspaceDisposition::Open {
                workspace_id: workspace_id.clone(),
            },
            git_effect: WorktreeGitEffect::MayHaveChanged,
            files,
            restoration: restored,
            repository: None,
        };
        [
            answer(WorktreeOperationStatus::Pending {
                phase: WorktreeOperationPhase::Removing,
                progress: progress(None),
            }),
            answer(WorktreeOperationStatus::Failed {
                reason: failure.clone(),
                progress: progress(Some(WorktreeShellRestoration {
                    total: 1,
                    attempted: 1,
                    started: 0,
                    failed: 1,
                    unknown: 0,
                    failure: Some(failure),
                })),
                resumable: true,
            }),
        ]
    };
    let told = statuses(
        Some(WorktreeFileCount { done: 3, total: 9 }),
        WorktreeOperationFailure::FileInUse {
            path: Some("target/app.exe".into()),
            program: Some("app.exe".into()),
        },
    );
    let earlier = statuses(
        None,
        WorktreeOperationFailure::Git {
            stage: WorktreeGitStage::Mutate,
            error: WorktreeGitError::Io,
            status: None,
            diagnostics: vec![],
        },
    );
    let named = Naming {
        worktree_progress: true,
        ..Naming::default()
    };
    for (told, earlier) in told.into_iter().zip(earlier) {
        assert_eq!(named_for_client(told.clone(), named), told);
        assert_eq!(named_for_client(told, Naming::default()), earlier);
    }
}

/// A Client whose handshake answer lacks `worktree-sets` refuses an answer that names the worktrees of
/// several repositories, and is told of their Workspace as of one with a single worktree.
#[test]
fn worktrees_of_several_repositories_are_named_only_to_a_peer_that_reads_them() {
    use orchbee_workbench_protocol::{
        WorkbenchDirectoryPath, WorkbenchWorkspaceId, WorkbenchWorktreeOutcome,
        WorkbenchWorktreeResult, WorkspaceGitOutcome, WorkspaceGitResult, WorkspaceRepository,
        WorktreeMemberRemoval, WorktreeOperationStatus,
    };
    let workspace_id = WorkbenchWorkspaceId::parse(&format!("{:032x}", 9)).unwrap();
    let path = |path: &str| WorkbenchDirectoryPath::parse(path).unwrap();
    let request_id = WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap();
    let removed = |members, folder_kept| {
        WorkbenchExecution::Response(WorkbenchResponse::WorktreeOperation(
            WorkbenchWorktreeResult {
                protocol_version: ProtocolVersion,
                request_id: request_id.clone(),
                operation_id: request_id.clone(),
                outcome: WorkbenchWorktreeOutcome::Available {
                    project_id: None,
                    attempt: 1,
                    status: Box::new(WorktreeOperationStatus::Removed {
                        workspace_id: workspace_id.clone(),
                        path: path("C:/mall/topic"),
                        branch: None,
                        members,
                        folder_kept,
                    }),
                },
            },
        ))
    };
    let observed = |repositories| {
        WorkbenchExecution::Response(WorkbenchResponse::WorkspaceGit(WorkspaceGitResult {
            protocol_version: ProtocolVersion,
            request_id: request_id.clone(),
            session_id: SessionId::parse(&format!("{:032x}", 8)).unwrap(),
            workspace_id: workspace_id.clone(),
            outcome: WorkspaceGitOutcome::Observed {
                workbench_revision: WorkbenchRevision::new(1),
                branch: Some("topic".into()),
                divergence: None,
                changes: None,
                repositories,
            },
        }))
    };
    let told = [
        removed(
            vec![WorktreeMemberRemoval {
                path: path("C:/mall/topic/web"),
                branch: None,
            }],
            true,
        ),
        observed(vec![WorkspaceRepository {
            folder: "web".into(),
            branch: Some("topic".into()),
            divergence: None,
            changes: None,
        }]),
    ];
    let earlier = [removed(vec![], false), observed(vec![])];
    let named = Naming {
        worktree_sets: true,
        ..Naming::default()
    };
    for (told, earlier) in told.into_iter().zip(earlier) {
        assert_eq!(named_for_client(told.clone(), named), told);
        assert_eq!(named_for_client(told, Naming::default()), earlier);
    }
}

/// A Client whose handshake answer lacks `worktree-repositories` refuses a settings snapshot with a
/// member it does not know, and would lose every setting with it.
#[test]
fn a_settings_snapshot_names_repositories_only_to_a_client_that_reads_them() {
    use orchbee_workbench_protocol::{SettingsOutcome, SettingsResult, WorktreeRepositorySettings};

    let mut told = orchbee_local_runtime::settings_snapshot(
        &orchbee_local_runtime::UserSettingsLoad::default(),
        1,
    );
    told.worktree_repositories = Some(vec![WorktreeRepositorySettings {
        root: "~/code/example".into(),
        directory: orchbee_workbench_protocol::WorkbenchDirectoryPath::parse("/code/example")
            .unwrap(),
        base: None,
        path: None,
        after_create: vec!["echo marker".into()],
    }]);
    let mut earlier = told.clone();
    earlier.worktree_repositories = None;
    let answer = |outcome| {
        WorkbenchExecution::Response(WorkbenchResponse::Settings(SettingsResult {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 8)).unwrap(),
            outcome,
        }))
    };
    let named = Naming {
        worktree_repositories: true,
        ..Naming::default()
    };
    for outcome in [
        (|snapshot| SettingsOutcome::Current { snapshot }) as fn(_) -> _,
        |snapshot| SettingsOutcome::Edited {
            snapshot,
            changed: true,
        },
    ] {
        let told = answer(outcome(Box::new(told.clone())));
        assert_eq!(named_for_client(told.clone(), named), told);
        assert_eq!(
            named_for_client(told, Naming::default()),
            answer(outcome(Box::new(earlier.clone())))
        );
    }
}

/// An Agent catalog names a provider that joined it after a release sealed it, such as Doubao CLI,
/// only to a Client whose handshake answer lists that provider's capability: one such as
/// 0.1.0-beta.30 refuses a catalog with a provider it does not know, so it reads the rows and Recent
/// list of every other provider, as its own release published them.
#[test]
fn an_agent_catalog_names_a_later_provider_only_to_a_client_that_negotiated_it() {
    use orchbee_workbench_protocol::{
        AgentCatalogEntry, AgentCatalogEntryState, AgentCatalogLookup, AgentCatalogLookupStatus,
        AgentCatalogOutcome, AgentCatalogResult, AgentStartSelector, NEGOTIATED_AGENT_PROVIDER_IDS,
        WorkbenchAgentCatalog,
    };
    let answer = |keep: &dyn Fn(&AgentStartSelector) -> bool| {
        WorkbenchExecution::Response(WorkbenchResponse::AgentCatalog(AgentCatalogResult {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 8)).unwrap(),
            outcome: AgentCatalogOutcome::Current {
                catalog: WorkbenchAgentCatalog {
                    revision: WorkbenchRevision::new(3),
                    startable: true,
                    lookup: AgentCatalogLookup {
                        status: AgentCatalogLookupStatus::Complete,
                        checked_at: Some(1),
                    },
                    recent: ["doubao", "codex"]
                        .into_iter()
                        .filter_map(AgentStartSelector::parse)
                        .filter(keep)
                        .collect(),
                    agents: AgentStartSelector::all()
                        .filter(keep)
                        .map(|provider_id| AgentCatalogEntry {
                            provider_id,
                            product_name: "Agent".into(),
                            command: provider_id.agent().executable().into(),
                            state: AgentCatalogEntryState::Found,
                        })
                        .collect(),
                },
            },
        }))
    };
    let earlier = |provider: &AgentStartSelector| {
        !NEGOTIATED_AGENT_PROVIDER_IDS.contains(&provider.agent().id())
    };
    let named = Naming {
        agent_provider_doubao: true,
        ..Naming::default()
    };
    assert_eq!(
        named_for_client(answer(&|_| true), named),
        answer(&|_| true)
    );
    assert_eq!(
        named_for_client(answer(&|_| true), Naming::default()),
        answer(&earlier)
    );
}

/// A Presentation names an Agent start failure of a provider that joined the catalog after a
/// release sealed it, such as Doubao CLI, only to a Client whose handshake answer lists that
/// provider's capability: one such as 0.1.0-beta.30 refuses a projection that names a provider it
/// does not know, so it reads that Presentation without the failure, and every other failure stays.
#[test]
fn an_agent_start_failure_names_a_later_provider_only_to_a_client_that_negotiated_it() {
    use orchbee_workbench_protocol::{
        Navigation, Snapshot, WorkbenchSnapshotOutcome, WorkbenchSnapshotResult,
    };
    // A split whose first Panel's terminal failed to start Doubao CLI and whose second Panel's
    // failed to start Codex.
    let snapshot = |doubao: bool| {
        let presentation = |id: char, provider: Option<&str>| {
            let mut presentation = serde_json::json!({
                "binding": {
                    "terminalId": id.to_string().repeat(32),
                    "workerId": "b".repeat(32),
                },
                "customLabel": null,
                "label": "Shell",
                "presentationId": id.to_string().repeat(32),
            });
            if let Some(provider) = provider {
                presentation["agentStartFailure"] =
                    serde_json::json!({ "at": 1, "providerId": provider, "reason": "not-found" });
            }
            presentation
        };
        let panel = |id: char, primary| {
            serde_json::json!({
                "childPresentations": [],
                "kind": "panel",
                "panelId": id.to_string().repeat(32),
                "primaryPresentation": primary,
            })
        };
        let context = serde_json::from_value(serde_json::json!({
            "groups": [],
            "tabs": [{
                "groupId": null,
                "label": "Shell",
                "pinned": false,
                "root": {
                    "children": [
                        {
                            "node": panel('1', presentation('a', doubao.then_some("doubao"))),
                            "slotId": "6".repeat(32),
                        },
                        {
                            "node": panel('2', presentation('c', Some("codex"))),
                            "slotId": "5".repeat(32),
                        },
                    ],
                    "kind": "split",
                    "orientation": "horizontal",
                    "splitId": "7".repeat(32),
                },
                "tabId": "8".repeat(32),
            }],
            "terminalContextId": "3".repeat(32),
        }))
        .unwrap();
        WorkbenchExecution::Response(WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
            outcome: WorkbenchSnapshotOutcome::Available {
                snapshot: Snapshot {
                    navigation: Navigation {
                        directories: Vec::new(),
                        projects: Vec::new(),
                        workspaces: Vec::new(),
                        workspace_order: Vec::new(),
                        project_order: Vec::new(),
                        browser_profiles: Vec::new(),
                    },
                    protocol_version: ProtocolVersion,
                    revision: WorkbenchRevision::new(2),
                    session_id: SessionId::parse(&format!("{:032x}", 8)).unwrap(),
                    terminal_contexts: vec![context],
                },
            },
        }))
    };
    let earlier = Naming {
        launch_failure_cause: true,
        ended_before_restart: true,
        ..Naming::default()
    };
    let named = Naming {
        agent_provider_doubao: true,
        ..earlier
    };
    assert_eq!(named_for_client(snapshot(true), named), snapshot(true));
    assert_eq!(named_for_client(snapshot(true), earlier), snapshot(false));
}

/// A process identity or screen explanation names a provider that joined the catalog after a
/// release sealed it, such as Doubao CLI, only to a Client whose handshake answer lists that
/// provider's capability. Any other Client reads the answer its own release gave a process it did
/// not recognize: no Agent and no anchor in an identity, and an unavailable explanation.
#[test]
fn an_identity_or_explanation_names_a_later_provider_only_to_a_client_that_negotiated_it() {
    use orchbee_workbench_protocol::PanelAgentResult;
    let binding = serde_json::json!({
        "presentationId": "3".repeat(32),
        "generation": "4".repeat(32),
        "hostEpoch": "5".repeat(32),
        "hostTerminalId": "6".repeat(32),
    });
    let answer = |outcome: serde_json::Value| {
        WorkbenchExecution::Response(WorkbenchResponse::PanelAgent(
            serde_json::from_value::<PanelAgentResult>(serde_json::json!({
                "protocolVersion": 1,
                "requestId": "1".repeat(32),
                "sessionId": "2".repeat(32),
                "outcome": outcome,
            }))
            .unwrap(),
        ))
    };
    let identified = |identity: serde_json::Value, anchor: serde_json::Value| {
        answer(serde_json::json!({
            "kind": "identified",
            "workbenchRevision": "7",
            "binding": binding,
            "identity": identity,
            "anchor": anchor,
        }))
    };
    let explained = |agent: &str, identity: serde_json::Value| {
        answer(serde_json::json!({
            "kind": "explained",
            "workbenchRevision": "1",
            "reportRevision": "2",
            "explanation": {
                "binding": binding,
                "view": {
                    "agent": "Custom Team",
                    "state": "working",
                    "authoritySource": null,
                    "message": null,
                },
                "explanation": {
                    "agent": agent,
                    "state": "unknown",
                    "manifestSource": null,
                    "manifestVersion": null,
                    "matchedRule": null,
                    "visibleIdle": false,
                    "visibleBlocker": false,
                    "visibleWorking": false,
                    "skipStateUpdate": false,
                    "skippedUpdateReason": null,
                    "fallbackReason": "no-matching-state-evidence",
                    "evaluatedRules": [],
                },
                "sample": {
                    "frameSequence": "2",
                    "frameGeneration": "1",
                    "frameRevision": "0",
                    "rootPid": 123,
                    "agentPid": 456,
                },
                "identity": identity,
            },
        }))
    };
    let agent = |provider: &str| serde_json::json!({ "result": "agent", "providerId": provider, "grade": "recognized" });
    let anchor = |provider: &str| serde_json::json!({ "pid": 4242, "providerId": provider });
    let none = serde_json::json!({ "result": "none" });
    let settling = serde_json::json!({ "result": "unknown", "reason": "settling" });
    let unavailable = answer(serde_json::json!({ "kind": "failed", "reason": "unavailable" }));
    let named = Naming {
        agent_provider_doubao: true,
        ..Naming::default()
    };
    for (every, earlier) in [
        (
            identified(agent("doubao"), anchor("doubao")),
            identified(none.clone(), serde_json::Value::Null),
        ),
        (
            identified(settling.clone(), anchor("doubao")),
            identified(settling, serde_json::Value::Null),
        ),
        (
            identified(agent("codex"), anchor("codex")),
            identified(agent("codex"), anchor("codex")),
        ),
        (explained("doubao", agent("doubao")), unavailable),
        (
            explained("codex", agent("doubao")),
            explained("codex", none),
        ),
        (
            explained("codex", agent("claude-code")),
            explained("codex", agent("claude-code")),
        ),
    ] {
        assert_eq!(named_for_client(every.clone(), named), every);
        assert_eq!(named_for_client(every, Naming::default()), earlier);
    }
}

/// A Client whose handshake answer lacks `agent-state-since` decodes a state checkpoint only
/// without `displayStateSince`, so it reads each checkpoint without it; one that lists it reads
/// when the display state began.
#[test]
fn a_state_checkpoint_says_when_its_state_began_only_to_a_client_that_negotiated_it() {
    use orchbee_workbench_protocol::PanelAgentResult;
    let states = |since: Option<u64>| {
        let mut snapshot = serde_json::json!({
            "binding": {
                "presentationId": "3".repeat(32),
                "generation": "4".repeat(32),
                "hostEpoch": "5".repeat(32),
                "hostTerminalId": "6".repeat(32),
            },
            "sequence": "2",
            "agent": "codex",
            "state": "working",
        });
        if let Some(since) = since {
            snapshot["displayStateSince"] = since.into();
        }
        WorkbenchExecution::Response(WorkbenchResponse::PanelAgent(
            serde_json::from_value::<PanelAgentResult>(serde_json::json!({
                "protocolVersion": 1,
                "requestId": "1".repeat(32),
                "sessionId": "2".repeat(32),
                "outcome": {
                    "kind": "states",
                    "workbenchRevision": "7",
                    "reportRevision": "8",
                    "presentations": [
                        { "presentationId": "3".repeat(32), "snapshot": snapshot },
                        { "presentationId": "9".repeat(32), "snapshot": null },
                    ],
                },
            }))
            .unwrap(),
        ))
    };
    let named = Naming {
        agent_state_since: true,
        ..Naming::default()
    };
    let timed = states(Some(1_766_000_000_000));
    assert_eq!(named_for_client(timed.clone(), named), timed);
    assert_eq!(named_for_client(timed, Naming::default()), states(None));
}
