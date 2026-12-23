//! Local transport witnesses prove that incomplete or drifting reads never establish a target set.
use super::*;
use crate::local_client::OwnedCancellation;
use orchbee_agent_observation_protocol::{
    AgentListOutcomeEnvelope, AgentRequest, AgentResult, read_agent_request, write_agent_result,
};
use orchbee_local_client_protocol::{LocalClientMessage, read_message, write_message};
use orchbee_local_ipc::LocalStream;
use orchbee_workbench_client::test_support::local_client::server::FakeServer;
use orchbee_workbench_client::test_support::machine_agents::state_checkpoint;
use orchbee_workbench_protocol::{
    PanelAgentAction, PanelAgentOutcome, PanelAgentResult, PanelAgentRow, PanelAgentView,
    PresentationAgentRow, ProtocolVersion, TerminalAgentStateRow, WorkbenchRequest,
    WorkbenchResponse, WorkbenchSnapshotOutcome, WorkbenchSnapshotResult, read_workbench_request,
    write_workbench_response,
};
use std::{io, io::Read, num::NonZeroU64, time::Duration};

#[derive(Clone, Copy, Debug)]
enum Case {
    Stable,
    /// Nothing serves the terminals, one of which last reported an Agent.
    Unserved,
    /// One terminal is left unserved beside the others.
    Gone,
    Denied,
    EmptyContinuation,
    Duplicate,
    PageDrift,
    PartialPhysical,
    PhysicalDrift,
    CanonicalDrift,
    ReportDrift,
    WorkbenchDrift,
}
fn accept(stream: &mut LocalStream) -> io::Result<()> {
    orchbee_workbench_client::test_support::local_client::handshake::answer_offer(stream)?;
    assert!(matches!(
        read_message(stream).map_err(io::Error::other)?,
        LocalClientMessage::ClientHello
    ));
    write_message(
        stream,
        &LocalClientMessage::ClientAccepted {
            generation: NonZeroU64::new(1).unwrap(),
        },
    )
    .map_err(io::Error::other)
}
fn list(stream: &mut LocalStream, outcome: AgentListOutcome, continued: bool) -> io::Result<()> {
    let AgentRequest::Read(AgentReadRequest::List {
        request_id,
        include_ended,
        limit,
        cursor,
    }) = read_agent_request(stream).map_err(io::Error::other)?
    else {
        panic!("only canonical list reads are allowed");
    };
    assert!(!include_ended);
    assert_eq!(limit, AgentSafeInteger::new(100));
    assert_eq!(cursor.is_some(), continued);
    write_agent_result(
        stream,
        &AgentResult::Read(AgentReadResult::List {
            request_id,
            result: AgentListOutcomeEnvelope { outcome },
        }),
    )
    .map_err(io::Error::other)
}
fn listed(revision: u64, continued: bool, empty: bool) -> AgentListOutcome {
    AgentListOutcome::Listed {
        revision: AgentSafeInteger::new(revision),
        next_cursor: continued.then(|| AgentListCursor::parse(
            "v1.abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456.abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ"
        ).unwrap()),
        items: if empty {
            Vec::new()
        } else {
            vec![crate::agent_projection::tests::summary("canonical", 12, "codex")]
        },
    }
}
fn states(stream: &mut LocalStream, case: Case, fence: bool) -> io::Result<()> {
    let WorkbenchRequest::PanelAgent(request) =
        read_workbench_request(stream).map_err(io::Error::other)?
    else {
        panic!("only physical state reads are allowed");
    };
    let PanelAgentAction::States { presentation_ids } = request.action else {
        panic!("no Agent effect is allowed");
    };
    assert_eq!(presentation_ids.len(), if fence { 0 } else { 4 });
    let mut presentations = presentation_ids
        .into_iter()
        .map(|id| {
            let n = u64::from_str_radix(id.as_str(), 16).unwrap();
            let served = match case {
                Case::Unserved => false,
                Case::Gone => n != REPORTED,
                _ => true,
            };
            TerminalAgentStateRow {
                presentation_id: id,
                snapshot: served.then(|| crate::agent_projection::tests::state(n, None)),
            }
        })
        .collect::<Vec<_>>();
    if matches!(case, Case::PartialPhysical) && !fence {
        presentations.pop();
    }
    write_workbench_response(
        stream,
        &WorkbenchResponse::PanelAgent(PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome: PanelAgentOutcome::States {
                workbench_revision: WorkbenchRevision::new(
                    if matches!(case, Case::PhysicalDrift) {
                        2
                    } else {
                        1
                    },
                ),
                report_revision: WorkbenchRevision::new(
                    if fence && matches!(case, Case::ReportDrift) {
                        8
                    } else {
                        7
                    },
                ),
                presentations,
            },
        }),
    )
    .map_err(io::Error::other)
}
/// The terminal that last reported an Agent in [`Case::Unserved`] and is gone in [`Case::Gone`].
const REPORTED: u64 = 22;

