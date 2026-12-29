//! The page operations: one read, image, input, navigation, wait or debug connection on one page,
//! which the Desktop showing the Session runs within the command's timeout. The caller's terminal
//! is the operator whose element references a read hands out. An action whose answer is lost on
//! the way is reported as unknown and never sent again; a read changes nothing.

use super::{address, answer, listing, refusal, registry};
use crate::{
    cli::{
        Failure, FailureKind, Output,
        caller_context::CallerTerminal,
        command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch,
        execution, failure_output, output, query,
        schema_export::{PublishFailure, publish},
        stage_reason_details,
    },
    cli_text::CliText,
    invocation::{
        BrowserNavigation, BrowserOperation, OutputFormat, PageCommand,
        grammar::schemas::BROWSER_FAILURE_ID,
    },
    local_client::MetadataExchangeReason,
    localization::Locale,
};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use orchbee_connection_handshake::WORKBENCH_LOCAL_PAGES;
use orchbee_workbench_protocol::{
    PageCaller, PageElement, PageElementCause, PageInput, PageNavigation, PageOperation,
    PageOperationFailure, PageOperationOutcome, PageOperationRequest, PageRaised, PageReadSource,
    PageWaitCondition, ProtocolVersion, TerminalPresentationId, WebContentAddress,
    WorkbenchContentId,
};
use serde_json::{Map, Value, json};
use std::time::{Duration, Instant};

/// The most the command spends reading the Session's layout and pages before the operation.
const READ_BUDGET: Duration = Duration::from_secs(5);
/// How much longer than its timeout the command waits for the answer, which the Session gives
/// once the timeout passed.
const ANSWER_GRACE: Duration = Duration::from_secs(1);

pub(super) fn run(command: &PageCommand, format: OutputFormat, locale: Locale) -> Output {
    // An address to go to is completed before anything reaches the Session.
    let operation = match protocol_operation(&command.operation) {
        Some(operation) => operation,
        None => {
            return failure_output(
                refusal(FailureKind::Rejected, "url-invalid"),
                Some(format),
                locale,
            );
        }
    };
    let capability = if command.operation.reads() {
        execution::Capability::WorkbenchInspection
    } else {
        execution::Capability::WorkbenchMutation
    };
    let budget = READ_BUDGET + Duration::from_millis(u64::from(command.timeout_ms)) + ANSWER_GRACE;
    let BrowserOperation::Screenshot { output: path } = &command.operation else {
        return answer(
            capability,
            budget,
            (format, locale),
            |deadline, signals| {
                operate(command, operation, deadline, signals).map(|operated| operated.document)
            },
            |text, document| text.cli_browser_operated(document),
        );
    };
    // The image is written on this machine once the page gave it, and reported only then.
    let mut image = None;
    let answered = answer(
        capability,
        budget,
        (format, locale),
        |deadline, signals| {
            let operated = operate(command, operation, deadline, signals)?;
            image = operated.image;
            Ok(operated.document)
        },
        |text, document| text.cli_browser_operated(document),
    );
    match image {
        Some(image) if answered.status == 0 => {
            match publish(std::path::Path::new(path), &image.bytes, "screenshot") {
                Ok(()) => answered,
                Err(error) => Output {
                    finalization: answered.finalization,
                    ..write_failed(path, &error, image, format, locale)
                },
            }
        }
        _ => answered,
    }
}

/// What an operation answered: its document, and the image a screenshot gave.
struct Operated {
    document: Value,
    image: Option<Image>,
}

/// A screenshot's image, with what the page raised meanwhile and where the answer came from.
struct Image {
    bytes: Vec<u8>,
    raised: Vec<PageRaised>,
    source: Value,
}

/// The operation the Session runs; `None` for an address no page can open.
fn protocol_operation(operation: &BrowserOperation) -> Option<PageOperation> {
    Some(match operation {
        BrowserOperation::Read(source) => PageOperation::Read { source: *source },
        BrowserOperation::Screenshot { .. } => PageOperation::Screenshot {},
        BrowserOperation::Send(input) => PageOperation::Send {
            input: input.clone(),
        },
        BrowserOperation::Navigate(navigation) => PageOperation::Navigate {
            to: match navigation {
                BrowserNavigation::Url(url) => match address::complete(url)? {
                    WebContentAddress::Web(url) => PageNavigation::Url { url },
                    WebContentAddress::File(file_url) => PageNavigation::File { file_url },
                },
                BrowserNavigation::Back => PageNavigation::Back {},
                BrowserNavigation::Forward => PageNavigation::Forward {},
                BrowserNavigation::Reload => PageNavigation::Reload {},
            },
        },
        BrowserOperation::Wait(until) => PageOperation::Wait {
            until: until.clone(),
        },
        BrowserOperation::CdpStart => PageOperation::CdpStart {},
        BrowserOperation::CdpClose => PageOperation::CdpClose {},
    })
}

