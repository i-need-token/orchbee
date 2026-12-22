use super::*;
use crate::cli_text::CliText;
use crate::invocation::{self, ClientNavigationTarget, MaximizeMode, Request, Target};
use orchbee_workbench_protocol::{
    ClientKind, ClientViewAvailability, ClientViewIntent, ClientViewRecord, Snapshot,
    WorkbenchClientId, WorkbenchResponse,
};
use serde_json::Value;
use std::ffi::OsString;

fn corpus() -> Value {
    serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/workbench-client-view-conformance-v1.json"
    ))
    .unwrap()
}
fn sample(name: &str) -> Value {
    corpus()["valid"]
        .as_array()
        .unwrap()
        .iter()
        .find(|entry| entry["name"] == name)
        .unwrap()["document"]
        .clone()
}

#[test]
fn physical_attention_receipt_uses_closed_client_control_schema() {
    let WorkbenchResponse::ClientView(reply) =
        serde_json::from_value(sample("client-physical-agent-attention-read")).unwrap()
    else {
        panic!("Client view response")
    };
    let ClientViewOutcome::Operation { operation } = &reply.outcome else {
        panic!("operation")
    };
    let answer = Answer {
        status_only: false,
        operation_id: Some(operation.command.operation_id.clone()),
        session_id: Some(reply.session_id.clone()),
        reply: Some(reply),
        unknown: false,
        wait: None,
        unchanged: None,
    };
    assert_eq!(answer.exit_code(), 0);
    let document = answer.document();
    assert_eq!(document["version"], 1);
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.client.control.json")).unwrap();
    let validator = jsonschema::validator_for(&schema).unwrap();
    validator
        .validate(&crate::cli::output::public(&document))
        .unwrap();
}

#[test]
fn agent_focus_receipts_keep_current_control_shape_closed() {
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.client.control.json")).unwrap();
    let validator = jsonschema::validator_for(&schema).unwrap();
    for name in [
        "canonical-agent-focus-applied",
        "physical-agent-focus-applied",
    ] {
        let WorkbenchResponse::ClientView(reply) = serde_json::from_value(sample(name)).unwrap()
        else {
            panic!("Client view")
        };
        let ClientViewOutcome::Operation { operation } = &reply.outcome else {
            panic!("operation")
        };
        let answer = Answer {
            status_only: false,
            operation_id: Some(operation.command.operation_id.clone()),
            session_id: Some(reply.session_id.clone()),
            reply: Some(reply),
            unknown: false,
            wait: None,
            unchanged: None,
        };
        let document = answer.document();
        assert_eq!(answer.exit_code(), 0);
        assert_eq!(document["version"], 1);
        validator
            .validate(&crate::cli::output::public(&document))
            .unwrap();
    }
}
fn record() -> ClientViewRecord {
    let WorkbenchResponse::ClientView(result) = serde_json::from_value(sample("found")).unwrap()
    else {
        panic!("result");
    };
    let ClientViewOutcome::Found { client } = result.outcome else {
        panic!("client");
    };
    *client
}
fn snapshot() -> Snapshot {
    let id = |number| format!("{number:032x}");
    serde_json::from_value(json!({"protocolVersion":1, "sessionId":id(2), "revision":"12",
        "navigation":{"projects":[], "directories":[], "workspaces":[{"workspaceId":id(4),"terminalContextId":id(4),"projectId":null,"primaryDirectoryId":null,"label":"Workspace"}]},
        "terminalContexts":[{"terminalContextId":id(4),"groups":[],"tabs":[{"tabId":id(5),"label":"shell","pinned":false,"groupId":null,
        "root":{"kind":"panel","panelId":id(6),"primaryPresentation":{"customLabel":null,"presentationId":id(8),"label":"shell","binding":null},"childPresentations":[]}}]}]})).unwrap()
}

#[test]
fn current_panel_read_refuses_stale_location_instead_of_following_a_moved_panel() {
    let mut client = record();
    let snapshot = snapshot();
    let target = Target::Id("00000000000000000000000000000006".into());
    assert_eq!(
        selection::current_panel(&client, &snapshot).unwrap(),
        target
    );
    client.view.selection.as_mut().unwrap().tab_id = Some(
        orchbee_workbench_protocol::WorkbenchTabId::parse("00000000000000000000000000000009")
            .unwrap(),
    );
    let error = selection::current_panel(&client, &snapshot).unwrap_err();
    assert_eq!(error.details.unwrap()["reason"], "client-panel-unavailable");
    // Navigation may deliberately follow an explicit Panel; observation cannot.
    assert!(
        selection::intent(
            &ClientNavigationTarget::Panel(Some(target)),
            &client,
            None,
            &snapshot
        )
        .is_ok()
    );
}

