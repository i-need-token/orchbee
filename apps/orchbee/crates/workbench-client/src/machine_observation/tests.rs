use super::*;
use crate::machines::ProfileId;
use crate::{
    local_client::test_support::server::FakeServer,
    machine_agents::{Checkpoint, test_support::checkpoint, tests::accept},
};
use orchbee_tui::machine_observation::schedule::SAMPLE_INTERVAL;
use orchbee_workbench_protocol::{ProtocolVersion, SnapshotReadIntent, WorkbenchSnapshotOutcome};
use std::{io, thread, time::Duration};
fn id(n: u64) -> String {
    format!("{n:032x}")
}
fn source_connection() -> io::Result<Connection> {
    // The scheduler seam never reconnects; this admission supplies a real owned origin.
    let peer = FakeServer::start(|mut stream| accept(&mut stream))?;
    let client = LocalClient::connect_before(
        peer.endpoint(),
        &crate::local_client::test_support::handshake::offer(),
        Instant::now() + Duration::from_secs(3),
    )
    .map_err(io::Error::other)?;
    let source = Connection::from_origin(client.origin(), client.operation_clock());
    drop(client);
    peer.finish()?;
    Ok(source)
}
fn sources(connection: &Connection, count: usize) -> Vec<Source> {
    (0..count)
        .map(|n| Source {
            choice: Choice::Remote(ProfileId::parse(&id(n as u64 + 1)).unwrap()),
            connection: connection.clone(),
        })
        .collect()
}
fn completed(at: Instant) -> Job<Checkpoint> {
    let task = thread::spawn(move || Completed {
        at,
        rows: Ok(checkpoint(Vec::new())),
    });
    let cutoff = Instant::now() + Duration::from_secs(3);
    while !task.is_finished() {
        assert!(Instant::now() < cutoff);
        thread::yield_now();
    }
    Job {
        cancel: Arc::new(OwnedCancellation::new().unwrap()),
        task: BackgroundThread::adopt(task),
    }
}
fn failed(at: Instant) -> Job<Checkpoint> {
    let task = thread::spawn(move || Completed { at, rows: Err(()) });
    let cutoff = Instant::now() + Duration::from_secs(3);
    while !task.is_finished() {
        assert!(Instant::now() < cutoff);
        thread::yield_now();
    }
    Job {
        cancel: Arc::new(OwnedCancellation::new().unwrap()),
        task: BackgroundThread::adopt(task),
    }
}
#[test]
fn a_failed_refresh_keeps_a_sampled_checkpoint_until_it_ages_out() -> io::Result<()> {
    let connection = source_connection()?;
    let now = Instant::now();
    let source = || sources(&connection, 1);
    let mut collector = Collector::<Checkpoint>::default();
    collector.sample_external_sources(true);
    // With nothing to keep, a failed first read is unavailable rather than an empty list.
    collector.tick_with_start(source(), now, |_, _| Ok(failed(now)));
    let first = collector.tick_with_start(source(), now, |_, _| panic!("recovery backoff"));
    assert_eq!(first[0].1, Observation::Unavailable);
    // Recovery succeeds; this is the checkpoint the later failures must keep presenting.
    let recovery = now + Duration::from_secs(1);
    collector.tick_with_start(source(), recovery, |_, _| Ok(completed(recovery)));
    let ready = collector.tick_with_start(source(), recovery, |_, _| panic!("cooldown"));
    assert!(matches!(ready[0].1, Observation::Ready(_)));
    let mut retry = recovery + SAMPLE_INTERVAL;
    while retry < recovery + FRESH_FOR {
        collector.tick_with_start(source(), retry, |_, _| Ok(failed(retry)));
        let held = collector.tick_with_start(source(), retry, |_, _| panic!("recovery backoff"));
        assert_eq!(held[0].1, ready[0].1);
        retry = collector.entries[0]
            .next
            .expect("failure schedules recovery");
    }
    // Only the age withdraws it.
    let age = recovery + FRESH_FOR;
    assert_eq!(
        collector.tick_with_start(source(), age, |_, _| Ok(failed(age)))[0].1,
        ready[0].1
    );
    let expired = age + Duration::from_secs(1);
    assert_eq!(
        collector.tick_with_start(source(), expired, |_, _| Ok(failed(expired)))[0].1,
        Observation::Unavailable
    );
    Ok(())
}
#[test]
fn a_commit_rereads_canonical_state_and_only_the_cooldown_samples() -> io::Result<()> {
    let connection = source_connection()?;
    let now = Instant::now();
    let source = || sources(&connection, 1);
    let mut collector = Collector::<Checkpoint>::default();
    collector.sample_external_sources(true);
    let mut reads = Vec::new();
    collector.tick_split_with_start(source(), now, |_, _, sampling| {
        reads.push(sampling);
        Ok(completed(now))
    });
    assert_eq!(reads, [true], "a fresh baseline reads everything");
    collector.tick_split_with_start(source(), now, |_, _, _| panic!("cooldown"));
    let cooldown = now + SAMPLE_INTERVAL;
    assert_eq!(collector.entries[0].next, Some(cooldown));
    // Commits arrive faster than the cooldown: each rereads canonical state and none postpones
    // the sampled read, however long they keep coming.
    for offset in [100, 900, 1900] {
        let at = now + Duration::from_millis(offset);
        collector.entries[0].changed = true;
        collector.tick_split_with_start(source(), at, |_, _, sampling| {
            reads.push(sampling);
            Ok(completed(at))
        });
        collector.tick_split_with_start(source(), at, |_, _, _| panic!("no change, no read"));
        assert_eq!(collector.entries[0].next, Some(cooldown));
    }
    assert_eq!(reads, [true, false, false, false]);
    // A sampled read that took a second stretches its own cooldown to three times that.
    collector.entries[0].changed = true;
    collector.tick_split_with_start(source(), cooldown, |_, _, sampling| {
        reads.push(sampling);
        Ok(completed(cooldown + Duration::from_secs(1)))
    });
    assert_eq!(reads[4..], [true]);
    assert!(
        !collector.entries[0].changed,
        "a sampled read is also canonical"
    );
    let finished = cooldown + Duration::from_secs(1);
    collector.tick_split_with_start(source(), finished, |_, _, _| panic!("cooldown"));
    assert_eq!(
        collector.entries[0].next,
        Some(finished + Duration::from_secs(3))
    );
    // A read at its whole five-second budget still gets replaced before the checkpoint ages out.
    let due = finished + Duration::from_secs(3);
    let budget = Duration::from_secs(5);
    let refreshed = due + budget;
    collector.tick_split_with_start(source(), due, |_, _, _| Ok(completed(refreshed)));
    collector.tick_split_with_start(source(), refreshed, |_, _, _| panic!("cooldown"));
    let next = collector.entries[0].next.expect("the next sampled read");
    assert!(next + budget - refreshed < FRESH_FOR);
    Ok(())
}
#[test]
fn an_expedited_read_leaves_the_cooldown_armed_and_a_due_sampled_read_covers_it() -> io::Result<()>
{
    let connection = source_connection()?;
    let now = Instant::now();
    let source = || sources(&connection, 1);
    let mut collector = Collector::<Checkpoint>::default();
    collector.sample_external_sources(true);
    collector.tick_split_with_start(source(), now, |_, _, _| Ok(completed(now)));
    collector.tick_split_with_start(source(), now, |_, _, _| panic!("cooldown"));
    let cooldown = now + SAMPLE_INTERVAL;
    let choice = collector.entries[0].choice.clone();

    collector.expedite(&choice, Box::new(|_, _, _| Err(())));
    collector.entries[0].changed = true;
    let early = now + Duration::from_millis(100);
    collector.tick_split_with_start(source(), early, |_, _, _| {
        panic!("expedited, no other read")
    });
    assert!(collector.entries[0].job.is_some());
    assert!(!collector.entries[0].sampling);
    assert!(
        !collector.entries[0].changed,
        "it reads canonical state too"
    );
    assert_eq!(collector.entries[0].next, Some(cooldown));
    collector.entries[0].job = None;

    collector.expedite(&choice, Box::new(|_, _, _| panic!("covered")));
    let mut reads = Vec::new();
    collector.tick_split_with_start(source(), cooldown, |_, _, sampling| {
        reads.push(sampling);
        Ok(completed(cooldown))
    });
    assert_eq!(reads, [true]);
    assert!(collector.entries[0].expedited.is_none());
    Ok(())
}
#[test]
fn observation_collector_bounds_workers_and_cancels_removed_sources() -> io::Result<()> {
    let connection = source_connection()?;
    let now = Instant::now();
    let mut collector = Collector::<Checkpoint>::default();
    let mut flags = Vec::new();
    collector.tick_with_start(sources(&connection, 10), now, |_, deadline| {
        assert_eq!(deadline, now + Duration::from_secs(5));
        let cancel = Arc::new(OwnedCancellation::new().unwrap());
        flags.push(cancel.clone());
        let worker = cancel.clone();
        let task = thread::spawn(move || {
            while !worker.is_cancelled() && Instant::now() < deadline {
                thread::sleep(Duration::from_millis(1));
            }
            Completed {
                at: Instant::now(),
                rows: Ok(checkpoint(Vec::new())),
            }
        });
        Ok(Job {
            cancel,
            task: BackgroundThread::adopt(task),
        })
    });
    assert_eq!(flags.len(), 4);
    collector.tick_with_start(sources(&connection, 10), now, |_, _| {
        panic!("no fifth worker")
    });
    assert!(
        collector
            .tick_with_start(Vec::new(), now, |_, _| panic!("removed source"))
            .is_empty()
    );
    assert!(flags.iter().all(|f| f.is_cancelled()));
    drop(collector); // Joins every cancelled writer before fixture disposal.
    Ok(())
}
#[test]
fn observation_collector_rotates_past_four_sources_without_waiting_for_first_machines_to_stale()
-> io::Result<()> {
    let connection = source_connection()?;
    let now = Instant::now();
    let mut collector = Collector::<Checkpoint>::default();
    let mut latest = Vec::new();
    for turn in 0..5 {
        let at = now + Duration::from_millis(turn);
        latest = collector.tick_with_start(sources(&connection, 10), at, |_, _| Ok(completed(at)));
    }
    assert_eq!(latest.len(), 10);
    assert!(
        latest
            .iter()
            .all(|(_, o)| matches!(o, Observation::Ready(rows) if rows.is_empty()))
    );
    Ok(())
}
#[test]
fn observation_collector_ages_from_worker_completion_and_discards_previous_generation()
-> io::Result<()> {
    let connection = source_connection()?;
    let now = Instant::now();
    let mut collector = Collector::<Checkpoint>::default();
    collector.sample_external_sources(true);
    collector.tick_with_start(sources(&connection, 1), now, |_, _| Ok(completed(now)));
    let stale = collector.tick_with_start(
        sources(&connection, 1),
        now + FRESH_FOR + Duration::from_secs(1),
        |_, _| panic!("cooldown starts at consumption"),
    );
    assert_eq!(stale[0].1, Observation::Unavailable);
    let replacement = source_connection()?;
    let next = collector.tick_with_start(sources(&replacement, 1), now, |_, _| Ok(completed(now)));
    assert_eq!(
        next[0].1,
        Observation::Loading,
        "the same logical choice cannot retain a checkpoint from a replaced carrier"
    );
    Ok(())
}

