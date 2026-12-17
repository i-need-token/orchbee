use std::collections::BTreeSet;

use orchbee_client_server_protocol::{
    ClientMessage, CreateAcceptedState, CreateFailureReason, CreateOutcome, CreateRejectedReason,
    CreateUnavailableReason, FRAME_HEADER_BYTES, FRAME_MAGIC, FRAME_VERSION,
    MAXIMUM_FRAME_PAYLOAD_BYTES, MAXIMUM_WORKING_DIRECTORY_BYTES, ProtocolError, ServerMessage,
    StartFailureReason, StartMode, StartOutcome, StartRejectedReason, StartTransition,
    StartUnavailableReason, WorkerConstraint, decode_client_frame, decode_server_frame,
    encode_client_frame, encode_server_frame, read_client_message,
};
use serde::Deserialize;
use serde_json::Value;

const SCHEMA: &str = include_str!("../../../schemas/client-server/v1/client-server.schema.json");
const CORPUS: &str =
    include_str!("../../../schemas/client-server/v1/client-server-conformance-v1.json");
/// Released corpora never change, so the file transfer that came later has a corpus of its own.
const FILE_TRANSFER_CORPUS: &str =
    include_str!("../../../schemas/client-server/v1/client-server-file-transfer-v1.json");
/// So has what `workbench-web-pages` adds.
const WEB_PAGES_CORPUS: &str =
    include_str!("../../../schemas/client-server/v1/client-server-web-pages-v1.json");

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Corpus {
    contract_version: u8,
    valid_messages: Vec<MessageFixture>,
    control_observation_messages: Vec<MessageFixture>,
    equivalent_messages: Vec<EquivalentFixture>,
    invalid_messages: Vec<InvalidFixture>,
    working_directory_cases: Vec<WorkingDirectoryFixture>,
    geometry_cases: Vec<GeometryFixture>,
    forbidden_client_fields: Vec<ForbiddenFieldFixture>,
    valid_send_records: Vec<SendRecordFixture>,
    invalid_send_records: Vec<SendRecordFixture>,
    #[serde(skip)]
    valid_file_records: Vec<SendRecordFixture>,
    #[serde(skip)]
    invalid_file_records: Vec<SendRecordFixture>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct FileTransferCorpus {
    contract_version: u8,
    valid_messages: Vec<MessageFixture>,
    invalid_messages: Vec<InvalidFixture>,
    valid_file_records: Vec<SendRecordFixture>,
    invalid_file_records: Vec<SendRecordFixture>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct WebPagesCorpus {
    contract_version: u8,
    valid_messages: Vec<MessageFixture>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SendRecordFixture {
    name: String,
    frame_hex: String,
}

fn binary_frame(fixture: &SendRecordFixture) -> Result<Vec<u8>, Box<dyn std::error::Error>> {
    if !fixture.frame_hex.len().is_multiple_of(2) {
        return Err("odd hex length".into());
    }
    fixture
        .frame_hex
        .as_bytes()
        .chunks_exact(2)
        .map(|pair| Ok(u8::from_str_radix(std::str::from_utf8(pair)?, 16)?))
        .collect()
}

#[test]
fn binary_send_corpus_is_canonical_directional_and_rejects_invalid_records()
-> Result<(), Box<dyn std::error::Error>> {
    let corpus = read_corpus()?;
    let mut names = BTreeSet::new();
    for fixture in &corpus.valid_send_records {
        assert!(
            names.insert(&fixture.name),
            "duplicate binary fixture {}",
            fixture.name
        );
        let frame = binary_frame(fixture)?;
        let message = decode_client_frame(&frame)?;
        assert!(
            matches!(message, ClientMessage::TerminalSend(_)),
            "{}",
            fixture.name
        );
        assert_eq!(encode_client_frame(&message)?, frame, "{}", fixture.name);
        assert!(decode_server_frame(&frame).is_err(), "{}", fixture.name);
        for end in 0..frame.len() {
            assert!(
                decode_client_frame(&frame[..end]).is_err(),
                "truncated {} at {end}",
                fixture.name
            );
        }
    }
    for fixture in &corpus.invalid_send_records {
        assert!(
            names.insert(&fixture.name),
            "duplicate binary fixture {}",
            fixture.name
        );
        assert!(
            decode_client_frame(&binary_frame(fixture)?).is_err(),
            "{}",
            fixture.name
        );
    }
    Ok(())
}

#[test]
fn binary_file_corpus_is_canonical_directional_and_rejects_invalid_records()
-> Result<(), Box<dyn std::error::Error>> {
    let corpus = read_corpus()?;
    let mut names = BTreeSet::new();
    for fixture in &corpus.valid_file_records {
        assert!(names.insert(&fixture.name), "duplicate {}", fixture.name);
        let frame = binary_frame(fixture)?;
        let message = decode_client_frame(&frame)?;
        assert!(
            matches!(message, ClientMessage::TerminalFile(_)),
            "{}",
            fixture.name
        );
        assert_eq!(encode_client_frame(&message)?, frame, "{}", fixture.name);
        assert_eq!(
            read_client_message(&mut frame.as_slice())?,
            message,
            "{}",
            fixture.name
        );
        assert!(decode_server_frame(&frame).is_err(), "{}", fixture.name);
        for end in 0..frame.len() {
            assert!(
                decode_client_frame(&frame[..end]).is_err(),
                "truncated {} at {end}",
                fixture.name
            );
        }
    }
    for fixture in &corpus.invalid_file_records {
        assert!(names.insert(&fixture.name), "duplicate {}", fixture.name);
        assert!(
            decode_client_frame(&binary_frame(fixture)?).is_err(),
            "{}",
            fixture.name
        );
    }
    Ok(())
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum Direction {
    ClientToServer,
    ServerToClient,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
enum Boundary {
    Schema,
    Semantic,
    Encoding,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MessageFixture {
    direction: Direction,
    name: String,
    payload: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EquivalentFixture {
    canonical: String,
    direction: Direction,
    name: String,
    payload: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct InvalidFixture {
    boundary: Boundary,
    direction: Direction,
    name: String,
    payload: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ForbiddenFieldFixture {
    field: String,
    name: String,
    value: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct WorkingDirectoryFixture {
    name: String,
    prefix: String,
    repeat: String,
    repeat_count: usize,
    suffix: String,
    valid: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct GeometryFixture {
    name: String,
    geometry: Value,
    valid: bool,
}

#[derive(Debug, Eq, PartialEq)]
enum DecodedMessage {
    Client(ClientMessage),
    Server(ServerMessage),
}

#[test]
fn schema_and_corpus_are_well_formed_and_every_canonical_message_round_trips()
-> Result<(), Box<dyn std::error::Error>> {
    let schema = serde_json::from_str::<Value>(SCHEMA)?;
    assert_eq!(
        schema.pointer("/$schema").and_then(Value::as_str),
        Some("https://json-schema.org/draft/2020-12/schema")
    );
    assert_eq!(
        schema.pointer("/$id").and_then(Value::as_str),
        Some("urn:orchbee:schema:client-server:v1")
    );
    assert_eq!(
        schema
            .pointer("/oneOf")
            .and_then(Value::as_array)
            .map(Vec::len),
        Some(12)
    );
    assert!(jsonschema::draft202012::meta::is_valid(&schema));
    let schema_validator = jsonschema::draft202012::new(&schema)?;

    let corpus = read_corpus()?;
    assert_eq!(corpus.contract_version, 1);
    let mut names = BTreeSet::new();
    for fixture in &corpus.valid_messages {
        assert!(
            names.insert(fixture.name.as_str()),
            "duplicate fixture {}",
            fixture.name
        );
        let value = serde_json::from_str::<Value>(&fixture.payload)?;
        assert!(
            schema_validator.is_valid(&value),
            "schema rejected canonical fixture {}",
            fixture.name
        );
        let expected_frame = frame(fixture.payload.as_bytes())?;
        let decoded = decode(fixture.direction, fixture.payload.as_bytes())?;
        let encoded = encode(fixture.direction, &decoded)?;
        assert_eq!(
            encoded, expected_frame,
            "canonical fixture {}",
            fixture.name
        );
        assert_eq!(
            decode(fixture.direction, payload(&encoded)?)?,
            decoded,
            "semantic fixture {}",
            fixture.name
        );
    }
    for fixture in corpus
        .invalid_messages
        .iter()
        .filter(|fixture| fixture.boundary == Boundary::Schema)
    {
        let value = serde_json::from_str::<Value>(&fixture.payload)?;
        assert!(
            !schema_validator.is_valid(&value),
            "schema accepted invalid fixture {}",
            fixture.name
        );
    }
    Ok(())
}

#[test]
fn canonical_corpus_reaches_every_closed_message_and_result_variant()
-> Result<(), Box<dyn std::error::Error>> {
    let corpus = read_corpus()?;
    let mut reached = BTreeSet::new();
    for fixture in &corpus.valid_messages {
        let decoded = decode(fixture.direction, fixture.payload.as_bytes())?;
        record_coverage(&decoded, &mut reached);
    }

    for fixture in corpus
        .valid_send_records
        .iter()
        .chain(&corpus.valid_file_records)
    {
        record_coverage(
            &DecodedMessage::Client(decode_client_frame(&binary_frame(fixture)?)?),
            &mut reached,
        );
    }
    let expected = BTreeSet::from([
        "control-observe",
        "control-activate",
        "control-observed",
        "control-acquire",
        "control-clear",
        "control-cleared",
        "control-reset",
        "control-reset-accepted",
        "control-rejected-host-clear-alternate-screen",
        "control-takeover",
        "control-input",
        "control-resize",
        "control-host-colors",
        "control-semantic-input",
        "control-host-colors-accepted",
        "control-acquired",
        "control-input-accepted",
        "control-resized",
        "control-pasted",
        "control-outcome-unknown",
        "control-rejected-viewer-unavailable",
        "control-rejected-controller-busy",
        "control-rejected-not-controller",
        "control-rejected-sequence-mismatch",
        "control-rejected-host-rejected",
        "control-rejected-host-input-invalid",
        "control-rejected-host-input-limit-exceeded",
        "control-rejected-host-input-backpressure",
        "control-rejected-host-input-unavailable",
        "control-unavailable-server-busy",
        "control-unavailable-terminal-runtime-unavailable",
        "viewer-attach",
        "viewer-attach-binding",
        "viewer-poll",
        "viewer-read-process-info",
        "viewer-frame-applied",
        "viewer-need-snapshot",
        "viewer-read-rows",
        "viewer-set-projection-demand",
        "viewer-set-history-demand",
        "viewer-read-viewport-rows",
        "viewer-rows-applied",
        "viewer-history-observed",
        "viewer-selection-gesture-start",
        "viewer-selection-gesture-update",
        "viewer-selection-gesture-end",
        "viewer-selection-gesture-cancel",
        "viewer-selection-command-clear",
        "viewer-selection-command-select-all",
        "viewer-selection-command-set-range",
        "viewer-selection-command-select-output",
        "viewer-selection-export",
        "viewer-selection-export-chunk-applied",
        "viewer-selection-export-cancel",
        "viewer-detach",
        "viewer-attached",
        "viewer-empty",
        "viewer-feedback-accepted",
        "viewer-detached",
        "viewer-rejected-already-attached",
        "viewer-rejected-terminal-unavailable",
        "viewer-rejected-feedback-mismatch",
        "viewer-rejected-host-rejected",
        "viewer-rows-rejected-stale-revision",
        "viewer-rows-rejected-stale-generation",
        "viewer-rows-rejected-history-evicted",
        "viewer-rows-rejected-missing-resource",
        "viewer-rows-rejected-invalid-field",
        "viewer-rows-rejected-invalid-acknowledgement",
        "viewer-rows-rejected-limit-exceeded",
        "viewer-rows-rejected-resource-exhausted",
        "viewer-rows-rejected-invalid-phase",
        "viewer-unavailable-server-busy",
        "viewer-unavailable-terminal-runtime",
        "viewer-unavailable-workbench",
        "create-accepted-awaiting-start",
        "create-accepted-started",
        "create-failed-terminal-create-failed",
        "create-outcome-unknown",
        "create-rejected-cwd-not-accepted",
        "create-rejected-launch-request-too-large",
        "create-rejected-not-authorized",
        "create-rejected-worker-constraint-unsatisfied",
        "create-request-cwd-null",
        "create-request-cwd-value",
        "create-request-deferred",
        "create-request-immediate",
        "create-request-worker-exact",
        "create-request-worker-null",
        "create-unavailable-no-compatible-worker",
        "create-unavailable-server-busy",
        "create-unavailable-terminal-runtime-unavailable",
        "message-terminal-create",
        "message-terminal-create-result",
        "message-terminal-start",
        "message-terminal-start-result",
        "start-accepted-already-started",
        "start-accepted-started",
        "start-failed-terminal-start-failed",
        "start-outcome-unknown",
        "start-rejected-geometry-conflict",
        "start-rejected-not-authorized",
        "start-rejected-terminal-create-unavailable",
        "start-rejected-terminal-not-awaiting-start",
        "start-unavailable-server-busy",
        "start-unavailable-terminal-runtime-unavailable",
        "message-terminal-send",
        "send-precondition-idle-prompt",
        "send-payload-text-enter",
        "send-payload-text-plain",
        "send-payload-stroke",
        "send-payload-bytes",
        "send-payload-paste",
        "message-terminal-send-result",
        "send-target-present",
        "send-target-absent",
        "send-accepted",
        "send-rejected",
        "send-rejected-prompt-unconfirmed",
        "send-unavailable",
        "send-outcome-unknown",
        "send-cleanup-not-needed",
        "send-cleanup-confirmed",
        "send-cleanup-unconfirmed",
        "message-terminal-launch-read",
        "message-terminal-launch-read-result",
        "launch-read-found",
        "launch-read-not-found",
        "launch-read-unavailable-server-busy",
        "launch-state-creating",
        "launch-state-awaiting-start",
        "launch-state-starting",
        "launch-state-started",
        "launch-state-unknown",
        "launch-state-unavailable",
        "launch-state-not-tracked",
        "file-chunk-partial",
        "file-chunk-completing",
        "file-accepted",
        "file-stored-posix",
        "file-stored-windows",
        "file-rejected-viewer-unavailable",
        "file-rejected-out-of-order",
        "file-failed-no-space",
        "file-failed-not-written",
        "file-unavailable-server-busy",
        "file-unavailable-terminal-runtime-unavailable",
        "file-outcome-unknown",
        "control-paste-file",
    ]);
    assert_eq!(reached, expected);
    Ok(())
}

#[test]
fn consumes_every_invalid_and_forbidden_corpus_case_as_a_rejection()
-> Result<(), Box<dyn std::error::Error>> {
    let corpus = read_corpus()?;
    let schema = serde_json::from_str::<Value>(SCHEMA)?;
    let schema_validator = jsonschema::draft202012::new(&schema)?;
    for fixture in &corpus.invalid_messages {
        assert!(
            decode(fixture.direction, fixture.payload.as_bytes()).is_err(),
            "invalid fixture {} was accepted",
            fixture.name
        );
    }

    let base = corpus
        .valid_messages
        .iter()
        .find(|fixture| fixture.name == "create-immediate-default")
        .ok_or("missing canonical create fixture")?;
    let base_value = serde_json::from_str::<Value>(&base.payload)?;
    let mut forbidden_names = BTreeSet::new();
    for fixture in &corpus.forbidden_client_fields {
        assert!(
            forbidden_names.insert(fixture.name.as_str()),
            "duplicate forbidden-field fixture {}",
            fixture.name
        );
        let mut value = base_value.clone();
        value
            .as_object_mut()
            .ok_or("canonical create fixture is not an object")?
            .insert(fixture.field.clone(), fixture.value.clone());
        assert!(
            !schema_validator.is_valid(&value),
            "schema accepted forbidden Client field {}",
            fixture.name
        );
        let encoded = serde_json::to_vec(&value)?;
        assert_eq!(
            decode_client_frame(&frame(&encoded)?),
            Err(ProtocolError::InvalidPayload),
            "forbidden Client field {}",
            fixture.name
        );
    }
    assert_eq!(forbidden_names.len(), 20);
    Ok(())
}

#[test]
fn semantically_equivalent_noncanonical_json_decodes_to_the_same_value()
-> Result<(), Box<dyn std::error::Error>> {
    let corpus = read_corpus()?;
    let schema = serde_json::from_str::<Value>(SCHEMA)?;
    let schema_validator = jsonschema::draft202012::new(&schema)?;
    for fixture in &corpus.equivalent_messages {
        let canonical = corpus
            .valid_messages
            .iter()
            .find(|candidate| candidate.name == fixture.canonical)
            .ok_or("equivalent fixture references an unknown canonical message")?;
        assert!(matches!(
            (canonical.direction, fixture.direction),
            (Direction::ClientToServer, Direction::ClientToServer)
                | (Direction::ServerToClient, Direction::ServerToClient)
        ));
        let value = serde_json::from_str::<Value>(&fixture.payload)?;
        assert!(
            schema_validator.is_valid(&value),
            "schema rejected equivalent fixture {}",
            fixture.name
        );
        let decoded = decode(fixture.direction, fixture.payload.as_bytes())?;
        assert_eq!(
            decoded,
            decode(canonical.direction, canonical.payload.as_bytes())?,
            "equivalent fixture {}",
            fixture.name
        );
        assert_eq!(
            encode(fixture.direction, &decoded)?,
            frame(canonical.payload.as_bytes())?,
            "canonicalized fixture {}",
            fixture.name
        );
    }
    Ok(())
}

#[test]
fn numeric_refinement_corpus_keeps_server_result_regressions()
-> Result<(), Box<dyn std::error::Error>> {
    let corpus = read_corpus()?;
    for name in [
        "server-protocol-version-integral-decimal",
        "server-protocol-version-integral-exponent",
        "server-protocol-version-binary64-rounded",
        "server-create-geometry-integral-decimal",
        "server-start-geometry-integral-exponent",
    ] {
        let fixture = corpus
            .equivalent_messages
            .iter()
            .find(|fixture| fixture.name == name)
            .ok_or("missing Server numeric-equivalence fixture")?;
        assert!(matches!(fixture.direction, Direction::ServerToClient));
    }

    for (name, boundary) in [
        ("server-protocol-version-negative-zero", Boundary::Schema),
        ("server-protocol-version-fractional", Boundary::Schema),
        (
            "server-protocol-version-number-overflow",
            Boundary::Encoding,
        ),
        ("server-protocol-version-nonfinite", Boundary::Encoding),
        ("server-create-geometry-negative-zero", Boundary::Schema),
        ("server-create-geometry-fractional", Boundary::Schema),
        ("server-create-geometry-unsafe-integer", Boundary::Schema),
        ("server-start-geometry-number-overflow", Boundary::Encoding),
        ("server-start-geometry-nonfinite", Boundary::Encoding),
    ] {
        let fixture = corpus
            .invalid_messages
            .iter()
            .find(|fixture| fixture.name == name)
            .ok_or("missing Server numeric-rejection fixture")?;
        assert!(matches!(fixture.direction, Direction::ServerToClient));
        assert_eq!(fixture.boundary, boundary);
    }
    Ok(())
}

#[test]
fn every_canonical_message_is_rejected_by_the_opposite_direction_decoder()
-> Result<(), Box<dyn std::error::Error>> {
    let corpus = read_corpus()?;
    for fixture in &corpus.valid_messages {
        let encoded = frame(fixture.payload.as_bytes())?;
        let rejected = match fixture.direction {
            Direction::ClientToServer => decode_server_frame(&encoded).is_err(),
            Direction::ServerToClient => decode_client_frame(&encoded).is_err(),
        };
        assert!(rejected, "wrong-direction fixture {}", fixture.name);
    }
    Ok(())
}

#[test]
fn rejects_every_unknown_tag_enum_and_nested_object_field() -> Result<(), Box<dyn std::error::Error>>
{
    let client_payloads = [
        r#"{"kind":"terminal.create","protocolVersion":1,"requestId":"11111111111111111111111111111111","workerConstraint":{"kind":"any","workerId":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},"cwd":null,"startMode":{"kind":"deferred"}}"#,
        r#"{"kind":"terminal.create","protocolVersion":1,"requestId":"11111111111111111111111111111111","workerConstraint":null,"cwd":null,"startMode":{"kind":"later"}}"#,
        r#"{"kind":"terminal.start","protocolVersion":1,"requestId":"22222222222222222222222222222222","terminalCreateRequestId":"11111111111111111111111111111111","geometry":{"columns":80,"rows":24,"cellPixelWidth":9,"cellPixelHeight":18,"pixels":1}}"#,
    ];
    for invalid in client_payloads {
        assert_eq!(
            decode_client_frame(&frame(invalid.as_bytes())?),
            Err(ProtocolError::InvalidPayload)
        );
    }

    let server_payloads = [
        r#"{"kind":"terminal.create.result","protocolVersion":1,"requestId":"11111111111111111111111111111111","outcome":{"kind":"degraded"}}"#,
        r#"{"kind":"terminal.create.result","protocolVersion":1,"requestId":"11111111111111111111111111111111","outcome":{"kind":"accepted","state":{"kind":"starting"}}}"#,
        r#"{"kind":"terminal.create.result","protocolVersion":1,"requestId":"11111111111111111111111111111111","outcome":{"kind":"unavailable","reason":"network"}}"#,
        r#"{"kind":"terminal.create.result","protocolVersion":1,"requestId":"11111111111111111111111111111111","outcome":{"kind":"failed","reason":"worker-failed"}}"#,
        r#"{"kind":"terminal.start.result","protocolVersion":1,"requestId":"11111111111111111111111111111111","outcome":{"kind":"rejected","reason":"missing"}}"#,
        r#"{"kind":"terminal.start.result","protocolVersion":1,"requestId":"11111111111111111111111111111111","outcome":{"kind":"unavailable","reason":"network"}}"#,
        r#"{"kind":"terminal.start.result","protocolVersion":1,"requestId":"11111111111111111111111111111111","outcome":{"kind":"failed","reason":"host-failed"}}"#,
        r#"{"kind":"terminal.start.result","protocolVersion":1,"requestId":"11111111111111111111111111111111","outcome":{"kind":"outcome-unknown","detail":"hidden"}}"#,
    ];
    for invalid in server_payloads {
        assert_eq!(
            decode_server_frame(&frame(invalid.as_bytes())?),
            Err(ProtocolError::InvalidPayload)
        );
    }
    Ok(())
}

#[test]
fn decoded_path_and_geometry_boundaries_match_the_language_neutral_contract()
-> Result<(), Box<dyn std::error::Error>> {
    let corpus = read_corpus()?;
    let mut path_names = BTreeSet::new();
    for fixture in &corpus.working_directory_cases {
        assert!(path_names.insert(fixture.name.as_str()));
        let cwd = format!(
            "{}{}{}",
            fixture.prefix,
            fixture.repeat.repeat(fixture.repeat_count),
            fixture.suffix
        );
        let encoded = create_with_cwd(&cwd)?;
        assert_eq!(
            decode_client_frame(&encoded).is_ok(),
            fixture.valid,
            "working-directory fixture {}",
            fixture.name
        );
        if fixture.name == "worst-case-json-escaping" {
            assert_eq!(cwd.len(), MAXIMUM_WORKING_DIRECTORY_BYTES);
            assert!(encoded.len() - FRAME_HEADER_BYTES > 24 * 1024);
        }
    }

    let mut geometry_names = BTreeSet::new();
    for fixture in &corpus.geometry_cases {
        assert!(geometry_names.insert(fixture.name.as_str()));
        assert_eq!(
            decode_client_frame(&start_with_geometry(&fixture.geometry)?).is_ok(),
            fixture.valid,
            "geometry fixture {}",
            fixture.name
        );
    }
    Ok(())
}

fn read_corpus() -> Result<Corpus, serde_json::Error> {
    let mut corpus: Corpus = serde_json::from_str(CORPUS)?;
    let mut file_transfer: FileTransferCorpus = serde_json::from_str(FILE_TRANSFER_CORPUS)?;
    assert_eq!(file_transfer.contract_version, corpus.contract_version);
    let mut web_pages: WebPagesCorpus = serde_json::from_str(WEB_PAGES_CORPUS)?;
    assert_eq!(web_pages.contract_version, corpus.contract_version);
    corpus
        .valid_messages
        .append(&mut corpus.control_observation_messages);
    corpus
        .valid_messages
        .append(&mut file_transfer.valid_messages);
    corpus.valid_messages.append(&mut web_pages.valid_messages);
    corpus
        .invalid_messages
        .append(&mut file_transfer.invalid_messages);
    corpus.valid_file_records = file_transfer.valid_file_records;
    corpus.invalid_file_records = file_transfer.invalid_file_records;
    Ok(corpus)
}

fn decode(direction: Direction, payload: &[u8]) -> Result<DecodedMessage, ProtocolError> {
    match direction {
        Direction::ClientToServer => {
            decode_client_frame(&frame(payload).map_err(|_error| ProtocolError::InvalidPayload)?)
                .map(DecodedMessage::Client)
        }
        Direction::ServerToClient => {
            decode_server_frame(&frame(payload).map_err(|_error| ProtocolError::InvalidPayload)?)
                .map(DecodedMessage::Server)
        }
    }
}

fn encode(direction: Direction, message: &DecodedMessage) -> Result<Vec<u8>, ProtocolError> {
    match (direction, message) {
        (Direction::ClientToServer, DecodedMessage::Client(message)) => {
            encode_client_frame(message)
        }
        (Direction::ServerToClient, DecodedMessage::Server(message)) => {
            encode_server_frame(message)
        }
        (Direction::ClientToServer, DecodedMessage::Server(_))
        | (Direction::ServerToClient, DecodedMessage::Client(_)) => {
            Err(ProtocolError::InvalidPayload)
        }
    }
}

fn record_coverage(message: &DecodedMessage, reached: &mut BTreeSet<&'static str>) {
    match message {
        DecodedMessage::Client(ClientMessage::TerminalControl(request)) => {
            use orchbee_client_server_protocol::TerminalControlAction as Action;
            reached.insert(match request.action() {
                Action::Observe { .. } => "control-observe",
                Action::Activate { .. } => "control-activate",
                Action::Acquire { .. } => "control-acquire",
                Action::Takeover { .. } => "control-takeover",
                Action::Clear { .. } => "control-clear",
                Action::Reset { .. } => "control-reset",
                Action::Input { .. } => "control-input",
                Action::SemanticInput { .. } => "control-semantic-input",
                Action::Resize { .. } => "control-resize",
                Action::Paste { .. } => "control-paste",
                Action::PasteFile { .. } => "control-paste-file",
                Action::HostColors { .. } => "control-host-colors",
            });
        }
        DecodedMessage::Server(ServerMessage::TerminalControlResult(result)) => {
            use orchbee_client_server_protocol::{
                ControlRejectedReason as Rejected, ControlUnavailableReason as Unavailable,
                TerminalControlOutcome as Outcome,
            };
            reached.insert(match result.outcome() {
                Outcome::Observed { .. } => "control-observed",
                Outcome::Acquired { .. } => "control-acquired",
                Outcome::InputAccepted {} => "control-input-accepted",
                Outcome::Resized { .. } => "control-resized",
                Outcome::Cleared { .. } => "control-cleared",
                Outcome::ResetAccepted { .. } => "control-reset-accepted",
                Outcome::Pasted { .. } => "control-pasted",
                Outcome::HostColorsAccepted {} => "control-host-colors-accepted",
                Outcome::OutcomeUnknown {} => "control-outcome-unknown",
                Outcome::Rejected { reason } => match reason {
                    Rejected::ViewerUnavailable => "control-rejected-viewer-unavailable",
                    Rejected::ControllerBusy => "control-rejected-controller-busy",
                    Rejected::NotController => "control-rejected-not-controller",
                    Rejected::SequenceMismatch => "control-rejected-sequence-mismatch",
                    Rejected::HostRejected => "control-rejected-host-rejected",
                    Rejected::HostClearAlternateScreen => {
                        "control-rejected-host-clear-alternate-screen"
                    }
                    Rejected::HostInputInvalid => "control-rejected-host-input-invalid",
                    Rejected::HostInputLimitExceeded => {
                        "control-rejected-host-input-limit-exceeded"
                    }
                    Rejected::HostInputBackpressure => "control-rejected-host-input-backpressure",
                    Rejected::HostInputUnavailable => "control-rejected-host-input-unavailable",
                },
                Outcome::Unavailable { reason } => match reason {
                    Unavailable::ServerBusy => "control-unavailable-server-busy",
                    Unavailable::TerminalRuntimeUnavailable => {
                        "control-unavailable-terminal-runtime-unavailable"
                    }
                },
            });
        }
        DecodedMessage::Client(ClientMessage::TerminalViewer(request)) => {
            use orchbee_client_server_protocol::{
                TerminalViewerAction, ViewerSelectionCommand, ViewerSelectionGestureAction,
            };
            reached.insert(match request.action() {
                TerminalViewerAction::Attach { .. } => "viewer-attach",
                TerminalViewerAction::AttachBinding { .. } => "viewer-attach-binding",
                TerminalViewerAction::Poll { .. } => "viewer-poll",
                TerminalViewerAction::ReadProcessInfo { .. } => "viewer-read-process-info",
                TerminalViewerAction::FrameApplied { .. } => "viewer-frame-applied",
                TerminalViewerAction::NeedSnapshot { .. } => "viewer-need-snapshot",
                TerminalViewerAction::ReadRows { .. } => "viewer-read-rows",
                TerminalViewerAction::SetProjectionDemand { .. } => "viewer-set-projection-demand",
                TerminalViewerAction::SetHistoryDemand { .. } => "viewer-set-history-demand",
                TerminalViewerAction::ReadViewportRows { .. } => "viewer-read-viewport-rows",
                TerminalViewerAction::RowsApplied { .. } => "viewer-rows-applied",
                TerminalViewerAction::HistoryObserved { .. } => "viewer-history-observed",
                TerminalViewerAction::SelectionGesture { gesture, .. } => match gesture {
                    ViewerSelectionGestureAction::Start { .. } => "viewer-selection-gesture-start",
                    ViewerSelectionGestureAction::Update { .. } => {
                        "viewer-selection-gesture-update"
                    }
                    ViewerSelectionGestureAction::End { .. } => "viewer-selection-gesture-end",
                    ViewerSelectionGestureAction::Cancel => "viewer-selection-gesture-cancel",
                },
                TerminalViewerAction::SelectionCommand { command, .. } => match command {
                    ViewerSelectionCommand::Clear => "viewer-selection-command-clear",
                    ViewerSelectionCommand::SelectAll => "viewer-selection-command-select-all",
                    ViewerSelectionCommand::SetRange { .. } => "viewer-selection-command-set-range",
                    ViewerSelectionCommand::SelectOutput { .. } => {
                        "viewer-selection-command-select-output"
                    }
                },
                TerminalViewerAction::SelectionExport { .. } => "viewer-selection-export",
                TerminalViewerAction::SelectionExportChunkApplied { .. } => {
                    "viewer-selection-export-chunk-applied"
                }
                TerminalViewerAction::SelectionExportCancel { .. } => {
                    "viewer-selection-export-cancel"
                }
                TerminalViewerAction::Detach { .. } => "viewer-detach",
            });
        }
        DecodedMessage::Server(ServerMessage::TerminalViewerResult(result)) => {
            use orchbee_client_server_protocol::{
                TerminalViewerOutcome, ViewerRejectedReason, ViewerRowsRejectedReason,
                ViewerUnavailableReason,
            };
            reached.insert(match result.outcome() {
                TerminalViewerOutcome::Attached { .. } => "viewer-attached",
                TerminalViewerOutcome::Empty {} => "viewer-empty",
                TerminalViewerOutcome::FeedbackAccepted {} => "viewer-feedback-accepted",
                TerminalViewerOutcome::Detached {} => "viewer-detached",
                TerminalViewerOutcome::Rejected { reason } => match reason {
                    ViewerRejectedReason::AlreadyAttached => "viewer-rejected-already-attached",
                    ViewerRejectedReason::TerminalUnavailable => {
                        "viewer-rejected-terminal-unavailable"
                    }
                    ViewerRejectedReason::FeedbackMismatch => "viewer-rejected-feedback-mismatch",
                    ViewerRejectedReason::HostRejected => "viewer-rejected-host-rejected",
                },
                TerminalViewerOutcome::RowsRejected { reason } => match reason {
                    ViewerRowsRejectedReason::StaleRevision => {
                        "viewer-rows-rejected-stale-revision"
                    }
                    ViewerRowsRejectedReason::StaleGeneration => {
                        "viewer-rows-rejected-stale-generation"
                    }
                    ViewerRowsRejectedReason::HistoryEvicted => {
                        "viewer-rows-rejected-history-evicted"
                    }
                    ViewerRowsRejectedReason::MissingResource => {
                        "viewer-rows-rejected-missing-resource"
                    }
                    ViewerRowsRejectedReason::InvalidField => "viewer-rows-rejected-invalid-field",
                    ViewerRowsRejectedReason::InvalidAcknowledgement => {
                        "viewer-rows-rejected-invalid-acknowledgement"
                    }
                    ViewerRowsRejectedReason::LimitExceeded => {
                        "viewer-rows-rejected-limit-exceeded"
                    }
                    ViewerRowsRejectedReason::ResourceExhausted => {
                        "viewer-rows-rejected-resource-exhausted"
                    }
                    ViewerRowsRejectedReason::InvalidPhase => "viewer-rows-rejected-invalid-phase",
                },
                TerminalViewerOutcome::Unavailable { reason } => match reason {
                    ViewerUnavailableReason::ServerBusy => "viewer-unavailable-server-busy",
                    ViewerUnavailableReason::TerminalRuntimeUnavailable => {
                        "viewer-unavailable-terminal-runtime"
                    }
                    ViewerUnavailableReason::WorkbenchUnavailable => "viewer-unavailable-workbench",
                },
                TerminalViewerOutcome::Record(_) => "viewer-binary-record",
            });
        }
        DecodedMessage::Client(ClientMessage::TerminalCreate(request)) => {
            reached.insert("message-terminal-create");
            match request.worker_constraint() {
                Some(WorkerConstraint::Exact { worker_id: _ }) => {
                    reached.insert("create-request-worker-exact");
                }
                None => {
                    reached.insert("create-request-worker-null");
                }
            }
            reached.insert(if request.cwd().is_some() {
                "create-request-cwd-value"
            } else {
                "create-request-cwd-null"
            });
            reached.insert(match request.start_mode() {
                StartMode::Immediate { geometry: _ } => "create-request-immediate",
                StartMode::Deferred => "create-request-deferred",
            });
        }
        DecodedMessage::Client(ClientMessage::TerminalStart(_request)) => {
            reached.insert("message-terminal-start");
        }
        DecodedMessage::Server(ServerMessage::TerminalCreateResult(result)) => {
            reached.insert("message-terminal-create-result");
            reached.insert(match result.outcome() {
                CreateOutcome::Accepted {
                    state: CreateAcceptedState::AwaitingStart,
                } => "create-accepted-awaiting-start",
                CreateOutcome::Accepted {
                    state: CreateAcceptedState::Started { geometry: _ },
                } => "create-accepted-started",
                CreateOutcome::Rejected {
                    reason: CreateRejectedReason::NotAuthorized,
                } => "create-rejected-not-authorized",
                CreateOutcome::Rejected {
                    reason: CreateRejectedReason::WorkerConstraintUnsatisfied,
                } => "create-rejected-worker-constraint-unsatisfied",
                CreateOutcome::Rejected {
                    reason: CreateRejectedReason::CwdNotAccepted,
                } => "create-rejected-cwd-not-accepted",
                CreateOutcome::Rejected {
                    reason: CreateRejectedReason::LaunchRequestTooLarge,
                } => "create-rejected-launch-request-too-large",
                CreateOutcome::Unavailable {
                    reason: CreateUnavailableReason::NoCompatibleWorker,
                } => "create-unavailable-no-compatible-worker",
                CreateOutcome::Unavailable {
                    reason: CreateUnavailableReason::TerminalRuntimeUnavailable,
                } => "create-unavailable-terminal-runtime-unavailable",
                CreateOutcome::Unavailable {
                    reason: CreateUnavailableReason::ServerBusy,
                } => "create-unavailable-server-busy",
                CreateOutcome::Failed {
                    reason: CreateFailureReason::TerminalCreateFailed,
                } => "create-failed-terminal-create-failed",
                CreateOutcome::OutcomeUnknown => "create-outcome-unknown",
            });
        }
        DecodedMessage::Server(ServerMessage::TerminalStartResult(result)) => {
            reached.insert("message-terminal-start-result");
            reached.insert(match result.outcome() {
                StartOutcome::Accepted {
                    geometry: _,
                    transition: StartTransition::Started,
                } => "start-accepted-started",
                StartOutcome::Accepted {
                    geometry: _,
                    transition: StartTransition::AlreadyStarted,
                } => "start-accepted-already-started",
                StartOutcome::Rejected {
                    reason: StartRejectedReason::NotAuthorized,
                } => "start-rejected-not-authorized",
                StartOutcome::Rejected {
                    reason: StartRejectedReason::TerminalCreateUnavailable,
                } => "start-rejected-terminal-create-unavailable",
                StartOutcome::Rejected {
                    reason: StartRejectedReason::TerminalNotAwaitingStart,
                } => "start-rejected-terminal-not-awaiting-start",
                StartOutcome::Rejected {
                    reason: StartRejectedReason::GeometryConflict,
                } => "start-rejected-geometry-conflict",
                StartOutcome::Unavailable {
                    reason: StartUnavailableReason::TerminalRuntimeUnavailable,
                } => "start-unavailable-terminal-runtime-unavailable",
                StartOutcome::Unavailable {
                    reason: StartUnavailableReason::ServerBusy,
                } => "start-unavailable-server-busy",
                StartOutcome::Failed {
                    reason: StartFailureReason::TerminalStartFailed,
                } => "start-failed-terminal-start-failed",
                StartOutcome::OutcomeUnknown => "start-outcome-unknown",
            });
        }
        DecodedMessage::Client(ClientMessage::TerminalSend(request)) => {
            use orchbee_client_server_protocol::SendRecord;
            reached.insert("message-terminal-send");
            if request.precondition()
                == orchbee_client_server_protocol::SendPrecondition::IdlePrompt
            {
                reached.insert("send-precondition-idle-prompt");
            }
            for record in request.records().iter() {
                reached.insert(match record {
                    SendRecord::Text(input) => {
                        if input.enter() {
                            "send-payload-text-enter"
                        } else {
                            "send-payload-text-plain"
                        }
                    }
                    SendRecord::Stroke(_) => "send-payload-stroke",
                    SendRecord::Bytes { .. } => "send-payload-bytes",
                    SendRecord::Paste { .. } => "send-payload-paste",
                });
            }
        }
        DecodedMessage::Server(ServerMessage::TerminalSendResult(result)) => {
            use orchbee_client_server_protocol::{SendCleanupStatus, TerminalSendOutcome};
            reached.insert("message-terminal-send-result");
            reached.insert(if result.target().is_some() {
                "send-target-present"
            } else {
                "send-target-absent"
            });
            let outcome = result.outcome();
            reached.insert(match outcome {
                TerminalSendOutcome::Accepted { .. } => "send-accepted",
                TerminalSendOutcome::Rejected { .. } => "send-rejected",
                TerminalSendOutcome::Unavailable { .. } => "send-unavailable",
                TerminalSendOutcome::OutcomeUnknown { .. } => "send-outcome-unknown",
            });
            if let TerminalSendOutcome::Rejected {
                reason: orchbee_client_server_protocol::SendRejectedReason::PromptUnconfirmed(_),
                ..
            } = outcome
            {
                reached.insert("send-rejected-prompt-unconfirmed");
            }
            let cleanup = match outcome {
                TerminalSendOutcome::Accepted { cleanup, .. }
                | TerminalSendOutcome::Rejected { cleanup, .. }
                | TerminalSendOutcome::Unavailable { cleanup, .. }
                | TerminalSendOutcome::OutcomeUnknown { cleanup, .. } => *cleanup,
            };
            reached.insert(match cleanup {
                SendCleanupStatus::NotNeeded => "send-cleanup-not-needed",
                SendCleanupStatus::Confirmed => "send-cleanup-confirmed",
                SendCleanupStatus::Unconfirmed => "send-cleanup-unconfirmed",
            });
        }
        DecodedMessage::Client(ClientMessage::TerminalLaunchRead(_)) => {
            reached.insert("message-terminal-launch-read");
        }
        DecodedMessage::Server(ServerMessage::TerminalLaunchReadResult(result)) => {
            use orchbee_client_server_protocol::{
                TerminalLaunchReadOutcome, TerminalLaunchReadUnavailableReason, TerminalLaunchState,
            };
            reached.insert("message-terminal-launch-read-result");
            match result.outcome() {
                TerminalLaunchReadOutcome::Found { launch, .. } => {
                    reached.insert("launch-read-found");
                    reached.insert(match launch.state() {
                        TerminalLaunchState::Creating => "launch-state-creating",
                        TerminalLaunchState::AwaitingStart => "launch-state-awaiting-start",
                        TerminalLaunchState::Starting => "launch-state-starting",
                        TerminalLaunchState::Started => "launch-state-started",
                        TerminalLaunchState::Unknown => "launch-state-unknown",
                        TerminalLaunchState::Unavailable => "launch-state-unavailable",
                        TerminalLaunchState::NotTracked => "launch-state-not-tracked",
                    });
                }
                TerminalLaunchReadOutcome::NotFound => {
                    reached.insert("launch-read-not-found");
                }
                TerminalLaunchReadOutcome::Unavailable {
                    reason: TerminalLaunchReadUnavailableReason::ServerBusy,
                } => {
                    reached.insert("launch-read-unavailable-server-busy");
                }
            }
        }
        DecodedMessage::Client(ClientMessage::TerminalFile(request)) => {
            reached.insert(
                if request.offset() + request.content().len() as u64 == request.size() {
                    "file-chunk-completing"
                } else {
                    "file-chunk-partial"
                },
            );
        }
        DecodedMessage::Server(ServerMessage::TerminalFileResult(result)) => {
            use orchbee_client_server_protocol::{
                FilePathStyle, TerminalFileFailedReason as Failed, TerminalFileOutcome as Outcome,
                TerminalFileRejectedReason as Rejected,
                TerminalFileUnavailableReason as Unavailable,
            };
            reached.insert(match result.outcome() {
                Outcome::Accepted {} => "file-accepted",
                Outcome::Stored {
                    path_style: FilePathStyle::Posix,
                    ..
                } => "file-stored-posix",
                Outcome::Stored {
                    path_style: FilePathStyle::Windows,
                    ..
                } => "file-stored-windows",
                Outcome::Rejected {
                    reason: Rejected::ViewerUnavailable,
                } => "file-rejected-viewer-unavailable",
                Outcome::Rejected {
                    reason: Rejected::OutOfOrder,
                } => "file-rejected-out-of-order",
                Outcome::Failed {
                    reason: Failed::NoSpace,
                } => "file-failed-no-space",
                Outcome::Failed {
                    reason: Failed::NotWritten,
                } => "file-failed-not-written",
                Outcome::Unavailable {
                    reason: Unavailable::ServerBusy,
                } => "file-unavailable-server-busy",
                Outcome::Unavailable {
                    reason: Unavailable::TerminalRuntimeUnavailable,
                } => "file-unavailable-terminal-runtime-unavailable",
                Outcome::OutcomeUnknown {} => "file-outcome-unknown",
            });
        }
    }
}

fn frame(payload: &[u8]) -> Result<Vec<u8>, Box<dyn std::error::Error>> {
    if payload.len() > MAXIMUM_FRAME_PAYLOAD_BYTES {
        return Err("payload exceeds OBCS frame limit".into());
    }
    let payload_length = u16::try_from(payload.len())?;
    let mut encoded = Vec::with_capacity(FRAME_HEADER_BYTES + payload.len());
    encoded.extend_from_slice(&FRAME_MAGIC);
    encoded.extend_from_slice(&FRAME_VERSION.to_be_bytes());
    encoded.extend_from_slice(&payload_length.to_be_bytes());
    encoded.extend_from_slice(payload);
    Ok(encoded)
}

fn payload(frame: &[u8]) -> Result<&[u8], Box<dyn std::error::Error>> {
    frame
        .get(FRAME_HEADER_BYTES..)
        .ok_or_else(|| "frame has no payload boundary".into())
}

fn create_with_cwd(cwd: &str) -> Result<Vec<u8>, Box<dyn std::error::Error>> {
    let value = serde_json::json!({
        "kind": "terminal.create",
        "protocolVersion": 1,
        "requestId": "11111111111111111111111111111111",
        "workerConstraint": null,
        "cwd": cwd,
        "startMode": { "kind": "deferred" }
    });
    frame(&serde_json::to_vec(&value)?)
}

fn start_with_geometry(geometry: &Value) -> Result<Vec<u8>, Box<dyn std::error::Error>> {
    let message = serde_json::json!({
        "kind": "terminal.start",
        "protocolVersion": 1,
        "requestId": "22222222222222222222222222222222",
        "terminalCreateRequestId": "11111111111111111111111111111111",
        "geometry": geometry.clone()
    });
    frame(&serde_json::to_vec(&message)?)
}
