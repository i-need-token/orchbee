use super::*;
use orchbee_capability_node_protocol::{HostCreationId, HostEpoch, HostTerminalId};
use orchbee_workbench_protocol::{
    SessionId, TerminalId, WorkbenchPanelId, WorkbenchProtocolDocument, WorkbenchRequestId,
    WorkerId, parse_snapshot, serialize_document,
};
use serde_json::{Value, json};
use std::num::NonZeroU64;
mod explanation;
fn binding(n: u128) -> PresentationBinding {
    PresentationBinding {
        terminal_id: TerminalId::parse(&format!("{n:032x}")).unwrap(),
        worker_id: WorkerId::parse(&format!("{:032x}", 99)).unwrap(),
    }
}
fn physical(n: u128, generation: u64) -> TerminalAgentBinding {
    TerminalAgentBinding {
        binding: binding(n),
        worker_generation: WorkerGeneration::new(NonZeroU64::new(generation).unwrap()),
        identity: HostTerminalIdentity::new(
            HostCreationId::from_bytes([1; 16]).unwrap(),
            HostEpoch::from_bytes([2; 16]).unwrap(),
            HostTerminalId::from_bytes([3; 16]).unwrap(),
        ),
    }
}
fn tree() -> Value {
    json!({"kind":"workbench.snapshot","protocolVersion":1,"revision":"9","sessionId":format!("{:032x}",80),"navigation":{"workspaceOrder":[],"projects":[],"directories":[],"workspaces":[{"workspaceId":format!("{:032x}",1),"terminalContextId":format!("{:032x}",1),"projectId":null,"primaryDirectoryId":null,"label":"Workspace"}]},"terminalContexts":[{"terminalContextId":format!("{:032x}",1),"groups":[],"tabs":[{"tabId":format!("{:032x}",2),"label":"tab","pinned":false,"groupId":null,"root":{"kind":"panel","panelId":format!("{:032x}",3),"primaryPresentation":{"customLabel":null,"presentationId":format!("{:032x}",4),"label":"main","binding":binding(1)},"childPresentations":[{"customLabel":null,"presentationId":format!("{:032x}",5),"label":"child","binding":binding(2)}]}}]}]})
}
fn install(a: &mut WorkbenchAuthority, doc: &Value) {
    let snap = parse_snapshot(&serde_json::to_vec(doc).unwrap()).unwrap();
    a.projection = crate::workbench_projection::WorkbenchProjectionStore::load(
        &serialize_document(&WorkbenchProtocolDocument::Snapshot(snap)).unwrap(),
    )
    .unwrap();
}
fn owner() -> WorkbenchAuthority {
    let mut a =
        WorkbenchAuthority::new(SessionId::parse(&format!("{:032x}", 80)).unwrap()).unwrap();
    install(&mut a, &tree());
    a
}
fn observation(presentation: u128, after: Option<u64>) -> Action {
    Action::Observe {
        binding: serde_json::from_value(json!({"presentationId":format!("{presentation:032x}"),
            "generation":"01".repeat(16), "hostEpoch":"02".repeat(16), "hostTerminalId":"03".repeat(16)})).unwrap(),
        after_sequence: after.map(WorkbenchRevision::new),
    }
}

#[test]
fn completion_is_a_server_fact_visible_to_a_client_that_never_observed_working() {
    let mut a = owner();
    let facts = [physical(1, 1)];
    invoke(&mut a, state("custom", "1"), &facts);
    invoke(
        &mut a,
        report(
            json!({"kind":"state","source":"custom","agent":"Team Agent",
        "state":"unknown","message":null,"sequence":"2"}),
        ),
        &facts,
    );
    invoke(
        &mut a,
        report(
            json!({"kind":"state","source":"custom","agent":"Team Agent",
        "state":"idle","message":null,"sequence":"3"}),
        ),
        &facts,
    );
    let checkpoint = || Action::States {
        presentation_ids: vec![
            orchbee_workbench_protocol::TerminalPresentationId::parse(&format!("{:032x}", 4))
                .unwrap(),
        ],
    };
    let answer = serde_json::to_value(invoke(&mut a, checkpoint(), &facts)).unwrap();
    assert_eq!(answer["presentations"][0]["snapshot"]["state"], "idle");
    assert_eq!(
        answer["presentations"][0]["snapshot"]["completion"], "awaiting-input",
        "a late Client must read completion from the Server, while raw Idle remains Idle"
    );
    assert!(
        !a.acknowledge_terminal_agent_input(&physical(1, 2), TerminalAgentClock::default())
            .unwrap()
    );
    assert!(
        a.acknowledge_terminal_agent_input(&facts[0], TerminalAgentClock::default())
            .unwrap()
    );
    let acknowledged = serde_json::to_value(invoke(&mut a, checkpoint(), &facts)).unwrap();
    let before = &answer["presentations"][0]["snapshot"];
    let after = &acknowledged["presentations"][0]["snapshot"];
    assert_eq!(after["completion"], "acknowledged");
    assert_eq!(after["state"], before["state"]);
    assert_eq!(
        after["sequence"], before["sequence"],
        "input must not create unread provider activity"
    );
    assert!(
        !a.acknowledge_terminal_agent_input(&facts[0], TerminalAgentClock::default())
            .unwrap()
    );
    let replacement =
        serde_json::to_value(invoke(&mut a, checkpoint(), &[physical(1, 2)])).unwrap();
    assert_eq!(
        replacement["presentations"][0]["snapshot"]["completion"],
        "none"
    );
}

