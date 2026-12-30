// The GUI strips an Agent's titles by the same rule, so both consume this corpus.
use orchbee_workbench_protocol::{project_terminal_title, strip_agent_title, strip_terminal_title};
use serde_json::Value;

#[test]
fn an_agent_title_names_what_the_shared_corpus_says() {
    let corpus: Value = serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/agent-title-conformance-v1.json"
    ))
    .unwrap();
    for case in corpus["cases"].as_array().unwrap() {
        let agent = case["agent"].as_str();
        let title = case["title"].as_str().unwrap();
        let name = case["name"].as_str();
        let raw = strip_terminal_title(title).and_then(|title| strip_agent_title(title, agent));
        assert_eq!(raw, name, "{case}");
        // A title the Server published gives the same name.
        let published = project_terminal_title(title);
        let published = published
            .as_deref()
            .and_then(|title| strip_agent_title(title, agent));
        assert_eq!(published, name, "{case}");
    }
}