#[test]
fn agent_focus_grammar_requires_one_agent_target_and_reuses_navigation_receipts() {
    let parse = |words: &[&str]| invocation::parse_request(words.iter().map(OsString::from));
    let id = "00000000000000000000000000000007";
    for selector in [vec!["alpha"], vec!["@panel:0x7"], vec!["--panel", id]] {
        let mut words = vec!["agent", "focus"];
        words.extend(selector);
        let Request::Client {
            command:
                ClientCommand::Navigate {
                    target: ClientNavigationTarget::Agent(_),
                    timeout_ms,
                    ..
                },
            ..
        } = parse(&words).unwrap()
        else {
            panic!("Agent navigation");
        };
        assert_eq!(timeout_ms, 30_000);
        words.extend(["--client", id, "--timeout=1", "--format=json"]);
        let Request::Client {
            command: ClientCommand::Navigate {
                client, timeout_ms, ..
            },
            format,
        } = parse(&words).unwrap()
        else {
            panic!("navigation");
        };
        assert_eq!(client.unwrap().as_str(), id);
        assert_eq!(timeout_ms, 1);
        assert_eq!(format, OutputFormat::Json);
    }
    for tail in [
        vec![],
        vec!["alpha", "beta"],
        vec!["alpha", "--current"],
        vec!["alpha", "--direction", "left"],
        vec!["alpha", "--wait"],
        vec!["alpha", "--timeout=0"],
        vec!["alpha", "--client=invalid"],
    ] {
        let mut words = vec!["agent", "focus"];
        words.extend(tail);
        assert!(parse(&words).is_err(), "{words:?}");
    }
    for words in [["agent", "focus", "--help"], ["help", "agent", "focus"]] {
        let Request::Help(topic) = parse(&words).unwrap() else {
            panic!("help");
        };
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let help = String::from_utf8(crate::cli::help(topic, locale).stdout).unwrap();
            assert!(help.contains("orchbee agent focus"));
            assert!(help.contains("30000"));
            assert!(help.contains(match locale {
                Locale::EnUs => "visible paint",
                Locale::ZhCn => "成功绘制",
            }));
        }
    }
}

#[test]
fn panel_swap_grammar_selects_one_source_and_one_destination_with_one_budget() {
    let parse = |words: &[&str]| invocation::parse_request(words.iter().map(OsString::from));
    let id = "00000000000000000000000000000007";
    for source in [vec![], vec![id], vec!["@panel:0x7"], vec!["--current"]] {
        for destination in [vec!["--with", "@panel:0x8"], vec!["--direction", "up"]] {
            let mut words = vec!["panel", "swap"];
            words.extend(source.clone());
            words.extend(destination);
            let Request::Client {
                command: ClientCommand::Swap(command),
                ..
            } = parse(&words).unwrap()
            else {
                panic!("swap");
            };
            assert_eq!(command.timeout_ms, 30_000);
            assert!(command.client.is_none());
            words.extend(["--client", id, "--timeout=3600000", "--format=json"]);
            let Request::Client {
                command: ClientCommand::Swap(command),
                format,
            } = parse(&words).unwrap()
            else {
                panic!("swap");
            };
            assert_eq!(command.timeout_ms, 3_600_000);
            assert_eq!(command.client.unwrap().as_str(), id);
            assert_eq!(format, OutputFormat::Json);
        }
    }
    for tail in [
        vec![],
        vec!["--direction", "above"],
        vec!["--with", "label:name"],
        vec!["--with", id, "--direction", "up"],
        vec![id, "--panel", id, "--with", id],
        vec![id, "--current", "--with", id],
        vec!["--panel", id, "--current", "--with", id],
        vec![id, id, "--with", id],
        vec!["--with", id, "--detach"],
        vec!["--with", id, "--request-id", id],
        vec!["--with", id, "--timeout=0"],
        vec!["--with", id, "--timeout=3600001"],
        vec!["--with", id, "--client=bad"],
        vec!["--with", id, "--with", id],
    ] {
        let mut words = vec!["panel", "swap"];
        words.extend(tail);
        assert!(parse(&words).is_err(), "{words:?}");
    }
    for words in [["panel", "swap", "--help"], ["help", "panel", "swap"]] {
        assert!(matches!(parse(&words).unwrap(), Request::Help(_)));
    }
    assert!(parse(&["panel", "rename", id, "--with", id]).is_err());
}

#[test]
fn client_control_grammar_validates_all_paths_and_conflicts_before_runtime() {
    let parse = |words: &[&str]| invocation::parse_request(words.iter().map(OsString::from));
    let id = "00000000000000000000000000000007";
    for words in [
        vec!["client", "list"],
        vec!["client", "get", id],
        vec!["workspace", "focus", "label:demo"],
        vec!["tab", "focus", "label:shell"],
        vec!["panel", "focus"],
        vec!["panel", "maximize"],
    ] {
        assert!(
            matches!(parse(&words).unwrap(), Request::Client { .. }),
            "{words:?}"
        );
        let mut help = words[..2].to_vec();
        help.push("--help");
        assert!(matches!(parse(&help).unwrap(), Request::Help(_)));
    }
    let Request::Client {
        command:
            ClientCommand::Navigate {
                target,
                client,
                timeout_ms,
            },
        format,
    } = parse(&[
        "panel",
        "maximize",
        "--current",
        "--toggle",
        "--client",
        id,
        "--timeout=1",
        "--format=json",
    ])
    .unwrap()
    else {
        panic!("navigate");
    };
    assert_eq!(
        target,
        ClientNavigationTarget::Maximize {
            target: None,
            mode: MaximizeMode::Toggle
        }
    );
    assert_eq!(client.unwrap().as_str(), id);
    assert_eq!(timeout_ms, 1);
    assert_eq!(format, OutputFormat::Json);
    for words in [
        vec!["client"],
        vec!["client", "get"],
        vec!["client", "list", "extra"],
        vec!["client", "get", id, "extra"],
        vec!["workspace", "focus"],
        vec!["tab", "focus"],
        vec!["panel", "maximize", "--on", "--off"],
        vec!["panel", "maximize", "--toggle", "--on"],
        vec!["panel", "maximize", "--off", "--toggle"],
        vec!["panel", "focus", id, "--current"],
        vec!["panel", "focus", id, "--panel", id],
        vec!["panel", "focus", "--panel", id, "--current"],
        vec!["panel", "maximize", "--timeout=0"],
        vec!["panel", "focus", "--timeout=3600001"],
        vec!["tab", "focus", "label:a", "--on"],
        vec![
            "panel",
            "focus",
            "--client=00000000000000000000000000000000",
        ],
        vec!["panel", "maximize", "--client=ABC"],
        vec!["client", "list", "--client", id],
        vec!["panel", "maximize", "--request-id=invalid"],
    ] {
        assert!(parse(&words).is_err(), "{words:?}");
    }
}

