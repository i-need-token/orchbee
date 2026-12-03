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
