use super::fixture::{
    Effect, Fixture, SOURCE_EXITED, SOURCE_EXITED_UNREAD, SOURCE_UNCHANGED, SOURCE_UNPAINTED,
    client_id, static_codex_process,
};
use std::{
    sync::atomic::Ordering,
    time::{Duration, Instant},
};
#[test]
fn explanation_process_refusal_releases_viewer_and_uncertain_detach_keeps_ownership() {
    let fixture = Fixture::new();
    let target = fixture
        .service
        .coordinator
        .lock()
        .unwrap()
        .process_observation_targets()
        .unwrap()
        .remove(0);
    let stop = std::sync::atomic::AtomicBool::new(true);
    let detector = crate::agent_screen::ScreenDetector::bundled().unwrap();
    let provider = orchbee_agent_observation_protocol::AgentReportProvider::Codex;
    let (captured, pending) = fixture
        .service
        .sample_agent_explanation(&target, &stop, None, &detector, provider);
    assert!(captured.is_none() && pending.is_none());
    assert!(fixture.barrier().unwrap().is_empty());
    stop.store(false, Ordering::Release);
    let (captured, pending) = fixture
        .service
        .sample_agent_explanation(&target, &stop, None, &detector, provider);
    assert!(
        captured.is_none() && pending.is_none(),
        "failed process read cannot produce a guessed diagnostic"
    );
    let effects = fixture.barrier().unwrap();
    let [
        Effect::Attach(a, _),
        Effect::ProcessInfo(b),
        Effect::Detach(c),
    ] = effects.as_slice()
    else {
        panic!("{effects:?}")
    };
    assert_eq!(a, b);
    assert_eq!(b, c);
    fixture.effects.lock().unwrap().clear();
    fixture.detach_refusals.store(1, Ordering::Release);
    let (captured, pending) = fixture
        .service
        .sample_agent_explanation(&target, &stop, None, &detector, provider);
    assert!(captured.is_none());
    let mut pending = pending.expect("uncertain detach transfers the exact cleanup obligation");
    assert!(pending.settle(&fixture.service, Instant::now()));
    let effects = fixture.barrier().unwrap();
    let [
        Effect::Attach(a, _),
        Effect::ProcessInfo(b),
        Effect::DetachRefused(c),
        Effect::Detach(d),
    ] = effects.as_slice()
    else {
        panic!("{effects:?}")
    };
    assert_eq!(a, b);
    assert_eq!(b, c);
    assert_eq!(c, d);
}
/// The terminals one turn at `now` samples.
fn next_turn(
    fixture: &Fixture,
    schedule: &mut crate::local_terminal_service::process_observer::Schedule,
    now: Instant,
) -> std::collections::BTreeSet<usize> {
    fixture.barrier().unwrap();
    fixture.effects.lock().unwrap().clear();
    fixture
        .service
        .process_observer_turn_at_for_test(schedule, now);
    let effects = fixture.barrier().unwrap();
    effects
        .iter()
        .filter_map(|effect| match effect {
            Effect::Attach(_, target) => Some(*target),
            _ => None,
        })
        .collect()
}
/// A Client that shows the terminal `target` for as long as its connection stands.
fn show(fixture: &Fixture, target: usize) -> super::super::LocalTerminalConnection<'_> {
    use orchbee_client_server_protocol::{
        ClientMessage, ServerMessage, TerminalViewerOutcome, TerminalViewerRequest,
    };
    let mut connection = fixture.service.client_connection();
    let ServerMessage::TerminalViewerResult(result) =
        connection.execute(ClientMessage::TerminalViewer(TerminalViewerRequest::new(
            client_id(9100),
            fixture.attach(target, true),
        )))
    else {
        panic!("viewer result")
    };
    assert!(matches!(
        result.into_outcome(),
        TerminalViewerOutcome::Attached { .. }
    ));
    connection
}
#[test]
fn a_terminal_some_client_shows_is_due_every_turn_and_any_other_waits_after_its_sample() {
    use std::collections::BTreeSet;
    let fixture = Fixture::new();
    let connection = show(&fixture, 3);
    let mut schedule = Default::default();
    // The turns all read one instant, however long the test takes; the last reads a second later.
    let now = std::time::Instant::now();
    // Eight terminals a turn: the next takes the two never sampled, and the shown one again.
    let first = next_turn(&fixture, &mut schedule, now);
    assert_eq!(first.len(), 8);
    let mut due: BTreeSet<_> = (0..10).filter(|target| !first.contains(target)).collect();
    due.insert(3);
    assert_eq!(next_turn(&fixture, &mut schedule, now), due);
    assert_eq!(next_turn(&fixture, &mut schedule, now), BTreeSet::from([3]));
    drop(connection);
    assert!(next_turn(&fixture, &mut schedule, now).is_empty());
    // A second after their samples every terminal is due again, eight a turn.
    let later = now + std::time::Duration::from_secs(1);
    assert_eq!(next_turn(&fixture, &mut schedule, later).len(), 8);
}
// A person looks at a finished answer for minutes, and every sample costs this computer work.
#[test]
fn a_shown_terminal_that_stands_still_is_sampled_less_often_until_its_screen_changes() {
    let fixture = Fixture::new();
    let _connection = show(&fixture, 3);
    let mut schedule = Default::default();
    // How many of three turns at one instant sample the shown terminal; two take all ten in.
    let mut sampled = |at: Instant| {
        (0..3)
            .filter(|_| next_turn(&fixture, &mut schedule, at).contains(&3))
            .count()
    };
    let now = Instant::now();
    assert!(sampled(now) > 1, "it is due in every turn at first");
    let still = now + Duration::from_secs(3);
    assert_eq!(
        sampled(still),
        1,
        "a still screen is not read in every turn"
    );
    assert_eq!(sampled(still + Duration::from_millis(50)), 0);
    // The Worker's frames carry another revision from here on.
    fixture.fault.store(SOURCE_UNCHANGED, Ordering::Release);
    let changed = still + Duration::from_millis(400);
    assert!(sampled(changed) > 1, "a change is seen soon, then followed");
}
#[test]
fn periodic_turns_observe_lifecycle_and_content_before_process_refusal_and_release_before_next_attach()
 {
    let fixture = Fixture::new();
    let mut cursor = Default::default();
    fixture.service.process_observer_turn_for_test(&mut cursor);
    let effects = fixture.barrier().unwrap();
    assert!((1..=8).contains(&(effects.len() / 7)));
    assert_eq!(effects.len() % 7, 0);
    for events in effects.chunks_exact(7) {
        let [
            Effect::Attach(a, _),
            Effect::ProcessInfo(b),
            Effect::Lifecycle(l),
            Effect::Poll(p1),
            Effect::Feedback(f),
            Effect::Poll(p2),
            Effect::Detach(c),
        ] = events
        else {
            panic!("unexpected effects: {events:?}")
        };
        assert_eq!(a, b);
        assert_eq!(b, c);
        assert!([l, p1, f, p2].iter().all(|id| *id == a));
    }
    assert!(!fixture.service.process_observer_pending_for_test());
    for _ in 0..10 {
        fixture.service.process_observer_turn_for_test(&mut cursor);
    }
    let effects = fixture.barrier().unwrap();
    let targets: std::collections::BTreeSet<_> = effects
        .iter()
        .filter_map(|e| {
            if let Effect::Attach(_, target) = e {
                Some(target)
            } else {
                None
            }
        })
        .collect();
    assert_eq!(targets.len(), 10);
}