#[test]
fn client_control_selection_is_exact_fresh_and_never_guesses_between_clients() {
    use orchbee_workbench_protocol::{ShownTabs, WorkbenchTabId};
    let snapshot = snapshot();
    let first = record();
    let mut second = first.clone();
    second.client_id = WorkbenchClientId::parse("00000000000000000000000000000009").unwrap();
    second.view.selection.as_mut().unwrap().panel_id = Some(
        orchbee_workbench_protocol::WorkbenchPanelId::parse("0000000000000000000000000000000a")
            .unwrap(),
    );
    let clients = vec![first.clone(), second.clone()];
    assert_eq!(
        selection::select(&[], None, None, &snapshot)
            .unwrap_err()
            .kind,
        FailureKind::NotFound
    );
    assert_eq!(
        selection::select(std::slice::from_ref(&first), None, None, &snapshot)
            .unwrap()
            .client_id,
        first.client_id
    );
    assert_eq!(
        selection::select(&clients, None, None, &snapshot)
            .unwrap_err()
            .kind,
        FailureKind::Ambiguous
    );
    let caller = Target::Id(
        first
            .view
            .selection
            .as_ref()
            .unwrap()
            .panel_id
            .as_ref()
            .unwrap()
            .to_string(),
    );
    assert_eq!(
        selection::select(&clients, None, Some(&caller), &snapshot)
            .unwrap()
            .client_id,
        first.client_id
    );
    assert_eq!(
        selection::select(&clients, Some(&second.client_id), Some(&caller), &snapshot)
            .unwrap()
            .client_id,
        second.client_id
    );
    // Without a view focused on the caller's Panel, the one whose Areas of Tabs show the Panel's Tab
    // is found, a view naming no shown Tabs showing its selection's, and two such views are ambiguous.
    let tab = |value: u64| WorkbenchTabId::parse(&format!("{value:032x}")).unwrap();
    let mut beside = second.clone();
    beside.view.selection.as_mut().unwrap().tab_id = Some(tab(9));
    beside.view.shown_tab_ids = Some(ShownTabs::new(vec![tab(9), tab(5)]).unwrap());
    let mut elsewhere = beside.clone();
    elsewhere.client_id = WorkbenchClientId::parse("0000000000000000000000000000000b").unwrap();
    elsewhere.view.shown_tab_ids = None;
    let found = |clients: &[ClientViewRecord]| {
        selection::select(clients, None, Some(&caller), &snapshot)
            .map(|client| client.client_id.clone())
    };
    assert_eq!(
        found(&[elsewhere.clone(), beside.clone()]).unwrap(),
        beside.client_id
    );
    elsewhere.view.selection.as_mut().unwrap().tab_id = Some(tab(5));
    assert_eq!(
        found(&[elsewhere.clone(), beside.clone()])
            .unwrap_err()
            .kind,
        FailureKind::Ambiguous
    );
    assert_eq!(
        found(&[elsewhere, beside, first.clone()]).unwrap(),
        first.client_id
    );
    second.availability = ClientViewAvailability::Stale;
    assert_eq!(
        selection::select(
            std::slice::from_ref(&second),
            Some(&second.client_id),
            None,
            &snapshot
        )
        .unwrap_err()
        .kind,
        FailureKind::ServiceUnavailable
    );
    assert_eq!(
        selection::select(&[first.clone(), second], None, None, &snapshot)
            .unwrap()
            .client_id,
        first.client_id
    );
    let mut inactive = first;
    inactive.view.selection = None;
    assert!(matches!(
        selection::intent(
            &ClientNavigationTarget::Maximize {
                target: Some(caller),
                mode: MaximizeMode::Toggle
            },
            &inactive,
            None,
            &snapshot
        )
        .unwrap(),
        ClientViewIntent::ToggleZoom { .. }
    ));
}