/// A reader outside the Session is told of no Areas, so a Tab nobody named has its place among all of
/// its Workspace's Tabs, and two Agents in two Areas never share one.
#[test]
fn a_listed_tab_without_a_name_counts_on_from_one_area_to_the_next() {
    let id = |n: u128| format!("{n:032x}");
    let mut doc = tree();
    let context = doc["terminalContexts"][0].clone();
    doc["terminalContexts"][0]["tabs"][0]["automaticLabel"] = json!(true);
    doc["terminalContexts"][0]["tabs"][0]["root"]["childPresentations"] = json!([]);
    for (index, (area, terminal)) in [(11, 2), (12, 3)].into_iter().enumerate() {
        let mut other = context.clone();
        let tab = &mut other["tabs"][0];
        tab["automaticLabel"] = json!(index == 1);
        tab["tabId"] = json!(id(area + 10));
        tab["root"]["panelId"] = json!(id(area + 20));
        tab["root"]["primaryPresentation"]["presentationId"] = json!(id(area + 30));
        tab["root"]["primaryPresentation"]["binding"] = json!(binding(terminal));
        tab["root"]["childPresentations"] = json!([]);
        other["terminalContextId"] = json!(id(area));
        doc["terminalContexts"].as_array_mut().unwrap().push(other);
    }
    let split = |split: u128, left: Value, right: Value| {
        json!({"kind":"split","splitId":id(split),"orientation":"horizontal","children":[
            {"slotId":id(split + 1),"node":left},{"slotId":id(split + 2),"node":right}]})
    };
    let area = |context: u128| json!({"kind":"tabs","terminalContextId":id(context)});
    let file_bar = json!({"kind":"file-bar","areaId":id(60)});
    doc["navigation"]["workspaces"][0]["layout"] = json!({
        "root": split(40, area(1), split(50, area(11), file_bar)),
        "floating": [area(12)],
    });
    let mut a = owner();
    install(&mut a, &doc);
    let facts = [physical(1, 1), physical(2, 1), physical(3, 1)];
    for (panel, terminal) in [(3, 1), (31, 2), (32, 3)] {
        let report = Action::Report {
            panel_id: WorkbenchPanelId::parse(&id(panel)).unwrap(),
            expected_binding: binding(terminal),
            report: Box::new(
                serde_json::from_value(json!({"kind":"state","source":"custom","agent":"Agent",
                    "state":"working","message":null,"sequence":"1"}))
                .unwrap(),
            ),
        };
        invoke(&mut a, report, &facts);
    }
    let tabs: Vec<String> = a
        .session_agents(&facts, 10)
        .into_iter()
        .map(|agent| agent.tab)
        .collect();
    assert_eq!(tabs, ["1", "tab", "3"]);
}

