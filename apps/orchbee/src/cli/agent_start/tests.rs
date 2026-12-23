use super::*;
use crate::agent_start::ReservationState;
use orchbee_agent_observation_protocol::{
    AgentName, AgentProviderId, AgentSessionId, ObapRequestId,
};
use orchbee_client_server_protocol::{
    SendCleanupStatus, SendProgress, SendRejectedReason, SendUnavailableReason, TerminalSendOutcome,
};
use orchbee_workbench_client::test_support::agent_runtime::startup::send::ReceiptTestAccess;
use orchbee_workbench_client::test_support::agent_start::DeliveryDisposition;
use orchbee_workbench_client::test_support::agent_start::ReportFixture;
use serde_json::Value;

fn panel_a() -> WorkbenchPanelId {
    WorkbenchPanelId::parse(&"a".repeat(32)).unwrap()
}

/// A start typed at an existing Panel's prompt.
fn here() -> Placed {
    Placed {
        panel: Some(panel_a()),
        ..Placed::at(AgentStartPlace::Here)
    }
}

fn report(receipt: &Value, verdict: Verdict) -> Report {
    Report {
        provider: AgentProviderId::parse("codex").unwrap(),
        submission: Some(receipt.clone()),
        submission_status: Some(0),
        terminal: None,
        run_token: None,
        elapsed_ms: 1,
        verdict,
    }
}