/// Answers the read of the unserved terminals' last reports.
fn last_reports(stream: &mut LocalStream) -> io::Result<()> {
    let WorkbenchRequest::PanelAgent(request) =
        read_workbench_request(stream).map_err(io::Error::other)?
    else {
        panic!("only the last reports are read here");
    };
    let PanelAgentAction::ReadPresentations { presentation_ids } = request.action else {
        panic!("no Agent effect is allowed");
    };
    let placements = state_checkpoint(Vec::new()).placements;
    assert_eq!(presentation_ids.len(), placements.len());
    let presentations = (placements.into_iter())
        .map(|placement| {
            let reported = u64::from_str_radix(placement.member.as_str(), 16) == Ok(REPORTED);
            PresentationAgentRow {
                presentation_id: placement.member,
                panel: PanelAgentRow {
                    panel_id: placement.panel,
                    binding: Some(placement.terminal),
                    report: Some(PanelAgentView {
                        agent: reported.then(|| "claude".to_owned()),
                        ..PanelAgentView::default()
                    }),
                },
            }
        })
        .collect::<Vec<_>>();
    write_workbench_response(
        stream,
        &WorkbenchResponse::PanelAgent(PanelAgentResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            session_id: request.session_id,
            outcome: PanelAgentOutcome::PresentationsRead {
                workbench_revision: WorkbenchRevision::new(1),
                report_revision: WorkbenchRevision::new(7),
                presentations,
            },
        }),
    )
    .map_err(io::Error::other)
}
fn snapshot(stream: &mut LocalStream, revision: u64) -> io::Result<()> {
    let WorkbenchRequest::SnapshotRead(request) =
        read_workbench_request(stream).map_err(io::Error::other)?
    else {
        panic!("only a topology read is allowed");
    };
    let mut snapshot = orchbee_workbench_client::test_support::machine_agents::fixture();
    snapshot.revision = WorkbenchRevision::new(revision);
    write_workbench_response(
        stream,
        &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            outcome: WorkbenchSnapshotOutcome::Available { snapshot },
        }),
    )
    .map_err(io::Error::other)
}
fn peer(case: Case) -> io::Result<FakeServer> {
    FakeServer::start(move |mut stream| {
        accept(&mut stream)?;
        if matches!(case, Case::Denied) {
            return list(
                &mut stream,
                AgentListOutcome::Rejected {
                    reason: AgentListRejectionReason::ReadDenied,
                },
                false,
            );
        }
        if matches!(case, Case::EmptyContinuation) {
            return list(&mut stream, listed(2, true, true), false);
        }
        if matches!(case, Case::Duplicate | Case::PageDrift) {
            list(&mut stream, listed(2, true, false), false)?;
            return list(
                &mut stream,
                listed(
                    if matches!(case, Case::PageDrift) {
                        3
                    } else {
                        2
                    },
                    false,
                    false,
                ),
                true,
            );
        }
        list(&mut stream, listed(2, false, false), false)?;
        states(&mut stream, case, false)?;
        if matches!(case, Case::PartialPhysical) {
            return Ok(());
        }
        if matches!(case, Case::PhysicalDrift) {
            // The physical read outran the snapshot; only a topology read classifies it.
            return snapshot(&mut stream, 2);
        }
        if matches!(case, Case::Unserved) {
            last_reports(&mut stream)?;
        }
        list(
            &mut stream,
            listed(
                if matches!(case, Case::CanonicalDrift) {
                    3
                } else {
                    2
                },
                false,
                false,
            ),
            false,
        )?;
        if matches!(case, Case::CanonicalDrift) {
            return Ok(());
        }
        states(&mut stream, case, true)?;
        if matches!(case, Case::ReportDrift) {
            return Ok(());
        }
        snapshot(
            &mut stream,
            if matches!(case, Case::WorkbenchDrift) {
                2
            } else {
                1
            },
        )
    })
}
#[test]
fn complete_read_requires_both_sources_and_all_revision_fences() -> io::Result<()> {
    for (case, expected) in [
        (Case::Stable, None),
        (Case::Unserved, None),
        (Case::Gone, None),
        (Case::Denied, Some(Error::Denied)),
        (Case::EmptyContinuation, Some(Error::Invalid)),
        (Case::Duplicate, Some(Error::Invalid)),
        (Case::PageDrift, Some(Error::Changed)),
        (Case::PartialPhysical, Some(Error::Unavailable)),
        (Case::PhysicalDrift, Some(Error::Changed)),
        (Case::CanonicalDrift, Some(Error::Changed)),
        (Case::ReportDrift, Some(Error::Changed)),
        (Case::WorkbenchDrift, Some(Error::Changed)),
    ] {
        let peer = peer(case)?;
        let deadline = Instant::now() + Duration::from_secs(3);
        let mut client = LocalClient::connect_before(
            peer.endpoint(),
            &orchbee_workbench_client::test_support::local_client::handshake::offer(),
            deadline,
        )
        .map_err(io::Error::other)?;
        let result = read(
            &mut client,
            &orchbee_workbench_client::test_support::machine_agents::fixture(),
            false,
            |_| true,
            deadline,
            OwnedCancellation::new().unwrap().borrow(),
        );
        match expected {
            Some(error) => assert_eq!(result.unwrap_err(), error, "{case:?}"),
            None => {
                let checkpoint = result.unwrap();
                // Each source, and whether its Agent has its place in the Workbench.
                let rows = (checkpoint.rows.iter())
                    .map(|row| (row.source(), row.placement.is_some()))
                    .collect::<Vec<_>>();
                let expected = match case {
                    Case::Unserved => vec![("last-heard", true), ("canonical", false)],
                    _ => vec![("canonical", true)],
                };
                assert_eq!(rows, expected, "{case:?}");
            }
        }
        drop(client);
        peer.finish()?;
    }
    Ok(())
}
#[test]
fn expired_and_cancelled_reads_have_no_source_or_effect_requests() -> io::Result<()> {
    for cancelled in [false, true] {
        let peer = FakeServer::start(|mut stream| {
            accept(&mut stream)?;
            assert_eq!(stream.read(&mut [0])?, 0);
            Ok(())
        })?;
        let deadline = Instant::now() + Duration::from_secs(3);
        let mut client = LocalClient::connect_before(
            peer.endpoint(),
            &orchbee_workbench_client::test_support::local_client::handshake::offer(),
            deadline,
        )
        .map_err(io::Error::other)?;
        let cancel = OwnedCancellation::new()?;
        if cancelled {
            cancel.cancel();
        }
        let result = read(
            &mut client,
            &orchbee_workbench_client::test_support::machine_agents::fixture(),
            false,
            |_| true,
            if cancelled { deadline } else { Instant::now() },
            cancel.borrow(),
        );
        assert_eq!(
            result.unwrap_err(),
            if cancelled {
                Error::Cancelled
            } else {
                Error::Timeout
            }
        );
        drop(client);
        peer.finish()?;
    }
    Ok(())
}

