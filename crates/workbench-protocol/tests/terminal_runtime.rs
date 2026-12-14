use orchbee_workbench_protocol::*;
#[test]
fn terminal_runtime_shared_corpus_and_carrier_kinds() {
    let corpus: serde_json::Value = serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/workbench-terminal-runtime-conformance-v1.json"
    ))
    .unwrap();
    let updates: serde_json::Value = serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/workbench-terminal-runtime-machine-updates-conformance-v1.json"
    ))
    .unwrap();
    let elevated: serde_json::Value = serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/workbench-terminal-runtime-hub-elevated-conformance-v1.json"
    ))
    .unwrap();
    for corpus in [&corpus, &updates, &elevated] {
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
    let document = |name: &str| {
        let case = corpus["valid"]
            .as_array()
            .unwrap()
            .iter()
            .find(|case| case["name"] == name)
            .unwrap();
        serde_json::to_vec(&case["document"]).unwrap()
    };
    let request = parse_workbench_request(&document("current-read")).unwrap();
    let response = parse_workbench_response(&document("reconnecting")).unwrap();
    let mut bytes = Vec::new();
    write_workbench_request(&mut bytes, &request).unwrap();
    assert_eq!(&bytes[6..8], &77_u16.to_be_bytes());
    assert_eq!(
        read_workbench_request(&mut bytes.as_slice()).unwrap(),
        request
    );
    bytes.clear();
    write_workbench_response(&mut bytes, &response).unwrap();
    assert_eq!(&bytes[6..8], &78_u16.to_be_bytes());
    assert_eq!(
        read_workbench_response(&mut bytes.as_slice()).unwrap(),
        response
    );
}

/// The longest result the protocol admits, with every machine and stop it may name, is exactly the
/// declared bound, and it travels.
#[test]
fn terminal_runtime_longest_result_is_the_bound() {
    let id = |kind: u128, index: usize| format!("{:032x}", (kind << 64) | (index as u128 + 1));
    let longest = serde_json::json!({
        "kind": "workbench.terminal-runtime.result",
        "protocolVersion": 1,
        "requestId": id(1, 0),
        "sessionId": id(2, 0),
        "outcome": {
            "kind": "current",
            "runtime": {
                "revision": u64::MAX.to_string(),
                "state": "reconnecting",
                // A quote takes two bytes in JSON, the longest a printable character takes.
                "machines": (0..TERMINAL_RUNTIME_MACHINES_MAX)
                    .map(|index| serde_json::json!({
                        "machine": id(3, index),
                        "state": "held-by-session",
                        "holder": {
                            "version": "\"".repeat(64),
                            "session": "s".repeat(64),
                        },
                    }))
                    .collect::<Vec<_>>(),
                "stops": (0..TERMINAL_RUNTIME_STOPS_MAX)
                    .map(|index| serde_json::json!({
                        "presentationId": id(4, index),
                        "machine": id(3, index % TERMINAL_RUNTIME_MACHINES_MAX),
                        "reason": "reclaimed",
                    }))
                    .collect::<Vec<_>>(),
            },
        },
    });
    let longest = parse_workbench_response(&serde_json::to_vec(&longest).unwrap()).unwrap();
    let encoded = serialize_workbench_response(&longest).unwrap();
    assert_eq!(encoded.len(), MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES);
    let mut bytes = Vec::new();
    write_workbench_response(&mut bytes, &longest).unwrap();
    assert_eq!(
        read_workbench_response(&mut bytes.as_slice()).unwrap(),
        longest
    );
}