#[test]
fn carrier_snapshot_gate_and_reset_retire_completed_reads_before_accepting_fresh_state()
-> io::Result<()> {
    use crate::local_client::test_support::multiplex_peer::{Open, admit, read_open, respond};
    use orchbee_workbench_protocol::{
        MultiplexMessage, StreamFrameKind, StreamMode, WorkbenchRequest, WorkbenchResponse,
        WorkbenchRevision, WorkbenchSnapshotResult, read_multiplex_message, read_workbench_request,
        write_multiplex_message,
    };
    use std::{num::NonZeroU64, sync::mpsc};
    fn reply(open: &Open, revision: u64) -> WorkbenchResponse {
        let WorkbenchRequest::SnapshotRead(request) =
            read_workbench_request(&mut io::Cursor::new(&open.request)).unwrap()
        else {
            panic!("only snapshot reads");
        };
        let mut snapshot = crate::machine_agents::test_support::fixture();
        snapshot.revision = WorkbenchRevision::new(revision);
        WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            outcome: WorkbenchSnapshotOutcome::Available { snapshot },
        })
    }
    fn read_revision(
        client: &mut LocalClient,
        deadline: Instant,
        cancel: Cancellation<'_>,
    ) -> Result<Arc<u64>, ()> {
        snapshot(client, deadline, cancel).map(|snapshot| Arc::new(snapshot.revision.value()))
    }
    let (registered, registration) = mpsc::sync_channel(1);
    let (initial, initial_allowed) = mpsc::sync_channel(1);
    let (second, second_started) = mpsc::sync_channel(1);
    let (race, run_race) = mpsc::sync_channel(1);
    let server = FakeServer::start(move |mut peer| {
        admit(&mut peer, 1)?;
        let watch = read_open(&mut peer)?;
        assert_eq!(watch.mode, StreamMode::Invalidations);
        registered.send(()).unwrap();
        initial_allowed
            .recv_timeout(Duration::from_secs(2))
            .unwrap();
        respond(&mut peer, &watch, &reply(&watch, 1), 1)?;
        let first = read_open(&mut peer)?;
        assert_eq!(first.mode, StreamMode::Request);
        // Publish while the first complete read is still pending. The second read is necessary.
        write_multiplex_message(
            &mut peer,
            &MultiplexMessage::StreamFrame {
                stream_id: watch.id,
                sequence: NonZeroU64::new(2).unwrap(),
                kind: StreamFrameKind::Update,
                record: 2_u64.to_be_bytes().to_vec(),
            },
        )?;
        respond(&mut peer, &first, &reply(&first, 1), 1)?;
        let prior = read_open(&mut peer)?;
        second.send(()).unwrap();
        run_race.recv_timeout(Duration::from_secs(2)).unwrap();
        respond(&mut peer, &prior, &reply(&prior, 2), 1)?;
        write_multiplex_message(
            &mut peer,
            &MultiplexMessage::Gap {
                stream_id: watch.id,
                through: NonZeroU64::new(2).unwrap(),
            },
        )?;
        let mut record = Vec::new();
        orchbee_workbench_protocol::write_workbench_response(&mut record, &reply(&watch, 3))
            .map_err(io::Error::other)?;
        write_multiplex_message(
            &mut peer,
            &MultiplexMessage::StreamFrame {
                stream_id: watch.id,
                sequence: NonZeroU64::new(3).unwrap(),
                kind: StreamFrameKind::Snapshot,
                record,
            },
        )?;
        // A separate correlated reply fences reception of both reset and fresh snapshot before
        // the UI drains this watch. The preceding job is deliberately already complete.
        let fence = read_open(&mut peer)?;
        respond(&mut peer, &fence, &reply(&fence, 30), 1)?;
        let fresh = read_open(&mut peer)?;
        respond(&mut peer, &fresh, &reply(&fresh, 3), 1)?;
        loop {
            match read_multiplex_message(&mut peer) {
                Ok(MultiplexMessage::StreamClose { .. } | MultiplexMessage::LaneClose { .. }) => {}
                Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(()),
                other => panic!("no periodic canonical read: {other:?}"),
            }
        }
    })?;
    let mut client = LocalClient::connect(server.endpoint())
        .map_err(io::Error::other)?
        .into_multiplexed()?;
    let source = Connection::from_origin(client.origin(), client.operation_clock());
    let mut collector = Collector::<u64>::default();
    let start = Instant::now();
    collector.tick(sources(&source, 1), start, read_revision);
    registration.recv_timeout(Duration::from_secs(2)).unwrap();
    assert_eq!(
        collector.tick(sources(&source, 1), start, read_revision)[0].1,
        Observation::Loading
    );
    assert!(
        collector.entries[0].job.is_none(),
        "registration alone cannot admit a read"
    );
    initial.send(()).unwrap();
    let deadline = Instant::now() + Duration::from_secs(2);
    loop {
        collector.tick(sources(&source, 1), Instant::now(), read_revision);
        if second_started.try_recv().is_ok() {
            break;
        }
        assert!(Instant::now() < deadline);
        thread::yield_now();
    }
    race.send(()).unwrap();
    assert_eq!(
        *read_revision(&mut client, deadline, Cancellation::new(None)).unwrap(),
        30
    );
    while !collector.entries[0].job.as_ref().unwrap().finished() {
        assert!(Instant::now() < deadline);
        thread::yield_now();
    }
    let after_reset = collector.tick(sources(&source, 1), Instant::now(), read_revision);
    assert_eq!(
        after_reset[0].1,
        Observation::Unavailable,
        "old completed read cannot cross the reset even when its fresh snapshot is coalesced"
    );
    loop {
        let current = collector.tick(sources(&source, 1), Instant::now(), read_revision);
        if matches!(&current[0].1, Observation::Ready(revision) if **revision == 3) {
            break;
        }
        assert!(Instant::now() < deadline);
        thread::yield_now();
    }
    let later = collector.tick(
        sources(&source, 1),
        Instant::now() + Duration::from_secs(3),
        read_revision,
    );
    assert!(matches!(&later[0].1, Observation::Ready(revision) if **revision == 3));
    assert!(
        collector.entries[0].job.is_none(),
        "canonical state does not start a two-second fallback read"
    );
    drop((collector, source, client));
    server.finish()
}

