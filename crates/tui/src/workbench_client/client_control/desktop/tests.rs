use super::{
    DesktopFocus, DesktopFocusOutcome, DesktopPeekOutcome, Listing, PeekStep, listing, peek_step,
    submitted,
};
use orchbee_workbench_protocol::{
    ClientKind, ClientViewAction, ClientViewAvailability, ClientViewOutcome, ClientViewRecord,
    ClientViewSequence, ProtocolVersion, SessionId, WorkbenchClientId, WorkbenchClientViewRequest,
    WorkbenchContentId, WorkbenchPanelId, WorkbenchRequest, WorkbenchRequestId, WorkbenchResponse,
    WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId, parse_workbench_response,
    serialize_workbench_request,
};
use serde_json::Value;

const CONTENT_FOCUS: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../schemas/workbench/v1/workbench-client-view-content-focus-conformance-v1.json"
));

const PEEK: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../schemas/workbench/v1/workbench-client-view-peek-conformance-v1.json"
));

fn case(corpus: &str, name: &str) -> Value {
    let corpus: Value = serde_json::from_str(corpus).unwrap();
    corpus["valid"]
        .as_array()
        .unwrap()
        .iter()
        .find(|case| case["name"] == name)
        .unwrap_or_else(|| panic!("no corpus case {name}"))["document"]
        .clone()
}

/// A Client view record of `kind` named `client`, from the shared corpus's listed records.
fn record(
    client: &str,
    kind: Option<ClientKind>,
    availability: ClientViewAvailability,
) -> ClientViewRecord {
    let listed = case(
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-client-view-client-kind-conformance-v1.json"
        )),
        "listed-kinds",
    );
    let Ok(WorkbenchResponse::ClientView(result)) =
        parse_workbench_response(&serde_json::to_vec(&listed).unwrap())
    else {
        panic!("listed-kinds is no Client view result");
    };
    let ClientViewOutcome::Listed { mut clients } = result.outcome else {
        panic!("listed-kinds lists no Clients");
    };
    let mut record = clients.remove(0);
    record.client_id = WorkbenchClientId::parse(client).unwrap();
    record.client_kind = kind;
    record.availability = availability;
    record.view_revision = ClientViewSequence::new(2).unwrap();
    record
}

#[test]
fn a_content_focus_goes_to_the_current_desktop_window_at_its_last_view_revision() {
    let focus = DesktopFocus {
        terminal_context_id: WorkbenchTerminalContextId::parse("00000000000000000000000000000004")
            .unwrap(),
        tab_id: WorkbenchTabId::parse("00000000000000000000000000000005").unwrap(),
        panel_id: WorkbenchPanelId::parse("00000000000000000000000000000006").unwrap(),
        content_id: WorkbenchContentId::parse("33333333333333333333333333333333").unwrap(),
        revision: WorkbenchRevision::new(12),
    };
    let operation = WorkbenchRequestId::parse("00000000000000000000000000000003").unwrap();
    let tui = record(
        "00000000000000000000000000000008",
        Some(ClientKind::Tui),
        ClientViewAvailability::Current,
    );
    let stale = record(
        "00000000000000000000000000000009",
        Some(ClientKind::Desktop),
        ClientViewAvailability::Stale,
    );
    let unnamed = record(
        "0000000000000000000000000000000a",
        None,
        ClientViewAvailability::Current,
    );
    let desktop = record(
        "00000000000000000000000000000007",
        Some(ClientKind::Desktop),
        ClientViewAvailability::Current,
    );
    assert_eq!(
        focus.control(
            &[tui.clone(), stale.clone(), unnamed.clone()],
            operation.clone()
        ),
        None,
        "a TUI, a stale Desktop window and a Client naming no kind take no content focus"
    );
    let control = focus
        .control(&[tui, stale, unnamed, desktop], operation)
        .unwrap();
    let request = WorkbenchClientViewRequest {
        protocol_version: ProtocolVersion,
        request_id: WorkbenchRequestId::parse("00000000000000000000000000000001").unwrap(),
        session_id: SessionId::parse("00000000000000000000000000000002").unwrap(),
        action: ClientViewAction::Submit {
            command: Box::new(control),
        },
    };
    let encoded = serialize_workbench_request(&WorkbenchRequest::ClientView(request)).unwrap();
    assert_eq!(
        serde_json::from_slice::<Value>(&encoded).unwrap(),
        case(CONTENT_FOCUS, "submit-content-focus")
    );
}

#[test]
fn a_listing_names_every_file_a_listed_client_holds_unsaved() {
    let listed = case(
        include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../schemas/workbench/v1/workbench-client-view-unsaved-contents-conformance-v1.json"
        )),
        "listed-unsaved-contents",
    );
    let Ok(WorkbenchResponse::ClientView(result)) =
        parse_workbench_response(&serde_json::to_vec(&listed).unwrap())
    else {
        panic!("listed-unsaved-contents is no Client view result");
    };
    let ClientViewOutcome::Listed { clients } = result.outcome else {
        panic!("listed-unsaved-contents lists no Clients");
    };
    assert_eq!(
        listing(&clients),
        Listing {
            desktop: true,
            unsaved: vec![WorkbenchContentId::parse("0000000000000000000000000000000e").unwrap()]
                .into_boxed_slice(),
        }
    );
    let unsaved = clients[0].clone();
    assert_eq!(
        listing(&[unsaved.clone(), unsaved]).unsaved.len(),
        1,
        "two windows holding one file name it once"
    );
}

#[test]
fn a_content_focus_the_server_refuses_at_submit_reports_failure() {
    let answer = |name| {
        let Ok(WorkbenchResponse::ClientView(result)) =
            parse_workbench_response(&serde_json::to_vec(&case(CONTENT_FOCUS, name)).unwrap())
        else {
            panic!("{name} is no Client view result");
        };
        submitted(&result.outcome)
    };
    assert_eq!(answer("content-focus-queued"), DesktopFocusOutcome::Sent);
    assert_eq!(answer("content-focus-delivered"), DesktopFocusOutcome::Sent);
    assert_eq!(
        answer("content-focus-rejected-unsupported"),
        DesktopFocusOutcome::Failed,
        "a Desktop window that did not negotiate the Area commands cannot take it"
    );
}

#[test]
fn a_peek_waits_for_the_desktop_window_and_reads_its_answer() {
    let answer = |corpus, name| {
        let Ok(WorkbenchResponse::ClientView(result)) =
            parse_workbench_response(&serde_json::to_vec(&case(corpus, name)).unwrap())
        else {
            panic!("{name} is no Client view result");
        };
        peek_step(&result.outcome)
    };
    assert!(
        matches!(
            answer(CONTENT_FOCUS, "content-focus-queued"),
            PeekStep::Waiting(_)
        ),
        "an operation the window has not taken yet is followed"
    );
    assert_eq!(
        answer(PEEK, "peek-opened"),
        PeekStep::Ended(DesktopPeekOutcome::Opened)
    );
    assert_eq!(
        answer(PEEK, "peek-rejected-peek-busy"),
        PeekStep::Ended(DesktopPeekOutcome::Busy),
        "a Peek the person is using is not a failure: closing it there lets the page in"
    );
    assert_eq!(
        answer(PEEK, "peek-rejected-unsupported"),
        PeekStep::Ended(DesktopPeekOutcome::Failed)
    );
}