#[test]
fn every_non_success_send_receipt_keeps_its_cli_status_and_exact_envelope() {
    use super::super::send::SendVerdict;
    use crate::agent_runtime::startup::{binding::Binding, send::Receipt as DomainReceipt};
    use crate::agent_start::{
        Failure as DomainFailure, Report as DomainReport, StartFailure, Submission,
        Verdict as DomainVerdict,
    };
    use orchbee_client_server_protocol::{
        HostEpoch, HostTerminalId, RequestId, SendTarget, TerminalSendResult,
    };
    use orchbee_workbench_client::test_support::agent_runtime::startup::send::Context;

    let cases = [
        (
            TerminalSendOutcome::Rejected {
                reason: SendRejectedReason::HostInputBackpressure,
                progress: SendProgress::none(),
                cleanup: SendCleanupStatus::Confirmed,
            },
            3,
            SendVerdict::Rejected,
            DeliveryDisposition::NotApplied,
            FailureKind::Rejected,
        ),
        (
            TerminalSendOutcome::Unavailable {
                reason: SendUnavailableReason::WorkerUnavailable,
                progress: SendProgress::none(),
                cleanup: SendCleanupStatus::NotNeeded,
            },
            4,
            SendVerdict::Unavailable,
            DeliveryDisposition::NotApplied,
            FailureKind::ServiceUnavailable,
        ),
        (
            TerminalSendOutcome::Unavailable {
                reason: SendUnavailableReason::HostProtocolFault,
                progress: SendProgress::none(),
                cleanup: SendCleanupStatus::NotNeeded,
            },
            5,
            SendVerdict::Unavailable,
            DeliveryDisposition::NotApplied,
            FailureKind::TransportLoss,
        ),
        (
            TerminalSendOutcome::Accepted {
                progress: SendProgress::complete(2, 10),
                cleanup: SendCleanupStatus::Unconfirmed,
            },
            5,
            SendVerdict::AcceptedCleanupUnconfirmed,
            DeliveryDisposition::Applied,
            FailureKind::TransportLoss,
        ),
        (
            TerminalSendOutcome::OutcomeUnknown {
                progress: SendProgress::none(),
                cleanup: SendCleanupStatus::Unconfirmed,
            },
            8,
            SendVerdict::OutcomeUnknown,
            DeliveryDisposition::Unknown,
            FailureKind::OutcomeUnknown,
        ),
        (
            TerminalSendOutcome::Rejected {
                reason: SendRejectedReason::HostInputBackpressure,
                progress: SendProgress::stopped(1, 4),
                cleanup: SendCleanupStatus::Confirmed,
            },
            9,
            SendVerdict::PartialAccepted,
            DeliveryDisposition::PartiallyApplied,
            FailureKind::Rejected,
        ),
        (
            TerminalSendOutcome::Unavailable {
                reason: SendUnavailableReason::InputBudgetExhausted,
                progress: SendProgress::stopped(1, 4),
                cleanup: SendCleanupStatus::Confirmed,
            },
            9,
            SendVerdict::PartialAccepted,
            DeliveryDisposition::PartiallyApplied,
            FailureKind::Rejected,
        ),
    ];
    let schema = jsonschema::validator_for(
        &serde_json::from_str(include_str!(
            "../schemas/orchbee.cli.failure.agent-start.json"
        ))
        .unwrap(),
    )
    .unwrap();
    for (outcome, status, expected_verdict, delivery, failure_kind) in cases {
        let receipt = super::super::send::test_receipt(outcome.clone());
        assert_eq!(receipt.exit_status(), status);
        assert_eq!(receipt.verdict(), expected_verdict);
        let document = receipt.document();
        let request = RequestId::parse(&"1".repeat(32)).unwrap();
        let target = SendTarget::new(
            std::num::NonZeroU64::MIN,
            HostEpoch::parse(&"2".repeat(32)).unwrap(),
            HostTerminalId::parse(&"3".repeat(32)).unwrap(),
        );
        let receipt = DomainReceipt {
            context: Context {
                binding: Binding::parse(&"4".repeat(32), &"5".repeat(32), &"6".repeat(32)).unwrap(),
                revision: orchbee_workbench_protocol::WorkbenchRevision::new(1),
                request: request.clone(),
            },
            result: TerminalSendResult::new(request, Some(target), outcome).unwrap(),
            records: 2,
            bytes: 10,
        };
        assert_eq!(receipt.verdict(), expected_verdict);
        let failure =
            DomainFailure::Start(StartFailure::InputNotAccepted(receipt.refusal().unwrap()));
        let report = Report::from(DomainReport::from(ReportFixture {
            name: Some(AgentName::parse("alpha").unwrap()),
            provider: AgentProviderId::parse("codex").unwrap(),
            reservation: Some(ObapRequestId::parse(&"1".repeat(32)).unwrap()),
            last_observed: None,
            reservation_state: ReservationState::Released,
            submission: Some(Submission::Sent(Box::new(receipt))),
            delivery,
            elapsed_ms: 1,
            verdict: DomainVerdict::Failed {
                failure,
                read_cause: None,
            },
        }));
        assert_eq!(report.failure_kind(), Some(failure_kind));
        let answer = project(report, &here(), OutputFormat::Json, Locale::EnUs, None);
        assert_eq!(answer.status, status);
        let envelope: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(schema.is_valid(&envelope), "{envelope}");
        assert_eq!(envelope["failure"]["details"]["submission"], document);
        assert!(
            envelope["failure"]["details"].get("delivery").is_none(),
            "delivery is private state, not a new CLI field"
        );
    }
}

