//! The client half of the Tab create scenarios: a host's tests run it over their own composition
//! while their fake Server answers the Create key's command and reports each step it reaches.

use super::super::DisplayRetirement;
use super::shell_frame::{
    assert_ready_prefix_client, render_prefix_client, render_workbench_client,
};
use super::{ComposedClient, TestResult, spin, spin_with_draw};
use crate::{
    client_view::{ClientAction, ClientActionDisposition, ClientView},
    localization::{
        ClientProjectionStatus, DisplayPhase, Locale, TerminalStatus, WorkbenchClientNotice,
    },
    terminal_input::{DispatchOutcome, InputDispatcher, TerminalInputPort, dispatch_input},
    workbench_client::{Geometry, mailbox::CommandMailbox},
    workbench_state::CarrierFailure,
};
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU8, Ordering},
        mpsc::{Receiver, SyncSender},
    },
    thread,
    time::{Duration, Instant},
};

/// The Server reports its first ordinary Poll in `ordinary_poll_seen` and answers it once
/// `release_ordinary_poll` fires, then denies the Create that follows.
pub(in crate::workbench_client) fn native_create_action_renders_before_feedback_and_captures_wire_intent(
    workbench_client: &mut impl ComposedClient,
    ordinary_poll_seen: &Receiver<()>,
    release_ordinary_poll: &SyncSender<()>,
) -> TestResult {
    let deadline = Instant::now() + Duration::from_secs(2);
    while !workbench_client.startup_draw_ready() {
        assert!(Instant::now() < deadline, "startup frame was not staged");
        thread::sleep(Duration::from_millis(1));
    }
    assert_eq!(workbench_client.ui().status(), TerminalStatus::Connecting);
    let mut client_view = ClientView::new(120);
    let before_feedback = render_workbench_client(workbench_client, &client_view)?;
    assert_eq!(
        workbench_client.ui().view().projection_status(),
        ClientProjectionStatus::FrameAvailable
    );
    // A visible first frame suppresses the connection-only footer while its draw
    // acknowledgement is pending; it does not authorize Ready or input yet.
    assert!(
        !before_feedback
            .lines()
            .last()
            .unwrap_or_default()
            .contains(&workbench_client.ui().view().phase_status_text(Locale::EnUs)),
        "{before_feedback}"
    );
    assert!(workbench_client.startup_draw_ready());
    workbench_client.after_draw();
    assert!(spin_with_draw(workbench_client, |workbench_client| {
        workbench_client.ui().status() == TerminalStatus::Controlling
    }));
    ordinary_poll_seen
        .recv_timeout(Duration::from_secs(1))
        .map_err(|error| format!("ordinary Poll was not observed: {error}"))?;
    assert!(
        !render_workbench_client(workbench_client, &client_view)?.contains("Ready · controlling")
    );
    let ready = render_prefix_client(workbench_client, &client_view)?;
    assert_ready_prefix_client(workbench_client, &ready, 1, TerminalStatus::Controlling);

    // The Windows navigator captures prefix actions; dispatch from the terminal surface.

    let mut input_dispatcher = InputDispatcher::default();
    let outcome = dispatch_input(
        &mut input_dispatcher,
        &mut client_view,
        b"\x02c",
        workbench_client,
        Instant::now(),
        |_view, _client| Ok::<(), std::convert::Infallible>(()),
    )?;
    assert_eq!(outcome, DispatchOutcome::Continue);
    assert_eq!(client_view.overlay(), None);
    release_ordinary_poll.send(())?;

    assert!(spin_with_draw(workbench_client, |workbench_client| {
        {
            let view = workbench_client.ui().view();
            view.notice() == Some(WorkbenchClientNotice::CreateNotCreated)
        }
    }));
    let after_precommit = render_workbench_client(workbench_client, &client_view)?;
    assert!(
        after_precommit
            .contains(&Locale::EnUs.native_notice(WorkbenchClientNotice::CreateNotCreated))
    );
    Ok(())
}