#[test]
fn configured_source_capture_names_an_ended_terminal_only_on_the_hosts_word() {
    use orchbee_workbench_protocol::ConfiguredCommandFailure as F;
    let fixture = Fixture::new();
    let target = fixture
        .service
        .coordinator
        .lock()
        .unwrap()
        .process_observation_targets()
        .unwrap()
        .remove(0);
    assert!(
        fixture
            .service
            .configured_command_capture(&target, None)
            .is_ok(),
        "a running source that paints is captured"
    );
    for (fault, expected) in [
        (SOURCE_EXITED, F::SourceExited),
        (SOURCE_EXITED_UNREAD, F::Unavailable),
        (SOURCE_UNPAINTED, F::Unavailable),
    ] {
        fixture.fault.store(fault, Ordering::Release);
        assert_eq!(
            fixture
                .service
                .configured_command_capture(&target, None)
                .err(),
            Some(expected),
            "fault {fault}"
        );
    }
}

#[test]
fn known_agent_is_sampled_each_round_while_nine_other_terminals_remain_fair() {
    let fixture = Fixture::new();
    let mut coordinator = fixture.service.coordinator.lock().unwrap();
    let target = coordinator.process_observation_targets().unwrap().remove(0);
    let now = Instant::now();
    assert!(coordinator.observe_host_process(
        target.target,
        &static_codex_process(0, [1; 16]),
        now,
        now
    ));
    assert!(coordinator.process_observation_has_agent(&target));
    let mut stale = target.clone();
    stale.target.worker.generation = orchbee_capability_node_protocol::WorkerGeneration::new(
        std::num::NonZeroU64::new(2).unwrap(),
    );
    assert!(!coordinator.process_observation_has_agent(&stale));
    drop(coordinator);
    let mut schedule = Default::default();
    let mut discovered = std::collections::BTreeSet::new();
    for _ in 0..9 {
        fixture.effects.lock().unwrap().clear();
        fixture
            .service
            .process_observer_turn_for_test(&mut schedule);
        let effects = fixture.barrier().unwrap();
        let attached: Vec<_> = effects
            .iter()
            .filter_map(|effect| match effect {
                Effect::Attach(_, target) => Some(*target),
                _ => None,
            })
            .collect();
        assert_eq!(attached.len(), 2);
        assert_eq!(
            attached[1], 0,
            "known Agent must not wait for the discovery scan"
        );
        discovered.insert(attached[0]);
    }
    assert_eq!(discovered, (1..10).collect());
}

