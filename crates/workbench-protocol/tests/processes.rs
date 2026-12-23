use orchbee_workbench_protocol::{
    parse_workbench_request, parse_workbench_response, read_workbench_request,
    read_workbench_response, write_workbench_request, write_workbench_response,
};

#[test]
fn processes_shared_corpus_and_carriers() {
    let corpus: serde_json::Value = serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/workbench-processes-conformance-v1.json"
    ))
    .unwrap();
    for (group, expected) in [("valid", true), ("invalid", false)] {
        for case in corpus[group].as_array().unwrap() {
            let bytes = serde_json::to_vec(&case["document"]).unwrap();
            let mut frame = Vec::new();
            if case["direction"] == "request" {
                let parsed = parse_workbench_request(&bytes);
                assert_eq!(parsed.is_ok(), expected, "{}", case["name"]);
                if let Ok(request) = parsed {
                    write_workbench_request(&mut frame, &request).unwrap();
                    assert_eq!(&frame[6..8], &95_u16.to_be_bytes());
                    assert_eq!(
                        read_workbench_request(&mut frame.as_slice()).unwrap(),
                        request
                    );
                    let written: serde_json::Value = serde_json::from_slice(&frame[12..]).unwrap();
                    assert_eq!(written, case["document"], "{}", case["name"]);
                }
            } else {
                let parsed = parse_workbench_response(&bytes);
                assert_eq!(parsed.is_ok(), expected, "{}", case["name"]);
                if let Ok(response) = parsed {
                    write_workbench_response(&mut frame, &response).unwrap();
                    assert_eq!(&frame[6..8], &96_u16.to_be_bytes());
                    assert_eq!(
                        read_workbench_response(&mut frame.as_slice()).unwrap(),
                        response
                    );
                    let written: serde_json::Value = serde_json::from_slice(&frame[12..]).unwrap();
                    assert_eq!(written, case["document"], "{}", case["name"]);
                }
            }
        }
    }
}