/// Drives `workbench_client` to a published `CreatePrecommit` worker event: the UI has not taken
/// it and the worker is inside its reply wait — the point where the two legal same-tick expiry
/// orders diverge. The Server reports its first ordinary Poll in `ordinary_poll_seen`, answers it
/// once `release_ordinary_poll` fires, and reports in `precommit_written` once it denied the
/// Create.
fn reach_taken_forward_expiry(
    workbench_client: &mut impl ComposedClient,
    mailbox: &CommandMailbox,
    ordinary_poll_seen: &Receiver<()>,
    release_ordinary_poll: &SyncSender<()>,
    precommit_written: &Receiver<()>,
) -> TestResult {
    assert!(spin_with_draw(workbench_client, |workbench_client| {
        workbench_client.ui().status() == TerminalStatus::Controlling
    }));
    ordinary_poll_seen
        .recv_timeout(Duration::from_secs(1))
        .map_err(|error| format!("ordinary Poll was not observed: {error}"))?;

    let mut client_view = ClientView::new(120);
    assert_eq!(
        dispatch_input(
            &mut InputDispatcher::default(),
            &mut client_view,
            b"\x02c",
            workbench_client,
            Instant::now(),
            |_view, _client| Ok::<(), std::convert::Infallible>(()),
        )?,
        DispatchOutcome::Continue
    );
    release_ordinary_poll.send(())?;
    let poll_deadline = Instant::now() + Duration::from_secs(1);
    while !mailbox.event_waiting_for_test() {
        assert!(
            Instant::now() < poll_deadline,
            "ordinary Poll result was not published"
        );
        thread::yield_now();
    }
    assert!(!workbench_client.tick());
    precommit_written
        .recv_timeout(Duration::from_secs(1))
        .map_err(|error| format!("precommit response was not written: {error}"))?;
    let event_deadline = Instant::now() + Duration::from_secs(1);
    while !mailbox.event_waiting_for_test() {
        assert!(
            Instant::now() < event_deadline,
            "Create precommit event was not published"
        );
        thread::yield_now();
    }
    assert!(mailbox.await_condition_waiter_before(Instant::now() + Duration::from_secs(1)));
    Ok(())
}

/// The UI-first order at the taken forward-expiry boundary, forced by the `CommandMailbox` test
/// gates (`pause_next_ui_reply_await_sample_for_test` parks the worker at its reply sample;
/// `pause_next_ui_reply_deposit_for_test` parks the UI at its deposit sample): the tick takes and
/// deposits while the worker is parked, so the deposit marks the cell `ForwardExpired` and the
/// tick returns `false`; releasing the worker lets it consume the mark and retire the mailbox with
/// `Deadline`. `expired` advances the host's operation clock only after the deposit gate proves
/// the event was taken, so unrelated UI clock reads cannot choose the expiry boundary; the Server
/// plays its half as [`reach_taken_forward_expiry`] says.
pub(in crate::workbench_client) fn taken_forward_expiry_ui_first(
    workbench_client: &mut impl ComposedClient,
    mailbox: &Arc<CommandMailbox>,
    expired: &AtomicBool,
    ordinary_poll_seen: &Receiver<()>,
    release_ordinary_poll: &SyncSender<()>,
    precommit_written: &Receiver<()>,
) -> TestResult {
    reach_taken_forward_expiry(
        workbench_client,
        mailbox,
        ordinary_poll_seen,
        release_ordinary_poll,
        precommit_written,
    )?;

    let worker_pause = mailbox.pause_next_ui_reply_await_sample_for_test();
    assert!(
        worker_pause.await_reached_before(Instant::now() + Duration::from_secs(2)),
        "worker did not reach the armed reply-sample pause"
    );

    let deposit_gate = mailbox.pause_next_ui_reply_deposit_for_test();
    thread::scope(|scope| {
        scope.spawn(move || {
            assert!(
                deposit_gate.await_reached_before(Instant::now() + Duration::from_secs(2)),
                "the tick's deposit never reached the armed sample gate"
            );
            expired.store(true, Ordering::SeqCst);
            // Releasing the deposit while the worker remains parked must resume the UI.
            drop(deposit_gate);
        });
        assert!(!workbench_client.tick());
    });
    let view = workbench_client.ui().view();
    assert_eq!(view.phase(), DisplayPhase::Creating);
    assert_eq!(view.retirement(), None);
    assert_eq!(mailbox.is_closed(), None);
    drop(worker_pause);

    let worker_deadline = Instant::now() + Duration::from_secs(1);
    while mailbox.is_closed().is_none() {
        assert!(
            Instant::now() < worker_deadline,
            "worker did not consume the exact expired UI receipt"
        );
        thread::yield_now();
    }
    assert_eq!(mailbox.is_closed(), Some(CarrierFailure::Deadline));
    assert!(workbench_client.tick());
    assert_eq!(workbench_client.ui().status(), TerminalStatus::Unavailable);
    Ok(())
}

