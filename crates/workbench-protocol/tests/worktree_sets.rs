//! What only a peer that lists `worktree-sets` sends or reads.
use orchbee_workbench_protocol::*;

#[test]
fn several_repositories_shared_corpus() {
    let corpus: serde_json::Value = serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/workbench-worktree-sets-conformance-v1.json"
    ))
    .unwrap();
    for (group, expected) in [("valid", true), ("invalid", false)] {
        for case in corpus[group].as_array().unwrap() {
            let bytes = serde_json::to_vec(&case["document"]).unwrap();
            let written_again = if case["direction"] == "request" {
                parse_workbench_request(&bytes)
                    .ok()
                    .map(|request| serde_json::to_value(request).unwrap())
            } else {
                parse_workbench_response(&bytes)
                    .ok()
                    .map(|response| serde_json::to_value(response).unwrap())
            };
            assert_eq!(
                written_again.as_ref(),
                expected.then_some(&case["document"]),
                "{}",
                case["name"]
            );
        }
    }
}

#[test]
fn repositories_have_their_own_carriers_and_exact_correlation() {
    let request = RepositoriesRequest {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&format!("{:032x}", 1)).unwrap(),
        session_id: SessionId::parse(&format!("{:032x}", 2)).unwrap(),
        scope: RepositoriesScope::Workspace {
            workspace_id: WorkbenchWorkspaceId::parse(&format!("{:032x}", 3)).unwrap(),
        },
        branches_like: None,
        trust_repository: false,
    };
    let mut bytes = Vec::new();
    let message = WorkbenchRequest::Repositories(request.clone());
    write_workbench_request(&mut bytes, &message).unwrap();
    assert_eq!(&bytes[6..8], &101_u16.to_be_bytes());
    assert_eq!(
        read_workbench_request(&mut bytes.as_slice()).unwrap(),
        message
    );
    let mut result = RepositoriesResult {
        protocol_version: ProtocolVersion,
        request_id: request.request_id.clone(),
        session_id: request.session_id.clone(),
        outcome: RepositoriesOutcome::Failed {
            reason: RepositoriesFailure::Timeout,
        },
    };
    assert!(result.answers(&request));
    bytes.clear();
    let response = WorkbenchResponse::Repositories(result.clone());
    write_workbench_response(&mut bytes, &response).unwrap();
    assert_eq!(&bytes[6..8], &102_u16.to_be_bytes());
    assert_eq!(
        read_workbench_response(&mut bytes.as_slice()).unwrap(),
        response
    );
    result.request_id = WorkbenchRequestId::parse(&format!("{:032x}", 4)).unwrap();
    assert!(!result.answers(&request));
}