#[test]
fn startup_outputs_preserve_delivery_facts_under_both_locales() {
    let receipt = super::super::send::test_receipt(TerminalSendOutcome::Accepted {
        progress: SendProgress::complete(2, 10),
        cleanup: SendCleanupStatus::Confirmed,
    })
    .document();
    let success_schema = jsonschema::validator_for(
        &serde_json::from_str(include_str!("../schemas/orchbee.agent.start.json")).unwrap(),
    )
    .unwrap();
    let failure_schema = jsonschema::validator_for(
        &serde_json::from_str(include_str!(
            "../schemas/orchbee.cli.failure.agent-start.json"
        ))
        .unwrap(),
    )
    .unwrap();
    for locale in [Locale::EnUs, Locale::ZhCn] {
        for (kind, reason) in [
            (FailureKind::Timeout, "start-deadline"),
            (FailureKind::Cancelled, "cancelled"),
            (FailureKind::OutcomeUnknown, "reply-not-confirmed"),
        ] {
            let answer = project(
                report(
                    &receipt,
                    Verdict::Failed {
                        failure: super::failure(kind, reason),
                        reason: reason.to_owned(),
                        cause: None,
                    },
                ),
                &here(),
                OutputFormat::Json,
                locale,
                None,
            );
            let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
            assert!(failure_schema.is_valid(&document), "{document}");
            assert_eq!(document["failure"]["details"]["submission"], receipt);
            assert_eq!(answer.status, kind.exit_code());
            assert!(answer.stderr.contains(if locale == Locale::EnUs {
                "No process was terminated"
            } else {
                "没有终止进程"
            }));
        }
        let answer = project(
            report(
                &receipt,
                Verdict::Started {
                    session: AgentSessionId::parse("s1").unwrap(),
                },
            ),
            &here(),
            OutputFormat::Json,
            locale,
            None,
        );
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(success_schema.is_valid(&document), "{document}");
        assert_eq!(document["result"]["submission"], receipt);
        assert_eq!(document["result"]["confirmation"], "session");

        // An observed start has no Session to name and still satisfies the same contract.
        let answer = project(
            report(
                &receipt,
                Verdict::Observed {
                    panel: orchbee_workbench_protocol::WorkbenchPanelId::parse(&"a".repeat(32))
                        .unwrap(),
                },
            ),
            &here(),
            OutputFormat::Json,
            locale,
            None,
        );
        assert_eq!(answer.status, 0);
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(success_schema.is_valid(&document), "{document}");
        assert_eq!(document["result"]["confirmation"], "observed");
        assert!(document["result"].get("sessionId").is_none());
        assert_eq!(document["result"]["submission"], receipt);

        // A start reserves nothing and promises no ready Agent.
        let sent = report(
            &receipt,
            Verdict::Sent {
                panel: orchbee_workbench_protocol::WorkbenchPanelId::parse(&"a".repeat(32))
                    .unwrap(),
            },
        );
        let answer = project(sent, &here(), OutputFormat::Json, locale, None);
        assert_eq!(answer.status, 0);
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(success_schema.is_valid(&document), "{document}");
        assert_eq!(document["result"]["confirmation"], "sent");
        assert_eq!(document["result"]["interactiveReady"], false);
        assert_eq!(document["result"]["panelId"], "a".repeat(32));
    }
}

#[test]
fn finish_boundary_replacement_retains_only_the_workflow_read_cause() {
    let receipt = serde_json::json!({"kind":"fixture"});
    let read_cause = serde_json::json!({"kind":"transport-loss", "stage":"agent-read"});
    let mut retained = report(
        &receipt,
        Verdict::Failed {
            failure: super::failure(FailureKind::Timeout, "start-deadline"),
            reason: "start-deadline".into(),
            cause: Some(read_cause.clone()),
        },
    );
    retained.replace_failure(super::failure(FailureKind::Cancelled, "cancelled"));
    let Verdict::Failed { cause, .. } = retained.verdict else {
        panic!("replacement stays failed")
    };
    assert_eq!(cause, Some(read_cause));

    let mut upstream = report(
        &receipt,
        Verdict::Failed {
            failure: Failure::new(FailureKind::TransportLoss)
                .details(super::super::stage_details("admission")),
            reason: "startup-failed".into(),
            cause: Some(serde_json::json!({"kind":"transport-loss"})),
        },
    );
    upstream.replace_failure(super::failure(FailureKind::Cancelled, "cancelled"));
    let Verdict::Failed { cause, .. } = upstream.verdict else {
        panic!("replacement stays failed")
    };
    assert_eq!(cause, None);
}

fn command(place: AgentStartPlace, args: &[&str]) -> AgentStartCommand {
    AgentStartCommand {
        wait_ready: false,
        provider: "codex".into(),
        name: None,
        machine: None,
        task: None,
        place,
        panel: None,
        directory: crate::invocation::CreationDirectory::Default,
        cwd: None,
        folder: None,
        focus: false,
        client: None,
        args: args.iter().map(|arg| (*arg).to_owned()).collect(),
        timeout_ms: 30000,
    }
}