#[test]
fn compact_states_cover_primary_child_unavailable_and_replaced_physical_generations() {
    let mut a = owner();
    let facts = [physical(1, 1), physical(2, 1)];
    invoke(&mut a, state("custom", "1"), &facts);
    let action = Action::States {
        presentation_ids: [4, 5]
            .into_iter()
            .map(|id| {
                orchbee_workbench_protocol::TerminalPresentationId::parse(&format!("{id:032x}"))
                    .unwrap()
            })
            .collect(),
    };
    let Outcome::States { presentations, .. } = invoke(&mut a, action.clone(), &facts) else {
        panic!("states")
    };
    assert_eq!(
        presentations[0].snapshot.as_ref().unwrap().agent.as_deref(),
        Some("Team Agent")
    );
    assert!(presentations[1].snapshot.as_ref().unwrap().agent.is_none());
    assert_eq!(
        presentations[0].snapshot.as_ref().unwrap().sequence.value(),
        1
    );
    let Outcome::States { presentations, .. } = invoke(&mut a, action.clone(), &facts[..1]) else {
        panic!("states")
    };
    assert!(presentations[1].snapshot.is_none());
    let mut changed = physical(1, 2);
    changed.identity = HostTerminalIdentity::new(
        HostCreationId::from_bytes([4; 16]).unwrap(),
        HostEpoch::from_bytes([5; 16]).unwrap(),
        HostTerminalId::from_bytes([6; 16]).unwrap(),
    );
    let Outcome::States { presentations, .. } = invoke(&mut a, action, &[changed]) else {
        panic!("states")
    };
    let current = presentations[0].snapshot.as_ref().unwrap();
    assert_eq!(current.binding.generation.as_str(), "04".repeat(16));
    assert_eq!(current.sequence.value(), 0);
    assert!(current.agent.is_none());
    assert_eq!(
        invoke(
            &mut a,
            Action::States {
                presentation_ids: vec![
                    orchbee_workbench_protocol::TerminalPresentationId::parse(&"7".repeat(32))
                        .unwrap()
                ]
            },
            &facts
        ),
        Outcome::Failed {
            reason: Failure::NotFound
        }
    );
}
#[test]
fn physical_observation_is_contiguous_and_isolates_child_membership() {
    let mut a = owner();
    let facts = [physical(1, 1), physical(2, 1)];
    invoke(&mut a, state("custom", "1"), &facts);
    invoke(
        &mut a,
        report(
            json!({"kind":"state","source":"custom","agent":"Team Agent","state":"working","message":"changed","sequence":"2"}),
        ),
        &facts,
    );
    invoke(
        &mut a,
        report(
            json!({"kind":"state","source":"custom","agent":"Team Agent","state":"idle","sequence":"3"}),
        ),
        &facts,
    );
    let Outcome::Observed { observation, .. } = invoke(&mut a, observation(4, Some(0)), &facts)
    else {
        panic!("observation");
    };
    assert_eq!(observation.sequence.value(), 2);
    assert_eq!(
        observation
            .changes
            .iter()
            .map(|c| c.state)
            .collect::<Vec<_>>(),
        [
            orchbee_workbench_protocol::PanelAgentState::Working,
            orchbee_workbench_protocol::PanelAgentState::Idle
        ]
    );
    let Outcome::Observed { observation, .. } =
        invoke(&mut a, self::observation(5, Some(0)), &facts)
    else {
        panic!("child");
    };
    assert_eq!(observation.sequence.value(), 0);
    assert!(observation.view.agent.is_none());
    assert_eq!(
        invoke(&mut a, self::observation(4, Some(3)), &facts),
        Outcome::Failed {
            reason: Failure::InvalidRequest
        }
    );
}
#[test]
fn physical_observation_rejects_replacement_and_does_not_borrow_missing_proof() {
    let mut a = owner();
    let facts = [physical(1, 1)];
    invoke(&mut a, state("custom", "1"), &facts);
    assert_eq!(
        invoke(&mut a, observation(4, None), &[]),
        Outcome::Failed {
            reason: Failure::Unavailable
        }
    );
    let mut replaced = physical(1, 2);
    replaced.identity = HostTerminalIdentity::new(
        HostCreationId::from_bytes([4; 16]).unwrap(),
        replaced.identity.host_epoch(),
        replaced.identity.terminal_id(),
    );
    assert_eq!(
        invoke(&mut a, observation(4, None), &[replaced.clone()]),
        Outcome::Failed {
            reason: Failure::BindingChanged
        }
    );
    let mut action = observation(4, Some(0));
    if let Action::Observe { binding, .. } = &mut action {
        binding.generation =
            orchbee_agent_observation_protocol::AgentAttachmentGeneration::parse(&"04".repeat(16))
                .unwrap();
    }
    let Outcome::Observed { observation, .. } = invoke(&mut a, action, &[replaced]) else {
        panic!("new binding");
    };
    assert_eq!(observation.sequence.value(), 0);
    assert!(observation.view.agent.is_none());
}
fn panel() -> WorkbenchPanelId {
    WorkbenchPanelId::parse(&format!("{:032x}", 3)).unwrap()
}
fn report(value: Value) -> Action {
    Action::Report {
        panel_id: panel(),
        expected_binding: binding(1),
        report: Box::new(serde_json::from_value(value).unwrap()),
    }
}
fn state(source: &str, seq: &str) -> Action {
    report(
        json!({"kind":"state","source":source,"agent":" Team Agent ","state":"working","message":"hello","sequence":seq}),
    )
}
fn invoke(a: &mut WorkbenchAuthority, action: Action, facts: &[TerminalAgentBinding]) -> Outcome {
    let request = PanelAgentRequest {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&format!("{:032x}", 7)).unwrap(),
        session_id: a.session_id().clone(),
        action,
    };
    let result = a.panel_agent(
        request.clone(),
        facts,
        Instant::now(),
        TerminalAgentClock::default(),
    );
    assert!(result.answers(&request));
    result.outcome
}
#[test]
fn a_client_acknowledges_completion_only_for_the_terminal_it_expects() {
    let mut a = owner();
    let facts = [physical(1, 1)];
    invoke(&mut a, state("custom", "1"), &facts);
    invoke(
        &mut a,
        report(
            json!({"kind":"state","source":"custom","agent":"Team Agent",
        "state":"idle","message":null,"sequence":"2"}),
        ),
        &facts,
    );
    let presentation =
        orchbee_workbench_protocol::TerminalPresentationId::parse(&format!("{:032x}", 4)).unwrap();
    let acknowledge = |expected_binding| Action::CompletionAcknowledge {
        presentation_id: presentation.clone(),
        expected_binding,
    };
    assert!(matches!(
        invoke(&mut a, acknowledge(binding(2)), &facts),
        Outcome::Failed {
            reason: Failure::BindingChanged
        }
    ));
    assert!(matches!(
        invoke(&mut a, acknowledge(binding(1)), &facts),
        Outcome::CompletionAcknowledged { changed: true, .. }
    ));
    let checkpoint = Action::States {
        presentation_ids: vec![presentation.clone()],
    };
    let answer = serde_json::to_value(invoke(&mut a, checkpoint, &facts)).unwrap();
    assert_eq!(
        answer["presentations"][0]["snapshot"]["completion"],
        "acknowledged"
    );
    assert!(matches!(
        invoke(&mut a, acknowledge(binding(1)), &facts),
        Outcome::CompletionAcknowledged { changed: false, .. }
    ));
}
#[test]
fn reports_read_clear_and_release_preserve_sequence_and_canonical_navigation() {
    let mut a = owner();
    let facts = [physical(1, 1)];
    let before = a.snapshot().clone();
    assert!(matches!(
        invoke(&mut a, state("custom", "1"), &[]),
        Outcome::Failed {
            reason: Failure::Unavailable
        }
    ));
    assert!(matches!(
        invoke(&mut a, state("custom", "1"), &facts),
        Outcome::Reported { changed: true, .. }
    ));
    assert!(matches!(
        invoke(&mut a, state("custom", "1"), &facts),
        Outcome::Reported {
            changed: false,
            disposition: orchbee_workbench_protocol::PanelAgentDisposition::Ignored,
            ..
        }
    ));
    let Outcome::Read { panels, .. } = invoke(
        &mut a,
        Action::Read {
            panel_ids: vec![panel()],
        },
        &facts,
    ) else {
        panic!("read")
    };
    assert_eq!(
        panels[0].report.as_ref().unwrap().agent.as_deref(),
        Some("Team Agent")
    );
    assert!(matches!(
        invoke(
            &mut a,
            report(json!({"kind":"clear","sequence":"2"})),
            &facts
        ),
        Outcome::Reported { changed: true, .. }
    ));
    assert!(matches!(
        invoke(&mut a, state("custom", "1"), &facts),
        Outcome::Reported { changed: false, .. }
    ));
    invoke(&mut a, state("custom", "3"), &facts);
    let Outcome::Reported { view, .. } = invoke(
        &mut a,
        report(json!({"kind":"release","source":"custom","agent":"Team Agent","sequence":"4"})),
        &facts,
    ) else {
        panic!("release")
    };
    assert!(view.agent.is_none());
    assert_eq!(a.snapshot(), &before);
}
#[test]
fn physical_generation_changes_retire_reports_but_missing_facts_do_not_invent_exit() {
    let mut a = owner();
    invoke(&mut a, state("custom", "9"), &[physical(1, 1)]);
    let read = || Action::Read {
        panel_ids: vec![panel()],
    };
    let Outcome::Read { panels, .. } = invoke(&mut a, read(), &[]) else {
        panic!("read")
    };
    assert!(panels[0].report.as_ref().unwrap().agent.is_some());
    let Outcome::Read { panels, .. } = invoke(&mut a, read(), &[physical(1, 2)]) else {
        panic!("read")
    };
    assert!(panels[0].report.as_ref().unwrap().agent.is_none());
    assert!(matches!(
        invoke(&mut a, state("custom", "1"), &[physical(1, 2)]),
        Outcome::Reported { changed: true, .. }
    ));
    let before = a.panel_agent.revision;
    assert!(matches!(
        invoke(&mut a, read(), &[physical(1, 2), physical(1, 3)]),
        Outcome::Failed {
            reason: Failure::BindingChanged
        }
    ));
    assert_eq!(a.panel_agent.revision, before);
}
#[test]
fn source_and_revision_failures_do_not_consume_the_rejected_report() {
    let mut a = owner();
    let facts = [physical(1, 1)];
    for n in 0..128 {
        assert!(matches!(
            invoke(&mut a, state(&format!("source:{n}"), "1"), &facts),
            Outcome::Reported { .. }
        ));
    }
    let before = serde_json::to_value(&a.panel_agent.resources[&key(&binding(1))].reports).unwrap();
    assert!(matches!(
        invoke(&mut a, state("overflow", "9"), &facts),
        Outcome::Failed {
            reason: Failure::SourceLimit
        }
    ));
    assert_eq!(
        serde_json::to_value(&a.panel_agent.resources[&key(&binding(1))].reports).unwrap(),
        before
    );
    a.panel_agent.revision = u64::MAX;
    assert!(matches!(
        invoke(&mut a, state("source:0", "2"), &facts),
        Outcome::Failed {
            reason: Failure::RevisionExhausted
        }
    ));
    assert_eq!(
        serde_json::to_value(&a.panel_agent.resources[&key(&binding(1))].reports).unwrap(),
        before
    );
}

