//! A development build's hidden check of the Agent interface actions: it carries one intent to the
//! Agent in a terminal and prints the Server's answer, or, for `watch`, `watch-conversation` and
//! `watch-subagent:<id>`, prints what the terminal's `interface` or `conversation` stream answers as
//! it changes, the last for the record of that subagent of the conversation, so an Agent version's
//! interface can be tried before a Client offers it. No release accepts it, and it is outside the
//! command surface.

use super::{Failure, FailureKind, Output, failure_output, query, results};
use crate::invocation::{OutputFormat, Target};
use crate::local_client::StreamEvent;
use crate::localization::Locale;
use orchbee_workbench_protocol::{
    AgentInterfaceIntent, PanelAgentAction, PanelAgentRequest, PanelAgentResult, StreamMode,
    WorkbenchRequest, WorkbenchResponse, read_workbench_response,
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