fn schemas() -> (jsonschema::Validator, jsonschema::Validator) {
    let load =
        |text: &str| jsonschema::validator_for(&serde_json::from_str(text).unwrap()).unwrap();
    (
        load(include_str!("../schemas/orchbee.agent.start.json")),
        load(include_str!(
            "../schemas/orchbee.cli.failure.agent-start.json"
        )),
    )
}

#[test]
fn own_panel_here_is_refused_from_the_caller_context_alone() {
    let caller = |name: &str| match name {
        "ORCHBEE_TERMINAL_ID" => Some(std::ffi::OsString::from("1".repeat(32))),
        "ORCHBEE_WORKER_ID" => Some(std::ffi::OsString::from("2".repeat(32))),
        _ => None,
    };
    // `--here` aimed at the caller's own Panel is decided before any runtime is discovered.
    let Err(refused) = reference(&command(AgentStartPlace::Here, &[]), caller) else {
        panic!("--here without --panel names the caller's own Panel")
    };
    assert_eq!(refused.kind, FailureKind::InvalidUsage);
    assert_eq!(
        refused.details.as_ref().unwrap()["reason"],
        serde_json::json!("own-panel")
    );
    // An explicit Panel is compared with the caller's own once the Snapshot resolves both.
    let mut explicit = command(AgentStartPlace::Here, &[]);
    explicit.panel = Some(crate::invocation::Target::Id("a".repeat(32)));
    assert!(reference(&explicit, caller).unwrap().caller.is_some());
    // Every other place takes the caller's own Panel as its reference.
    for place in [
        AgentStartPlace::NewTab,
        AgentStartPlace::SplitRight,
        AgentStartPlace::SplitDown,
    ] {
        assert!(
            reference(&command(place, &[]), caller)
                .unwrap()
                .caller
                .is_none()
        );
    }
}

#[test]
fn only_an_exact_catalog_start_in_a_new_panel_runs_as_the_first_command() {
    for place in [
        AgentStartPlace::NewTab,
        AgentStartPlace::SplitRight,
        AgentStartPlace::SplitDown,
        AgentStartPlace::Child,
        AgentStartPlace::Here,
    ] {
        for args in [&[][..], &["--model", "o3"][..]] {
            let first = first_command(&command(place, args));
            let expected = place != AgentStartPlace::Here && args.is_empty();
            assert_eq!(first.is_some(), expected, "{place:?} {args:?}");
            if let Some(selector) = first {
                assert_eq!(selector.agent().id(), "codex");
            }
        }
    }
}

/// A provider that joined the catalog after a release sealed it is never named to a Session whose
/// Server did not list its capability: the start is refused before anything is created or typed,
/// with the capability refusal's exit code and a message that names the Agent.
#[test]
fn a_provider_the_session_does_not_know_is_refused_before_anything_is_sent() {
    let (_, failure_schema) = schemas();
    let refused = Placed::at(AgentStartPlace::NewTab);
    for id in crate::agent_provider::CANONICAL_IDS {
        let provider = AgentProviderId::parse(id).unwrap();
        assert!(unknown_provider(&provider, |_| true).is_none(), "{id}");
        let negotiated = orchbee_workbench_protocol::NEGOTIATED_AGENT_PROVIDER_IDS.contains(id);
        assert_eq!(
            unknown_provider(&provider, |_| false).is_some(),
            negotiated,
            "{id}"
        );
        if !negotiated {
            continue;
        }
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let refusal = unknown_provider(&provider, |_| false).unwrap();
            let request = Request::new(None, provider.clone(), Vec::new());
            let answer = project(
                Report::preflight(request, Instant::now(), refusal),
                &refused,
                OutputFormat::Json,
                locale,
                None,
            );
            let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
            assert!(failure_schema.is_valid(&document), "{document}");
            assert_eq!(answer.status, FailureKind::Incompatible.exit_code());
            let details = &document["failure"]["details"];
            assert_eq!(details["cause"]["stage"], "capability");
            assert!(details["submission"].is_null() && details["createdPanelId"].is_null());
            let product = crate::agent_provider::product_name(id);
            assert!(answer.stderr.contains(product), "{}", answer.stderr);
        }
    }
}