#[test]
fn static_codex_reads_its_screen_from_a_frame_no_older_than_process_before() {
    use orchbee_workbench_protocol::{
        PanelAgentAction, PanelAgentOutcome, PanelAgentRequest, PanelAgentState, ProtocolVersion,
        WorkbenchRequestId,
    };
    // The first frame predates the lifecycle read unless the terminal has not changed since.
    for (source, refreshed) in [(0, true), (SOURCE_UNCHANGED, false)] {
        let fixture = Fixture::with_static_codex();
        fixture.fault.store(source, Ordering::Release);
        let target = fixture
            .service
            .coordinator
            .lock()
            .unwrap()
            .process_observation_targets()
            .unwrap()
            .remove(0);
        let seed = static_codex_process(0, [1; 16]);
        let origin = Instant::now() - Duration::from_secs(3);
        let settle = origin - crate::session_coordinator::PROCESS_IDENTITY_SETTLE;
        for at in [settle, origin] {
            assert!(
                fixture
                    .service
                    .coordinator
                    .lock()
                    .unwrap()
                    .observe_host_process(target.target, &seed, at, at)
            );
        }
        let stop = std::sync::atomic::AtomicBool::new(false);
        assert!(
            fixture
                .service
                .sample_process_target(
                    &target,
                    &stop,
                    &crate::agent_screen::ScreenDetector::bundled().unwrap(),
                    None,
                    &mut Default::default(),
                )
                .is_none(),
            "the exact Detach must settle before the sampler returns",
        );
        let effects = fixture.barrier().unwrap();
        let (attachment, steps) = match effects.as_slice() {
            [
                Effect::Attach(attachment, 0),
                Effect::ProcessInfo(before),
                Effect::Lifecycle(lifecycle),
                Effect::Poll(first),
                Effect::Feedback(reset),
                Effect::Poll(captured),
                Effect::ProcessInfo(after),
                Effect::Detach(detach),
            ] if refreshed => (
                attachment,
                vec![before, lifecycle, first, reset, captured, after, detach],
            ),
            [
                Effect::Attach(attachment, 0),
                Effect::ProcessInfo(before),
                Effect::Lifecycle(lifecycle),
                Effect::Poll(captured),
                Effect::ProcessInfo(after),
                Effect::Detach(detach),
            ] if !refreshed => (attachment, vec![before, lifecycle, captured, after, detach]),
            _ => panic!(
                "source {source}: one frame no older than process-before must precede                  process-after: {effects:?}"
            ),
        };
        assert!(steps.into_iter().all(|id| id == attachment));

        let snapshot = super::fixture::read_snapshot(&fixture.service);
        let pane = orchbee_server::semantic_panes_for_binding(&snapshot, &target.binding).remove(0);
        let result = fixture.service.execute_panel_agent(PanelAgentRequest {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 77_777)).unwrap(),
            session_id: snapshot.session_id,
            action: PanelAgentAction::Read {
                panel_ids: vec![pane.panel_id],
            },
        });
        let mut panels = match result.outcome {
            PanelAgentOutcome::Read { panels, .. } => panels,
            other => panic!("agent read failed: {other:?}"),
        };
        let view = panels.remove(0).report.expect("bound Agent view");
        assert_eq!(view.agent.as_deref(), Some("codex"));
        assert_eq!(view.state, PanelAgentState::Working, "source {source}");
    }
}

