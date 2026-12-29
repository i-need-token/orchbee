use orchbee_workbench_protocol::*;

#[test]
fn pages_shared_corpus_and_carrier_kinds() {
    check(include_str!(
        "../../../schemas/workbench/v1/workbench-pages-conformance-v1.json"
    ));
}

#[test]
fn page_leave_shared_corpus_and_carrier_kinds() {
    check(include_str!(
        "../../../schemas/workbench/v1/workbench-page-leave-conformance-v1.json"
    ));
}

#[test]
fn local_page_operations_shared_corpus_and_carrier_kinds() {
    check(include_str!(
        "../../../schemas/workbench/v1/workbench-local-page-operations-conformance-v1.json"
    ));
}

/// Every valid case decodes, keeps its bytes' meaning through a round trip and travels in its own
/// frame kind; every invalid case is refused.
fn check(corpus: &str) {
    let corpus: serde_json::Value = serde_json::from_str(corpus).unwrap();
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
    for case in corpus["valid"].as_array().unwrap() {
        let bytes = serde_json::to_vec(&case["document"]).unwrap();
        let kind = case["document"]["kind"].as_str().unwrap();
        let mut frame = Vec::new();
        let encoded = if case["direction"] == "request" {
            let request = parse_workbench_request(&bytes).unwrap();
            write_workbench_request(&mut frame, &request).unwrap();
            assert_eq!(
                read_workbench_request(&mut frame.as_slice()).unwrap(),
                request
            );
            serialize_workbench_request(&request).unwrap()
        } else {
            let response = parse_workbench_response(&bytes).unwrap();
            write_workbench_response(&mut frame, &response).unwrap();
            assert_eq!(
                read_workbench_response(&mut frame.as_slice()).unwrap(),
                response
            );
            serialize_workbench_response(&response).unwrap()
        };
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&encoded).unwrap(),
            case["document"],
            "{}",
            case["name"]
        );
        let expected: u16 = match kind {
            "workbench.worktree.operation" => 19,
            "workbench.worktree.operation.result" => 20,
            "workbench.workspace-group-close" => 23,
            "workbench.workspace-group-close.result" => 24,
            "workbench.tab-set-close" => 67,
            "workbench.tab-set-close.result" => 68,
            "workbench.pages" => 87,
            "workbench.pages.result" => 88,
            "workbench.page-operation" => 89,
            "workbench.page-operation.result" => 90,
            "workbench.page-host" => 91,
            "workbench.page-host.result" => 92,
            _ => panic!("{kind}"),
        };
        assert_eq!(&frame[6..8], &expected.to_be_bytes(), "{}", case["name"]);
    }
}