#[test]
fn new_panel_outcomes_name_their_place_under_both_locales() {
    let (success_schema, failure_schema) = schemas();
    let receipt = super::super::send::test_receipt(TerminalSendOutcome::Accepted {
        progress: SendProgress::complete(2, 10),
        cleanup: SendCleanupStatus::Confirmed,
    })
    .document();
    let new = |place| Placed {
        panel: Some(panel_a()),
        created: true,
        ..Placed::at(place)
    };
    let unnamed = |submission: Option<Value>, verdict| Report {
        provider: AgentProviderId::parse("codex").unwrap(),
        submission,
        submission_status: None,
        terminal: None,
        run_token: None,
        elapsed_ms: 1,
        verdict,
    };
    let panel = "a".repeat(32);
    for locale in [Locale::EnUs, Locale::ZhCn] {
        // The new shell runs the catalog Agent first: nothing was typed.
        let sent = || Verdict::Sent { panel: panel_a() };
        let placed = new(AgentStartPlace::NewTab);
        let answer = project(
            unnamed(None, sent()),
            &placed,
            OutputFormat::Json,
            locale,
            None,
        );
        assert_eq!(answer.status, 0);
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(success_schema.is_valid(&document), "{document}");
        assert_eq!(document["result"]["confirmation"], "launched");
        assert_eq!(document["result"]["place"], "new-tab");
        assert_eq!(document["result"]["panelId"], panel);
        assert_eq!(document["result"]["submission"], Value::Null);
        assert_eq!(document["result"]["interactiveReady"], false);
        let text = project(
            unnamed(None, sent()),
            &placed,
            OutputFormat::Text,
            locale,
            None,
        );
        // Text names the Panel by the handle a person types next, never by its canonical ID.
        let handle = format!("panel:0x{panel}");
        let text = String::from_utf8(text.stdout).unwrap();
        assert!(text.contains(&format!("agent send {handle} ")), "{text}");
        assert!(!text.replace(&handle, "").contains(&panel), "{text}");

        // Arguments were typed at the split's first prompt.
        let placed = new(AgentStartPlace::SplitDown);
        let answer = project(
            unnamed(Some(receipt.clone()), sent()),
            &placed,
            OutputFormat::Json,
            locale,
            None,
        );
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(success_schema.is_valid(&document), "{document}");
        assert_eq!(document["result"]["confirmation"], "sent");
        assert_eq!(document["result"]["place"], "split-down");

        // A later failure keeps the new Panel and says so.
        let mut failed = report(
            &receipt,
            Verdict::Failed {
                failure: super::failure(FailureKind::Timeout, "start-deadline"),
                reason: "start-deadline".into(),
                cause: None,
            },
        );
        failed.submission_status = None;
        let answer = project(failed, &placed, OutputFormat::Json, locale, None);
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(failure_schema.is_valid(&document), "{document}");
        assert_eq!(document["failure"]["details"]["createdPanelId"], panel);
        assert_eq!(document["failure"]["details"]["place"], "split-down");
        assert!(answer.stderr.contains(&handle), "{}", answer.stderr);
        assert!(
            !answer.stderr.replace(&handle, "").contains(&panel),
            "{}",
            answer.stderr
        );

        // A refused split names the Server's reason and keeps the creation's exit.
        let rejected = Failure::new(FailureKind::Rejected).details(serde_json::Map::from_iter([
            ("stage".to_owned(), serde_json::json!("command")),
            ("reason".to_owned(), serde_json::json!("panel-unavailable")),
            ("revision".to_owned(), serde_json::json!("3")),
        ]));
        let refused = Report::place_failed(
            crate::agent_start::Request::new(
                None,
                AgentProviderId::parse("codex").unwrap(),
                vec![],
            ),
            Instant::now(),
            rejected,
            "panel.split",
        );
        let placed = Placed::at(AgentStartPlace::SplitRight);
        let answer = project(refused, &placed, OutputFormat::Json, locale, None);
        assert_eq!(answer.status, FailureKind::Rejected.exit_code());
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(failure_schema.is_valid(&document), "{document}");
        let details = &document["failure"]["details"];
        assert_eq!(details["reason"], "place-failed");
        assert_eq!(details["createdPanelId"], Value::Null);
        assert_eq!(details["cause"]["operation"], "panel.split");
        assert_eq!(details["cause"]["reason"], "panel-unavailable");
        assert!(
            answer.stderr.contains("panel-unavailable"),
            "{}",
            answer.stderr
        );

        // The own-Panel refusal is a usage failure that names the new-Tab flag.
        let own = Report::preflight(
            crate::agent_start::Request::new(
                None,
                AgentProviderId::parse("codex").unwrap(),
                vec![],
            ),
            Instant::now(),
            super::failure(FailureKind::InvalidUsage, "own-panel"),
        );
        let placed = Placed::at(AgentStartPlace::Here);
        let answer = project(own, &placed, OutputFormat::Json, locale, None);
        assert_eq!(answer.status, 2);
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(failure_schema.is_valid(&document), "{document}");
        assert!(answer.stderr.contains("--new-tab"), "{}", answer.stderr);

        // A start in a child terminal names that terminal, which the commands after it address.
        let terminal = "c".repeat(32);
        let child = Placed {
            panel: Some(panel_a()),
            created: true,
            child: Some(TerminalPresentationId::parse(&"b".repeat(32)).unwrap()),
            ..Placed::at(AgentStartPlace::Child)
        };
        let in_child = || Report {
            terminal: Some(TerminalId::parse(&terminal).unwrap()),
            ..unnamed(None, sent())
        };
        let answer = project(in_child(), &child, OutputFormat::Json, locale, None);
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(success_schema.is_valid(&document), "{document}");
        assert_eq!(document["result"]["place"], "child");
        assert_eq!(document["result"]["panelId"], panel);
        assert_eq!(document["result"]["terminalId"], terminal);
        let text = project(in_child(), &child, OutputFormat::Text, locale, None);
        let text = String::from_utf8(text.stdout).unwrap();
        assert!(
            text.contains(&format!("agent send terminal:0x{terminal} ")),
            "{text}"
        );
        // One whose terminal is unknown confirms nothing, and keeps the child terminal it created
        // without naming the Panel, which it did not create.
        let answer = project(
            unnamed(None, sent()),
            &child,
            OutputFormat::Json,
            locale,
            None,
        );
        assert_eq!(answer.status, FailureKind::InternalFailure.exit_code());
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(failure_schema.is_valid(&document), "{document}");
        let details = &document["failure"]["details"];
        assert_eq!(details["createdPanelId"], Value::Null);
        assert_eq!(details["createdChild"]["panelId"], panel);
        assert!(answer.stderr.contains(&handle), "{}", answer.stderr);
    }
}

