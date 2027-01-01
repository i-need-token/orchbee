//! Shared closed-shape decisions and the one-attempt Settings carrier boundary.
use orchbee_workbench_protocol::*;

#[test]
fn settings_matches_shared_corpus_and_roundtrips_the_distinct_carrier() {
    for corpus in [
        include_str!("../../../schemas/workbench/v1/workbench-settings-conformance-v1.json"),
        include_str!(
            "../../../schemas/workbench/v1/workbench-settings-worktree-repositories-conformance-v1.json"
        ),
    ] {
        matches_corpus(&serde_json::from_str(corpus).unwrap());
    }
}

fn matches_corpus(corpus: &serde_json::Value) {
    for (group, accepted) in [("valid", true), ("invalid", false)] {
        for case in corpus[group].as_array().unwrap() {
            let bytes = serde_json::to_vec(&case["document"]).unwrap();
            if case["direction"] == "request" {
                let request = parse_workbench_request(&bytes);
                assert_eq!(request.is_ok(), accepted, "{}", case["name"]);
                if let Ok(request) = request {
                    let mut frame = Vec::new();
                    write_workbench_request(&mut frame, &request).unwrap();
                    assert_eq!(u16::from_be_bytes([frame[6], frame[7]]), 59);
                    assert_eq!(
                        read_workbench_request(&mut frame.as_slice()).unwrap(),
                        request
                    );
                }
            } else {
                let response = parse_workbench_response(&bytes);
                assert_eq!(response.is_ok(), accepted, "{}", case["name"]);
                if let Ok(response) = response {
                    let mut frame = Vec::new();
                    write_workbench_response(&mut frame, &response).unwrap();
                    assert_eq!(u16::from_be_bytes([frame[6], frame[7]]), 60);
                    assert_eq!(
                        read_workbench_response(&mut frame.as_slice()).unwrap(),
                        response
                    );
                }
            }
        }
    }
}

#[test]
fn settings_requires_exact_correlation_and_matching_operation() {
    let request = SettingsRequest {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse("00000000000000000000000000000001").unwrap(),
        session_id: SessionId::parse("00000000000000000000000000000002").unwrap(),
        operation: SettingsOperation::Read {},
    };
    let result = SettingsResult {
        protocol_version: ProtocolVersion,
        request_id: request.request_id.clone(),
        session_id: request.session_id.clone(),
        outcome: SettingsOutcome::refused(SettingsRefusal::Busy),
    };
    assert!(result.answers(&request));
    let mut other = request.clone();
    other.session_id = SessionId::parse("00000000000000000000000000000003").unwrap();
    assert!(!result.answers(&other));
    other = request.clone();
    other.request_id = WorkbenchRequestId::parse("00000000000000000000000000000004").unwrap();
    assert!(!result.answers(&other));
    let Ok(WorkbenchResponse::Settings(current)) = parse_workbench_response(
        &serde_json::to_vec(
            &serde_json::from_str::<serde_json::Value>(include_str!(
                "../../../schemas/workbench/v1/workbench-settings-conformance-v1.json"
            ))
            .unwrap()["valid"][4]["document"],
        )
        .unwrap(),
    ) else {
        panic!("current snapshot case");
    };
    assert!(current.answers(&request));
    other = request;
    other.operation = SettingsOperation::Edit {
        changes: vec![SettingChange::Restore {
            key: SettingPath::parse("appearance.mode").unwrap(),
        }],
    };
    assert!(
        !current.answers(&other),
        "a read snapshot cannot answer an edit"
    );
}

#[test]
fn settings_checks_request_size_and_direction_before_body_admission() {
    let request = SettingsRequest {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse("00000000000000000000000000000001").unwrap(),
        session_id: SessionId::parse("00000000000000000000000000000002").unwrap(),
        operation: SettingsOperation::Read {},
    };
    let mut encoded =
        serialize_workbench_request(&WorkbenchRequest::Settings(request.clone())).unwrap();
    encoded.resize(MAXIMUM_SETTINGS_REQUEST_BYTES, b' ');
    assert!(parse_workbench_request(&encoded).is_ok());
    encoded.push(b' ');
    assert!(parse_workbench_request(&encoded).is_err());
    let mut frame = Vec::new();
    write_workbench_request(&mut frame, &WorkbenchRequest::Settings(request)).unwrap();
    frame[8..12].copy_from_slice(&((MAXIMUM_SETTINGS_REQUEST_BYTES + 1) as u32).to_be_bytes());
    assert!(matches!(
        read_workbench_request(&mut &frame[..12]),
        Err(WorkbenchWireError::Contract(ContractError::EncodedValueTooLarge { actual, maximum }))
            if actual == MAXIMUM_SETTINGS_REQUEST_BYTES + 1 && maximum == MAXIMUM_SETTINGS_REQUEST_BYTES
    ));
    frame[6..8].copy_from_slice(&60u16.to_be_bytes());
    assert!(matches!(
        read_workbench_request(&mut frame.as_slice()),
        Err(WorkbenchWireError::InvalidHeader)
    ));
}