#[test]
fn client_control_documents_preserve_every_receipt_and_validate_exported_schemas() {
    let control_schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.client.control.json")).unwrap();
    let view_schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.client.view.json")).unwrap();
    let control_validator = jsonschema::draft202012::new(&control_schema).unwrap();
    let view_validator = jsonschema::draft202012::new(&view_schema).unwrap();
    for entry in corpus()["valid"].as_array().unwrap() {
        if entry["direction"] != "response" {
            continue;
        }
        let WorkbenchResponse::ClientView(reply) =
            serde_json::from_value(entry["document"].clone()).unwrap()
        else {
            panic!("reply");
        };
        let (operation_id, validator) = match &reply.outcome {
            ClientViewOutcome::Synchronized { .. } => continue,
            ClientViewOutcome::Operation { operation } => (
                Some(operation.command.operation_id.clone()),
                &control_validator,
            ),
            _ => (None, &view_validator),
        };
        if matches!(reply.outcome, ClientViewOutcome::Conflict {}) {
            continue;
        }
        let answer = Answer {
            status_only: false,
            operation_id,
            session_id: Some(reply.session_id.clone()),
            reply: Some(reply),
            unknown: false,
            wait: None,
            unchanged: None,
        };
        let output = emit(&answer, OutputFormat::Json, Locale::EnUs);
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        assert!(
            validator.is_valid(&document),
            "{}: {document}",
            entry["name"]
        );
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let text = emit(&answer, OutputFormat::Text, locale);
            assert_eq!(text.status, output.status);
            assert!(!text.stdout.is_empty());
        }
    }
    for (wait, exit) in [
        (None, 8),
        (Some(Wait::Detached), 8),
        (Some(Wait::TimedOut), 7),
        (Some(Wait::Cancelled), 130),
        (Some(Wait::TransportLost), 5),
        (Some(Wait::ObservationFailed), 1),
    ] {
        let answer = Answer {
            status_only: false,
            operation_id: Some(
                WorkbenchRequestId::parse("00000000000000000000000000000003").unwrap(),
            ),
            session_id: None,
            reply: None,
            unknown: true,
            wait,
            unchanged: None,
        };
        assert_eq!(answer.exit_code(), exit);
        assert!(!answer.pending());
        control_validator.validate(&answer.document()).unwrap();
        for status_only in [false, true] {
            let answer = Answer {
                unknown: false,
                status_only,
                ..answer_without_reply(wait)
            };
            control_validator.validate(&answer.document()).unwrap();
            assert_eq!(
                answer.document()["result"]["observation"]["kind"],
                if status_only {
                    "unobserved"
                } else {
                    "not-submitted"
                }
            );
        }
    }
}
fn answer_without_reply(wait: Option<Wait>) -> Answer {
    Answer {
        status_only: false,
        operation_id: Some(WorkbenchRequestId::parse("00000000000000000000000000000003").unwrap()),
        session_id: None,
        reply: None,
        unknown: false,
        wait,
        unchanged: None,
    }
}

/// A selection failure names the Clients it concerns by kind where the Session reported it, so a
/// Desktop window is never called a TUI, and as Clients where it did not.
#[test]
fn a_selection_failure_names_its_clients_by_kind() {
    let named = |client_kind| ClientViewRecord {
        client_kind,
        ..record()
    };
    let (desktop, tui, unnamed) = (
        named(Some(ClientKind::Desktop)),
        named(Some(ClientKind::Tui)),
        named(None),
    );
    for (locale, desktop_name) in [
        (Locale::EnUs, "Desktop window"),
        (Locale::ZhCn, "桌面端窗口"),
    ] {
        let text = CliText::new(locale);
        let both = text.cli_failure(&selection::refusal(
            FailureKind::Ambiguous,
            "client-ambiguous",
            &[&desktop, &tui],
        ));
        assert!(
            both.contains(desktop_name) && both.contains("TUI"),
            "{both}"
        );
        let stale = text.cli_failure(&selection::refusal(
            FailureKind::ServiceUnavailable,
            "client-stale",
            &[&desktop],
        ));
        assert!(
            stale.contains(desktop_name) && !stale.contains("TUI"),
            "{stale}"
        );
        let unknown = text.cli_failure(&selection::refusal(
            FailureKind::Ambiguous,
            "client-ambiguous",
            &[&unnamed, &unnamed],
        ));
        assert!(
            !unknown.contains(desktop_name) && !unknown.contains("TUI"),
            "{unknown}"
        );
    }
}

#[test]
fn client_control_routing_failures_are_closed_schema_documents() {
    let schema: Value = serde_json::from_str(include_str!(
        "../schemas/orchbee.cli.failure.client-control.json"
    ))
    .unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    for (kind, reason, candidates) in [
        (FailureKind::NotFound, "client-not-found", vec![]),
        (
            FailureKind::NotFound,
            "client-panel-unavailable",
            vec![record().client_id.to_string()],
        ),
        (
            FailureKind::ServiceUnavailable,
            "client-stale",
            vec![record().client_id.to_string()],
        ),
        (
            FailureKind::Ambiguous,
            "client-ambiguous",
            vec![
                record().client_id.to_string(),
                "00000000000000000000000000000009".into(),
            ],
        ),
    ] {
        let output = failure_output(
            selection::failure(kind, reason, candidates),
            Some(OutputFormat::Json),
            Locale::EnUs,
        );
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        validator.validate(&document).unwrap();
        for locale in [Locale::EnUs, Locale::ZhCn] {
            let diagnostic =
                CliText::new(locale).cli_failure(&selection::failure(kind, reason, vec![]));
            assert!(
                !diagnostic.contains("project") && !diagnostic.contains("项目"),
                "{diagnostic}"
            );
            assert!(
                diagnostic.contains("Client") || diagnostic.contains("客户端"),
                "{diagnostic}"
            );
            assert!(!diagnostic.contains("\"\""), "{diagnostic}");
        }
    }
    // A Client that shows none of a Panel's terminals names that Panel.
    let failure = || {
        selection::terminal_unavailable(
            &record(),
            &orchbee_workbench_protocol::WorkbenchPanelId::parse(&format!("{:032x}", 6)).unwrap(),
        )
    };
    let output = failure_output(failure(), Some(OutputFormat::Json), Locale::EnUs);
    let document: Value = serde_json::from_slice(&output.stdout).unwrap();
    validator.validate(&document).unwrap();
    assert_eq!(
        document["failure"]["details"]["reason"],
        "client-terminal-unavailable"
    );
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let diagnostic = CliText::new(locale).cli_failure(&failure());
        assert!(diagnostic.contains("@panel:0x6"), "{diagnostic}");
    }
}

