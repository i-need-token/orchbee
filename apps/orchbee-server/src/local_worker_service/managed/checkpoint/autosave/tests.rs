use super::*;
use orchbee_workbench_protocol::WorkbenchRevision;

fn mark(revision: u64) -> CheckpointMark {
    CheckpointMark {
        revision: WorkbenchRevision::new(revision),
        machine_stops: 0,
        identities: 0,
        just_ended: 0,
        sessions_told: 0,
        agents: 0,
    }
}

#[test]
fn debounce_tracks_the_last_commit_and_periodic_capture_needs_no_layout_change() {
    let now = Instant::now();
    let mut schedule = Schedule::new(now);
    schedule.observe(mark(1), now);
    schedule.observe(mark(2), now + Duration::from_millis(400));
    assert_eq!(schedule.due(now + Duration::from_millis(899)), None);
    let due = now + Duration::from_millis(900);
    assert_eq!(schedule.due(due), Some(Due::Whole));
    schedule.captured(Due::Whole, mark(2), due);
    assert_eq!(schedule.due(now + PERIOD), None);
    assert_eq!(schedule.due(due + PERIOD), Some(Due::Whole));
}

/// What Agents do is saved by itself once their files had the time to name the conversation, though
/// they go on doing something, and never more often than every few seconds.
#[test]
fn what_agents_do_is_saved_once_their_files_name_it() {
    let now = Instant::now();
    let second = Duration::from_secs(1);
    let did = |agents| CheckpointMark { agents, ..mark(1) };
    let mut schedule = Schedule::new(now);
    schedule.observe(did(0), now);
    schedule.captured(Due::Whole, did(0), now);

    // One message, long after the last save.
    let sent = now + 10 * second;
    schedule.observe(did(1), sent);
    assert_eq!(schedule.due(sent), None);
    assert_eq!(schedule.due(sent + STORED), Some(Due::Agents));
    let saved = sent + STORED;
    schedule.captured(Due::Agents, did(1), saved);
    assert_eq!(schedule.due(saved + AGENTS), None);

    // Agents that never rest.
    let mut at = saved + AGENTS;
    let begun = at;
    for change in 2.. {
        schedule.observe(did(change), at);
        if schedule.due(at).is_some() {
            break;
        }
        at += STORED / 2;
    }
    assert_eq!(at, begun + AGENTS);
    // The last thing they did was too new for this save.
    schedule.captured(Due::Agents, schedule.mark.unwrap(), at);
    assert_eq!(schedule.due(at + STORED), None);
    assert_eq!(schedule.due(at + AGENTS), Some(Due::Agents));
}

#[test]
fn revision_changed_during_a_delayed_write_remains_dirty_and_failure_retries_are_bounded() {
    let now = Instant::now();
    let mut schedule = Schedule::new(now);
    schedule.observe(mark(1), now);
    schedule.captured(Due::Whole, mark(1), now + DEBOUNCE);
    // Publication of revision 1 takes two seconds; a concurrent request commits revision 2.
    let finished = now + Duration::from_secs(2);
    schedule.observe(mark(2), finished);
    assert_eq!(schedule.due(finished), None);
    assert_eq!(schedule.due(finished + DEBOUNCE), Some(Due::Whole));
    schedule.failed(finished + DEBOUNCE);
    let retried = finished + DEBOUNCE + RETRY;
    assert_eq!(schedule.due(retried - Duration::from_millis(1)), None);
    assert_eq!(schedule.due(retried), Some(Due::Whole));
    schedule.captured(Due::Whole, mark(2), retried);
    assert_eq!(schedule.due(retried), None);
}

#[test]
fn damaged_empty_baseline_is_suppressed_until_checkpoint_contents_change() {
    let mut suppressed = Some(b"empty-workspace".to_vec());
    assert!(!should_publish(
        SaveKind::Background,
        suppressed.as_deref() == Some(b"empty-workspace".as_slice())
    ));
    assert_eq!(suppressed, Some(b"empty-workspace".to_vec()));
    assert!(should_publish(
        SaveKind::Background,
        suppressed.as_deref() == Some(b"user-created-layout".as_slice())
    ));
    // Failed publication keeps the guard so reverting to the empty baseline stays suppressed.
    assert!(!should_publish(
        SaveKind::Background,
        suppressed.as_deref() == Some(b"empty-workspace".as_slice())
    ));
    suppressed = None;
    assert!(should_publish(
        SaveKind::Background,
        suppressed.as_deref() == Some(b"user-created-layout".as_slice())
    ));
    // Explicit clean stop confirms the current workspace and always permits its final capture.
    assert!(should_publish(SaveKind::Final, true));
}

#[test]
fn stop_timeout_retains_the_in_flight_writer_for_a_later_join() {
    let (entered, entered_rx) = mpsc::channel();
    let (release, release_rx) = mpsc::channel();
    let mut saver = Saver::spawn(move |_stop| {
        entered.send(()).unwrap();
        release_rx.recv().unwrap();
    })
    .unwrap();
    entered_rx.recv().unwrap();
    assert_eq!(
        saver.stop_before(Instant::now()).unwrap_err().kind(),
        io::ErrorKind::TimedOut
    );
    release.send(()).unwrap();
    saver
        .stop_before(Instant::now() + Duration::from_secs(2))
        .unwrap();
    assert!(saver.join.is_none());
}