#[test]
fn a_reset_keeps_a_sampled_checkpoint_until_a_fresh_read_replaces_it() -> io::Result<()> {
    use crate::local_client::test_support::multiplex_peer::{Open, admit, read_open, respond};
    use orchbee_workbench_protocol::{
        MultiplexMessage, StreamFrameKind, WorkbenchRequest, WorkbenchResponse, WorkbenchRevision,
        WorkbenchSnapshotResult, read_multiplex_message, read_workbench_request,
        write_multiplex_message, write_workbench_response,
    };
    use std::{num::NonZeroU64, sync::mpsc};
    fn reply(open: &Open, revision: u64) -> WorkbenchResponse {
        let WorkbenchRequest::SnapshotRead(request) =
            read_workbench_request(&mut io::Cursor::new(&open.request)).unwrap()
        else {
            panic!("only snapshot reads");
        };
        let mut snapshot = crate::machine_agents::test_support::fixture();
        snapshot.revision = WorkbenchRevision::new(revision);
        WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id,
            outcome: WorkbenchSnapshotOutcome::Available { snapshot },
        })
    }
    fn read_revision(
        client: &mut LocalClient,
        deadline: Instant,
        cancel: Cancellation<'_>,
    ) -> Result<Arc<u64>, ()> {
        snapshot(client, deadline, cancel).map(|snapshot| Arc::new(snapshot.revision.value()))
    }
    let (reset, reset_requested) = mpsc::sync_channel(1);
    let server = FakeServer::start(move |mut peer| {
        admit(&mut peer, 1)?;
        let watch = read_open(&mut peer)?;
        respond(&mut peer, &watch, &reply(&watch, 1), 1)?;
        let first = read_open(&mut peer)?;
        respond(&mut peer, &first, &reply(&first, 1), 1)?;
        reset_requested
            .recv_timeout(Duration::from_secs(2))
            .unwrap();
        write_multiplex_message(
            &mut peer,
            &MultiplexMessage::Gap {
                stream_id: watch.id,
                through: NonZeroU64::new(1).unwrap(),
            },
        )?;
        let mut record = Vec::new();
        write_workbench_response(&mut record, &reply(&watch, 3)).map_err(io::Error::other)?;
        write_multiplex_message(
            &mut peer,
            &MultiplexMessage::StreamFrame {
                stream_id: watch.id,
                sequence: NonZeroU64::new(2).unwrap(),
                kind: StreamFrameKind::Snapshot,
                record,
            },
        )?;
        // This correlated reply proves the reset was delivered before the UI drains its watch.
        let fence = read_open(&mut peer)?;
        respond(&mut peer, &fence, &reply(&fence, 30), 1)?;
        let fresh = read_open(&mut peer)?;
        respond(&mut peer, &fresh, &reply(&fresh, 3), 1)?;
        loop {
            match read_multiplex_message(&mut peer) {
                Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(()),
                Ok(_) => {}
                Err(error) => return Err(error),
            }
        }
    })?;
    let mut client = LocalClient::connect(server.endpoint())
        .map_err(io::Error::other)?
        .into_multiplexed()?;
    let source = Connection::from_origin(client.origin(), client.operation_clock());
    let mut collector = Collector::<u64>::default();
    collector.sample_external_sources(true);
    let deadline = Instant::now() + Duration::from_secs(2);
    loop {
        let values = collector.tick(sources(&source, 1), Instant::now(), read_revision);
        if matches!(&values[0].1, Observation::Ready(revision) if **revision == 1) {
            break;
        }
        assert!(Instant::now() < deadline);
        thread::yield_now();
    }
    reset.send(()).unwrap();
    assert_eq!(
        *read_revision(&mut client, deadline, Cancellation::new(None)).unwrap(),
        30
    );
    let after_reset = collector.tick(sources(&source, 1), Instant::now(), read_revision);
    assert!(
        matches!(&after_reset[0].1, Observation::Ready(revision) if **revision == 1),
        "a reset carrier does not take the presented rows away"
    );
    loop {
        let values = collector.tick(sources(&source, 1), Instant::now(), read_revision);
        if matches!(&values[0].1, Observation::Ready(revision) if **revision == 3) {
            break;
        }
        assert!(Instant::now() < deadline);
        thread::yield_now();
    }
    drop((collector, source, client));
    server.finish()
}