fn operate(
    command: &PageCommand,
    operation: PageOperation,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Operated, Failure> {
    let internal = || Failure::new(FailureKind::InternalFailure);
    let caller = CallerTerminal::read_optional(|name| std::env::var_os(name))?;
    let read_by = deadline.min(Instant::now() + READ_BUDGET);
    signals.check_before(read_by)?;
    let connected = query::stream_snapshot(read_by, signals.poll_fd());
    signals.check_before(read_by)?;
    let (mut client, snapshot) = connected?;
    if operation.names_local_pages() && !client.server_serves(WORKBENCH_LOCAL_PAGES) {
        return Err(Failure::new(FailureKind::Incompatible)
            .details(stage_reason_details("capability", WORKBENCH_LOCAL_PAGES)));
    }
    let registry = registry(&mut client, &snapshot, read_by, signals)?;
    let pages = listing::pages(&snapshot, registry.as_ref());
    let page = listing::resolve(&snapshot, &pages, &command.page)?;
    // The caller's own terminal reads and acts as one operator. A caller this Session holds no
    // terminal for, one of another Session's or one that closed, operates as an outside caller.
    let caller = caller
        .and_then(|caller| caller.row(&snapshot))
        .map(|row| {
            TerminalPresentationId::parse(&row.presentation_id)
                .map(|presentation_id| PageCaller { presentation_id })
                .map_err(|_| internal())
        })
        .transpose()?;
    let request = PageOperationRequest {
        protocol_version: ProtocolVersion,
        request_id: query::request_id()?,
        session_id: snapshot.session_id.clone(),
        content_id: WorkbenchContentId::parse(page.content_id).map_err(|_| internal())?,
        caller,
        timeout_ms: command.timeout_ms,
        operation,
    };
    let source = json!({
        "kind": "page-operation",
        "sessionId": request.session_id,
        "requestId": request.request_id,
    });
    let subject = (
        page.content_id.to_owned(),
        crate::invocation::handles::content(page.content_id),
    );
    let reads = request.operation.reads();
    let answer_by = deadline
        .min(Instant::now() + Duration::from_millis(u64::from(command.timeout_ms)) + ANSWER_GRACE);
    signals.check_before(answer_by)?;
    let reply = client.page_operation(request.clone(), answer_by, signals.poll_fd());
    drop(client);
    let result = reply.map_err(|error| lost(error.submitted, error.reason, reads))?;
    if let PageOperationOutcome::Failed { reason, cause } = result.outcome {
        return Err(failed(reason, cause, &result.raised).source(source));
    }
    let raised = &result.raised;
    let head = |schema: &str, mut fields: Map<String, Value>| {
        fields.insert("contentId".to_owned(), json!(subject.0));
        fields.insert("handle".to_owned(), json!(subject.1));
        fields.insert("raised".to_owned(), json!(raised));
        json!({
            "schema": schema,
            "version": 1,
            "source": source,
            "result": fields,
        })
    };
    let fields = |pairs: Vec<(&str, Value)>| {
        pairs
            .into_iter()
            .map(|(key, value)| (key.to_owned(), value))
            .collect::<Map<_, _>>()
    };
    let document = match (&request.operation, result.outcome) {
        (
            PageOperation::Read { source: kind },
            PageOperationOutcome::Snapshot { load_id, text }
            | PageOperationOutcome::Text { load_id, text },
        ) => head(
            "orchbee.browser.read",
            fields(vec![
                ("source", json!(kind)),
                ("loadId", json!(load_id)),
                ("text", json!(text.as_str())),
                ("entries", Value::Null),
            ]),
        ),
        (PageOperation::Read { .. }, PageOperationOutcome::Console { load_id, entries }) => head(
            "orchbee.browser.read",
            fields(vec![
                ("source", json!(PageReadSource::Console)),
                ("loadId", json!(load_id)),
                ("text", Value::Null),
                ("entries", json!(entries)),
            ]),
        ),
        (
            PageOperation::Screenshot {},
            PageOperationOutcome::Screenshot {
                load_id,
                media_type,
                width,
                height,
                data_base64,
            },
        ) => {
            let bytes = STANDARD
                .decode(data_base64)
                .map_err(|_| Failure::new(FailureKind::ProtocolInvalid))?;
            let BrowserOperation::Screenshot { output: path } = &command.operation else {
                return Err(internal());
            };
            let document = head(
                "orchbee.browser.screenshot",
                fields(vec![
                    ("loadId", json!(load_id)),
                    ("path", json!(path)),
                    ("mediaType", json!(media_type)),
                    ("width", json!(width)),
                    ("height", json!(height)),
                    ("bytes", json!(bytes.len())),
                ]),
            );
            return Ok(Operated {
                document,
                image: Some(Image {
                    bytes,
                    raised: result.raised,
                    source,
                }),
            });
        }
        (PageOperation::Send { input }, PageOperationOutcome::Done {}) => head(
            "orchbee.browser.send",
            fields(vec![("input", input_json(input))]),
        ),
        (PageOperation::Navigate { to }, PageOperationOutcome::Done {}) => head(
            "orchbee.browser.navigate",
            fields(vec![(
                "to",
                match to {
                    PageNavigation::Url { url } => json!({"kind": "url", "url": url.as_str()}),
                    PageNavigation::File { file_url } => {
                        json!({"kind": "url", "url": file_url.as_str()})
                    }
                    PageNavigation::Back {} => json!({"kind": "back"}),
                    PageNavigation::Forward {} => json!({"kind": "forward"}),
                    PageNavigation::Reload {} => json!({"kind": "reload"}),
                },
            )]),
        ),
        (PageOperation::Wait { until }, PageOperationOutcome::Done {}) => head(
            "orchbee.browser.wait",
            fields(vec![(
                "until",
                match until {
                    PageWaitCondition::Load {} => json!({"kind": "load"}),
                    PageWaitCondition::Text { text } => {
                        json!({"kind": "text", "text": text.as_str()})
                    }
                    PageWaitCondition::Url { pattern } => {
                        json!({"kind": "url", "pattern": pattern.as_str()})
                    }
                },
            )]),
        ),
        (PageOperation::CdpStart {}, PageOperationOutcome::DebugConnection { endpoint, token }) => {
            // The relay takes its token in the address's first path segment or as a Bearer
            // header; a tool that drops an HTTP address's path takes the header.
            let origin = endpoint
                .as_str()
                .trim_start_matches("ws://")
                .split('/')
                .next()
                .unwrap_or_default();
            head(
                "orchbee.browser.cdp",
                fields(vec![
                    ("outcome", json!("started")),
                    (
                        "connection",
                        json!({
                            "endpoint": endpoint.as_str(),
                            "httpEndpoint": format!("http://{origin}"),
                            "token": token.as_str(),
                            "headers": {"Authorization": format!("Bearer {}", token.as_str())},
                        }),
                    ),
                ]),
            )
        }
        (PageOperation::CdpClose {}, PageOperationOutcome::Done {}) => head(
            "orchbee.browser.cdp",
            fields(vec![
                ("outcome", json!("closed")),
                ("connection", Value::Null),
            ]),
        ),
        // The exchange admits only the outcomes its operation answers with.
        _ => return Err(Failure::new(FailureKind::ProtocolInvalid)),
    };
    Ok(Operated {
        document,
        image: None,
    })
}

/// An input as the receipt names it: never the text it typed.
fn input_json(input: &PageInput) -> Value {
    let reference = |element: &PageElement| json!(format!("e{}", element.value()));
    let (kind, element, key, direction) = match input {
        PageInput::Click { element } => ("click", Some(element), None, None),
        PageInput::Fill { element, .. } => ("fill", Some(element), None, None),
        PageInput::Type { element, .. } => ("type", element.as_ref(), None, None),
        PageInput::Key { element, key } => ("key", element.as_ref(), Some(key.as_str()), None),
        PageInput::Hover { element } => ("hover", Some(element), None, None),
        PageInput::Select { element, .. } => ("select", Some(element), None, None),
        PageInput::Scroll { element, direction } => {
            ("scroll", element.as_ref(), None, Some(json!(direction)))
        }
    };
    json!({
        "kind": kind,
        "element": element.map_or(Value::Null, reference),
        "key": key,
        "direction": direction,
    })
}

/// A lost exchange: an action that may have reached the page is unknown, and is not sent again.
fn lost(submitted: bool, reason: MetadataExchangeReason, reads: bool) -> Failure {
    if submitted && !reads {
        return refusal(FailureKind::OutcomeUnknown, "outcome-unknown");
    }
    Failure::new(match reason {
        MetadataExchangeReason::ConnectionUnavailable => FailureKind::ServiceUnavailable,
        MetadataExchangeReason::Encoding => FailureKind::InternalFailure,
        MetadataExchangeReason::Deadline | MetadataExchangeReason::ResponseDeadline => {
            FailureKind::Timeout
        }
        MetadataExchangeReason::Correlation | MetadataExchangeReason::Protocol => {
            FailureKind::ProtocolInvalid
        }
        _ => FailureKind::TransportLoss,
    })
}

/// Why the page did not give the operation's result, with what it raised meanwhile.
fn failed(
    reason: PageOperationFailure,
    cause: Option<PageElementCause>,
    raised: &[PageRaised],
) -> Failure {
    let (kind, token) = match reason {
        PageOperationFailure::ContentUnavailable => (FailureKind::NotFound, "content-unavailable"),
        PageOperationFailure::ElementStale => (FailureKind::Rejected, "element-stale"),
        PageOperationFailure::AuthRequired => (FailureKind::Rejected, "auth-required"),
        PageOperationFailure::PageUnsaved => (FailureKind::Rejected, "page-unsaved"),
        PageOperationFailure::PageFailed => (FailureKind::Rejected, "page-failed"),
        PageOperationFailure::ElementNotActionable => {
            (FailureKind::Rejected, "element-not-actionable")
        }
        PageOperationFailure::InputInvalid => (FailureKind::Rejected, "input-invalid"),
        PageOperationFailure::DialogOpen => (FailureKind::Rejected, "dialog-open"),
        PageOperationFailure::AgentPagesDisabled => (FailureKind::Rejected, "agent-pages-disabled"),
        PageOperationFailure::DesktopNotRunning => {
            (FailureKind::ServiceUnavailable, "desktop-not-running")
        }
        PageOperationFailure::DesktopElsewhere => {
            (FailureKind::ServiceUnavailable, "desktop-elsewhere")
        }
        PageOperationFailure::Unavailable => (FailureKind::ServiceUnavailable, "unavailable"),
        PageOperationFailure::TimedOut => (FailureKind::Timeout, "timed-out"),
        PageOperationFailure::OutcomeUnknown => (FailureKind::OutcomeUnknown, "outcome-unknown"),
        PageOperationFailure::Denied => return Failure::new(FailureKind::Denied),
    };
    let mut failure = refusal(kind, token);
    if let Some(details) = failure.details.as_mut() {
        if let Some(cause) = cause {
            details.insert("cause".to_owned(), json!(cause));
        }
        if !raised.is_empty() {
            details.insert("raised".to_owned(), json!(raised));
        }
    }
    failure
}

/// The page gave its image, which could not be written to `path`.
fn write_failed(
    path: &str,
    error: &PublishFailure,
    image: Image,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let mut details = Map::from_iter([
        ("stage".to_owned(), json!("browser")),
        ("reason".to_owned(), json!("write-failed")),
        ("writeStage".to_owned(), json!(error.stage.as_str())),
        ("path".to_owned(), json!(path)),
        ("temporaryPath".to_owned(), json!(error.residue)),
    ]);
    if !image.raised.is_empty() {
        details.insert("raised".to_owned(), json!(image.raised));
    }
    let stderr = CliText::new(locale).cli_browser_refusal(Some(&details));
    let stdout = match format {
        OutputFormat::Json => {
            match output::encode_document(&json!({
                "schema": BROWSER_FAILURE_ID,
                "version": 1,
                "source": image.source,
                "failure": {"kind": "write-failed", "details": details},
            })) {
                Ok(stdout) => stdout,
                Err(_) => {
                    return failure_output(
                        Failure::new(FailureKind::InternalFailure),
                        Some(format),
                        locale,
                    );
                }
            }
        }
        OutputFormat::Text => Vec::new(),
    };
    Output {
        status: 1,
        stdout,
        stderr,
        finalization: None,
    }
}
