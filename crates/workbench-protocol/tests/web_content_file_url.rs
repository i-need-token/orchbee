// The web client's binding and the JSON Schema read the same corpus, so every peer admits the same
// addresses and every client shows the same path for one.
use orchbee_workbench_protocol::WebContentFileUrl;
use serde_json::Value;

#[test]
fn the_address_of_a_file_is_admitted_and_read_as_the_shared_corpus_says() {
    let corpus: Value = serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/web-content-file-url-conformance-v1.json"
    ))
    .unwrap();
    for case in corpus["addresses"].as_array().unwrap() {
        let url = WebContentFileUrl::parse(case["url"].as_str().unwrap()).unwrap();
        assert_eq!(url.path(), case["path"].as_str().unwrap(), "{case}");
    }
    for refused in corpus["refused"].as_array().unwrap() {
        assert!(
            WebContentFileUrl::parse(refused.as_str().unwrap()).is_err(),
            "{refused}"
        );
    }
}