/// Worker-first ordering: the worker is physically parked at its reply-sample pause —
/// outside the mailbox mutex — before the UI thread's `session.tick` begins. A controller
/// owns both release guards, waits (atomics only, never the mailbox mutex) for the
/// tick's deposit to reach its sample checkpoint — which also proves the initial take
/// already completed — then advances the clock and releases the worker; its expiry retires the
/// session and closes the mailbox with `Deadline`, which resumes the parked deposit and
/// retires the session view inside this same tick. Every controller exit path drops both
/// guards before the scope joins, so a failing or early tick still unblocks both waits
/// within their wall bounds.
/// `expired` and the Server play their halves as in the UI-first order.
pub(in crate::workbench_client) fn taken_forward_expiry_worker_first(
    workbench_client: &mut impl ComposedClient,
    mailbox: &Arc<CommandMailbox>,
    expired: &AtomicBool,
    ordinary_poll_seen: &Receiver<()>,
    release_ordinary_poll: &SyncSender<()>,
    precommit_written: &Receiver<()>,
) -> TestResult {
    reach_taken_forward_expiry(
        workbench_client,
        mailbox,
        ordinary_poll_seen,
        release_ordinary_poll,
        precommit_written,
    )?;

    let worker_pause = mailbox.pause_next_ui_reply_await_sample_for_test();
    assert!(
        worker_pause.await_reached_before(Instant::now() + Duration::from_secs(2)),
        "worker did not reach the armed reply-sample pause"
    );
    let deposit_gate = mailbox.pause_next_ui_reply_deposit_for_test();
    thread::scope(|scope| {
        let controller_mailbox = Arc::clone(mailbox);
        scope.spawn(move || {
            assert!(
                deposit_gate.await_reached_before(Instant::now() + Duration::from_secs(2)),
                "the tick's deposit never reached the armed sample gate"
            );
            expired.store(true, Ordering::SeqCst);
            drop(worker_pause);
            let close_deadline = Instant::now() + Duration::from_secs(2);
            while controller_mailbox.is_closed().is_none() && Instant::now() < close_deadline {
                thread::yield_now();
            }
            assert_eq!(
                controller_mailbox.is_closed(),
                Some(CarrierFailure::Deadline),
                "the worker did not close the mailbox with Deadline while the deposit was parked"
            );
            drop(deposit_gate);
        });
        assert!(workbench_client.tick());
    });
    assert_eq!(mailbox.is_closed(), Some(CarrierFailure::Deadline));
    assert_eq!(workbench_client.ui().status(), TerminalStatus::Unavailable);
    Ok(())
}

