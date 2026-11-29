use super::super::{Naming, WorkbenchExecution, named_for_client};
use orchbee_workbench_protocol::{
    ProtocolVersion, SessionId, TerminalRuntimeMachine, TerminalRuntimeMachineState,
    TerminalRuntimeOutcome, TerminalRuntimeResult, TerminalRuntimeState,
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

/// A Client whose handshake answer lacks `terminal-runtime-machines` refuses a runtime that names
/// machines, which would leave it without the Session's state; one that lists it reads them.
#[test]
fn a_runtime_names_machines_only_to_a_client_that_negotiated_them() {
    let runtime = |machines| {
        WorkbenchExecution::Response(WorkbenchResponse::TerminalRuntime(TerminalRuntimeResult {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
            session_id: SessionId::parse(&format!("{:032x}", 8)).unwrap(),
            outcome: TerminalRuntimeOutcome::Current {
                runtime: WorkbenchTerminalRuntime {
                    revision: WorkbenchRevision::new(2),
                    state: TerminalRuntimeState::Serving,
                    machines,
                },
            },
        }))
    };
    let named = Some(vec![TerminalRuntimeMachine {
        machine: WorkbenchMachineId::parse(&format!("{:032x}", 9)).unwrap(),
        state: TerminalRuntimeMachineState::Disconnected,
    }]);
    let negotiated = Naming {
        runtime_machines: true,
        ..Naming::default()
    };
    assert_eq!(
        named_for_client(runtime(named.clone()), negotiated),
        runtime(named.clone())
    );
    assert_eq!(
        named_for_client(runtime(named), Naming::default()),
        runtime(None)
    );
}
