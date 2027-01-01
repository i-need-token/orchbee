use super::*;

mod bounds;
mod launch_profile;
use serde::Deserialize;
use serde_json::Value;
use std::io::Cursor;

#[derive(Deserialize)]
struct Case {
    name: String,
    direction: Direction,
    document: Value,
}
#[derive(Deserialize)]
struct RawCase {
    name: String,
    direction: Direction,
    json: String,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CanonicalRawCase {
    name: String,
    direction: Direction,
    json: String,
    canonical_json: String,
    canonical: Value,
}
#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Direction {
    Request,
    Response,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Corpus {
    valid: Vec<Case>,
    invalid: Vec<Case>,
    valid_json: Vec<CanonicalRawCase>,
    invalid_json: Vec<RawCase>,
}

#[test]
fn command_contract_matches_the_shared_corpus() {
    // A capability's cases live in a corpus of their own, so the sealed one keeps its bytes.
    for corpus in [
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-terminal-limit-reached-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-project-identity-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-child-terminal-actions-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-child-terminal-label-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-machine-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-machine-disconnected-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-areas-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-file-split-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-web-pages-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-local-pages-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-processes-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-usage-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-agent-start-conformance-v1.json"
        )),
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-command-agent-draft-conformance-v1.json"
        )),
    ] {
        command_corpus_holds(serde_json::from_str(corpus).unwrap());
    }
}

fn command_corpus_holds(corpus: Corpus) {
    for case in corpus.valid {
        let encoded = serde_json::to_vec(&case.document).unwrap();
        let roundtrip = match case.direction {
            Direction::Request => {
                serialize_workbench_request(&parse_workbench_request(&encoded).unwrap()).unwrap()
            }
            Direction::Response => {
                serialize_workbench_response(&parse_workbench_response(&encoded).unwrap()).unwrap()
            }
        };
        assert_eq!(
            serde_json::from_slice::<Value>(&roundtrip).unwrap(),
            case.document,
            "{}",
            case.name
        );
    }
    for case in corpus.valid_json {
        let encoded = match case.direction {
            Direction::Request => {
                let parsed = parse_workbench_request(case.json.as_bytes())
                    .unwrap_or_else(|error| panic!("{}: {error}", case.name));
                let encoded = serialize_workbench_request(&parsed).unwrap();
                assert_eq!(parse_workbench_request(&encoded).unwrap(), parsed);
                encoded
            }
            Direction::Response => {
                let parsed = parse_workbench_response(case.json.as_bytes())
                    .unwrap_or_else(|error| panic!("{}: {error}", case.name));
                let encoded = serialize_workbench_response(&parsed).unwrap();
                assert_eq!(parse_workbench_response(&encoded).unwrap(), parsed);
                encoded
            }
        };
        assert_eq!(encoded, case.canonical_json.as_bytes(), "{}", case.name);
        assert_eq!(
            serde_json::from_slice::<Value>(&encoded).unwrap(),
            case.canonical,
            "{}",
            case.name
        );
    }
    for case in corpus.invalid {
        let encoded = serde_json::to_vec(&case.document).unwrap();
        let rejected = match case.direction {
            Direction::Request => parse_workbench_request(&encoded).is_err(),
            Direction::Response => parse_workbench_response(&encoded).is_err(),
        };
        assert!(rejected, "{}", case.name);
    }
    for case in corpus.invalid_json {
        let rejected = match case.direction {
            Direction::Request => parse_workbench_request(case.json.as_bytes()).is_err(),
            Direction::Response => parse_workbench_response(case.json.as_bytes()).is_err(),
        };
        assert!(rejected, "{}", case.name);
    }
}

#[test]
fn terminal_geometry_matches_the_obcs_numeric_boundaries_without_a_protocol_dependency() {
    for (columns, rows, cell_pixel_width, cell_pixel_height) in [
        (1, 1, 1, 1),
        (1, 1, 4096, 4096),
        (4096, 64, 15, 1023),
        (255, 255, 257, 257),
        (80, 24, 0, 0),
        (4096, 64, 0, 0),
    ] {
        let geometry =
            WorkbenchTerminalGeometry::new(columns, rows, cell_pixel_width, cell_pixel_height)
                .unwrap();
        assert_eq!(geometry.columns(), columns);
        assert_eq!(geometry.rows(), rows);
        assert_eq!(geometry.cell_pixel_width(), cell_pixel_width);
        assert_eq!(geometry.cell_pixel_height(), cell_pixel_height);
    }

    for dimensions in [
        (0, 1, 1, 1),
        (1, 0, 1, 1),
        (1, 1, 0, 1),
        (1, 1, 1, 0),
        (80, 24, 0, 18),
        (80, 24, 9, 0),
        (4097, 1, 1, 1),
        (1, 4097, 1, 1),
        (1, 1, 4097, 1),
        (1, 1, 1, 4097),
        (4096, 65, 1, 1),
        (4096, 1, 16, 1),
        (1, 4096, 1, 16),
    ] {
        assert!(
            WorkbenchTerminalGeometry::new(dimensions.0, dimensions.1, dimensions.2, dimensions.3)
                .is_err()
        );
    }
}