fn metadata(
    a: &mut WorkbenchAuthority,
    source: &str,
    agent: Option<&str>,
    title: &str,
    sequence: &str,
    now: Instant,
) {
    let value = json!({"protocolVersion":1,"requestId":"a".repeat(32),"sessionId":a.session_id(),"action":{"kind":"report","panelId":panel(),"expectedBinding":binding(1),"source":source,"patch":{"agent":agent,"title":title,"tokens":{"progress":"kept"}},"sequence":sequence}});
    let request = serde_json::from_value(value).unwrap();
    assert!(matches!(
        a.panel_metadata(request, now).outcome,
        orchbee_workbench_protocol::PanelMetadataOutcome::Reported { .. }
    ));
}
fn metadata_read(
    a: &mut WorkbenchAuthority,
    now: Instant,
) -> orchbee_workbench_protocol::PanelMetadataRow {
    let request=serde_json::from_value(json!({"protocolVersion":1,"requestId":"a".repeat(32),"sessionId":a.session_id(),"action":{"kind":"read","panelIds":[panel()]}})).unwrap();
    let orchbee_workbench_protocol::PanelMetadataOutcome::Read { mut panels, .. } =
        a.panel_metadata(request, now).outcome
    else {
        panic!("metadata read")
    };
    panels.remove(0)
}
#[test]
fn process_exit_commits_metadata_cleanup_and_blocks_late_reports_without_dropping_tokens() {
    use orchbee_agent_observation_protocol::AgentReportProvider as Provider;
    use orchbee_workbench_protocol::MetadataTokenKey;
    let mut a = owner();
    let fact = physical(1, 1);
    let facts = [fact.clone()];
    let now = Instant::now();
    metadata(&mut a, "custom:codex", Some("codex"), "tagged", "9", now);
    metadata(&mut a, "custom-old", Some("codex"), "old", "9", now);
    metadata(
        &mut a,
        "custom-new",
        Some("codex"),
        "new",
        "9",
        now + std::time::Duration::from_millis(20),
    );
    let observation = TerminalAgentProcessObservation {
        observed_at: now + std::time::Duration::from_millis(10),
        agent: Some(Provider::Codex),
        fallback: None,
        exited: true,
    };
    let result = a
        .observe_terminal_agent(
            &fact,
            &facts,
            observation,
            now + std::time::Duration::from_millis(30),
            TerminalAgentClock::default(),
        )
        .unwrap();
    assert!(result.changed);
    let row = metadata_read(&mut a, now + std::time::Duration::from_millis(31));
    assert_eq!(row.presentations.len(), 1);
    assert_eq!(row.presentations[0].source.as_str(), "custom-new");
    assert_eq!(
        row.tokens.as_map()[&MetadataTokenKey::parse("progress").unwrap()].as_str(),
        "kept"
    );
    metadata(
        &mut a,
        "custom:codex",
        Some("codex"),
        "late",
        "10",
        now + std::time::Duration::from_millis(32),
    );
    assert_eq!(
        metadata_read(&mut a, now + std::time::Duration::from_millis(33)),
        row
    );
    a.observe_terminal_agent(
        &fact,
        &facts,
        TerminalAgentProcessObservation {
            observed_at: now + std::time::Duration::from_millis(40),
            exited: false,
            ..observation
        },
        now + std::time::Duration::from_millis(40),
        TerminalAgentClock::default(),
    )
    .unwrap();
    metadata(
        &mut a,
        "custom:codex",
        Some("codex"),
        "fresh",
        "1",
        now + std::time::Duration::from_millis(41),
    );
    assert_eq!(
        metadata_read(&mut a, now + std::time::Duration::from_millis(42))
            .presentations
            .len(),
        2
    );
}
#[test]
fn failed_process_commit_preserves_metadata_and_report_state_and_clock_keeps_sample_time() {
    use orchbee_agent_observation_protocol::AgentReportProvider as Provider;
    let mut a = owner();
    let fact = physical(1, 1);
    let facts = [fact.clone()];
    let now = Instant::now();
    metadata(&mut a, "custom:codex", Some("codex"), "keep", "1", now);
    let before = metadata_read(&mut a, now);
    a.panel_agent.revision = u64::MAX;
    let observation = TerminalAgentProcessObservation {
        observed_at: now,
        agent: Some(Provider::Codex),
        fallback: Some(TerminalAgentScreenObservation {
            state: orchbee_workbench_protocol::PanelAgentState::Unknown,
            visible_blocker: false,
        }),
        exited: true,
    };
    assert_eq!(
        a.observe_terminal_agent(
            &fact,
            &facts,
            observation,
            now,
            TerminalAgentClock::default()
        ),
        Err(Failure::RevisionExhausted)
    );
    assert_eq!(metadata_read(&mut a, now), before);
    assert!(a.panel_agent.resources.is_empty());
    a.panel_agent.revision = 0;
    let later = now + std::time::Duration::from_millis(30);
    a.observe_terminal_agent(
        &fact,
        &facts,
        observation,
        later,
        TerminalAgentClock::default(),
    )
    .unwrap();
    let state = serde_json::to_value(&a.panel_agent.resources[&key(&binding(1))].reports).unwrap();
    assert_eq!(state["observed_at"], json!((1_u64 << 63) - 30_000_000));
    assert_eq!(a.panel_agent.time(now).unwrap(), (1_u64 << 63) - 30_000_000);
}

