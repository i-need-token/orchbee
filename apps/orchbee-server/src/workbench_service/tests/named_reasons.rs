use super::super::{NamedReasons, WorkbenchExecution, named_for_client};
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchCommandOutcome as Outcome, WorkbenchCommandResult,
    WorkbenchCommandUnavailableReason as Reason, WorkbenchRequestId, WorkbenchResponse,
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
    let every = NamedReasons {
        terminal_limit: true,
        machine_disconnected: true,
    };
    for (reason, named, older) in [
        (
            Reason::TerminalLimitReached,
            NamedReasons {
                terminal_limit: true,
                ..NamedReasons::default()
            },
            Reason::ServerBusy,
        ),
        (
            Reason::MachineDisconnected,
            NamedReasons {
                machine_disconnected: true,
                ..NamedReasons::default()
            },
            Reason::NoCompatibleWorker,
        ),
    ] {
        assert_eq!(
            named_for_client(unavailable(reason), named),
            unavailable(reason)
        );
        assert_eq!(
            named_for_client(unavailable(reason), NamedReasons::default()),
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
        for named in [NamedReasons::default(), every] {
            assert_eq!(
                named_for_client(unavailable(reason), named),
                unavailable(reason)
            );
        }
    }
    for named in [NamedReasons::default(), every] {
        assert_eq!(
            named_for_client(WorkbenchExecution::OutcomeUnknown, named),
            WorkbenchExecution::OutcomeUnknown
        );
    }
}
