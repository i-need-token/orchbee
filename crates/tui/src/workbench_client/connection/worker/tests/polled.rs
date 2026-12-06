//! The worker on the turns of a host without threads, over a carrier that the scripted Server
//! answers before each exchange returns.

use super::memory::{MemoryServer, TestClock};
use super::setup::{IDENTITY_SEED, TestResult, fixture_geometry, snapshot, test_error};
use crate::workbench_client::connection::{ClientConnection, SessionCarrier};
use crate::workbench_client::mailbox::{CommandMailbox, WorkerEvent};
use crate::workbench_state::CarrierFailure;
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchRequest, WorkbenchResponse, WorkbenchSnapshotOutcome,
    WorkbenchSnapshotResult, read_workbench_request, write_workbench_response,
};
use std::{
    io::{self, Read},
    sync::{Arc, atomic::AtomicU64},
    time::Duration,
};

/// A turn runs the worker until it waits on its mailbox, and a turn with nothing new leaves it
/// waiting. A join ends the waiting worker and returns its evidence while the clock stands still.
#[test]
fn a_polled_worker_runs_on_the_client_turns_and_ends_at_join_without_time_passing() -> TestResult {
    let geometry = fixture_geometry()?;
    let server = MemoryServer::start(|mut stream| {
        let WorkbenchRequest::SnapshotRead(intent) =
            read_workbench_request(&mut stream).map_err(io::Error::other)?
        else {
            return Err(io::Error::other("the startup reads the Workbench first"));
        };
        write_workbench_response(
            &mut stream,
            &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                protocol_version: ProtocolVersion,
                request_id: intent.request_id,
                outcome: WorkbenchSnapshotOutcome::Available {
                    snapshot: snapshot(2, 1),
                },
            }),
        )
        .map_err(io::Error::other)?;
        // The worker waits for the UI's answer to Bootstrap and sends nothing more.
        let mut trailing = [0];
        if stream.read(&mut trailing)? != 0 {
            return Err(io::Error::other("nothing follows the read"));
        }
        Ok(())
    })?;
    // The clock never moves: no turn and no join may wait for time.
    let clock = TestClock::adjustable(Arc::new(AtomicU64::new(0)));
    let mut carrier = server.connect(clock.clone())?;
    carrier.set_submission_ceiling(clock.now().checked_add(Duration::from_secs(50)));
    let mailbox = Arc::new(CommandMailbox::new(IDENTITY_SEED, geometry));
    let mut connection = super::memory::polled(carrier, geometry, Arc::clone(&mailbox));

    connection.turn();
    let (_, event) = mailbox
        .take_event_before(&clock)
        .map_err(|error| test_error(&format!("Bootstrap was not taken: {error:?}")))?
        .ok_or_else(|| test_error("the first turn publishes Bootstrap"))?
        .into_parts();
    assert!(matches!(event, WorkerEvent::Bootstrap { .. }));
    connection.turn();
    assert_eq!(mailbox.is_closed(), None);

    connection.request_stop();
    assert!(connection.join().is_some());
    assert_eq!(mailbox.is_closed(), Some(CarrierFailure::Closed));
    server.finish()?;
    Ok(())
}