#[test]
fn request_bound_is_checked_before_parsing_and_semantic_equality_ignores_encoding() {
    let first = br#"{"kind":"workbench.command","protocolVersion":1,"requestId":"11111111111111111111111111111111","sessionId":"22222222222222222222222222222222","expectedRevision":"0","action":{"kind":"project.create","label":"A"}}"#;
    let second = br#"{ "action":{"label":"\u0041","kind":"project.create"},"expectedRevision":"0","sessionId":"22222222222222222222222222222222","requestId":"11111111111111111111111111111111","protocolVersion":1,"kind":"workbench.command" }"#;
    assert_eq!(
        parse_workbench_request(first).unwrap(),
        parse_workbench_request(second).unwrap()
    );
    let mut padded = first.to_vec();
    padded.resize(MAXIMUM_ENCODED_INTENT_BYTES, b' ');
    assert!(parse_workbench_request(&padded).is_ok());
    padded.push(b' ');
    assert!(matches!(
        parse_workbench_request(&padded),
        Err(ContractError::EncodedValueTooLarge { .. })
    ));
}

#[test]
fn typed_tab_moves_preserve_exact_fields_through_json_and_obwp() {
    for (direction, wire_direction) in [
        (WorkbenchTabMoveDirection::Previous, "previous"),
        (WorkbenchTabMoveDirection::Next, "next"),
        (WorkbenchTabMoveDirection::First, "first"),
        (WorkbenchTabMoveDirection::Last, "last"),
    ] {
        let request_id = WorkbenchRequestId::parse("11111111111111111111111111111111").unwrap();
        let context =
            WorkbenchTerminalContextId::parse("33333333333333333333333333333333").unwrap();
        let tab = WorkbenchTabId::parse("44444444444444444444444444444444").unwrap();
        let request = WorkbenchRequest::Command(WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id: request_id.clone(),
            session_id: SessionId::parse("22222222222222222222222222222222").unwrap(),
            expected_revision: WorkbenchRevision::new(7),
            action: WorkbenchAction::TabMove {
                terminal_context_id: context.clone(),
                tab_id: tab.clone(),
                direction,
            },
        });
        let encoded = serialize_workbench_request(&request).unwrap();
        assert_eq!(
            serde_json::from_slice::<Value>(&encoded).unwrap(),
            serde_json::json!({
                "kind": "workbench.command", "protocolVersion": 1,
                "requestId": request_id, "sessionId": "22222222222222222222222222222222",
                "expectedRevision": "7",
                "action": { "kind": "tab.move", "terminalContextId": context,
                    "tabId": tab, "direction": wire_direction }
            })
        );
        assert_eq!(parse_workbench_request(&encoded).unwrap(), request);
        let mut frame = Vec::new();
        crate::write_workbench_request(&mut frame, &request).unwrap();
        assert_eq!(&frame[6..8], &2_u16.to_be_bytes());
        assert_eq!(
            crate::read_workbench_request(&mut Cursor::new(frame)).unwrap(),
            request
        );

        let response = WorkbenchResponse::Command(WorkbenchCommandResult {
            protocol_version: ProtocolVersion,
            request_id: request_id.clone(),
            outcome: WorkbenchCommandOutcome::TabMoved {
                revision: WorkbenchRevision::new(8),
                terminal_context_id: context.clone(),
                tab_id: tab.clone(),
            },
        });
        let encoded = serialize_workbench_response(&response).unwrap();
        assert_eq!(
            serde_json::from_slice::<Value>(&encoded).unwrap(),
            serde_json::json!({
                "kind": "workbench.command.result", "protocolVersion": 1,
                "requestId": request_id,
                "outcome": { "kind": "tab-moved", "revision": "8",
                    "terminalContextId": context, "tabId": tab }
            })
        );
        assert_eq!(parse_workbench_response(&encoded).unwrap(), response);
        let mut frame = Vec::new();
        crate::write_workbench_response(&mut frame, &response).unwrap();
        assert_eq!(&frame[6..8], &4_u16.to_be_bytes());
        assert_eq!(
            crate::read_workbench_response(&mut Cursor::new(frame)).unwrap(),
            response
        );
    }
}