#[test]
fn semantic_events_keep_real_settlement_independent_of_process_refusal_and_reject_old_versions() {
    use orchbee_workbench_protocol::{
        SemanticEventFilter, SemanticEventKind as K, SemanticEventMatch, SemanticEventScope,
    };
    let fixture = Fixture::new();
    let journal = fixture.service.event_journal().unwrap();
    let cursor = journal.head().unwrap();
    let mut round = Default::default();
    fixture.service.process_observer_turn_for_test(&mut round);
    let filters = [K::PaneExited, K::PaneOutputChanged].map(|event| SemanticEventFilter::Event {
        event,
        scope: SemanticEventScope::All {},
        condition: SemanticEventMatch::Any {},
    });
    let page = journal
        .read(
            &cursor,
            &filters,
            32,
            orchbee_server::PublicationReader::Full,
        )
        .unwrap();
    let effects = fixture.barrier().unwrap();
    let samples = effects
        .iter()
        .filter(|e| matches!(e, Effect::Attach(..)))
        .count();
    assert!((1..=8).contains(&samples));
    assert_eq!(page.events.len(), samples);
    assert!(page.events.iter().all(|event| event.event == K::PaneExited));
    let mut coordinator = fixture.service.coordinator.lock().unwrap();
    let target = coordinator.process_observation_targets().unwrap().remove(0);
    let baseline = journal.head().unwrap();
    let started = Instant::now();
    assert!(coordinator.observe_terminal_projection(
        target.target,
        Some((u64::MAX, 7)),
        None,
        Some((42, true)),
        started,
        started
    ));
    let changed = journal
        .read(
            &baseline,
            &filters,
            32,
            orchbee_server::PublicationReader::Full,
        )
        .unwrap();
    assert_eq!(changed.events.len(), 1);
    assert_eq!(changed.events[0].event, K::PaneOutputChanged);
    let started = Instant::now();
    assert!(!coordinator.observe_terminal_projection(
        target.target,
        Some((1, 9)),
        None,
        Some((41, false)),
        started,
        started
    ));
    assert!(
        journal
            .read(
                &changed.cursor,
                &filters,
                32,
                orchbee_server::PublicationReader::Full
            )
            .unwrap()
            .events
            .is_empty()
    );
}