/// The Server reports its first ordinary Poll in `ordinary_poll_seen` and answers it once
/// `release_ordinary_poll` fires, answers the Create as pending and reports in `commit_written`;
/// `clock_phase` arms the host's operation clock to expire at the UI's next sample.
pub(in crate::workbench_client) fn native_worker_commit_survives_ui_deadline_retirement_and_join(
    workbench_client: &mut impl ComposedClient,
    mailbox: &Arc<CommandMailbox>,
    clock_phase: &AtomicU8,
    ordinary_poll_seen: &Receiver<()>,
    release_ordinary_poll: &SyncSender<()>,
    commit_written: &Receiver<()>,
) -> TestResult {
    assert!(spin_with_draw(workbench_client, |workbench_client| {
        workbench_client.ui().status() == TerminalStatus::Controlling
    }));
    ordinary_poll_seen
        .recv_timeout(Duration::from_secs(1))
        .map_err(|error| format!("ordinary Poll was not observed: {error}"))?;

    let mut client_view = ClientView::new(120);
    assert_eq!(
        dispatch_input(
            &mut InputDispatcher::default(),
            &mut client_view,
            b"\x02c",
            workbench_client,
            Instant::now(),
            |_view, _client| Ok::<(), std::convert::Infallible>(()),
        )?,
        DispatchOutcome::Continue
    );
    release_ordinary_poll.send(())?;
    let poll_deadline = Instant::now() + Duration::from_secs(1);
    while !mailbox.event_waiting_for_test() {
        assert!(
            Instant::now() < poll_deadline,
            "ordinary Poll result was not published"
        );
        thread::yield_now();
    }
    assert!(!workbench_client.tick());
    commit_written
        .recv_timeout(Duration::from_secs(1))
        .map_err(|error| format!("committed response was not written: {error}"))?;
    let event_deadline = Instant::now() + Duration::from_secs(1);
    while !mailbox.event_waiting_for_test() {
        assert!(
            Instant::now() < event_deadline,
            "CreateCommittedKnown event was not published"
        );
        thread::yield_now();
    }
    assert!(mailbox.await_condition_waiter_before(Instant::now() + Duration::from_secs(1)));
    assert!({
        let view = workbench_client.ui().view();
        view.phase() == DisplayPhase::Creating
    });

    clock_phase.store(1, Ordering::SeqCst);
    assert!(workbench_client.tick());
    assert_eq!(clock_phase.load(Ordering::SeqCst), 3);
    assert_eq!(mailbox.is_closed(), Some(CarrierFailure::Deadline));
    let view = workbench_client.ui().view();
    assert_eq!(view.phase(), DisplayPhase::Retired);
    assert_eq!(view.retirement(), Some(DisplayRetirement::Unavailable));
    assert!(workbench_client.ui().committed_target_retained_for_test());

    Ok(())
}

/// The Server reports its first ordinary Poll in `ordinary_poll_seen` and answers it once
/// `release_ordinary_poll` fires, answers the Create as pending, then serves a Snapshot without the
/// created Tab and reports in `snapshot_written`; `geometry` is the composition's geometry.
pub(in crate::workbench_client) fn semantic_create_retirement_finishes_before_the_tick_returns(
    workbench_client: &mut impl ComposedClient,
    mailbox: &Arc<CommandMailbox>,
    geometry: Geometry,
    ordinary_poll_seen: &Receiver<()>,
    release_ordinary_poll: &SyncSender<()>,
    snapshot_written: &Receiver<()>,
) -> TestResult {
    assert!(spin_with_draw(workbench_client, |workbench_client| {
        workbench_client.ui().status() == TerminalStatus::Controlling
    }));
    ordinary_poll_seen
        .recv_timeout(Duration::from_secs(1))
        .map_err(|error| format!("ordinary Poll was not observed: {error}"))?;
    let mut client_view = ClientView::new(120);
    assert_eq!(
        dispatch_input(
            &mut InputDispatcher::default(),
            &mut client_view,
            b"\x02c",
            workbench_client,
            Instant::now(),
            |_view, _client| Ok::<(), std::convert::Infallible>(()),
        )?,
        DispatchOutcome::Continue
    );
    release_ordinary_poll.send(())?;
    spin(workbench_client, |workbench_client| {
        let view = workbench_client.ui().view();
        view.phase() == DisplayPhase::CreateCommittedNeedDetach
    });
    snapshot_written
        .recv_timeout(Duration::from_secs(1))
        .map_err(|error| format!("divergent snapshot was not written: {error}"))?;
    let event_deadline = Instant::now() + Duration::from_secs(1);
    while !mailbox.event_waiting_for_test() {
        assert!(
            Instant::now() < event_deadline,
            "CreateSnapshotResult event was not published"
        );
        thread::yield_now();
    }
    assert!(workbench_client.connected());
    assert!(
        workbench_client.tick(),
        "the exact semantic Retire event must redraw"
    );
    assert!({
        let view = workbench_client.ui().view();
        view.phase() == DisplayPhase::Retired
            && view.retirement() == Some(DisplayRetirement::Unavailable)
    });

    assert!(
        !workbench_client.connected(),
        "worker must be joined before read access"
    );
    assert_eq!(
        Arc::strong_count(mailbox),
        1,
        "session must release its mailbox after finalization"
    );
    assert!(workbench_client.ui().committed_target_retained_for_test());
    assert_eq!(
        workbench_client.ui().latest_geometry_for_test(),
        Some(geometry)
    );
    let later_geometry = Geometry::new(
        geometry.columns() + 1,
        geometry.rows(),
        geometry.cell_pixel_width(),
        geometry.cell_pixel_height(),
    )?;
    workbench_client.observe_geometry(later_geometry);
    assert_eq!(
        workbench_client.ui().latest_geometry_for_test(),
        Some(geometry),
        "a completed mutable entrypoint must freeze retired state"
    );

    Ok(())
}

