use orchbee_workbench_protocol::*;

#[test]
fn worktree_removal_facts_shared_corpus() {
    let corpus: serde_json::Value = serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/workbench-worktree-removal-facts-conformance-v1.json"
    ))
    .unwrap();
    for (key, expected) in [("valid", true), ("invalid", false)] {
        for case in corpus[key].as_array().unwrap() {
            let bytes = serde_json::to_vec(&case["document"]).unwrap();
            let actual = if case["direction"] == "request" {
                parse_workbench_request(&bytes).is_ok()
            } else {
                parse_workbench_response(&bytes).is_ok()
            };
            assert_eq!(actual, expected, "{}", case["name"]);
        }
    }
}

#[test]
fn worktree_removal_facts_have_their_own_carriers_and_exact_correlation() {
    let request = WorktreeRemovalFactsRequest {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse(&format!("{:032x}", 1)).unwrap(),
        session_id: SessionId::parse(&format!("{:032x}", 2)).unwrap(),
        workspace_id: Some(WorkbenchWorkspaceId::parse(&format!("{:032x}", 3)).unwrap()),
        checkout: None,
    };
    let mut bytes = Vec::new();
    let message = WorkbenchRequest::WorktreeRemovalFacts(request.clone());
    write_workbench_request(&mut bytes, &message).unwrap();
    assert_eq!(&bytes[6..8], &85_u16.to_be_bytes());
    assert_eq!(
        read_workbench_request(&mut bytes.as_slice()).unwrap(),
        message
    );
    let mut result = WorktreeRemovalFactsResult {
        protocol_version: ProtocolVersion,
        request_id: request.request_id.clone(),
        session_id: request.session_id.clone(),
        workspace_id: request.workspace_id.clone(),
        outcome: WorktreeRemovalFactsOutcome::Observed {
            workbench_revision: WorkbenchRevision::new(1),
            uncommitted: WorktreeUncommittedFiles::Counted {
                changed: 1,
                untracked: 0,
            },
            branch: Some(WorktreeRemovalBranch {
                name: WorktreeReference::parse("topic").unwrap(),
                tip: WorktreeCommit::parse(&"a".repeat(40)).unwrap(),
                target: Some(WorktreeReference::parse("main").unwrap()),
                merged: false,
                unique_commits: Some(2),
                deletable: true,
            }),
        },
    };
    assert!(result.answers(&request));
    bytes.clear();
    let response = WorkbenchResponse::WorktreeRemovalFacts(result.clone());
    write_workbench_response(&mut bytes, &response).unwrap();
    assert_eq!(&bytes[6..8], &86_u16.to_be_bytes());
    assert_eq!(
        read_workbench_response(&mut bytes.as_slice()).unwrap(),
        response
    );
    result.workspace_id = Some(WorkbenchWorkspaceId::parse(&format!("{:032x}", 4)).unwrap());
    assert!(!result.answers(&request));
}