#[test]
fn layout_grammar_accepts_current_targets_and_rejects_direction_or_target_ambiguity() {
    use crate::invocation::LayoutQuery;
    use orchbee_workbench_protocol::ClientPanelDirection;
    let parse = |words: &[&str]| invocation::parse_request(words.iter().map(OsString::from));
    for verb in ["layout", "neighbor", "edges"] {
        let mut words = vec!["panel", verb, "--current"];
        if verb == "neighbor" {
            words.extend(["--direction", "up"]);
        }
        let Request::Client {
            command: ClientCommand::Navigate { target, .. },
            ..
        } = parse(&words).unwrap()
        else {
            panic!("layout query");
        };
        assert!(matches!(target, ClientNavigationTarget::Layout { .. }));
        assert!(matches!(
            parse(&["help", "panel", verb]).unwrap(),
            Request::Help(_)
        ));
    }
    let Request::Client {
        command: ClientCommand::Navigate { target, .. },
        ..
    } = parse(&["--direction=left", "panel", "neighbor"]).unwrap()
    else {
        panic!("neighbor");
    };
    assert_eq!(
        target,
        ClientNavigationTarget::Layout {
            target: None,
            query: LayoutQuery::Neighbor(ClientPanelDirection::Left)
        }
    );
    for words in [
        vec!["panel", "neighbor"],
        vec!["panel", "neighbor", "--direction", "above"],
        vec!["panel", "layout", "--direction", "right"],
        vec!["panel", "edges", "--on"],
        vec![
            "panel",
            "layout",
            "00000000000000000000000000000006",
            "--current",
        ],
        vec![
            "panel",
            "neighbor",
            "--panel",
            "00000000000000000000000000000006",
            "--current",
            "--direction",
            "up",
        ],
        vec!["panel", "edges", "--timeout", "0"],
    ] {
        assert!(parse(&words).is_err(), "{words:?}");
    }
}

/// The CLI documents duplicate the protocol's members by hand: a layout that names the Areas
/// beyond its source and a directional move into one must still fit them, and the projections
/// name the Area beyond exactly when the layout does.
#[test]
fn areas_beyond_and_a_move_across_areas_fit_the_closed_cli_documents() {
    use crate::invocation::LayoutQuery;
    use orchbee_workbench_protocol::ClientPanelDirection;
    let corpus: Value = serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/workbench-client-view-area-crossing-conformance-v1.json"
    ))
    .unwrap();
    let reply = |name: &str| {
        let document = corpus["valid"]
            .as_array()
            .unwrap()
            .iter()
            .find(|entry| entry["name"] == name)
            .unwrap()["document"]
            .clone();
        let WorkbenchResponse::ClientView(reply) = serde_json::from_value(document).unwrap() else {
            panic!("Client view")
        };
        reply
    };
    let layout_schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.panel.layout.json")).unwrap();
    let layout_validator = jsonschema::draft202012::new(&layout_schema).unwrap();
    let mut answer = answer_without_reply(None);
    let read = reply("layout-read-areas-beyond");
    answer.session_id = Some(read.session_id.clone());
    answer.reply = Some(read);
    for (query, member, beyond) in [
        (
            LayoutQuery::Neighbor(ClientPanelDirection::Left),
            "areaBeyond",
            true,
        ),
        (
            LayoutQuery::Neighbor(ClientPanelDirection::Right),
            "areaBeyond",
            false,
        ),
        (LayoutQuery::Edges, "areasBeyond", true),
    ] {
        let output = layout::emit(&answer, query, OutputFormat::Json, Locale::EnUs);
        let document: Value = serde_json::from_slice(&output.stdout).unwrap();
        layout_validator.validate(&document).unwrap();
        assert_eq!(!document["result"]["projection"][member].is_null(), beyond);
    }
    let control_schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.client.control.json")).unwrap();
    let control_validator = jsonschema::validator_for(&control_schema).unwrap();
    let moved = reply("direction-focused-across-areas");
    let ClientViewOutcome::Operation { operation } = &moved.outcome else {
        panic!("operation")
    };
    let answer = Answer {
        status_only: false,
        operation_id: Some(operation.command.operation_id.clone()),
        session_id: Some(moved.session_id.clone()),
        reply: Some(moved),
        unknown: false,
        wait: None,
        unchanged: None,
    };
    assert_eq!(answer.exit_code(), 0);
    control_validator
        .validate(&crate::cli::output::public(&answer.document()))
        .unwrap();
}

#[test]
fn layout_queries_keep_exact_routing_and_emit_closed_locale_independent_documents() {
    use crate::invocation::LayoutQuery;
    use orchbee_workbench_protocol::ClientPanelDirection;
    let target = ClientNavigationTarget::Layout {
        target: None,
        query: LayoutQuery::Edges,
    };
    assert!(matches!(
        selection::intent(&target, &record(), None, &snapshot()).unwrap(),
        ClientViewIntent::Layout { .. }
    ));
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.panel.layout.json")).unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    for name in [
        "layout-read",
        "inactive-layout-read",
        "hidden-source-layout-read",
    ] {
        let WorkbenchResponse::ClientView(reply) = serde_json::from_value(sample(name)).unwrap()
        else {
            panic!("view result");
        };
        let mut answer = answer_without_reply(None);
        answer.session_id = Some(reply.session_id.clone());
        answer.reply = Some(reply);
        for query in [
            LayoutQuery::Layout,
            LayoutQuery::Neighbor(ClientPanelDirection::Right),
            LayoutQuery::Edges,
        ] {
            let en = layout::emit(&answer, query, OutputFormat::Json, Locale::EnUs);
            let zh = layout::emit(&answer, query, OutputFormat::Json, Locale::ZhCn);
            assert_eq!(en.stdout, zh.stdout);
            let document: Value = serde_json::from_slice(&en.stdout).unwrap();
            validator.validate(&document).unwrap();
            match query {
                LayoutQuery::Layout => {
                    assert_eq!(
                        document["result"]["projection"],
                        serde_json::json!({"kind":"layout"})
                    )
                }
                LayoutQuery::Neighbor(_) => {
                    assert_eq!(document["result"]["projection"]["direction"], "right");
                    assert!(
                        document["result"]["projection"]
                            .get("neighborPanelId")
                            .is_some()
                    );
                }
                LayoutQuery::Edges => {
                    assert_eq!(
                        document["result"]["projection"]["sourceAvailable"],
                        name != "hidden-source-layout-read"
                    );
                    for direction in ["left", "right", "up", "down"] {
                        assert_eq!(
                            document["result"]["projection"][direction].is_null(),
                            name == "hidden-source-layout-read"
                        );
                    }
                }
            }
            let hidden_query =
                name == "hidden-source-layout-read" && !matches!(query, LayoutQuery::Layout);
            assert_eq!(en.status, if hidden_query { 3 } else { 0 });
            let text = layout::emit(&answer, query, OutputFormat::Text, Locale::ZhCn);
            assert!(!text.stdout.is_empty());
            assert_eq!(text.status, en.status);
        }
    }
    for wait in [
        Some(Wait::TimedOut),
        Some(Wait::Cancelled),
        Some(Wait::Detached),
        None,
    ] {
        let output = layout::emit(
            &answer_without_reply(wait),
            LayoutQuery::Layout,
            OutputFormat::Json,
            Locale::EnUs,
        );
        validator
            .validate(&serde_json::from_slice::<Value>(&output.stdout).unwrap())
            .unwrap();
    }
}