#[test]
fn moving_a_terminal_to_a_child_retains_reports_and_last_membership_removal_prunes_them() {
    let mut a = owner();
    invoke(&mut a, state("custom", "1"), &[physical(1, 1)]);
    let mut doc = tree();
    doc["terminalContexts"][0]["tabs"][0]["root"]["primaryPresentation"]["binding"] =
        json!(binding(2));
    doc["terminalContexts"][0]["tabs"][0]["root"]["childPresentations"][0]["binding"] =
        json!(binding(1));
    install(&mut a, &doc);
    let Outcome::Read { panels, .. } = invoke(
        &mut a,
        Action::Read {
            panel_ids: vec![panel()],
        },
        &[physical(1, 1), physical(2, 1)],
    ) else {
        panic!("read")
    };
    assert!(panels[0].report.as_ref().unwrap().agent.is_none());
    assert!(a.panel_agent.resources.contains_key(&key(&binding(1))));
    assert!(matches!(
        invoke(
            &mut a,
            state("custom", "2"),
            &[physical(1, 1), physical(2, 1)]
        ),
        Outcome::Failed {
            reason: Failure::BindingChanged
        }
    ));
    doc["terminalContexts"][0]["tabs"][0]["root"]["childPresentations"] = json!([]);
    install(&mut a, &doc);
    invoke(
        &mut a,
        Action::Read { panel_ids: vec![] },
        &[physical(2, 1)],
    );
    assert!(a.panel_agent.resources.is_empty());
    assert_eq!(a.panel_agent.bytes, 0);
}
#[test]
fn noops_remain_available_at_full_capacity_and_byte_rejection_preserves_the_candidate_sequence() {
    let mut a = owner();
    let facts = [physical(1, 1)];
    invoke(&mut a, state("custom", "1"), &facts);
    let before = serde_json::to_value(&a.panel_agent.resources[&key(&binding(1))].reports).unwrap();
    let semantic_before = invoke(&mut a, observation(4, Some(0)), &facts);
    a.panel_agent.bytes = MAXIMUM_BYTES;
    assert!(matches!(
        invoke(
            &mut a,
            report(
                json!({"kind":"release","source":"custom:codex","agent":"codex","sequence":"9"})
            ),
            &facts
        ),
        Outcome::Reported { changed: false, .. }
    ));
    assert!(matches!(
        invoke(&mut a, state("new-source", "2"), &facts),
        Outcome::Failed {
            reason: Failure::ResourceLimit
        }
    ));
    assert_eq!(
        serde_json::to_value(&a.panel_agent.resources[&key(&binding(1))].reports).unwrap(),
        before
    );
    assert_eq!(
        invoke(&mut a, observation(4, Some(0)), &facts),
        semantic_before
    );
}