#[test]
fn typed_workspace_primary_directory_acceptance_preserves_exact_fields() {
    let request_id = WorkbenchRequestId::parse("11111111111111111111111111111111").unwrap();
    let request = WorkbenchRequest::Command(WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: request_id.clone(),
        session_id: SessionId::parse("22222222222222222222222222222222").unwrap(),
        expected_revision: WorkbenchRevision::new(7),
        action: WorkbenchAction::WorkspacePrimaryDirectoryAccept {
            workspace_id: WorkbenchWorkspaceId::parse("44444444444444444444444444444444").unwrap(),
            path: WorkbenchDirectoryPath::parse("/work/../work/orchbee").unwrap(),
        },
    });
    let encoded = serialize_workbench_request(&request).unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&encoded).unwrap(),
        serde_json::json!({
            "kind": "workbench.command",
            "protocolVersion": 1,
            "requestId": request_id,
            "sessionId": "22222222222222222222222222222222",
            "expectedRevision": "7",
            "action": {
                "kind": "workspace.primary-directory.accept",
                "workspaceId": "44444444444444444444444444444444",
                "path": "/work/../work/orchbee"
            }
        })
    );
    assert_eq!(parse_workbench_request(&encoded).unwrap(), request);

    let response = WorkbenchResponse::Command(WorkbenchCommandResult {
        protocol_version: ProtocolVersion,
        request_id: request_id.clone(),
        outcome: WorkbenchCommandOutcome::WorkspacePrimaryDirectoryAccepted {
            revision: WorkbenchRevision::new(8),
            directory_id: WorkbenchDirectoryId::parse("55555555555555555555555555555555").unwrap(),
            worker_id: WorkerId::parse("66666666666666666666666666666666").unwrap(),
        },
    });
    let encoded = serialize_workbench_response(&response).unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&encoded).unwrap(),
        serde_json::json!({
            "kind": "workbench.command.result",
            "protocolVersion": 1,
            "requestId": request_id,
            "outcome": {
                "kind": "workspace-primary-directory-accepted",
                "revision": "8",
                "directoryId": "55555555555555555555555555555555",
                "workerId": "66666666666666666666666666666666"
            }
        })
    );
    assert_eq!(parse_workbench_response(&encoded).unwrap(), response);
}

mod tab_close;
mod workspace_close;
mod worktree_list;

#[test]
fn workspace_launch_wire_requires_cwd_and_preserves_windows_environment() {
    let mut value = serde_json::json!({
        "kind": "workbench.command", "protocolVersion": 1,
        "requestId": "00000000000000000000000000000011", "sessionId": "00000000000000000000000000000012", "expectedRevision": "1",
        "action": {"kind": "workspace.launch", "placement": {"kind": "project", "projectId": "00000000000000000000000000000013"}, "label": "开发",
            "geometry": {"columns": 80, "rows": 24, "cellPixelWidth": 0, "cellPixelHeight": 0},
            "options": {"cwd": "C:\\project space", "environment": [["DEMO", "a=b $literal"]]}}
    });
    let encoded = serde_json::to_vec(&value).unwrap();
    let parsed = parse_workbench_request(&encoded).unwrap();
    assert_eq!(
        parse_workbench_request(&serialize_workbench_request(&parsed).unwrap()).unwrap(),
        parsed
    );
    value["action"]["options"]
        .as_object_mut()
        .unwrap()
        .remove("cwd");
    assert!(parse_workbench_request(&serde_json::to_vec(&value).unwrap()).is_err());
    value["action"]["options"]["cwd"] = serde_json::json!("relative");
    assert!(parse_workbench_request(&serde_json::to_vec(&value).unwrap()).is_err());
}

#[test]
fn a_child_label_is_the_lowest_number_no_terminal_of_the_panel_carries() {
    let next = |taken: &[&str]| WorkbenchLabel::next_child(taken.iter().copied());
    assert_eq!(next(&["1"]).as_str(), "2");
    assert_eq!(next(&["1", "2", "3"]).as_str(), "4");
    // Terminal 2 closed: its number is free again, and Terminal 3 keeps its own.
    assert_eq!(next(&["1", "3"]).as_str(), "2");
    assert_eq!(next(&["1", "2", "4"]).as_str(), "3");
    // A label that is not a number takes no number.
    assert_eq!(next(&["1", "build"]).as_str(), "2");
}