/// The Server reports its first ordinary Poll in `ordinary_poll_seen` and answers it once
/// `release_ordinary_poll` fires, answers the Create as pending and reports in `commit_written`.
pub(in crate::workbench_client) fn closed_action_admission_preserves_a_worker_pending_commit(
    workbench_client: &mut impl ComposedClient,
    mailbox: &Arc<CommandMailbox>,
    ordinary_poll_seen: &Receiver<()>,
    release_ordinary_poll: &SyncSender<()>,
    commit_written: &Receiver<()>,
) -> TestResult {
    assert!(spin_with_draw(workbench_client, |workbench_client| {
        workbench_client.ui().status() == TerminalStatus::Controlling
    }));
    ordinary_poll_seen
        .recv_timeout(Duration::from_secs(1))
        .map_err(|error| format!("ordinary Poll was not observed: {error}"))?;
    let mut client_view = ClientView::new(120);
    assert_eq!(
        dispatch_input(
            &mut InputDispatcher::default(),
            &mut client_view,
            b"\x02c",
            workbench_client,
            Instant::now(),
            |_view, _client| Ok::<(), std::convert::Infallible>(()),
        )?,
        DispatchOutcome::Continue
    );
    release_ordinary_poll.send(())?;
    let poll_deadline = Instant::now() + Duration::from_secs(1);
    while !mailbox.event_waiting_for_test() {
        assert!(Instant::now() < poll_deadline);
        thread::yield_now();
    }
    assert!(!workbench_client.tick());
    commit_written
        .recv_timeout(Duration::from_secs(1))
        .map_err(|error| format!("committed response was not written: {error}"))?;
    let event_deadline = Instant::now() + Duration::from_secs(1);
    while !mailbox.event_waiting_for_test() {
        assert!(
            Instant::now() < event_deadline,
            "CreateCommittedKnown event was not published"
        );
        thread::yield_now();
    }
    mailbox.close(CarrierFailure::Deadline);

    assert_eq!(
        TerminalInputPort::apply_client_action(workbench_client, ClientAction::CreateTab.into()),
        Some(ClientActionDisposition::KeepNavigator)
    );
    assert!(!workbench_client.connected());
    assert!(workbench_client.ui().committed_target_retained_for_test());
    assert_eq!(workbench_client.ui().view().phase(), DisplayPhase::Retired);
    assert_eq!(
        workbench_client.ui().view().retirement(),
        Some(DisplayRetirement::Unavailable)
    );

    Ok(())
}