#[test]
fn clearing_a_report_retains_semantic_history_until_physical_membership_is_removed() {
    let mut a = owner();
    let facts = [physical(1, 1)];
    invoke(
        &mut a,
        report(json!({"kind":"state","source":"custom","agent":"Agent","state":"working"})),
        &facts,
    );
    assert_eq!(a.panel_agent.resources.len(), 1);
    assert!(matches!(
        invoke(&mut a, report(json!({"kind":"clear"})), &facts),
        Outcome::Reported { changed: true, .. }
    ));
    assert_eq!(a.panel_agent.resources.len(), 1);
    let Outcome::Observed { observation, .. } = invoke(&mut a, observation(4, Some(0)), &facts)
    else {
        panic!("history");
    };
    assert_eq!(observation.changes.len(), 2);
    assert!(observation.view.agent.is_none());
    assert_eq!(
        observation.view.state,
        orchbee_workbench_protocol::PanelAgentState::Unknown
    );
    assert!(a.panel_agent.bytes > 0);
}

#[test]
fn per_binding_explicit_input_stamp_ignores_process_writes_and_other_bindings() {
    let mut owner = owner();
    let fact = physical(1, 1);
    let facts = [fact.clone(), physical(2, 1)];
    let before = owner.terminal_agent_input_revision(&fact);
    assert_eq!(before, 0);
    invoke(&mut owner, state("custom", "1"), &facts);
    let stamp = owner.terminal_agent_input_revision(&fact);
    assert!(stamp > before);
    assert_eq!(owner.terminal_agent_input_revision(&facts[1]), 0);
    assert_eq!(owner.terminal_agent_input_revision(&physical(1, 2)), 0);
    let now = Instant::now();
    owner
        .observe_terminal_agent(
            &fact,
            &facts,
            TerminalAgentProcessObservation {
                observed_at: now,
                agent: Some(orchbee_agent_observation_protocol::AgentReportProvider::Codex),
                fallback: None,
                exited: false,
            },
            now,
            TerminalAgentClock::default(),
        )
        .unwrap();
    assert_eq!(owner.terminal_agent_input_revision(&fact), stamp);
    invoke(&mut owner, state("custom", "1"), &facts);
    assert_eq!(owner.terminal_agent_input_revision(&fact), stamp);
    invoke(&mut owner, state("custom", "2"), &facts);
    assert!(owner.terminal_agent_input_revision(&fact) > stamp);
}