/// The commands a start prints name its Agent by the name it was given, a task that arrived is
/// waited for, and one that did not arrive is given by the command the failure prints.
#[test]
fn a_named_start_prints_commands_that_name_its_agent() {
    let (success_schema, failure_schema) = schemas();
    let placed = |task| Placed {
        panel: Some(panel_a()),
        created: true,
        ready: true,
        name: Some(PanelCustomLabel::parse("ada").unwrap()),
        machine: Some((WorkbenchPlacement::Local, PeerMachine::Same)),
        task,
        ..Placed::at(AgentStartPlace::NewTab)
    };
    let launched = |verdict| Report {
        submission: None,
        submission_status: None,
        ..report(&Value::Null, verdict)
    };
    for locale in [Locale::EnUs, Locale::ZhCn] {
        for (task, next) in [
            (Task::None, "orchbee agent send ada "),
            (Task::Given, "orchbee agent wait ada\n"),
        ] {
            let show = |format| {
                let sent = Verdict::Sent { panel: panel_a() };
                project(launched(sent), &placed(task), format, locale, None).stdout
            };
            let document: Value = serde_json::from_slice(&show(OutputFormat::Json)).unwrap();
            assert!(success_schema.is_valid(&document), "{document}");
            assert_eq!(document["result"]["name"], "ada");
            assert_eq!(document["result"]["task"].as_str(), task.as_str());
            let text = String::from_utf8(show(OutputFormat::Text)).unwrap();
            assert!(text.contains(next), "{text}");
        }
        let blocked = Verdict::Failed {
            failure: super::failure(FailureKind::Rejected, "agent-blocked"),
            reason: "agent-blocked".into(),
            cause: None,
        };
        let untold = Placed {
            left: Some(AgentDisplay {
                address: "ada".into(),
                product: "Codex".into(),
                screen: vec!["Do you trust this folder?".into()],
                unreachable: None,
            }),
            ..placed(Task::NotGiven)
        };
        let answer = project(launched(blocked), &untold, OutputFormat::Json, locale, None);
        let document: Value = serde_json::from_slice(&answer.stdout).unwrap();
        assert!(failure_schema.is_valid(&document), "{document}");
        assert_eq!(document["failure"]["details"]["task"], "not-given");
        for part in [
            "Do you trust this folder?",
            "orchbee agent send-keys ada enter",
            "orchbee agent send ada ",
        ] {
            assert!(answer.stderr.contains(part), "{}", answer.stderr);
        }
        assert!(!document.to_string().contains("trust this folder"));
    }
}

