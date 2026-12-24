//! A development build's hidden check of the Agent interface actions: it carries one intent to the
//! Agent in a terminal and prints the Server's answer, or, for `watch`, `watch-conversation` and
//! `watch-subagent:<id>`, prints what the terminal's `interface` or `conversation` stream answers as
//! it changes, the last for the record of that subagent of the conversation. `start:<options>`
//! opens a new Tab beside the terminal with those launch options, an Agent start with its choices
//! and first message among them, and watches its `interface` stream, or only prints the new Panel
//! where the options hold the start as a draft; `update-draft:<draft>` replaces the draft the Panel
//! holds and prints the answer, and `start-draft:<start>` starts it and watches its `interface`
//! stream; `lookup:<lookup>` prints the answer to one Agent lookup, and `snapshot` the Workbench
//! snapshot as this Client reads it. So an Agent version's interface can be tried before a Client
//! offers it. No release accepts it, and it is outside the command surface.

use super::{Failure, FailureKind, Output, failure_output, query, results};
use crate::invocation::{OutputFormat, Target};
use crate::local_client::StreamEvent;
use crate::localization::Locale;
use orchbee_workbench_protocol::{
    AgentDraft, AgentInterfaceIntent, AgentLookup, AgentLookupRequest, AgentMessage, LaunchOptions,
    PanelAgentAction, PanelAgentRequest, PanelAgentResult, ProtocolVersion, StreamMode,
    WorkbenchAction, WorkbenchCommand, WorkbenchLabel, WorkbenchRequest, WorkbenchResponse,
    WorkbenchTerminalGeometry, read_workbench_response,
};
use std::time::{Duration, Instant};

/// Each key waits at most a few seconds for its effect, and an intent takes a few of them.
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
        start if start.starts_with("start-draft:") => {
            start_draft(target, &start["start-draft:".len()..])
        }
        update if update.starts_with("update-draft:") => {
            update_draft(target, &update["update-draft:".len()..])
        }
        lookup if lookup.starts_with("lookup:") => look_up(&lookup["lookup:".len()..]),
        "snapshot" => {
            query::multiplexed_snapshot(Instant::now() + BUDGET).and_then(|(_, snapshot)| {
                let mut line = serde_json::to_vec(&snapshot)
                    .map_err(|_| Failure::new(FailureKind::InternalFailure))?;
                line.push(b'\n');
                Ok(line)
            })
        }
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
/// conversation or of the subagent it names. A watch of the interface keeps the conversation's
/// stream open beside it, as a window that shows the conversation does: only then does the Session
/// read an answer the Agent is still writing.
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
    let unavailable = |_| Failure::new(FailureKind::ServiceUnavailable);
    let open = |action| {
        let request = WorkbenchRequest::PanelAgent(PanelAgentRequest {
            protocol_version: snapshot.protocol_version,
            request_id: query::request_id()?,
            session_id: snapshot.session_id.clone(),
            action,
        });
        client
            .origin()
            .subscribe(&request, StreamMode::State)
            .map_err(unavailable)
    };
    let watches_interface = conversation.is_none();
    let recorded = open(PanelAgentAction::Conversation {
        presentation_id: presentation_id.clone(),
        last: None,
        subagent_id: conversation.flatten(),
    })?;
    let (stream, beside) = if watches_interface {
        let interface = open(PanelAgentAction::Interface { presentation_id })?;
        (interface, Some(recorded))
    } else {
        (recorded, None)
    };
    let mut lines = Vec::new();
    while Instant::now() < deadline {
        if let Some(beside) = &beside {
            beside.poll().map_err(unavailable)?;
        }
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
    if let Some(beside) = beside {
        beside.cancel();
    }
    Ok(lines)
}

/// Opens a new Tab in the Area of the terminal `target` names, with `options`, the launch options'
/// JSON, then prints its new Panel and, unless the Tab holds the start as a draft, watches its
/// `interface` stream.
fn start_beside(target: &str, options: &str) -> Result<Vec<u8>, Failure> {
    let options: LaunchOptions =
        serde_json::from_str(options).map_err(|_| Failure::new(FailureKind::InvalidUsage))?;
    let held = options.agent_draft;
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
    // A draft runs nothing to watch until it starts.
    if !held {
        lines.extend(watch(&panel, None)?);
    }
    Ok(lines)
}

