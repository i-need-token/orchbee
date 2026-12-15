use super::*;
use crate::cli_text::CliText;

#[test]
fn current_stream_envelopes_validate_without_reopening_historical_event_names() {
    let schema: serde_json::Value =
        serde_json::from_str(include_str!("../schemas/orchbee.events.stream.json")).unwrap();
    let validator = jsonschema::validator_for(&schema).unwrap();
    let corpus: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/workbench-events-conformance-v1.json"
    ))
    .unwrap();
    let source = json!({"kind":"server","sessionId":"1".repeat(32),"revision":"1"});
    let mut kinds = std::collections::BTreeSet::new();
    for case in corpus["valid"].as_array().unwrap() {
        let mut value = case["document"].clone();
        value.as_object_mut().unwrap().remove("kind");
        let Ok(reply) = serde_json::from_value::<SemanticEventsResult>(value) else {
            continue;
        };
        let kind = match reply.outcome {
            Outcome::Opened { .. } => "opened",
            Outcome::Matched { .. } => "event",
            Outcome::Gap { .. } => "gap",
            _ => continue,
        };
        kinds.insert(kind);
        let document = json!({"schema":"orchbee.events.stream","version":1,
            "kind":kind,"source":source,"result":public_reply(&reply).unwrap()});
        validator
            .validate(&crate::cli::output::public(&document))
            .unwrap();
    }
    let closed = json!({"schema":"orchbee.events.stream","version":1,"kind":"closed",
        "source":source,"result":{"reason":"completed","cleanup":"closed"}});
    validator.validate(&closed).unwrap();
    assert_eq!(
        kinds,
        std::collections::BTreeSet::from(["opened", "event", "gap"])
    );
}

#[test]
fn organization_events_have_one_nullable_project_location_in_both_machine_envelopes() {
    let corpus: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/workbench-events-conformance-v1.json"
    ))
    .unwrap();
    for name in ["ungrouped-workspace-event", "grouped-workspace-event"] {
        let mut reply = corpus["valid"]
            .as_array()
            .unwrap()
            .iter()
            .find(|case| case["name"] == name)
            .unwrap()["document"]
            .clone();
        reply.as_object_mut().unwrap().remove("kind");
        let reply: SemanticEventsResult = serde_json::from_value(reply).unwrap();
        for (schema_id, document_schema) in [
            (
                "orchbee.events.stream",
                include_str!("../schemas/orchbee.events.stream.json"),
            ),
            (
                "orchbee.events.wait",
                include_str!("../schemas/orchbee.events.wait.json"),
            ),
        ] {
            let schema: serde_json::Value = serde_json::from_str(document_schema).unwrap();
            let validator = jsonschema::validator_for(&schema).unwrap();
            let mut document = json!({"schema":schema_id,"version":1,
                "source":{"kind":"server","sessionId":reply.session_id,"revision":"1"},"result":reply});
            if schema_id == "orchbee.events.stream" {
                document["kind"] = json!("event");
            } else {
                document["result"]["cleanup"] = json!("closed");
            }
            validator.validate(&document).unwrap();
            let mut wrong = document.clone();
            wrong["result"]["outcome"]["events"][0]["data"]["projectId"] = json!(null);
            assert!(!validator.is_valid(&wrong));
            wrong = document.clone();
            wrong["result"]["outcome"]["events"][0]["data"]["workspace"]
                .as_object_mut()
                .unwrap()
                .remove("projectId");
            assert!(!validator.is_valid(&wrong));
        }
    }
}

