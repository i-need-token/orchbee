use super::*;
use crate::invocation::AgentTarget;
use orchbee_workbench_protocol::PanelAgentView;
use serde_json::json;

#[test]
fn idle_never_satisfies_completion_and_explicit_outcomes_do_not_require_a_client() {
    for (status, wanted) in [
        (Status::Idle, AgentWaitCondition::Idle),
        (Status::Done, AgentWaitCondition::Succeeded),
        (Status::Error, AgentWaitCondition::Failed),
    ] {
        let initial = read(1, 1, status, &[]);
        let state = State::new(
            &initial,
            &[
                AgentWaitCondition::Idle,
                AgentWaitCondition::Succeeded,
                AgentWaitCondition::Failed,
            ],
            None,
            false,
        )
        .unwrap();
        // `idle` asks whether the Agent rests at its prompt, which a finished turn also answers.
        let matched = state.initial_match(&initial).unwrap().conditions;
        assert!(matched.contains(&wanted) && matched.contains(&AgentWaitCondition::Idle));
        assert!(
            matched
                .iter()
                .all(|c| [wanted, AgentWaitCondition::Idle].contains(c))
        );
        assert!(admit(&[wanted]).is_ok());
    }
    let initial = read(1, 1, Status::Idle, &[]);
    let mut state = State::new(&initial, &[AgentWaitCondition::Done], None, false).unwrap();
    assert!(state.initial_match(&initial).is_none());
    assert!(
        state
            .observe(&read(2, 2, Status::Working, &[(2, Status::Working)]))
            .unwrap()
            .is_none()
    );
    let result = state
        .observe(&read(3, 3, Status::Done, &[(3, Status::Done)]))
        .unwrap()
        .unwrap();
    assert_eq!(result.conditions, [AgentWaitCondition::Done]);
}