#[test]
fn presentation_reports_read_exact_primary_child_and_unbound_in_requested_order() {
    let mut a = owner();
    let facts = [physical(1, 1), physical(2, 1)];
    invoke(&mut a, state("custom", "1"), &facts);
    let Action::Report { report, .. } = report(
        json!({"kind":"state","source":"custom","agent":"child-agent","state":"blocked","message":"child approval","sequence":"2"}),
    ) else {
        panic!("report")
    };
    let exact = Action::ReportPresentation {
        panel_id: panel(),
        presentation_id: orchbee_workbench_protocol::TerminalPresentationId::parse(&format!(
            "{:032x}",
            5
        ))
        .unwrap(),
        expected_binding: binding(2),
        report,
    };
    assert!(matches!(
        invoke(&mut a, exact.clone(), &facts),
        Outcome::PresentationReported { changed: true, .. }
    ));
    assert!(matches!(
        invoke(&mut a, exact.clone(), &facts),
        Outcome::PresentationReported { changed: false, .. }
    ));
    for wrong_owner in [false, true] {
        let mut rejected = exact.clone();
        if let Action::ReportPresentation {
            panel_id,
            expected_binding,
            ..
        } = &mut rejected
        {
            if wrong_owner {
                *panel_id = WorkbenchPanelId::parse(&format!("{:032x}", 99)).unwrap();
            } else {
                *expected_binding = binding(1);
            }
        }
        assert_eq!(
            invoke(&mut a, rejected, &facts),
            Outcome::Failed {
                reason: if wrong_owner {
                    Failure::NotFound
                } else {
                    Failure::BindingChanged
                }
            }
        );
    }
    let before = a.snapshot().clone();
    let id = |n: u128| {
        orchbee_workbench_protocol::TerminalPresentationId::parse(&format!("{n:032x}")).unwrap()
    };
    let read = |ids: &[u128]| Action::ReadPresentations {
        presentation_ids: ids.iter().copied().map(id).collect(),
    };
    let Outcome::PresentationsRead {
        presentations,
        report_revision,
        ..
    } = invoke(&mut a, read(&[5, 4]), &facts)
    else {
        panic!("read")
    };
    assert_eq!(
        presentations
            .iter()
            .map(|r| r.presentation_id.clone())
            .collect::<Vec<_>>(),
        vec![id(5), id(4)]
    );
    assert!(presentations.iter().all(|r| r.panel.panel_id == panel()));
    assert_eq!(presentations[0].panel.binding, Some(binding(2)));
    assert_eq!(
        presentations[0]
            .panel
            .report
            .as_ref()
            .unwrap()
            .message
            .as_deref(),
        Some("child approval")
    );
    assert_eq!(presentations[1].panel.binding, Some(binding(1)));
    assert_eq!(
        presentations[1]
            .panel
            .report
            .as_ref()
            .unwrap()
            .agent
            .as_deref(),
        Some("Team Agent")
    );
    assert!(
        matches!(invoke(&mut a, read(&[]), &facts), Outcome::PresentationsRead { report_revision: r, presentations, .. } if r == report_revision && presentations.is_empty())
    );
    assert_eq!(
        invoke(&mut a, read(&[4, 99]), &facts),
        Outcome::Failed {
            reason: Failure::NotFound
        }
    );
    assert_eq!(a.snapshot(), &before);
    let mut unbound = tree();
    unbound["terminalContexts"][0]["tabs"][0]["root"]["childPresentations"][0]["binding"] =
        Value::Null;
    install(&mut a, &unbound);
    assert_eq!(
        invoke(&mut a, exact, &facts[..1]),
        Outcome::Failed {
            reason: Failure::Unbound
        }
    );
    let Outcome::PresentationsRead { presentations, .. } =
        invoke(&mut a, read(&[5, 4]), &facts[..1])
    else {
        panic!("unbound")
    };
    assert!(presentations[0].panel.binding.is_none() && presentations[0].panel.report.is_none());
    assert_eq!(
        presentations[1]
            .panel
            .report
            .as_ref()
            .unwrap()
            .agent
            .as_deref(),
        Some("Team Agent")
    );
}