#[test]
fn semantic_events_pending_physical_baseline_is_busy_and_real_source_refusal_never_becomes_timeout()
{
    use crate::workbench_service::{WorkbenchExecution, WorkbenchPolicy, WorkbenchService};
    use orchbee_workbench_protocol::{
        ProtocolVersion, SemanticEventFilter, SemanticEventSource, SemanticEventsAction,
        SemanticEventsFailure, SemanticEventsOutcome, SemanticEventsRequest, SemanticOutputMatch,
        SemanticOutputSource, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
    };
    let fixture = Fixture::new();
    let snapshot = super::fixture::read_snapshot(&fixture.service);
    let target = fixture
        .service
        .coordinator
        .lock()
        .unwrap()
        .process_observation_targets()
        .unwrap()
        .remove(0);
    let pane = orchbee_server::semantic_panes_for_binding(&snapshot, &target.binding).remove(0);
    let service = WorkbenchService::new(
        WorkbenchPolicy {
            read: true,
            manage_navigation: false,
            associate_directory: false,
            create_terminal: false,
            manage_terminal_lifecycle: false,
        },
        std::sync::Arc::clone(&fixture.service),
    );
    let connection = service.client_connection(std::num::NonZeroU64::MIN);
    let id = WorkbenchRequestId::parse(&"a".repeat(32)).unwrap();
    let exchange = |action| {
        let request = SemanticEventsRequest {
            protocol_version: ProtocolVersion,
            request_id: id.clone(),
            session_id: snapshot.session_id.clone(),
            action,
        };
        let WorkbenchExecution::Response(WorkbenchResponse::Events(result)) =
            connection.execute(WorkbenchRequest::Events(request.clone()))
        else {
            panic!("event reply")
        };
        assert!(result.answers(&request));
        result.outcome
    };
    assert!(matches!(
        exchange(SemanticEventsAction::Subscribe {
            subscription_id: id.clone(),
            filters: vec![SemanticEventFilter::OutputMatched {
                target: SemanticEventSource {
                    panel_id: pane.panel_id,
                    presentation_id: Some(pane.presentation_id)
                },
                source: SemanticOutputSource::Recent,
                lines: 80,
                matcher: SemanticOutputMatch::Substring {
                    value: "match".into()
                },
                strip_ansi: true,
                client_id: None,
            }],
            after: None,
        }),
        SemanticEventsOutcome::Opened { .. }
    ));
    assert!(matches!(
        exchange(SemanticEventsAction::Wait {
            subscription_id: id.clone(),
            timeout_milliseconds: 0
        }),
        SemanticEventsOutcome::Failed {
            reason: SemanticEventsFailure::Busy
        }
    ));
    assert!(matches!(
        exchange(SemanticEventsAction::Wait {
            subscription_id: id.clone(),
            timeout_milliseconds: 1000
        }),
        SemanticEventsOutcome::Failed {
            reason: SemanticEventsFailure::SourceUnavailable
        }
    ));
    assert!(matches!(
        exchange(SemanticEventsAction::Close {
            subscription_id: id.clone()
        }),
        SemanticEventsOutcome::Closed { .. }
    ));
    let effects = fixture.barrier().unwrap();
    assert_eq!(
        effects
            .iter()
            .filter(|effect| matches!(effect, Effect::Attach(..)))
            .count(),
        1
    );
    assert_eq!(
        effects
            .iter()
            .filter(|effect| matches!(effect, Effect::Detach(..)))
            .count(),
        1
    );
}