// Ordinary report-state waits retain
// the last eligible event; prompt settlement requires activity and current resting state.
// An Agent's report that a turn ended is activity too: a short turn may pass between two looks.
// Client done/release events and wall-clock scheduling are outside this pure oracle.
#[test]
fn generated_status_pages_refine_retained_wait_and_prompt_activity_policy() {
    fn acts(state: Status) -> bool {
        !matches!(state, Status::Idle | Status::Unknown)
    }
    /// An Agent at its prompt after a turn is idle as well.
    fn meets(state: Status, wanted: Status) -> bool {
        state == wanted || wanted == Status::Idle && matches!(state, Status::Done | Status::Error)
    }
    fn disagrees(initial: Status, events: &[Status], wanted: Status, prompt: bool) -> bool {
        let mut states = vec![initial];
        for event in events {
            if states.last() != Some(event) {
                states.push(*event);
            }
        }
        let changes: Vec<_> = states
            .iter()
            .enumerate()
            .skip(1)
            .map(|(i, s)| (i as u64 + 1, *s))
            .collect();
        let current = *states.last().unwrap();
        let condition = match wanted {
            Status::Idle => AgentWaitCondition::Idle,
            Status::Working => AgentWaitCondition::Working,
            Status::Blocked => AgentWaitCondition::Blocked,
            Status::Unknown => AgentWaitCondition::Unknown,
            Status::Done => AgentWaitCondition::Succeeded,
            Status::Error => AgentWaitCondition::Failed,
            Status::Opening => unreachable!("opening has no wait condition"),
        };
        let mut state = State::new(&read(1, 1, initial, &[]), &[condition], None, prompt).unwrap();
        let actual = state
            .observe(&read(states.len() as u64, 2, current, &changes))
            .unwrap();
        let historical = if !prompt {
            changes
                .iter()
                .rev()
                .find(|(_, s)| meets(*s, wanted))
                .copied()
        } else if initial != Status::Working {
            changes
                .iter()
                .find(|(_, s)| acts(*s))
                .copied()
                .filter(|(_, s)| meets(*s, wanted))
        } else {
            None
        };
        let active =
            !prompt || initial == Status::Working || states.iter().skip(1).any(|s| acts(*s));
        let expected = historical
            .map(|(seq, _)| Some(seq))
            .or_else(|| (active && meets(current, wanted)).then_some(None));
        actual.map(|m| m.change.map(|c| c.sequence.value())) != expected
    }
    let states = [
        Status::Idle,
        Status::Working,
        Status::Blocked,
        Status::Unknown,
        Status::Done,
        Status::Error,
    ];
    for seed in 1_u64..=32 {
        let mut rng = seed;
        for _ in 0..100 {
            let mut next = || {
                rng = rng.wrapping_mul(6364136223846793005).wrapping_add(1);
                states[(rng >> 32) as usize % states.len()]
            };
            let initial = next();
            let wanted = next();
            let events: Vec<_> = (0..12).map(|_| next()).collect();
            for prompt in [false, true] {
                if disagrees(initial, &events, wanted, prompt) {
                    let mut reduced = events.clone();
                    let mut i = 0;
                    while i < reduced.len() {
                        let mut candidate = reduced.clone();
                        candidate.remove(i);
                        if disagrees(initial, &candidate, wanted, prompt) {
                            reduced = candidate;
                        } else {
                            i += 1;
                        }
                    }
                    panic!(
                        "replay seed={seed} initial={initial:?} wanted={wanted:?} prompt={prompt} events={reduced:?}"
                    );
                }
            }
        }
    }
}
fn read(
    sequence: u64,
    revision: u64,
    status: Status,
    changes: &[(u64, Status)],
) -> TerminalAgentRead {
    let id = "1".repeat(32);
    TerminalAgentRead {
        source: json!({}),
        report_revision: WorkbenchRevision::new(revision),
        observation: Box::new(TerminalAgentObservation {
            binding: serde_json::from_value(
                json!({"presentationId":id,"generation":id,"hostEpoch":id,"hostTerminalId":id}),
            )
            .unwrap(),
            sequence: WorkbenchRevision::new(sequence),
            changes: changes
                .iter()
                .map(|(n, s)| TerminalAgentChange {
                    sequence: WorkbenchRevision::new(*n),
                    agent: Some("pi".into()),
                    state: *s,
                })
                .collect(),
            view: PanelAgentView {
                agent: Some("pi".into()),
                state: status,
                ..Default::default()
            },
        }),
    }
}
#[test]
fn prompt_does_not_match_existing_idle_or_message_updates_and_retains_transient_activity() {
    let initial = read(1, 5, Status::Idle, &[]);
    let mut s = State::new(&initial, &[AgentWaitCondition::Idle], None, true).unwrap();
    assert!(s.initial_match(&initial).is_none());
    assert!(s.observe(&read(1, 6, Status::Idle, &[])).unwrap().is_none());
    assert!(!s.active);
    let matched = s
        .observe(&read(
            3,
            8,
            Status::Idle,
            &[(2, Status::Working), (3, Status::Idle)],
        ))
        .unwrap()
        .unwrap();
    assert!(s.active);
    assert_eq!(matched.conditions, [AgentWaitCondition::Idle]);
    assert!(matched.change.is_none());
}
#[test]
fn wait_matches_transients_but_prompt_settlement_requires_current_state() {
    let initial = read(1, 1, Status::Working, &[]);
    let latest = read(
        3,
        3,
        Status::Working,
        &[(2, Status::Idle), (3, Status::Working)],
    );
    let mut ordinary = State::new(&initial, &[AgentWaitCondition::Idle], None, false).unwrap();
    assert_eq!(
        ordinary
            .observe(&latest)
            .unwrap()
            .unwrap()
            .change
            .unwrap()
            .sequence
            .value(),
        2
    );
    let mut prompt = State::new(&initial, &[AgentWaitCondition::Idle], None, true).unwrap();
    assert!(prompt.observe(&latest).unwrap().is_none());
}
#[test]
fn a_rest_goes_on_only_while_no_other_state_came_between_two_looks() {
    use super::super::{Holds, holds};
    let until = [AgentWaitCondition::Idle, AgentWaitCondition::Blocked];
    let looks = [
        // A message that changes nothing about the state is a change as well.
        (Status::Idle, &[(2, Status::Idle)][..], "still"),
        (
            Status::Idle,
            &[(2, Status::Working), (3, Status::Done)][..],
            "again",
        ),
        (Status::Working, &[(2, Status::Working)][..], "no"),
    ];
    for (state, changes, expected) in looks {
        let sequence = changes.last().map_or(1, |(sequence, _)| *sequence);
        let seen = match holds(&until, &read(sequence, 9, state, changes)) {
            Holds::No => "no",
            Holds::Still => "still",
            Holds::Again => "again",
        };
        assert_eq!(seen, expected, "{state:?} after {changes:?}");
    }
}
#[test]
fn prompt_activity_can_match_blocked_and_preserves_condition_order() {
    let initial = read(1, 1, Status::Unknown, &[]);
    let mut s = State::new(
        &initial,
        &[
            AgentWaitCondition::NeedsAttention,
            AgentWaitCondition::Blocked,
        ],
        None,
        true,
    )
    .unwrap();
    let matched = s
        .observe(&read(
            3,
            3,
            Status::Idle,
            &[(2, Status::Blocked), (3, Status::Idle)],
        ))
        .unwrap()
        .unwrap();
    assert_eq!(
        matched.conditions,
        [
            AgentWaitCondition::NeedsAttention,
            AgentWaitCondition::Blocked
        ]
    );
    assert_eq!(matched.change.unwrap().state, Status::Blocked);
}
#[test]
fn physical_wait_pins_identity_and_rejects_gaps_future_fences_and_provider_aba() {
    let initial = read(1, 1, Status::Idle, &[]);
    assert!(
        State::new(
            &initial,
            &[AgentWaitCondition::Idle],
            Some(AgentSafeInteger::new(2)),
            false
        )
        .is_err()
    );
    let mut s = State::new(
        &initial,
        &[AgentWaitCondition::Idle],
        Some(AgentSafeInteger::new(1)),
        false,
    )
    .unwrap();
    assert!(s.initial_match(&initial).is_none());
    assert!(s.observe(&read(1, 2, Status::Idle, &[])).unwrap().is_some());
    assert!(
        s.observe(&read(3, 3, Status::Idle, &[(3, Status::Idle)]))
            .is_err()
    );
    let mut aba = read(
        3,
        4,
        Status::Idle,
        &[(2, Status::Working), (3, Status::Idle)],
    );
    aba.observation.changes[0].agent = Some("claude".into());
    assert!(s.observe(&aba).is_err());
    let mut other = read(1, 2, Status::Idle, &[]);
    other.observation.binding.host_epoch =
        orchbee_agent_observation_protocol::AgentHostEpoch::parse(&"2".repeat(32)).unwrap();
    assert!(s.observe(&other).is_err());
    assert!(
        admit(&[
            AgentWaitCondition::Idle,
            AgentWaitCondition::Done,
            AgentWaitCondition::Blocked
        ])
        .is_ok()
    );
    assert!(admit(&[AgentWaitCondition::Done]).is_ok());
    assert!(admit(&[AgentWaitCondition::Fresh]).is_err());
    assert!(admit(&[AgentWaitCondition::Idle]).is_ok());
}