#[test]
fn directional_focus_grammar_resolves_source_and_explicit_success_variants() {
    use orchbee_workbench_protocol::ClientPanelDirection;
    let parse = |words: &[&str]| invocation::parse_request(words.iter().map(OsString::from));
    for (word, direction) in [
        ("left", ClientPanelDirection::Left),
        ("right", ClientPanelDirection::Right),
        ("up", ClientPanelDirection::Up),
        ("down", ClientPanelDirection::Down),
    ] {
        for args in [
            vec!["panel", "focus", "--direction", word],
            vec!["panel", "focus", "--current", "--direction", word],
            vec!["--direction", word, "panel", "focus", "@panel:0x6"],
        ] {
            let Request::Client {
                command: ClientCommand::Navigate { target, .. },
                ..
            } = parse(&args).unwrap()
            else {
                panic!("client");
            };
            assert!(
                matches!(&target,ClientNavigationTarget::FocusDirection{direction:d,..} if *d==direction)
            );
            let intent = selection::intent(&target, &record(), None, &snapshot()).unwrap();
            assert!(
                matches!(intent,ClientViewIntent::FocusDirection{direction:d,..} if d==direction)
            );
        }
    }
    for args in [
        vec!["panel", "focus", "--direction", "above"],
        vec!["panel", "focus", "--direction"],
        vec!["panel", "focus", "--direction", "up", "--direction", "down"],
        vec!["panel", "focus", "--direction", "up", "--on"],
        vec![
            "panel",
            "focus",
            "--current",
            "--panel",
            "@panel:0x6",
            "--direction",
            "up",
        ],
        vec!["tab", "focus", "shell", "--direction", "up"],
        vec!["workspace", "focus", "main", "--direction", "up"],
    ] {
        assert!(parse(&args).is_err(), "{args:?}");
    }
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.client.control.json")).unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    for (name, en, zh) in [
        (
            "direction-focused",
            "Neighbor focused and drawn",
            "已聚焦相邻面板并绘制",
        ),
        (
            "direction-unchanged",
            "No neighbor; selection unchanged",
            "该方向没有相邻面板，选择未改变",
        ),
    ] {
        let WorkbenchResponse::ClientView(reply) = serde_json::from_value(sample(name)).unwrap()
        else {
            panic!("reply");
        };
        let ClientViewOutcome::Operation { operation } = &reply.outcome else {
            panic!("operation");
        };
        let answer = Answer {
            status_only: false,
            operation_id: Some(operation.command.operation_id.clone()),
            session_id: Some(reply.session_id.clone()),
            reply: Some(reply),
            unknown: false,
            wait: None,
            unchanged: None,
        };
        assert_eq!(answer.exit_code(), 0);
        assert!(validator.is_valid(&crate::cli::output::public(&answer.document())));
        assert!(
            String::from_utf8(emit(&answer, OutputFormat::Text, Locale::EnUs).stdout)
                .unwrap()
                .contains(en)
        );
        assert!(
            String::from_utf8(emit(&answer, OutputFormat::Text, Locale::ZhCn).stdout)
                .unwrap()
                .contains(zh)
        );
    }
}

