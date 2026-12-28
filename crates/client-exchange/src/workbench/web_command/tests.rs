use super::{
    WorkbenchWebCommandCommit, WorkbenchWebCommandOutcomeUnknownReason,
    WorkbenchWebCommandPrecommit, WorkbenchWebCommandSubmission, classify_web_outcome,
};
use orchbee_workbench_protocol::{
    WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchRequest, WorkbenchResponse,
    parse_workbench_request, parse_workbench_response,
};
use serde_json::{Value, json};

/// The document of the shared web page command corpus case `name`.
fn document(name: &str) -> Value {
    let corpus: Value = serde_json::from_str(include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../schemas/workbench/v1/workbench-command-web-pages-conformance-v1.json"
    )))
    .unwrap();
    corpus["valid"]
        .as_array()
        .unwrap()
        .iter()
        .find(|case| case["name"] == name)
        .unwrap_or_else(|| panic!("no corpus case {name}"))["document"]
        .clone()
}

fn command(name: &str) -> WorkbenchCommand {
    match parse_workbench_request(&serde_json::to_vec(&document(name)).unwrap()).unwrap() {
        WorkbenchRequest::Command(command) => command,
        _ => panic!("{name} is no command"),
    }
}

/// The outcome of the corpus case `name` with the members `changes` replaced.
fn outcome(name: &str, changes: &[(&str, Value)]) -> WorkbenchCommandOutcome {
    let mut document = document(name);
    for (member, value) in changes {
        document["outcome"][*member] = value.clone();
    }
    match parse_workbench_response(&serde_json::to_vec(&document).unwrap()).unwrap() {
        WorkbenchResponse::Command(result) => result.outcome,
        _ => panic!("{name} is no command result"),
    }
}

fn classify(command: &WorkbenchCommand, outcome: WorkbenchCommandOutcome) -> &'static str {
    match classify_web_outcome(command, outcome) {
        Ok(WorkbenchWebCommandSubmission::Committed(commit)) => match commit {
            WorkbenchWebCommandCommit::WebContentOpened { .. } => "opened",
            WorkbenchWebCommandCommit::WebContentExisting { .. } => "existing",
            WorkbenchWebCommandCommit::WebContentUpdated { .. } => "updated",
            WorkbenchWebCommandCommit::BrowserProfileCreated { .. } => "created",
            WorkbenchWebCommandCommit::BrowserProfileDeleting { .. } => "deleting",
            WorkbenchWebCommandCommit::Unchanged { .. } => "unchanged",
        },
        Ok(WorkbenchWebCommandSubmission::DefinitePrecommit(
            WorkbenchWebCommandPrecommit::Rejected { .. },
        )) => "rejected",
        Ok(_) => "other",
        Err(WorkbenchWebCommandOutcomeUnknownReason::ActionIncompatible) => "incompatible",
        Err(_) => "unknown",
    }
}

#[test]
fn a_new_page_commits_only_where_its_destination_leads() {
    // Beside the Panel 6 of the Tab 5 in the Area 4, at revision 7.
    let beside = command("web-open-beside-from-terminal");
    let elsewhere = [(
        "terminalContextId",
        json!("00000000000000000000000000000007"),
    )];
    assert_eq!(
        classify(&beside, outcome("web-opened-new-tab", &[])),
        "opened"
    );
    // A new Area is an Area of its own, a split adds a Panel, and a fallback adds a Tab.
    assert_eq!(
        classify(&beside, outcome("web-opened-new-area", &[])),
        "incompatible"
    );
    assert_eq!(
        classify(&beside, outcome("web-opened-new-area", &elsewhere)),
        "opened"
    );
    assert_eq!(
        classify(&beside, outcome("web-opened-split", &[])),
        "incompatible"
    );
    let beside_panel = [("panelId", json!("00000000000000000000000000000008"))];
    assert_eq!(
        classify(&beside, outcome("web-opened-split", &beside_panel)),
        "opened"
    );
    assert_eq!(
        classify(&beside, outcome("web-opened-area-limit-fallback", &[])),
        "incompatible"
    );
    let after = [("tabId", json!("00000000000000000000000000000008"))];
    assert_eq!(
        classify(&beside, outcome("web-opened-split-limit-fallback", &after)),
        "opened"
    );
    assert_eq!(
        classify(&beside, outcome("web-opened-float", &[])),
        "incompatible"
    );
    assert_eq!(
        classify(
            &beside,
            outcome("web-opened-new-tab", &[("revision", json!("9"))])
        ),
        "incompatible"
    );

    let new_tab = command("web-open-blank-new-tab-at-index");
    assert_eq!(
        classify(&new_tab, outcome("web-opened-new-tab", &[])),
        "opened"
    );
    assert_eq!(
        classify(&new_tab, outcome("web-opened-new-tab", &elsewhere)),
        "incompatible"
    );
    assert_eq!(
        classify(&new_tab, outcome("web-opened-float", &[])),
        "incompatible"
    );
    // An adopted Peek page keeps its identity.
    let adopt = command("web-open-adopt-peek-into-float");
    assert_eq!(
        classify(&adopt, outcome("web-opened-float", &[])),
        "incompatible"
    );
    let adopted = [("contentId", json!("0000000000000000000000000000000b"))];
    assert_eq!(
        classify(&adopt, outcome("web-opened-float", &adopted)),
        "opened"
    );
}

#[test]
fn what_commits_nothing_answers_at_the_expected_revision() {
    let at_expected = [("revision", json!("7"))];
    let beside = command("web-open-beside-from-terminal");
    assert_eq!(
        classify(&beside, outcome("web-opened-existing", &[])),
        "incompatible"
    );
    assert_eq!(
        classify(&beside, outcome("web-opened-existing", &at_expected)),
        "existing"
    );
    // A Workspace's floating window may show the page already, as a docked Area may.
    let float = command("web-open-adopt-peek-into-float");
    assert_eq!(
        classify(&float, outcome("web-opened-existing", &at_expected)),
        "existing"
    );

    let delete = command("browser-profile-delete");
    assert_eq!(
        classify(&delete, outcome("browser-profile-deleting", &[])),
        "deleting"
    );
    assert_eq!(
        classify(&delete, outcome("browser-profile-deleting", &at_expected)),
        "deleting"
    );
    assert_eq!(
        classify(
            &delete,
            outcome("browser-profile-deleting", &[("revision", json!("9"))])
        ),
        "incompatible"
    );
    let set_machine = command("web-set-machine");
    assert_eq!(
        classify(&set_machine, outcome("web-updated", &[])),
        "updated"
    );
    assert_eq!(
        classify(&set_machine, outcome("web-updated", &at_expected)),
        "incompatible"
    );
    assert_eq!(
        classify(&set_machine, outcome("rejected-agent-pages-disabled", &[])),
        "rejected"
    );
    assert_eq!(
        classify(&delete, outcome("web-updated", &[])),
        "incompatible"
    );
}
