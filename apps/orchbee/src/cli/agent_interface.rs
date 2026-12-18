//! A development build's hidden check of the Agent interface actions: it carries one intent to the
//! Agent in a terminal and prints the Server's answer, or, for `watch`, `watch-conversation` and
//! `watch-subagent:<id>`, prints what the terminal's `interface` or `conversation` stream answers as
//! it changes, the last for the record of that subagent of the conversation. `start:<options>`
//! opens a new Tab beside the terminal with those launch options, an Agent start with its choices
//! and first message among them, and watches its `interface` stream; `lookup:<lookup>` prints the
//! answer to one Agent lookup. So an Agent version's interface can be tried before a Client offers
//! it. No release accepts it, and it is outside the command surface.

use super::{Failure, FailureKind, Output, failure_output, query, results};
use crate::invocation::{OutputFormat, Target};
use crate::local_client::StreamEvent;
use crate::localization::Locale;
use orchbee_workbench_protocol::{
    AgentInterfaceIntent, AgentLookup, AgentLookupRequest, LaunchOptions, PanelAgentAction,
    PanelAgentRequest, PanelAgentResult, StreamMode, WorkbenchAction, WorkbenchLabel,
    WorkbenchRequest, WorkbenchResponse, WorkbenchTerminalGeometry, read_workbench_response,
};
use std::time::{Duration, Instant};

/// Every step waits at most a few seconds on its screen, and an intent takes at most three steps.
const BUDGET: Duration = Duration::from_secs(60);
/// How long a watch keeps the stream open.
const WATCH: Duration = Duration::from_secs(30);
const POLL: Duration = Duration::from_millis(20);

/// Carries `intent`, an intent's JSON, to the Agent in the terminal `target` names, and prints the
/// Server's answer as JSON; `watch`, `watch-conversation` and `watch-subagent:<id>` instead print,
/// one JSON line each, the `interface` or `conversation` stream's answers for half a minute, with
/// the milliseconds since it opened.
pub(crate) fn run(target: &str, intent: &str, locale: Locale) -> Output {
    let printed = match intent {
        "watch" => watch(target, None),
        "watch-conversation" => watch(target, Some(None)),
        subagent if subagent.starts_with("watch-subagent:") => watch(
            target,
            Some(subagent.strip_prefix("watch-subagent:").map(str::to_owned)),
        ),
        start if start.starts_with("start:") => start_beside(target, &start["start:".len()..]),
        lookup if lookup.starts_with("lookup:") => look_up(&lookup["lookup:".len()..]),
        _ => submit(target, intent).and_then(|result| {
            let mut line = serde_json::to_vec(&result)
                .map_err(|_| Failure::new(FailureKind::InternalFailure))?;
            line.push(b'\n');
            Ok(line)
        }),
    };
    match printed {
        Ok(stdout) => Output {
            status: 0,
            stdout,
            stderr: String::new(),
            finalization: None,
        },
        Err(failure) => failure_output(failure, Some(OutputFormat::Json), locale),
    }
}

/// Watches the `interface` stream, or with `conversation` the `conversation` stream, of the
/// conversation or of the subagent it names.
fn watch(target: &str, conversation: Option<Option<String>>) -> Result<Vec<u8>, Failure> {
    let opened = Instant::now();
    let deadline = opened + WATCH;
    let (client, snapshot) = query::multiplexed_snapshot(deadline)?;
    let presentation_id =
        results::panel_terminal(&snapshot, &Target::TerminalOrPanelId(target.to_owned()))?
            .terminal
            .primary_presentation
            .presentation_id
            .clone();
    let request = WorkbenchRequest::PanelAgent(PanelAgentRequest {
        protocol_version: snapshot.protocol_version,
        request_id: query::request_id()?,
        session_id: snapshot.session_id,
        action: match conversation {
            Some(subagent_id) => PanelAgentAction::Conversation {
                presentation_id,
                subagent_id,
            },
            None => PanelAgentAction::Interface { presentation_id },
        },
    });
    let unavailable = |_| Failure::new(FailureKind::ServiceUnavailable);
    let stream = client
        .origin()
        .subscribe(&request, StreamMode::State)
        .map_err(unavailable)?;
    let mut lines = Vec::new();
    while Instant::now() < deadline {
        match stream.poll().map_err(unavailable)? {
            Some(StreamEvent::Record(bytes)) => {
                let Ok(WorkbenchResponse::PanelAgent(result)) =
                    read_workbench_response(&mut std::io::Cursor::new(bytes))
                else {
                    return Err(Failure::new(FailureKind::InternalFailure));
                };
                let line = serde_json::json!({
                    "milliseconds": opened.elapsed().as_millis(),
                    "result": result,
                });
                serde_json::to_writer(&mut lines, &line)
                    .map_err(|_| Failure::new(FailureKind::InternalFailure))?;
                lines.push(b'\n');
            }
            Some(StreamEvent::Gap | StreamEvent::Disconnected) => break,
            None => std::thread::sleep(POLL),
        }
    }
    stream.cancel();
    Ok(lines)
}