#[test]
fn ratio_and_resize_grammar_normalizes_finite_values_and_resolves_exact_targets() {
    use crate::invocation::ClientLayoutTarget;
    let parse = |args: &[&str]| invocation::parse_request(args.iter().map(OsString::from));
    for (value, expected) in [("0", 0.0), ("-0.05", 0.05), ("2", 0.5)] {
        let Request::Client {
            command: ClientCommand::Navigate { target, .. },
            ..
        } = parse(&[
            "panel",
            "resize",
            "--current",
            "--direction",
            "right",
            "--amount",
            value,
        ])
        .unwrap()
        else {
            panic!()
        };
        let intent = selection::intent(&target, &record(), None, &snapshot()).unwrap();
        assert!(matches!(intent,ClientViewIntent::Resize {amount,..} if amount.value()==expected));
    }
    for (value, expected) in [("-1", 0.1), ("0.25", 0.25), ("2", 0.9)] {
        for selector in [
            vec![],
            vec!["--current"],
            vec!["--panel", "@panel:0x6"],
            vec!["--tab", "shell"],
        ] {
            let mut words = vec![
                "layout",
                "set-split-ratio",
                "--path",
                "0.1",
                "--ratio",
                value,
            ];
            words.extend(selector);
            let Request::Client {
                command: ClientCommand::Navigate { target, .. },
                ..
            } = parse(&words).unwrap()
            else {
                panic!()
            };
            let intent = selection::intent(&target, &record(), None, &snapshot()).unwrap();
            assert!(
                matches!(intent,ClientViewIntent::SetSplitRatio {path,ratio,tab_id,..} if path.indices()==[0,1] && ratio.value()==expected && tab_id.as_str()==format!("{:032x}",5))
            );
        }
    }
    let Request::Client {
        command: ClientCommand::Navigate { target, .. },
        ..
    } = parse(&[
        "layout",
        "set-split-ratio",
        "--path",
        "root",
        "--ratio",
        ".5",
        "--tab",
        "shell",
    ])
    .unwrap()
    else {
        panic!()
    };
    assert!(
        matches!(target,ClientNavigationTarget::SetSplitRatio {target:ClientLayoutTarget::Tab(_),path,..} if path.indices().is_empty())
    );
    for words in [
        vec!["panel", "resize"],
        vec!["panel", "resize", "--direction", "above"],
        vec!["panel", "resize", "--direction", "up", "--amount", "NaN"],
        vec!["panel", "resize", "--direction", "up", "--amount", "inf"],
        vec!["panel", "resize", "--direction", "up", "--ratio", ".5"],
        vec!["panel", "focus", "--amount", ".5"],
        vec!["layout"],
        vec!["layout", "set-split-ratio"],
        vec![
            "layout",
            "set-split-ratio",
            "--path",
            "root",
            "--ratio",
            "-inf",
        ],
        vec![
            "layout",
            "set-split-ratio",
            "--path",
            "0..1",
            "--ratio",
            ".5",
        ],
        vec!["layout", "set-split-ratio", "--path", "2", "--ratio", ".5"],
        vec![
            "layout",
            "set-split-ratio",
            "--path",
            "0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0",
            "--ratio",
            ".5",
        ],
        vec![
            "layout",
            "set-split-ratio",
            "shell",
            "--path",
            "root",
            "--ratio",
            ".5",
        ],
        vec![
            "layout",
            "set-split-ratio",
            "--tab",
            "shell",
            "--current",
            "--path",
            "root",
            "--ratio",
            ".5",
        ],
        vec![
            "layout",
            "set-split-ratio",
            "--tab",
            "shell",
            "--panel",
            "@panel:0x6",
            "--path",
            "root",
            "--ratio",
            ".5",
        ],
        vec![
            "layout",
            "set-split-ratio",
            "--path",
            "root",
            "--ratio",
            ".5",
            "--amount",
            ".1",
        ],
        vec!["status", "--ratio", ".5"],
    ] {
        assert!(parse(&words).is_err(), "{words:?}");
    }
    for words in [
        vec!["layout", "--help"],
        vec!["layout", "set-split-ratio", "--help"],
        vec!["panel", "resize", "--help"],
    ] {
        assert!(matches!(parse(&words).unwrap(), Request::Help(_)));
    }
}

#[test]
fn layout_adjustment_receipts_have_closed_json_and_honest_bilingual_text() {
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.client.control.json")).unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    for (name, en, zh) in [
        (
            "resize-adjusted-selected",
            "Ratio changed and drawn",
            "比例已改变并绘制",
        ),
        (
            "resize-adjusted-inactive-old-selected-view",
            "Ratio stored for inactive Tab",
            "已保存非活动标签页的比例",
        ),
        (
            "resize-no-split",
            "No eligible split; unchanged",
            "没有可调整的分割",
        ),
        ("resize-clamped-unchanged", "Ratio unchanged", "比例未改变"),
        (
            "ratio-set-root",
            "Ratio changed and drawn",
            "比例已改变并绘制",
        ),
    ] {
        let WorkbenchResponse::ClientView(reply) = serde_json::from_value(sample(name)).unwrap()
        else {
            panic!()
        };
        let ClientViewOutcome::Operation { operation } = &reply.outcome else {
            panic!()
        };
        let answer = Answer {
            status_only: false,
            operation_id: Some(operation.command.operation_id.clone()),
            session_id: Some(reply.session_id.clone()),
            reply: Some(reply),
            unknown: false,
            wait: None,
            unchanged: None,
        };
        assert_eq!(answer.exit_code(), 0);
        validator
            .validate(&crate::cli::output::public(&answer.document()))
            .unwrap();
        for (locale, expected) in [(Locale::EnUs, en), (Locale::ZhCn, zh)] {
            assert!(
                String::from_utf8(emit(&answer, OutputFormat::Text, locale).stdout)
                    .unwrap()
                    .contains(expected),
                "{name}"
            );
        }
    }
}

#[test]
fn presentation_receipts_keep_bound_and_empty_shapes_closed() {
    for name in ["presentation-exact-child", "presentation-empty-member"] {
        let WorkbenchResponse::ClientView(reply) = serde_json::from_value(sample(name)).unwrap()
        else {
            panic!("Client view response")
        };
        let ClientViewOutcome::Operation { operation } = &reply.outcome else {
            panic!("operation")
        };
        let answer = Answer {
            status_only: false,
            operation_id: Some(operation.command.operation_id.clone()),
            session_id: Some(reply.session_id.clone()),
            reply: Some(reply),
            unknown: false,
            wait: None,
            unchanged: None,
        };
        assert_eq!(answer.exit_code(), 0);
        let document = answer.document();
        assert_eq!(document["version"], 1);
        let schema: Value =
            serde_json::from_str(include_str!("../schemas/orchbee.client.control.json")).unwrap();
        let validator = jsonschema::validator_for(&schema).unwrap();
        validator
            .validate(&crate::cli::output::public(&document))
            .unwrap();
    }
}