#[test]
fn physical_wait_documents_reject_fabricated_fields_and_incomplete_client_views() {
    let mut initial = read(1, 1, Status::Idle, &[]);
    let id = "1".repeat(32);
    initial.source =
        json!({"sessionId":id,"workbenchRevision":"1","reportRevision":"1","requestId":id});
    let target = AgentTarget::Auto {
        target: orchbee_agent_observation_protocol::AgentSessionId::parse("test").unwrap(),
    };
    let start = std::time::Instant::now();
    let options = super::super::Options {
        selected: None,
        target: &target,
        own: None,
        binding: &initial.observation.binding.clone(),
        until: &[AgentWaitCondition::Idle],
        after_revision: None,
        timeout_ms: Some(1000),
        acts_within: super::super::READ_BUDGET,
        start,
        total: super::super::WaitDeadline::new(start, Some(1000)).unwrap(),
    };
    let matched = State::new(&initial, options.until, None, false)
        .unwrap()
        .initial_match(&initial)
        .unwrap();
    let matched = super::super::matched_result(&options, initial, matched, 1, None);
    let mut doc = json!({"schema":"orchbee.agent.wait","version":1,"source":matched.read.source,"result":matched.waited_document()});
    let schema: serde_json::Value =
        serde_json::from_str(include_str!("../../../schemas/orchbee.agent.wait.json")).unwrap();
    let validator = jsonschema::validator_for(&schema).unwrap();
    let errors: Vec<_> = validator.iter_errors(&doc).map(|e| e.to_string()).collect();
    assert!(errors.is_empty(), "{errors:?}");
    doc["result"]["clientView"] = json!({"clientId":id,"operationId":id,
        "view":{"workbenchRevision":"1","phase":"starting","selection":null},
        "reportRevision":"1","sequence":"1","seen":true,"status":"idle","outerFocused":null});
    validator.validate(&doc).unwrap();
    let receipt = crate::cli::send::test_receipt(
        orchbee_client_server_protocol::TerminalSendOutcome::Accepted {
            progress: orchbee_client_server_protocol::SendProgress::complete(2, 5),
            cleanup: orchbee_client_server_protocol::SendCleanupStatus::Confirmed,
        },
    )
    .document();
    let mut prompted = matched.document();
    prompted["clientView"] = doc["result"]["clientView"].clone();
    let mut prompt = json!({"schema":"orchbee.agent.prompt","version":1,"source":receipt["source"],
        "result":{"target":doc["result"]["target"],"submission":receipt,"wait":prompted}});
    let prompt_schema: serde_json::Value =
        serde_json::from_str(include_str!("../../../schemas/orchbee.agent.prompt.json")).unwrap();
    let prompt_validator = jsonschema::validator_for(&prompt_schema).unwrap();
    prompt_validator.validate(&prompt).unwrap();
    prompt["result"]["wait"] = serde_json::Value::Null;
    assert!(prompt_validator.is_valid(&prompt));
    doc["result"]["clientView"]
        .as_object_mut()
        .unwrap()
        .remove("sequence");
    assert!(!validator.is_valid(&doc));
    doc["result"]["clientView"] = serde_json::Value::Null;
    assert!(validator.is_valid(&doc));
    doc["result"]["session"] = json!({});
    assert!(!validator.is_valid(&doc));
    let schema: serde_json::Value = serde_json::from_str(include_str!(
        "../../../schemas/orchbee.cli.failure.agent.json"
    ))
    .unwrap();
    let validator = jsonschema::validator_for(&schema).unwrap();
    for (kind, reason) in [
        (FailureKind::Rejected, "history-lost"),
        (FailureKind::NotFound, "binding-changed"),
        (FailureKind::Timeout, "read-deadline"),
        (FailureKind::OutputTooLarge, "output-too-large"),
    ] {
        let mut doc = error(kind, reason).document();
        assert!(validator.is_valid(&doc), "{doc}");
        doc["version"] = json!(3);
        assert!(!validator.is_valid(&doc));
    }
}
// After an update the history counts from another Server's start, and nothing says what happened in
// between but the state itself.
#[test]
fn a_history_that_started_over_shows_only_what_differs_from_the_last_state_seen() {
    let working = read(40, 90, Status::Working, &[]);
    let until = [AgentWaitCondition::Idle];
    let fence = Some(AgentSafeInteger::new(90));
    for (after, matches) in [(Status::Idle, true), (Status::Working, false)] {
        let mut state = State::new(&working, &until, fence, false).unwrap();
        let first = read(2, 3, after, &[]);
        state.start_over(&first);
        assert_eq!(state.observe(&first).unwrap().is_some(), matches);
        let idle = read(3, 4, Status::Idle, &[(3, Status::Idle)]);
        assert!(state.observe(&idle).unwrap().is_some());
    }

    // The state the caller's threshold was taken at is not news from the new Server.
    let idle = read(40, 90, Status::Idle, &[]);
    let mut state = State::new(&idle, &until, fence, false).unwrap();
    let first = read(2, 3, Status::Idle, &[]);
    state.start_over(&first);
    assert!(state.observe(&first).unwrap().is_none());

    // A prompt whose Agent was not seen at work has not settled.
    let mut state = State::new(&idle, &until, None, true).unwrap();
    state.start_over(&first);
    assert!(state.observe(&first).unwrap().is_none());
}