#[test]
fn a_finished_turn_records_one_completion_for_the_workspace_that_shows_the_terminal() {
    use orchbee_agent_observation_protocol::AgentReportProvider as Provider;
    use orchbee_workbench_protocol::{PanelAgentState as State, WorkbenchWorkspaceId};
    let mut a = owner();
    let fact = physical(1, 1);
    let facts = [fact.clone()];
    let journal = a.event_journal();
    let mut at = Instant::now();
    let mut observe = |a: &mut WorkbenchAuthority, state: State| {
        at += std::time::Duration::from_millis(10);
        let observation = TerminalAgentProcessObservation {
            observed_at: at,
            agent: Some(Provider::Codex),
            fallback: Some(TerminalAgentScreenObservation {
                state,
                visible_blocker: false,
            }),
            exited: false,
        };
        a.observe_terminal_agent(
            &fact,
            &facts,
            observation,
            at,
            TerminalAgentClock::default(),
        )
        .unwrap();
    };
    let workspace = WorkbenchWorkspaceId::parse(&format!("{:032x}", 1)).unwrap();
    observe(&mut a, State::Working);
    assert_eq!(journal.agent_completions(0), (0, Vec::new()));
    observe(&mut a, State::Idle);
    assert_eq!(journal.agent_completions(0), (1, vec![workspace.clone()]));
    // Later samples of the finished turn record nothing; the next turn's finish records one.
    observe(&mut a, State::Idle);
    assert_eq!(journal.agent_completions(1), (1, Vec::new()));
    observe(&mut a, State::Working);
    observe(&mut a, State::Idle);
    assert_eq!(journal.agent_completions(1), (2, vec![workspace]));
}

/// A state checkpoint says when its display state began only where the Server saw that begin.
#[test]
fn a_display_state_is_timed_only_from_a_beginning_the_server_saw() {
    use orchbee_agent_observation_protocol::AgentReportProvider as Provider;
    use orchbee_workbench_protocol::PanelAgentState as State;
    let fact = physical(1, 1);
    let facts = [fact.clone()];
    let mut at = Instant::now();
    let mut observe = |a: &mut WorkbenchAuthority, state: State, unix_ms: u64, watched: bool| {
        at += std::time::Duration::from_millis(10);
        a.observe_terminal_agent(
            &fact,
            &facts,
            TerminalAgentProcessObservation {
                observed_at: at,
                agent: Some(Provider::Codex),
                fallback: Some(TerminalAgentScreenObservation {
                    state,
                    visible_blocker: false,
                }),
                exited: false,
            },
            at,
            TerminalAgentClock {
                unix_ms: Some(unix_ms),
                watched_from_start: watched,
            },
        )
        .unwrap();
    };
    let since = |a: &mut WorkbenchAuthority| {
        let checkpoint = Action::States {
            presentation_ids: vec![
                orchbee_workbench_protocol::TerminalPresentationId::parse(&format!("{:032x}", 4))
                    .unwrap(),
            ],
        };
        let answer = serde_json::to_value(invoke(a, checkpoint, &facts)).unwrap();
        answer["presentations"][0]["snapshot"]["displayStateSince"].clone()
    };

    // An Agent the Server has watched since it started: its first state began in sight.
    let mut a = owner();
    observe(&mut a, State::Opening, 1_000, true);
    assert_eq!(since(&mut a), Value::Null);
    observe(&mut a, State::Working, 2_000, true);
    assert_eq!(since(&mut a), json!(2_000));
    // A while the Server could not read the Agent begins nothing: the work goes on from when it began.
    observe(&mut a, State::Unknown, 3_000, true);
    assert_eq!(since(&mut a), Value::Null);
    observe(&mut a, State::Working, 4_000, true);
    assert_eq!(since(&mut a), json!(2_000));
    // The finished turn began when the work ended, and the turn a person saw when they saw it.
    observe(&mut a, State::Idle, 5_000, true);
    assert_eq!(since(&mut a), json!(5_000));
    let seen = TerminalAgentClock {
        unix_ms: Some(6_000),
        watched_from_start: false,
    };
    assert!(a.acknowledge_terminal_agent_input(&fact, seen).unwrap());
    assert_eq!(since(&mut a), json!(6_000));

    // An Agent that ran before the Server watched: the state it is found in began out of sight,
    // and the next one in sight.
    let mut a = owner();
    observe(&mut a, State::Opening, 1_000, false);
    observe(&mut a, State::Working, 2_000, false);
    assert_eq!(since(&mut a), Value::Null);
    observe(&mut a, State::Idle, 3_000, false);
    assert_eq!(since(&mut a), json!(3_000));
}