#[test]
fn semantic_events_output_refusal_is_not_a_false_timeout_and_uncertain_cleanup_blocks_replacement()
{
    use crate::local_terminal_service::semantic_events::OutputRead;
    use orchbee_workbench_protocol::{SemanticEventsFailure as F, SemanticOutputSource};
    let fixture = Fixture::new();
    let target = fixture
        .service
        .coordinator
        .lock()
        .unwrap()
        .process_observation_targets()
        .unwrap()
        .remove(0);
    let snapshot = super::fixture::read_snapshot(&fixture.service);
    let pane = orchbee_server::semantic_panes_for_binding(&snapshot, &target.binding).remove(0);
    let stop = std::sync::atomic::AtomicBool::new(false);
    let read = OutputRead {
        source: SemanticOutputSource::Recent,
        lines: 80,
        strip_ansi: true,
        viewport: None,
    };
    assert!(matches!(
        fixture.service.capture_event_output(
            &target,
            pane.clone(),
            snapshot.revision,
            &read,
            &stop
        ),
        Err(F::SourceUnavailable)
    ));
    fixture.detach_refusals.store(1, Ordering::Release);
    assert!(matches!(
        fixture.service.capture_event_output(
            &target,
            pane.clone(),
            snapshot.revision,
            &read,
            &stop
        ),
        Err(F::PhysicalUnknown)
    ));
    let effects = fixture.barrier().unwrap();
    assert_eq!(
        effects
            .iter()
            .filter(|effect| matches!(effect, Effect::Attach(..)))
            .count(),
        2
    );
    assert!(matches!(
        fixture
            .service
            .capture_event_output(&target, pane, snapshot.revision, &read, &stop),
        Err(F::SourceUnavailable)
    ));
    let effects = fixture.barrier().unwrap();
    let refused = effects
        .iter()
        .position(|effect| matches!(effect, Effect::DetachRefused(..)))
        .unwrap();
    assert!(matches!(effects[refused + 1], Effect::Detach(..)));
    assert!(matches!(effects[refused + 2], Effect::Attach(..)));
}
#[test]
fn uncertain_cleanup_blocks_new_attachments_and_transfers_to_matching_worker_shutdown() {
    let fixture = Fixture::new();
    fixture.detach_refusals.store(2, Ordering::Release);
    let mut cursor = Default::default();
    fixture.service.process_observer_turn_for_test(&mut cursor);
    assert!(fixture.service.process_observer_pending_for_test());
    fixture.service.process_observer_turn_for_test(&mut cursor);
    let effects = fixture.barrier().unwrap();
    assert_eq!(
        effects
            .iter()
            .filter(|e| matches!(e, Effect::Attach(..)))
            .count(),
        1
    );
    assert_eq!(
        effects
            .iter()
            .filter(|e| matches!(e, Effect::DetachRefused(..)))
            .count(),
        2
    );
    fixture.service.process_observer_turn_for_test(&mut cursor);
    assert!(!fixture.service.process_observer_pending_for_test());
    // A separate uncertainty survives sampler stop; exact retired Worker proof owns its release.
    fixture.detach_refusals.store(1, Ordering::Release);
    fixture.service.process_observer_turn_for_test(&mut cursor);
    let old = fixture
        .service
        .workers
        .lock()
        .unwrap()
        .request_handle()
        .unwrap();
    fixture
        .service
        .stop_process_observer_before(Instant::now())
        .unwrap();
    assert!(fixture.service.process_observer_pending_for_test());
    fixture.replace_worker();
    let current = fixture
        .service
        .workers
        .lock()
        .unwrap()
        .request_handle()
        .unwrap();
    assert!(
        fixture
            .service
            .finish_process_observer_after_worker_exit(&current)
            .is_err()
    );
    assert!(fixture.service.process_observer_pending_for_test());
    fixture
        .service
        .finish_process_observer_after_worker_exit(&old)
        .unwrap();
    assert!(!fixture.service.process_observer_pending_for_test());
}
#[test]
fn discovered_target_cannot_attach_a_new_worker_generation_or_run_after_cancel() {
    let fixture = Fixture::new();
    let target = fixture
        .service
        .coordinator
        .lock()
        .unwrap()
        .process_observation_targets()
        .unwrap()
        .remove(0);
    let stop = std::sync::atomic::AtomicBool::new(true);
    assert!(
        fixture
            .service
            .sample_process_target(
                &target,
                &stop,
                &crate::agent_screen::ScreenDetector::bundled().unwrap(),
                None,
                &mut Default::default(),
            )
            .is_none()
    );
    assert!(fixture.barrier().unwrap().is_empty());
    stop.store(false, Ordering::Release);
    fixture.replace_worker();
    assert!(
        fixture
            .service
            .sample_process_target(
                &target,
                &stop,
                &crate::agent_screen::ScreenDetector::bundled().unwrap(),
                None,
                &mut Default::default(),
            )
            .is_none()
    );
    assert!(fixture.barrier().unwrap().is_empty());
}

#[test]
fn checkpoint_viewer_cleanup_is_owned_after_sampler_join_and_prevents_another_capture() {
    let fixture = Fixture::new();
    assert!(fixture.service.settle_checkpoint_viewer(None).is_err());
    fixture
        .service
        .stop_process_observer_before(Instant::now())
        .unwrap();
    let (_, targets) = fixture
        .service
        .coordinator
        .lock()
        .unwrap()
        .checkpoint_observation_targets()
        .unwrap();
    fixture.detach_refusals.store(2, Ordering::Release);
    let (_, pending) = fixture.service.sample_checkpoint_directory(&targets[0]);
    assert!(pending.is_some());
    assert!(fixture.service.settle_checkpoint_viewer(pending).is_err());
    assert!(fixture.service.settle_checkpoint_viewer(None).is_err());
    assert!(fixture.service.process_observer_pending_for_test());
    let effects = fixture.barrier().unwrap();
    assert_eq!(
        effects
            .iter()
            .filter(|e| matches!(e, Effect::Attach(..)))
            .count(),
        1
    );
    fixture.service.settle_checkpoint_viewer(None).unwrap();
    assert!(!fixture.service.process_observer_pending_for_test());
    let (_, pending) = fixture.service.sample_checkpoint_directory(&targets[1]);
    assert!(pending.is_none());
    fixture.service.settle_checkpoint_viewer(pending).unwrap();
    let effects = fixture.barrier().unwrap();
    assert_eq!(
        effects
            .iter()
            .filter(|e| matches!(e, Effect::Attach(..)))
            .count(),
        2
    );
}