/// The replies a Server sends a `workbench-areas` reader for each Workspace and Tab root that
/// `document`, a snapshot or delta of the Areas corpus, holds, each in `carrier`'s one event.
fn areas_replies(
    carrier: &serde_json::Value,
    document: &serde_json::Value,
) -> Vec<serde_json::Value> {
    let list = |value: &serde_json::Value| value.as_array().cloned().unwrap_or_default();
    let mut workspaces = list(&document["navigation"]["workspaces"]);
    let mut contexts = list(&document["terminalContexts"]);
    for change in list(&document["changes"]) {
        workspaces.extend(list(&change["navigation"]["workspaces"]));
        if !change["terminalContext"].is_null() {
            contexts.push(change["terminalContext"].clone());
        }
    }
    let mut events = Vec::new();
    for workspace in &workspaces {
        events.push((
            workspace["workspaceId"].clone(),
            "workspace.updated",
            json!({"kind":"workspace","workspace":workspace}),
        ));
    }
    for context in &contexts {
        let id = context["terminalContextId"].as_str().unwrap();
        // The Workspace that names the context, as its own or in its layout.
        let holder = workspaces
            .iter()
            .find(|workspace| workspace.to_string().contains(id))
            .map_or(serde_json::Value::Null, |workspace| {
                workspace["workspaceId"].clone()
            });
        for tab in list(&context["tabs"]) {
            events.push((
                holder.clone(),
                "layout.updated",
                json!({"kind":"layout","terminalContextId":id,"tabId":tab["tabId"],"root":tab["root"]}),
            ));
        }
    }
    events
        .into_iter()
        .map(|(workspace_id, name, data)| {
            let mut reply = carrier.clone();
            let event = &mut reply["outcome"]["events"][0];
            event["workspaceId"] = workspace_id;
            event["event"] = json!(name);
            event["data"] = data;
            reply
        })
        .collect()
}

/// The machine envelopes keep the shared Workspace and Panel shapes, which no sealed events case
/// carries: every Workspace and Tab root of the Areas corpus, carried in a `workspace` or `layout`
/// event, validates in both, and each document the corpus refuses at the schema yields an event
/// both refuse.
#[test]
fn areas_workspace_and_layout_events_keep_the_shared_shapes_in_both_machine_envelopes() {
    let events: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/workbench-events-conformance-v1.json"
    ))
    .unwrap();
    let areas: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/workbench-areas-conformance-v1.json"
    ))
    .unwrap();
    let mut carrier = events["valid"]
        .as_array()
        .unwrap()
        .iter()
        .find(|case| case["name"] == "grouped-workspace-event")
        .unwrap()["document"]
        .clone();
    carrier.as_object_mut().unwrap().remove("kind");
    let validators = [
        (
            "orchbee.events.stream",
            include_str!("../schemas/orchbee.events.stream.json"),
        ),
        (
            "orchbee.events.wait",
            include_str!("../schemas/orchbee.events.wait.json"),
        ),
    ]
    .map(|(id, schema)| {
        let schema: serde_json::Value = serde_json::from_str(schema).unwrap();
        (id, jsonschema::validator_for(&schema).unwrap())
    });
    let document = |schema_id: &str, result: serde_json::Value| {
        let mut document = json!({"schema":schema_id,"version":1,
            "source":{"kind":"server","sessionId":result["sessionId"],"revision":"1"},"result":result});
        if schema_id == "orchbee.events.stream" {
            document["kind"] = json!("event");
        } else {
            document["result"]["cleanup"] = json!("closed");
        }
        document
    };
    let mut carried = 0;
    for name in areas["validDocuments"].as_array().unwrap() {
        let name = name.as_str().unwrap();
        for reply in areas_replies(&carrier, &areas["documents"][name]) {
            let reply: SemanticEventsResult = serde_json::from_value(reply).unwrap();
            let result = public_reply(&reply).unwrap();
            for (id, validator) in &validators {
                let document = document(id, result.clone());
                if let Err(error) = validator.validate(&crate::cli::output::public(&document)) {
                    panic!("{name} in {id}: {error}");
                }
            }
            carried += 1;
        }
    }
    assert!(carried > 0);
    for case in areas["invalidDocuments"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|case| case["boundary"] == "schema")
    {
        let replies = areas_replies(&carrier, &case["value"]);
        for (id, validator) in &validators {
            assert!(
                replies
                    .iter()
                    .any(|reply| !validator.is_valid(&document(id, reply.clone()))),
                "{} in {id}",
                case["name"]
            );
        }
    }
}