/// A start that names no machine runs where its place does: a new Tab on its Workspace's machine, a
/// split on its Tab's and `--here` on the Panel's main terminal's.
#[test]
fn a_start_without_a_machine_runs_where_its_place_does() {
    let id = |number: u64| format!("{number:032x}");
    // `runs_on` sets a level's own machine; without it the level takes its Workspace's.
    let with_machine = |mut level: Value, runs_on: Option<&str>| {
        if let Some(runs_on) = runs_on {
            level["machine"] = serde_json::json!(runs_on);
        }
        level
    };
    let panel = |panel: u64, runs_on: Option<&str>| {
        serde_json::json!({"kind":"panel","panelId":id(panel),"childPresentations":[],
            "primaryPresentation":with_machine(serde_json::json!({"customLabel":null,
                "presentationId":id(panel + 1),"label":"shell","binding":null}), runs_on)})
    };
    let tab = |tab: u64, runs_on: Option<&str>, root: Value| {
        with_machine(
            serde_json::json!({"tabId":id(tab),"label":"shell","pinned":false,"groupId":null,
                "root":root}),
            runs_on,
        )
    };
    // A Workspace on a saved machine: a Tab there whose Panel's main terminal runs here, and a Tab
    // here whose Panel's main terminal runs on the machine.
    let snapshot: Snapshot = serde_json::from_value(serde_json::json!({
        "protocolVersion":1,"sessionId":id(2),"revision":"1",
        "navigation":{"projects":[],"directories":[{"directoryId":id(3),"workerId":id(4),
            "path":"/work","machine":id(50)}],"workspaces":[{"workspaceId":id(5),
            "terminalContextId":id(5),"projectId":null,"primaryDirectoryId":id(3),"label":"work"}]},
        "terminalContexts":[{"terminalContextId":id(5),"groups":[],"tabs":[
            tab(10, None, panel(11, Some("local"))),
            tab(20, Some("local"), panel(21, None)),
        ]}]
    }))
    .unwrap();
    for (reference, at, elsewhere) in [
        (11, AgentStartPlace::NewTab, true),
        (11, AgentStartPlace::SplitRight, true),
        (11, AgentStartPlace::Here, false),
        (21, AgentStartPlace::NewTab, true),
        (21, AgentStartPlace::SplitDown, false),
        (21, AgentStartPlace::Here, true),
    ] {
        let reference_id = WorkbenchPanelId::parse(&id(reference)).unwrap();
        assert_eq!(
            place::inherited(&snapshot, &reference_id, at) != WorkbenchPlacement::Local,
            elsewhere,
            "{reference} {at:?}"
        );
    }
}