/// Opens a new Tab in the Area of the terminal `target` names, with `options`, the launch options'
/// JSON, then prints its creation's identities and watches its `interface` stream.
fn start_beside(target: &str, options: &str) -> Result<Vec<u8>, Failure> {
    let options: LaunchOptions =
        serde_json::from_str(options).map_err(|_| Failure::new(FailureKind::InvalidUsage))?;
    let deadline = Instant::now() + BUDGET;
    let (mut client, snapshot) = query::stream_snapshot(deadline, None)?;
    let found = results::panel_terminal(&snapshot, &Target::TerminalOrPanelId(target.to_owned()))?;
    let context = found.located.context;
    let internal = |_| Failure::new(FailureKind::InternalFailure);
    let action = WorkbenchAction::TabCreate {
        placement: None,
        automatic_label: true,
        terminal_context_id: context.terminal_context_id.clone(),
        label: WorkbenchLabel::parse(&(context.tabs.len() + 1).to_string()).map_err(internal)?,
        geometry: WorkbenchTerminalGeometry::new(120, 40, 0, 0).map_err(internal)?,
        launch: None,
        profile: None,
        options: Box::new(options),
    };
    let receipt = super::mutation::submit_action(&mut client, &snapshot, action, deadline, None)?;
    let panel = receipt
        .id_value("panelId")
        .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?
        .to_owned();
    let mut lines = serde_json::to_vec(&serde_json::json!({ "panelId": panel }))
        .map_err(|_| Failure::new(FailureKind::InternalFailure))?;
    lines.push(b'\n');
    lines.extend(watch(&panel, None)?);
    Ok(lines)
}

/// Prints the answer to the Agent lookup `lookup`, its JSON.
fn look_up(lookup: &str) -> Result<Vec<u8>, Failure> {
    let lookup: AgentLookup =
        serde_json::from_str(lookup).map_err(|_| Failure::new(FailureKind::InvalidUsage))?;
    let deadline = Instant::now() + BUDGET;
    let (mut client, snapshot) = query::stream_snapshot(deadline, None)?;
    let request = AgentLookupRequest {
        protocol_version: snapshot.protocol_version,
        request_id: query::request_id()?,
        session_id: snapshot.session_id,
        lookup,
    };
    let result = client.agent_lookup(request, deadline).map_err(|error| {
        Failure::new(if error.submitted {
            FailureKind::OutcomeUnknown
        } else {
            FailureKind::ServiceUnavailable
        })
    })?;
    let mut line =
        serde_json::to_vec(&result).map_err(|_| Failure::new(FailureKind::InternalFailure))?;
    line.push(b'\n');
    Ok(line)
}

fn submit(target: &str, intent: &str) -> Result<PanelAgentResult, Failure> {
    let intent: AgentInterfaceIntent =
        serde_json::from_str(intent).map_err(|_| Failure::new(FailureKind::InvalidUsage))?;
    let deadline = Instant::now() + BUDGET;
    let (mut client, snapshot) = query::stream_snapshot(deadline, None)?;
    let found = results::panel_terminal(&snapshot, &Target::TerminalOrPanelId(target.to_owned()))?;
    let presentation = &found.terminal.primary_presentation;
    let presentation_id = presentation.presentation_id.clone();
    let binding = presentation
        .binding
        .clone()
        .ok_or_else(|| Failure::new(FailureKind::Rejected))?;
    let request = PanelAgentRequest {
        protocol_version: snapshot.protocol_version,
        request_id: query::request_id()?,
        session_id: snapshot.session_id,
        action: PanelAgentAction::InterfaceAct {
            presentation_id,
            expected_binding: binding,
            intent,
        },
    };
    // An intent outside the contract's bounds, such as a blank question, is the caller's mistake.
    request
        .validate()
        .map_err(|_| Failure::new(FailureKind::InvalidUsage))?;
    client
        .panel_agent(request, deadline, None)
        .map_err(|error| {
            Failure::new(if error.submitted {
                FailureKind::OutcomeUnknown
            } else {
                FailureKind::ServiceUnavailable
            })
        })
}