#[test]
fn configured_popup_receipt_is_closed() {
    let corpus: Value = serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/workbench-configured-command-conformance-v1.json"
    ))
    .unwrap();
    let mut control = corpus["valid"]
        .as_array()
        .unwrap()
        .iter()
        .find(|entry| entry["name"] == "popup-command-opened-control")
        .unwrap()["document"]["outcome"]["result"]
        .clone();
    control["kind"] = json!("workbench.client-view.result");
    let WorkbenchResponse::ClientView(reply) = serde_json::from_value(control).unwrap() else {
        panic!()
    };
    reply.validate().unwrap();
    let ClientViewOutcome::Operation { operation } = &reply.outcome else {
        panic!()
    };
    let answer = Answer {
        status_only: false,
        operation_id: Some(operation.command.operation_id.clone()),
        session_id: Some(reply.session_id.clone()),
        reply: Some(reply),
        unknown: false,
        wait: None,
        unchanged: None,
    };
    let document = answer.document();
    assert_eq!(answer.exit_code(), 0);
    assert_eq!(document["version"], 1);
    let schema: Value =
        serde_json::from_str(include_str!("../schemas/orchbee.client.control.json")).unwrap();
    let validator = jsonschema::validator_for(&schema).unwrap();
    validator
        .validate(&crate::cli::output::public(&document))
        .unwrap();
}

#[test]
fn read_failures_preserve_denial_missing_observation_and_interruption_classes() {
    assert_eq!(
        exchange::submission_failure(3, Some(&ClientViewOutcome::Denied {})),
        Some(FailureKind::Denied)
    );
    assert_eq!(
        exchange::submission_failure(3, Some(&ClientViewOutcome::NotFound {})),
        Some(FailureKind::NotFound)
    );
    for (code, kind) in [
        (1, FailureKind::ProtocolInvalid),
        (3, FailureKind::Rejected),
        (4, FailureKind::ServiceUnavailable),
        (5, FailureKind::TransportLoss),
        (7, FailureKind::Timeout),
        (8, FailureKind::TransportLoss),
        (130, FailureKind::Cancelled),
    ] {
        assert_eq!(exchange::submission_failure(code, None), Some(kind));
    }
    assert_eq!(exchange::submission_failure(0, None), None);
}

#[test]
fn a_refused_read_step_retains_the_clients_typed_reason_without_new_details() {
    use orchbee_workbench_protocol::{ClientViewControlReason, ClientViewControlStatus};
    let WorkbenchResponse::ClientView(mut reply) =
        serde_json::from_value(sample("popup-opened-actual-source")).unwrap()
    else {
        panic!()
    };
    let ClientViewOutcome::Operation { operation } = &mut reply.outcome else {
        panic!()
    };
    operation.status = ClientViewControlStatus::Rejected {
        reason: ClientViewControlReason::ModalOpen,
    };
    let failure = exchange::submission_refusal(3, Some(&reply.outcome)).unwrap();
    assert_eq!(
        (failure.kind, failure.client_refusal),
        (
            FailureKind::Rejected,
            Some(ClientViewControlReason::ModalOpen)
        )
    );
    assert!(failure.details.is_none() && failure.failure_schema.is_none());
    let denied = exchange::submission_refusal(3, Some(&ClientViewOutcome::Denied {})).unwrap();
    assert_eq!(
        (denied.kind, denied.client_refusal),
        (FailureKind::Denied, None)
    );
    assert!(exchange::submission_refusal(0, Some(&reply.outcome)).is_none());
}

#[test]
fn only_a_stale_view_refusal_before_any_action_is_submitted_again() {
    use orchbee_workbench_protocol::{ClientViewControlReason, ClientViewControlStatus};
    let answer = |status: ClientViewControlStatus, unknown: bool, wait: Option<Wait>| {
        let WorkbenchResponse::ClientView(mut reply) =
            serde_json::from_value(sample("canonical-agent-focus-applied")).unwrap()
        else {
            panic!("Client view response")
        };
        let ClientViewOutcome::Operation { operation } = &mut reply.outcome else {
            panic!("operation")
        };
        operation.status = status;
        Answer {
            status_only: false,
            operation_id: Some(operation.command.operation_id.clone()),
            session_id: Some(reply.session_id.clone()),
            reply: Some(reply),
            unknown,
            wait,
            unchanged: None,
        }
    };
    let stale = ClientViewControlReason::StaleView;
    assert!(
        answer(
            ClientViewControlStatus::Rejected { reason: stale },
            false,
            None
        )
        .stale_refusal()
    );
    for refused in [
        answer(
            ClientViewControlStatus::Rejected { reason: stale },
            true,
            None,
        ),
        answer(
            ClientViewControlStatus::Rejected { reason: stale },
            false,
            Some(Wait::ObservationFailed),
        ),
        answer(
            ClientViewControlStatus::Incomplete {
                reason: stale,
                view: None,
            },
            false,
            None,
        ),
        answer(
            ClientViewControlStatus::Rejected {
                reason: ClientViewControlReason::Busy,
            },
            false,
            None,
        ),
        answer(
            ClientViewControlStatus::Queued {},
            false,
            Some(Wait::TimedOut),
        ),
    ] {
        assert!(!refused.stale_refusal());
    }
    assert!(!answer_without_reply(None).stale_refusal());
}