/// Replaces the draft the Panel `target` names holds with `draft`, its JSON, and prints the
/// Server's answer.
fn update_draft(target: &str, draft: &str) -> Result<Vec<u8>, Failure> {
    let draft: AgentDraft =
        serde_json::from_str(draft).map_err(|_| Failure::new(FailureKind::InvalidUsage))?;
    let deadline = Instant::now() + BUDGET;
    let internal = |_| Failure::new(FailureKind::InternalFailure);
    let (client, snapshot) = query::multiplexed_snapshot(deadline)?;
    let found = results::panel_terminal(&snapshot, &Target::TerminalOrPanelId(target.to_owned()))?;
    let command = WorkbenchRequest::Command(WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: query::request_id()?,
        session_id: snapshot.session_id.clone(),
        expected_revision: snapshot.revision,
        action: WorkbenchAction::PanelUpdateAgentDraft {
            terminal_context_id: found.located.context.terminal_context_id.clone(),
            tab_id: found.located.tab.tab_id.clone(),
            panel_id: found.located.panel.panel_id.clone(),
            presentation_id: found.terminal.primary_presentation.presentation_id.clone(),
            draft,
        },
    });
    let reply = client
        .origin()
        .request(&command, deadline, client.operation_clock())
        .map_err(|_| Failure::new(FailureKind::ServiceUnavailable))?;
    loop {
        match reply.poll() {
            Some(Ok(WorkbenchResponse::Command(result))) => {
                let mut line = serde_json::to_vec(&result.outcome).map_err(internal)?;
                line.push(b'\n');
                return Ok(line);
            }
            Some(Ok(_) | Err(_)) => return Err(Failure::new(FailureKind::OutcomeUnknown)),
            None => std::thread::sleep(POLL),
        }
    }
}

/// Starts the draft the Panel `target` names holds with `start`, the JSON of `{"draft",
/// "agentMessage"}`, and prints, one JSON line each with the milliseconds since the start was
/// sent, the `interface` stream's answers for half a minute and the start's own answer.
fn start_draft(target: &str, start: &str) -> Result<Vec<u8>, Failure> {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase", deny_unknown_fields)]
    struct Start {
        draft: AgentDraft,
        agent_message: Option<AgentMessage>,
    }
    let start: Start =
        serde_json::from_str(start).map_err(|_| Failure::new(FailureKind::InvalidUsage))?;
    let opened = Instant::now();
    let deadline = opened + WATCH;
    let internal = |_: serde_json::Error| Failure::new(FailureKind::InternalFailure);
    let unavailable = |_| Failure::new(FailureKind::ServiceUnavailable);
    let (client, snapshot) = query::multiplexed_snapshot(deadline)?;
    let found = results::panel_terminal(&snapshot, &Target::TerminalOrPanelId(target.to_owned()))?;
    let presentation_id = found.terminal.primary_presentation.presentation_id.clone();
    let stream = client
        .origin()
        .subscribe(
            &WorkbenchRequest::PanelAgent(PanelAgentRequest {
                protocol_version: snapshot.protocol_version,
                request_id: query::request_id()?,
                session_id: snapshot.session_id.clone(),
                action: PanelAgentAction::Interface {
                    presentation_id: presentation_id.clone(),
                },
            }),
            StreamMode::State,
        )
        .map_err(unavailable)?;
    let command = WorkbenchRequest::Command(WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: query::request_id()?,
        session_id: snapshot.session_id.clone(),
        expected_revision: snapshot.revision,
        action: WorkbenchAction::PanelStartAgentDraft {
            terminal_context_id: found.located.context.terminal_context_id.clone(),
            tab_id: found.located.tab.tab_id.clone(),
            panel_id: found.located.panel.panel_id.clone(),
            presentation_id,
            draft: start.draft,
            geometry: WorkbenchTerminalGeometry::new(120, 40, 0, 0)
                .map_err(|_| Failure::new(FailureKind::InternalFailure))?,
            agent_message: start.agent_message,
        },
    });
    let mut reply = Some(
        client
            .origin()
            .request(&command, deadline, client.operation_clock())
            .map_err(unavailable)?,
    );
    let mut lines = Vec::new();
    let print = |lines: &mut Vec<u8>, key: &str, value: serde_json::Value| {
        let line = serde_json::json!({
            "milliseconds": opened.elapsed().as_millis(),
            key: value,
        });
        serde_json::to_writer(&mut *lines, &line).map_err(internal)?;
        lines.push(b'\n');
        Ok::<(), Failure>(())
    };
    while Instant::now() < deadline {
        let mut idle = true;
        if let Some(answer) = reply.as_ref().and_then(|pending| pending.poll()) {
            idle = false;
            reply = None;
            let value = match answer {
                Ok(WorkbenchResponse::Command(result)) => {
                    serde_json::to_value(&result.outcome).map_err(internal)?
                }
                Ok(_) | Err(_) => serde_json::Value::from("no-answer"),
            };
            print(&mut lines, "start", value)?;
        }
        match stream.poll().map_err(unavailable)? {
            Some(StreamEvent::Record(bytes)) => {
                idle = false;
                let Ok(WorkbenchResponse::PanelAgent(result)) =
                    read_workbench_response(&mut std::io::Cursor::new(bytes))
                else {
                    return Err(Failure::new(FailureKind::InternalFailure));
                };
                print(
                    &mut lines,
                    "result",
                    serde_json::to_value(&result).map_err(internal)?,
                )?;
            }
            Some(StreamEvent::Gap | StreamEvent::Disconnected) => break,
            None => {}
        }
        if idle {
            std::thread::sleep(POLL);
        }
    }
    stream.cancel();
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
            known_texts: Vec::new(),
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
