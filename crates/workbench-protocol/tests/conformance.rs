use std::{collections::BTreeMap, error::Error, io};

use orchbee_workbench_protocol::{
    ContractError, DeltaRejectionReason, MAXIMUM_ENCODED_INTENT_BYTES, SessionId,
    WorkbenchDirectoryPath, WorkbenchProtocolDocument, WorkbenchRevision, apply_workbench_delta,
    parse_delta, parse_document, parse_snapshot, serialize_document,
};
use serde::Deserialize;
use serde_json::{Value, json};

const CORPUS: &str = include_str!("../../../schemas/workbench/v1/workbench-conformance-v1.json");
/// The `launch-failure-cause` cases live in a corpus of their own, so the sealed one keeps its bytes.
const LAUNCH_FAILURE_CAUSE_CORPUS: &str = include_str!(
    "../../../schemas/workbench/v1/workbench-launch-failure-cause-conformance-v1.json"
);
/// The `ended-before-restart` cases, which arrived after both corpora above.
const ENDED_BEFORE_RESTART_CORPUS: &str = include_str!(
    "../../../schemas/workbench/v1/workbench-ended-before-restart-conformance-v1.json"
);
/// The `workbench-areas` cases: Panel contents and Workspace layouts.
const AREAS_CORPUS: &str =
    include_str!("../../../schemas/workbench/v1/workbench-areas-conformance-v1.json");
/// The `workbench-web-pages` cases: web contents and the Session's browser profiles.
const WEB_PAGES_CORPUS: &str =
    include_str!("../../../schemas/workbench/v1/workbench-web-pages-conformance-v1.json");
/// The `workbench-local-pages` cases: a web content that shows a file.
const LOCAL_PAGES_CORPUS: &str =
    include_str!("../../../schemas/workbench/v1/workbench-local-pages-conformance-v1.json");
/// The `workbench-processes` cases: the page of ports and processes in a Panel.
const PROCESSES_CONTENT_CORPUS: &str =
    include_str!("../../../schemas/workbench/v1/workbench-processes-content-conformance-v1.json");
/// The `workbench-usage` cases: the usage page in a Panel.
const USAGE_CONTENT_CORPUS: &str =
    include_str!("../../../schemas/workbench/v1/workbench-usage-content-conformance-v1.json");
/// The `agent-drafts` cases: a Presentation that holds a draft of an Agent's start.
const AGENT_DRAFT_CORPUS: &str =
    include_str!("../../../schemas/workbench/v1/workbench-agent-draft-conformance-v1.json");
/// The `agent-new-conversation` cases: a Presentation whose terminal runs a draft's start.
const NEW_CONVERSATION_CORPUS: &str =
    include_str!("../../../schemas/workbench/v1/workbench-new-conversation-conformance-v1.json");