#[test]
fn semantic_events_parser_owns_repeatable_filters_zero_deadline_and_rejects_scope_leakage() {
    use crate::invocation::{Request, parse_request};
    let parse = |args: &[&str]| parse_request(args.iter().map(std::ffi::OsString::from));
    let Request::Events { command, .. } = parse(&[
        "events",
        "subscribe",
        "--event=tab.renamed",
        "--event",
        "panel.exited",
        "--timeout",
        "0",
    ])
    .unwrap() else {
        panic!()
    };
    assert_eq!(command.events, [Kind::TabRenamed, Kind::PaneExited]);
    assert_eq!(command.timeout_ms, Some(0));
    assert!(parse(&["events", "wait"]).is_err());
    assert!(
        parse(&[
            "events",
            "wait",
            "--event",
            "tab.renamed",
            "--event",
            "panel.exited"
        ])
        .is_err()
    );
    assert!(parse(&["command", "list", "--filter", "{}"]).is_err());
    assert!(parse(&["events","wait","--filter",r#"{"kind":"event","event":"tab.renamed","scope":{"kind":"all"},"condition":{"kind":"any"},"program":"untrusted"}"#]).is_err());
    assert!(
        parse(&[
            "events",
            "wait",
            "--event",
            "panel.output_matched",
            "--panel",
            &"5".repeat(32),
            "--match",
            "ready",
            "--source",
            "visible"
        ])
        .is_err()
    );
}
#[test]
fn semantic_events_retained_tracker_rejects_duplicate_probe_or_history_after_scan_advance() {
    let corpus: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/workbench-events-conformance-v1.json"
    ))
    .unwrap();
    let mut reply: SemanticEventsResult = serde_json::from_value({
        let mut value = corpus["valid"]
            .as_array()
            .unwrap()
            .iter()
            .find(|case| case["name"] == "real terminal settlement")
            .unwrap()["document"]
            .clone();
        value.as_object_mut().unwrap().remove("kind");
        value
    })
    .unwrap();
    let Outcome::Matched { cursor, .. } = &reply.outcome else {
        panic!()
    };
    let mut tracker = Tracker {
        cursor: SemanticEventCursor {
            epoch: cursor.epoch.clone(),
            sequence: WorkbenchRevision::new(0),
        },
        probe_sequence: WorkbenchRevision::new(0),
    };
    tracker.observe(&reply).unwrap();
    assert!(tracker.observe(&reply).is_err());
    let Outcome::Matched { event, .. } = &mut reply.outcome else {
        panic!()
    };
    event.position = SemanticEventPosition::Probe {
        subscription_id: orchbee_workbench_protocol::WorkbenchRequestId::parse(&format!(
            "{:032x}",
            3
        ))
        .unwrap(),
        sequence: WorkbenchRevision::new(u64::MAX),
    };
    tracker.observe(&reply).unwrap();
    assert!(tracker.observe(&reply).is_err());
}

/// Every event shape in the conformance corpus renders as one text line led
/// by the receipt time and the event name; the help names the closed set.
#[test]
fn subscribe_text_renders_each_event_as_one_line_and_help_lists_every_name() {
    let corpus: serde_json::Value = serde_json::from_str(include_str!(
        "../../../../../schemas/workbench/v1/workbench-events-conformance-v1.json"
    ))
    .unwrap();
    let mut rendered = Vec::new();
    for case in corpus["valid"].as_array().unwrap() {
        let mut value = case["document"].clone();
        value.as_object_mut().unwrap().remove("kind");
        let Ok(reply) = serde_json::from_value::<SemanticEventsResult>(value) else {
            continue;
        };
        if let Outcome::Matched { event, .. } = &reply.outcome {
            for locale in [Locale::EnUs, Locale::ZhCn] {
                let line = text::record("event", &reply.outcome, "23:14:02Z", locale);
                assert!(
                    line.starts_with(&format!("23:14:02Z  {}  ", event.event.as_str())),
                    "{line}"
                );
                assert_eq!(line.lines().count(), 1, "{line}");
            }
            rendered.push(text::record(
                "event",
                &reply.outcome,
                "23:14:02Z",
                Locale::EnUs,
            ));
        }
    }
    assert!(
        rendered
            .iter()
            .any(|line| line.contains("panel.agent_status_changed")),
        "{rendered:?}"
    );
    assert_eq!(
        text::clock(std::time::UNIX_EPOCH + Duration::from_secs(86_400 + 3_661)),
        "01:01:01Z"
    );
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let help = CliText::new(locale)
            .events_help(crate::invocation::CommandPath::EventsSubscribe)
            .notes;
        for kind in Kind::ALL {
            assert!(help.contains(kind.as_str()), "{}", kind.as_str());
        }
        assert_ne!(
            CliText::new(locale).events_subscribe_status(7),
            CliText::new(locale).events_status(7)
        );
    }
}
