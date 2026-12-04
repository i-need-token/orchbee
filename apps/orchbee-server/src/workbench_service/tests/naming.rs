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
        runtime_stops: true,
        unbounded_children: true,
        terminal_focus: true,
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
    let panel = |panel: u32, children: std::ops::Range<u32>| PanelNode::Panel {
        child_presentations: children.map(presentation).collect(),
        panel_id: WorkbenchPanelId::parse(&id(panel)).unwrap(),
        primary_presentation: presentation(panel + 1000),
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