/// The `agent-conversation-title` cases: the title of the conversation a terminal's Agent holds.
const CONVERSATION_TITLE_CORPUS: &str =
    include_str!("../../../schemas/workbench/v1/workbench-conversation-title-conformance-v1.json");

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Corpus {
    contract_version: u8,
    documents: BTreeMap<String, Value>,
    invalid_documents: Vec<InvalidDocument>,
    transitions: Vec<Transition>,
    valid_documents: Vec<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct InvalidDocument {
    #[serde(rename = "boundary")]
    _boundary: String,
    name: String,
    value: Value,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Transition {
    delta: String,
    initial: String,
    name: String,
    outcome: TransitionOutcome,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
enum TransitionOutcome {
    Applied { snapshot: String },
    Rejected { reason: DeltaRejectionReason },
}

#[test]
fn consumes_every_canonical_document() -> Result<(), Box<dyn Error>> {
    // The newer corpus also pins the exact documents a Server writes.
    for (corpus, canonical) in [
        (read_corpus()?, false),
        (
            serde_json::from_str::<Corpus>(LAUNCH_FAILURE_CAUSE_CORPUS)?,
            true,
        ),
        (
            serde_json::from_str::<Corpus>(ENDED_BEFORE_RESTART_CORPUS)?,
            true,
        ),
        (serde_json::from_str::<Corpus>(AREAS_CORPUS)?, true),
        (serde_json::from_str::<Corpus>(WEB_PAGES_CORPUS)?, true),
        (serde_json::from_str::<Corpus>(LOCAL_PAGES_CORPUS)?, true),
        (
            serde_json::from_str::<Corpus>(PROCESSES_CONTENT_CORPUS)?,
            true,
        ),
        (serde_json::from_str::<Corpus>(USAGE_CONTENT_CORPUS)?, true),
        (serde_json::from_str::<Corpus>(AGENT_DRAFT_CORPUS)?, true),
        (
            serde_json::from_str::<Corpus>(NEW_CONVERSATION_CORPUS)?,
            true,
        ),
        (
            serde_json::from_str::<Corpus>(CONVERSATION_TITLE_CORPUS)?,
            true,
        ),
    ] {
        assert_eq!(corpus.contract_version, 1);
        for name in &corpus.valid_documents {
            let encoded = serde_json::to_vec(document(&corpus, name)?)?;
            let parsed = parse_document(&encoded).map_err(boxed_contract_error)?;
            let serialized = serialize_document(&parsed).map_err(boxed_contract_error)?;
            let reparsed = parse_document(&serialized).map_err(boxed_contract_error)?;
            assert_eq!(parsed, reparsed, "valid document {name}");
            if canonical {
                assert_eq!(
                    serde_json::from_slice::<Value>(&serialized)?,
                    *document(&corpus, name)?,
                    "canonical document {name}"
                );
            }
        }
        for fixture in &corpus.invalid_documents {
            let encoded = serde_json::to_vec(&fixture.value)?;
            assert!(
                parse_document(&encoded).is_err(),
                "invalid document {} was accepted",
                fixture.name
            );
        }
    }
    Ok(())
}

#[test]
fn applies_every_canonical_delta_transition_atomically() -> Result<(), Box<dyn Error>> {
    for corpus in [
        read_corpus()?,
        serde_json::from_str::<Corpus>(AREAS_CORPUS)?,
        serde_json::from_str::<Corpus>(WEB_PAGES_CORPUS)?,
    ] {
        apply_transitions(&corpus)?;
    }
    Ok(())
}

fn apply_transitions(corpus: &Corpus) -> Result<(), Box<dyn Error>> {
    for fixture in &corpus.transitions {
        let initial = parse_snapshot(&serde_json::to_vec(document(corpus, &fixture.initial)?)?)
            .map_err(boxed_contract_error)?;
        let delta = parse_delta(&serde_json::to_vec(document(corpus, &fixture.delta)?)?)
            .map_err(boxed_contract_error)?;
        let original = initial.clone();
        let result = apply_workbench_delta(&initial, &delta);
        match &fixture.outcome {
            TransitionOutcome::Applied { snapshot } => {
                let expected = parse_snapshot(&serde_json::to_vec(document(corpus, snapshot)?)?)
                    .map_err(boxed_contract_error)?;
                assert_eq!(result, Ok(expected), "transition {}", fixture.name);
            }
            TransitionOutcome::Rejected { reason } => {
                assert_eq!(result, Err(*reason), "transition {}", fixture.name);
            }
        }
        assert_eq!(
            initial, original,
            "transition {} mutated input",
            fixture.name
        );
    }
    Ok(())
}

#[test]
fn enforces_identity_revision_and_encoded_intent_limits() -> Result<(), Box<dyn Error>> {
    assert!(SessionId::parse("11111111111111111111111111111111").is_ok());
    assert!(SessionId::parse("00000000000000000000000000000000").is_err());
    assert_eq!(
        WorkbenchRevision::parse("18446744073709551615")?.value(),
        u64::MAX
    );
    assert!(WorkbenchRevision::parse("18446744073709551616").is_err());
    assert!(WorkbenchRevision::parse("01").is_err());

    let corpus = read_corpus()?;
    let read_intent = document(&corpus, "snapshot-read")?;
    let encoded = serde_json::to_vec(read_intent)?;
    let padding_length = MAXIMUM_ENCODED_INTENT_BYTES - encoded.len() + 1;
    let mut oversized = vec![b' '; padding_length];
    oversized.extend_from_slice(&encoded);
    assert!(matches!(
        parse_document(&oversized),
        Err(ContractError::EncodedValueTooLarge { .. })
    ));
    Ok(())
}

fn read_corpus() -> Result<Corpus, serde_json::Error> {
    serde_json::from_str(CORPUS)
}

fn document<'corpus>(corpus: &'corpus Corpus, name: &str) -> Result<&'corpus Value, io::Error> {
    corpus
        .documents
        .get(name)
        .ok_or_else(|| io::Error::other(format!("missing conformance document {name}")))
}

fn boxed_contract_error(error: ContractError) -> Box<dyn Error> {
    Box::new(error)
}

#[test]
fn public_document_enum_keeps_kind_in_serialized_json() -> Result<(), Box<dyn Error>> {
    let corpus = read_corpus()?;
    let encoded = serde_json::to_vec(document(&corpus, "snapshot-full-r2")?)?;
    let parsed = parse_document(&encoded).map_err(boxed_contract_error)?;
    assert!(matches!(parsed, WorkbenchProtocolDocument::Snapshot(_)));
    let serialized = serialize_document(&parsed).map_err(boxed_contract_error)?;
    let value = serde_json::from_slice::<Value>(&serialized)?;
    assert_eq!(
        value.get("kind"),
        Some(&Value::String("workbench.snapshot".to_owned()))
    );
    Ok(())
}

#[test]
fn enforces_unicode_collection_and_tree_boundaries() -> Result<(), Box<dyn Error>> {
    let corpus = read_corpus()?;
    let mut label_boundary = document(&corpus, "snapshot-full-r2")?.clone();
    replace_string(
        &mut label_boundary,
        "/terminalContexts/0/tabs/0/label",
        "😀".repeat(512),
    )?;
    assert!(parse_document(&serde_json::to_vec(&label_boundary)?).is_ok());
    replace_string(
        &mut label_boundary,
        "/terminalContexts/0/tabs/0/label",
        "😀".repeat(513),
    )?;
    assert!(parse_document(&serde_json::to_vec(&label_boundary)?).is_err());

    let projects = (1_u128..=256)
        .map(|value| {
            json!({
                "label": format!("Project {value}"),
                "projectId": identity(value),
            })
        })
        .collect::<Vec<_>>();
    let mut project_boundary = empty_snapshot_value("1");
    set_projects(&mut project_boundary, projects.clone())?;
    assert!(parse_document(&serde_json::to_vec(&project_boundary)?).is_ok());
    let mut overflowing_projects = projects;
    overflowing_projects.push(json!({
        "label": "Overflow",
        "projectId": identity(257),
    }));
    set_projects(&mut project_boundary, overflowing_projects)?;
    assert!(parse_document(&serde_json::to_vec(&project_boundary)?).is_err());

    let change = json!({
        "kind": "terminal-context-removed",
        "terminalContextId": "33333333333333333333333333333333"
    });
    let bounded_delta = json!({
        "baseRevision": "1",
        "changes": vec![change.clone(); 1024],
        "kind": "workbench.delta",
        "protocolVersion": 1,
        "revision": "2",
        "sessionId": "11111111111111111111111111111111"
    });
    assert!(parse_document(&serde_json::to_vec(&bounded_delta)?).is_ok());
    let overflowing_delta = json!({
        "baseRevision": "1",
        "changes": vec![change; 1025],
        "kind": "workbench.delta",
        "protocolVersion": 1,
        "revision": "2",
        "sessionId": "11111111111111111111111111111111"
    });
    assert!(parse_document(&serde_json::to_vec(&overflowing_delta)?).is_err());

    assert!(parse_document(&serde_json::to_vec(&snapshot_with_depth(16))?).is_ok());
    assert!(parse_document(&serde_json::to_vec(&snapshot_with_depth(17))?).is_err());
    Ok(())
}

#[test]
fn enforces_directory_paths_bounds_order_uniqueness_and_workspace_references()
-> Result<(), Box<dyn Error>> {
    let corpus = read_corpus()?;
    let configured = document(&corpus, "snapshot-workspace-r2")?.clone();
    assert!(parse_document(&serde_json::to_vec(&configured)?).is_ok());
    // Workspace 0 is ungrouped without a directory; Workspace 1 is the configured Project Workspace.
    assert_eq!(configured["navigation"]["workspaces"][1]["label"], "Main");

    let mut missing_primary = configured.clone();
    object_at_mut(&mut missing_primary, "/navigation/workspaces/1")?.remove("primaryDirectoryId");
    assert!(parse_document(&serde_json::to_vec(&missing_primary)?).is_err());

    let mut missing_directories = configured.clone();
    object_at_mut(&mut missing_directories, "/navigation")?.remove("directories");
    assert!(parse_document(&serde_json::to_vec(&missing_directories)?).is_err());

    let mut dangling = configured.clone();
    replace_string(
        &mut dangling,
        "/navigation/workspaces/1/primaryDirectoryId",
        "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee".to_owned(),
    )?;
    assert!(parse_document(&serde_json::to_vec(&dangling)?).is_err());

    let directory = configured["navigation"]["directories"][0].clone();
    let mut duplicate = configured.clone();
    array_at_mut(&mut duplicate, "/navigation/directories")?.push(directory.clone());
    assert!(parse_document(&serde_json::to_vec(&duplicate)?).is_err());

    // Group changes preserve global physical references.
    let mut regrouped = configured.clone();
    regrouped["navigation"]["workspaces"][1]["projectId"] = Value::Null;
    regrouped["navigation"]["projects"] = json!([]);
    assert!(parse_document(&serde_json::to_vec(&regrouped)?).is_ok());

    let mut noncanonical = configured.clone();
    let mut earlier = directory;
    earlier["directoryId"] = json!(identity(1));
    array_at_mut(&mut noncanonical, "/navigation/directories")?.push(earlier);
    assert!(parse_document(&serde_json::to_vec(&noncanonical)?).is_err());

    // Exceeding the old per-Project directory cap is legal in the global registry.
    let mut bounded = configured;
    bounded["navigation"]["directories"] = json!(
        (1_u128..=257)
            .map(|value| json!({
                "directoryId": identity(value), "path": "/", "workerId": identity(1)
            }))
            .collect::<Vec<_>>()
    );
    bounded["navigation"]["workspaces"][1]["primaryDirectoryId"] = json!(identity(1));
    assert!(parse_document(&serde_json::to_vec(&bounded)?).is_ok());

    assert!(WorkbenchDirectoryPath::parse(&format!("/{}", "a".repeat(4095))).is_ok());
    assert!(WorkbenchDirectoryPath::parse(&format!("/{}", "a".repeat(4096))).is_err());
    assert!(WorkbenchDirectoryPath::parse(&format!("/{}", "🐝".repeat(1023))).is_ok());
    assert!(WorkbenchDirectoryPath::parse(&format!("/{}", "🐝".repeat(1024))).is_err());
    assert!(WorkbenchDirectoryPath::parse("relative/path").is_err());
    assert!(WorkbenchDirectoryPath::parse("/nul\0path").is_err());
    Ok(())
}

fn empty_snapshot_value(revision: &str) -> Value {
    json!({
        "kind": "workbench.snapshot",
        "navigation": {
            "directories": [],
            "workspaces":[{"workspaceId":"33333333333333333333333333333333","terminalContextId":"33333333333333333333333333333333","projectId":null,"primaryDirectoryId":null,"label":"Workspace"}],
            "projects": []},
        "protocolVersion": 1,
        "revision": revision,
        "sessionId": "11111111111111111111111111111111",
        "terminalContexts": [{
            "groups": [],
            "tabs": [],
            "terminalContextId": "33333333333333333333333333333333"
        }]
    })
}

fn snapshot_with_depth(depth: usize) -> Value {
    let mut next_identity = 100_u128;
    json!({
        "kind": "workbench.snapshot",
        "navigation": {
            "directories": [],
            "workspaces":[{"workspaceId":"33333333333333333333333333333333","terminalContextId":"33333333333333333333333333333333","projectId":null,"primaryDirectoryId":null,"label":"Workspace"}],
            "projects": []},
        "protocolVersion": 1,
        "revision": "1",
        "sessionId": "11111111111111111111111111111111",
        "terminalContexts": [{
            "groups": [],
            "tabs": [{
                "groupId": null,
                "label": "Terminal",
                "pinned": true,
                "root": panel_value(depth, &mut next_identity),
                "tabId": "88888888888888888888888888888888"
            }],
            "terminalContextId": "33333333333333333333333333333333"
        }]
    })
}

fn panel_value(depth: usize, next_identity: &mut u128) -> Value {
    if depth == 1 {
        let panel_id = take_identity(next_identity);
        let presentation_id = take_identity(next_identity);
        return json!({
            "childPresentations": [],
            "kind": "panel",
            "panelId": panel_id,
            "primaryPresentation": {"customLabel":null,
                "binding": null,
                "label": "Terminal",
                "presentationId": presentation_id
            }
        });
    }
    let split_id = take_identity(next_identity);
    let first_slot_id = take_identity(next_identity);
    let second_slot_id = take_identity(next_identity);
    json!({
        "children": [
            { "node": panel_value(depth - 1, next_identity), "slotId": first_slot_id },
            { "node": panel_value(1, next_identity), "slotId": second_slot_id }
        ],
        "kind": "split",
        "orientation": "horizontal",
        "splitId": split_id
    })
}

fn take_identity(next_identity: &mut u128) -> String {
    let value = identity(*next_identity);
    *next_identity += 1;
    value
}

fn identity(value: u128) -> String {
    format!("{value:032x}")
}

fn replace_string(value: &mut Value, pointer: &str, replacement: String) -> Result<(), io::Error> {
    let target = value
        .pointer_mut(pointer)
        .ok_or_else(|| io::Error::other(format!("missing JSON pointer {pointer}")))?;
    *target = Value::String(replacement);
    Ok(())
}

fn set_projects(value: &mut Value, projects: Vec<Value>) -> Result<(), io::Error> {
    let target = value
        .pointer_mut("/navigation/projects")
        .ok_or_else(|| io::Error::other("missing navigation projects"))?;
    *target = Value::Array(projects);
    Ok(())
}

fn object_at_mut<'value>(
    value: &'value mut Value,
    pointer: &str,
) -> Result<&'value mut serde_json::Map<String, Value>, io::Error> {
    value
        .pointer_mut(pointer)
        .and_then(Value::as_object_mut)
        .ok_or_else(|| io::Error::other(format!("missing JSON object {pointer}")))
}

fn array_at_mut<'value>(
    value: &'value mut Value,
    pointer: &str,
) -> Result<&'value mut Vec<Value>, io::Error> {
    value
        .pointer_mut(pointer)
        .and_then(Value::as_array_mut)
        .ok_or_else(|| io::Error::other(format!("missing JSON array {pointer}")))
}