#[test]
fn cancellation_and_deadline_interrupt_an_inflight_source_without_retry() -> io::Result<()> {
    use std::sync::Arc;
    for cancelled in [false, true] {
        let cancel = Arc::new(OwnedCancellation::new().unwrap());
        let server_cancel = Arc::clone(&cancel);
        let peer = FakeServer::start(move |mut stream| {
            accept(&mut stream)?;
            assert!(matches!(
                read_agent_request(&mut stream).map_err(io::Error::other)?,
                AgentRequest::Read(AgentReadRequest::List { .. })
            ));
            if cancelled {
                server_cancel.cancel();
            }
            // No answer is sent. The original admission must close without a
            // second source request or any operation after interruption.
            assert_eq!(stream.read(&mut [0])?, 0);
            Ok(())
        })?;
        let admission = Instant::now() + Duration::from_secs(3);
        let mut client = LocalClient::connect_before(
            peer.endpoint(),
            &orchbee_workbench_client::test_support::local_client::handshake::offer(),
            admission,
        )
        .map_err(io::Error::other)?;
        let deadline = if cancelled {
            admission
        } else {
            Instant::now() + Duration::from_millis(100)
        };
        let result = read(
            &mut client,
            &orchbee_workbench_client::test_support::machine_agents::fixture(),
            false,
            |_| true,
            deadline,
            cancel.borrow(),
        );
        assert_eq!(
            result.unwrap_err(),
            if cancelled {
                Error::Cancelled
            } else {
                Error::Timeout
            }
        );
        drop(client);
        peer.finish()?;
    }
    Ok(())
}