fn pending<T: Send + Sync + 'static>(
    deadline: Instant,
    flags: &mut Vec<Arc<OwnedCancellation>>,
) -> Job<T> {
    let cancel = Arc::new(OwnedCancellation::new().unwrap());
    flags.push(cancel.clone());
    let flag = cancel.clone();
    let task = thread::spawn(move || {
        while !flag.is_cancelled() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(1));
        }
        Completed {
            at: Instant::now(),
            rows: Err(()),
        }
    });
    Job {
        cancel,
        task: BackgroundThread::adopt(task),
    }
}

#[test]
fn failed_subscription_admission_and_first_read_recover_without_successful_state_polling()
-> io::Result<()> {
    use crate::local_client::test_support::multiplex_peer::{admit, read_open, respond};
    use orchbee_workbench_protocol::{
        MultiplexMessage, StreamMode, WorkbenchRequest, WorkbenchResponse, WorkbenchSnapshotResult,
        WorkbenchSnapshotUnavailableReason, read_multiplex_message, read_workbench_request,
    };
    use std::sync::mpsc;
    fn read_revision(
        client: &mut LocalClient,
        deadline: Instant,
        cancel: Cancellation<'_>,
    ) -> Result<Arc<u64>, ()> {
        snapshot(client, deadline, cancel).map(|snapshot| Arc::new(snapshot.revision.value()))
    }
    let request = WorkbenchRequest::SnapshotRead(SnapshotReadIntent {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&id(1)).unwrap(),
    });
    let (full, filled) = mpsc::sync_channel(1);
    let (closed, released) = mpsc::sync_channel(1);
    let server = FakeServer::start(move |mut peer| {
        admit(&mut peer, 1)?;
        let mut opened = Vec::new();
        for _ in 0..63 {
            opened.push(read_open(&mut peer)?.id);
        }
        full.send(()).unwrap();
        for _ in 0..3 {
            assert!(
                matches!(read_multiplex_message(&mut peer)?, MultiplexMessage::StreamClose { stream_id, .. } if opened[60..].contains(&stream_id))
            );
        }
        closed.send(()).unwrap();
        for (mode, available) in [
            (StreamMode::Invalidations, true),
            (StreamMode::Request, false),
            (StreamMode::Request, true),
        ] {
            let open = read_open(&mut peer)?;
            assert_eq!(open.mode, mode);
            let WorkbenchRequest::SnapshotRead(request) =
                read_workbench_request(&mut io::Cursor::new(&open.request)).unwrap()
            else {
                panic!("snapshot read");
            };
            respond(
                &mut peer,
                &open,
                &WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
                    protocol_version: ProtocolVersion,
                    request_id: request.request_id,
                    outcome: if available {
                        WorkbenchSnapshotOutcome::Available {
                            snapshot: crate::machine_agents::test_support::fixture(),
                        }
                    } else {
                        WorkbenchSnapshotOutcome::Unavailable {
                            reason: WorkbenchSnapshotUnavailableReason::ServiceUnavailable,
                        }
                    },
                }),
                1,
            )?;
        }
        loop {
            match read_multiplex_message(&mut peer) {
                Ok(MultiplexMessage::StreamClose { .. } | MultiplexMessage::LaneClose { .. }) => {}
                Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(()),
                value => panic!("successful canonical state must stay idle: {value:?}"),
            }
        }
    })?;
    let client = LocalClient::connect(server.endpoint())
        .map_err(io::Error::other)?
        .into_multiplexed()?;
    let mut held = Vec::new();
    // Each wait has its own bound, so a slow fill leaves the later waits their whole time.
    let bound = || Instant::now() + Duration::from_secs(5);
    let deadline = bound();
    while held.len() < 63 {
        match client.origin().subscribe(&request, StreamMode::State) {
            Ok(stream) => held.push(stream),
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
                assert!(Instant::now() < deadline);
                thread::yield_now();
            }
            Err(error) => return Err(error),
        }
    }
    filled.recv_timeout(Duration::from_secs(2)).unwrap();
    let source = Connection::from_origin(client.origin(), client.operation_clock());
    let mut collector = Collector::<u64>::default();
    let now = Instant::now();
    assert_eq!(
        collector.tick(sources(&source, 1), now, read_revision)[0].1,
        Observation::Unavailable
    );
    let retry = collector.entries[0]
        .watch_retry
        .expect("capacity failure schedules bounded admission recovery");
    assert!(retry > now);
    // The subscription and its one-shot domain read after admission each need a free stream. The
    // client frees a dropped stream only after writing its close, which the Server may read first,
    // and writes the next close only after that, so two are free once the third close arrives.
    held.truncate(60);
    released.recv_timeout(Duration::from_secs(2)).unwrap();
    let deadline = bound();
    loop {
        collector.tick(sources(&source, 1), retry, read_revision);
        if collector.entries[0].read_failures > 0 {
            break;
        }
        assert!(Instant::now() < deadline);
        thread::yield_now();
    }
    let retry_read = collector.entries[0]
        .next
        .expect("failed first read schedules recovery");
    assert!(retry_read > retry);
    assert_eq!(collector.entries[0].observation, Observation::Unavailable);
    let deadline = bound();
    loop {
        let values = collector.tick(sources(&source, 1), retry_read, read_revision);
        if matches!(values[0].1, Observation::Ready(_)) {
            break;
        }
        assert!(Instant::now() < deadline);
        thread::yield_now();
    }
    assert_eq!(collector.entries[0].watch_failures, 0);
    assert_eq!(collector.entries[0].read_failures, 0);
    let values = collector.tick(
        sources(&source, 1),
        retry_read + Duration::from_secs(3),
        read_revision,
    );
    assert!(matches!(values[0].1, Observation::Ready(_)));
    assert!(collector.entries[0].job.is_none());
    assert_eq!(collector.entries[0].next, None);
    drop((held, collector, source, client));
    server.finish()
}
#[test]
fn independent_agent_and_workspace_pools_bound_eight_jobs_and_join_both_on_retirement()
-> io::Result<()> {
    let connection = source_connection()?;
    let now = Instant::now();
    let mut agents = Collector::<Checkpoint>::default();
    let mut spaces = Collector::<crate::machine_spaces::Checkpoint>::default();
    let mut flags = Vec::new();
    agents.tick_with_start(sources(&connection, 6), now, |_, deadline| {
        Ok(pending(deadline, &mut flags))
    });
    spaces.tick_with_start(sources(&connection, 6), now, |_, deadline| {
        Ok(pending(deadline, &mut flags))
    });
    assert_eq!(flags.len(), 8);
    agents.tick_with_start(sources(&connection, 6), now, |_, _| {
        panic!("fifth Agent job")
    });
    spaces.tick_with_start(sources(&connection, 6), now, |_, _| {
        panic!("fifth Workspace job")
    });
    agents.clear();
    spaces.clear();
    assert!(flags.iter().all(|f| f.is_cancelled()));
    drop(agents);
    drop(spaces);
    Ok(())
}
