//! One retained member launch; no retry, rollback, or Client focus side effect.
mod receipt;
mod targeting;
use super::{
    Failure, FailureKind, Output,
    caller_context::PanelTarget,
    client_control::{exchange::exchange, selection},
    command_interrupt::{ArmedSignals, Finish},
    console_interrupt::SignalWatch,
    creation::{directory, placement::Parent},
    failure_output, query,
};
use crate::{
    invocation::{OutputFormat, Target, panel_terminal_creation::PanelTerminalCreationCommand},
    local_client::{CreationRequest, CreationSubmission},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewOutcome, ProtocolVersion, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchPanelTerminalTarget,
};
use serde_json::{Value, json};
use std::time::{Duration, Instant};
pub(in crate::cli) use targeting::presentation_exists;

pub(crate) fn run_parsed(
    command: &PanelTerminalCreationCommand<crate::invocation::program::ParsedLaunch>,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if let Err(failure) =
        crate::cli::execution::admit(crate::cli::execution::Capability::TerminalCreation)
    {
        return crate::cli::failure_output(failure, Some(format), locale);
    }
    let named = matches!(
        command.launch,
        Some(crate::invocation::program::ParsedLaunch::Path { .. })
    );
    match command.clone().into_resolved(format) {
        Ok(mut command) => {
            if let Some(selector) = command.machine.take() {
                match super::machines::routing::placement(&selector) {
                    Ok(machine) => command.options.machine = Some(machine),
                    Err(refusal) => {
                        return super::machines::routing::refused(refusal, format, locale);
                    }
                }
            }
            let output = run(&command, format, locale);
            super::launch_receipt::annotate(
                output,
                command.launch.as_ref().filter(|_| named),
                format,
                locale,
            )
        }
        Err(failure) => super::parse_failure(failure, locale),
    }
}

pub(crate) fn run(
    command: &PanelTerminalCreationCommand,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let deadline = Instant::now() + Duration::from_millis(u64::from(command.timeout_ms));
    let mut signals = match ArmedSignals::arm_interrupts() {
        Ok(s) => s,
        Err(_) => {
            return failure_output(
                Failure::new(FailureKind::InternalFailure),
                Some(format),
                locale,
            );
        }
    };
    let mut document = None;
    let mut result = execute(command, deadline, &mut signals, &mut document);
    let mut finalization = None;
    let mut cancelled = false;
    match signals.finish() {
        Ok(Finish::Clear) => {}
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            cancelled = true;
            if !matches!(&result,Err(e) if e.kind==FailureKind::OutcomeUnknown) {
                result = Err(Failure::new(FailureKind::Cancelled));
            }
        }
        Err(_) => {
            if !matches!(&result,Err(e) if e.kind==FailureKind::OutcomeUnknown) {
                result = Err(Failure::new(FailureKind::InternalFailure));
            }
        }
    }
    let mut output = if let Some(mut document) = document {
        let failure = result.err();
        document["result"]["failure"] = json!(failure.as_ref().map(|e| e.kind.as_str()));
        receipt::emit(&document, failure.as_ref(), format, locale)
    } else {
        failure_output(
            result
                .err()
                .unwrap_or_else(|| Failure::new(FailureKind::InternalFailure)),
            Some(format),
            locale,
        )
    };
    if cancelled {
        output.status = 130;
    }
    output.finalization = finalization;
    output
}
fn execute(
    command: &PanelTerminalCreationCommand,
    deadline: Instant,
    signals: &mut ArmedSignals,
    document: &mut Option<Value>,
) -> Result<(), Failure> {
    let prepared = if let Some(panel) = &command.panel {
        Some(PanelTarget::prepare(Some(panel), |_| None)?)
    } else if command.client.is_none() {
        PanelTarget::prepare_optional(|name| std::env::var_os(name))?
    } else {
        None
    };
    signals.check_before(deadline)?;
    let session = query::stream_snapshot(deadline, signals.poll_fd());
    signals.check_before(deadline)?;
    let (mut client, snapshot) = session?;
    let mut requested = command.directory;
    let mut options = command.options.clone();
    let configured = super::creation_defaults::apply_directory(
        &mut client,
        &snapshot.session_id,
        deadline,
        signals,
        &mut requested,
        &mut options,
    )?;
    let panel = if let Some(prepared) = prepared {
        prepared.resolve(&snapshot)?
    } else {
        let reply = exchange(
            &mut client,
            &snapshot.session_id,
            ClientViewAction::List {},
            deadline,
            signals,
        )?;
        let clients = match reply.outcome {
            ClientViewOutcome::Listed { clients } => clients,
            ClientViewOutcome::Denied {} => return Err(Failure::new(FailureKind::Denied)),
            ClientViewOutcome::Unavailable { .. } => {
                return Err(Failure::new(FailureKind::ServiceUnavailable));
            }
            ClientViewOutcome::Synchronized { .. }
            | ClientViewOutcome::Found { .. }
            | ClientViewOutcome::Operation { .. }
            | ClientViewOutcome::NotFound { .. }
            | ClientViewOutcome::Conflict { .. } => {
                return Err(Failure::new(FailureKind::ProtocolInvalid));
            }
        };
        selection::current_panel(
            selection::select(&clients, command.client.as_ref(), None, &snapshot)?,
            &snapshot,
        )?
    };
    let resolved = targeting::resolve(&snapshot, &panel, command)?;
    let parent = match &resolved.target {
        WorkbenchPanelTerminalTarget::Child { .. } => Parent::MainTerminal,
        // A new terminal content runs where its Tab places terminals, as a split does.
        WorkbenchPanelTerminalTarget::Content { .. } => Parent::Tab,
        WorkbenchPanelTerminalTarget::Unbound { presentation_id } => {
            Parent::Presentation(presentation_id)
        }
    };
    let source = Target::Id(resolved.panel.to_string());
    let place = directory::Place {
        machine: directory::machine(&snapshot, &source, parent, options.machine.as_ref()),
        source: Some(&source),
        command: "panel create-terminal",
        configured,
    };
    let directory = directory::resolve_options(
        requested,
        &mut options,
        &snapshot,
        &place,
        &mut client,
        deadline,
        signals,
    )?;
    signals.check_before(deadline)?;
    // A Session that did not list the capability refuses a machine for a new child terminal, so
    // the option is never sent to it.
    if options.machine.is_some()
        && !client.server_serves(orchbee_connection_handshake::MACHINE_PLACEMENT)
    {
        return Err(
            Failure::new(FailureKind::Incompatible).details(super::stage_reason_details(
                "capability",
                "machine-placement",
            )),
        );
    }
    // A Session that did not list the capability would refuse the chosen name, so a new child
    // terminal is never named to it.
    if matches!(
        &resolved.target,
        WorkbenchPanelTerminalTarget::Child {
            custom_label: Some(_),
            ..
        }
    ) && !client.server_serves(orchbee_connection_handshake::CHILD_TERMINAL_LABEL)
    {
        return Err(
            Failure::new(FailureKind::Incompatible).details(super::stage_reason_details(
                "capability",
                "child-terminal-label",
            )),
        );
    }
    let request_id = query::request_id()?;
    let action = WorkbenchAction::PanelCreateTerminal {
        terminal_context_id: resolved.context.clone(),
        tab_id: resolved.tab.clone(),
        panel_id: resolved.panel.clone(),
        target: resolved.target.clone(),
        geometry: command.geometry,
        launch: command.launch.clone(),
        profile: command.profile.clone(),
        options: Box::new(options),
    };
    let request = CreationRequest::try_from(WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: request_id.clone(),
        session_id: snapshot.session_id.clone(),
        expected_revision: snapshot.revision,
        action,
    })
    .map_err(|_| Failure::new(FailureKind::InternalFailure))?;
    let submission = client.submit_workbench_creation(request, deadline, signals.poll_fd());
    drop(client);
    let (outcome, failure) = match submission {
        CreationSubmission::Outcome(outcome) => {
            let reused = matches!(&resolved.target, WorkbenchPanelTerminalTarget::Child { .. })
                && match &*outcome {
                    WorkbenchCommandOutcome::PanelTerminalPending {
                        presentation_id, ..
                    }
                    | WorkbenchCommandOutcome::PanelTerminalCreated {
                        presentation_id, ..
                    } => targeting::presentation_exists(&snapshot, presentation_id),
                    // This step consumes its specific mutation receipt; other command results cannot confirm the requested postcondition.
                    _ => false,
                };
            if reused {
                (
                    json!({"kind":"outcome-unknown","reason":"outcome-mismatch"}),
                    Some(Failure::new(FailureKind::OutcomeUnknown)),
                )
            } else {
                let profile = command
                    .profile
                    .as_ref()
                    .map_or("", |profile| profile.as_str());
                let failure = receipt::failure(&outcome, profile);
                (json!(*outcome), failure)
            }
        }
        CreationSubmission::Unknown { reason } => (
            json!({"kind":"outcome-unknown","reason":reason}),
            Some(Failure::new(FailureKind::OutcomeUnknown)),
        ),
        CreationSubmission::NotSubmitted { kind, reason } => (
            json!({"kind":"not-submitted","reason":reason}),
            Some(Failure::new(match kind {
                std::io::ErrorKind::Interrupted => FailureKind::Cancelled,
                std::io::ErrorKind::TimedOut => FailureKind::Timeout,
                std::io::ErrorKind::InvalidInput => FailureKind::ProtocolInvalid,
                _ => FailureKind::ServiceUnavailable,
            })),
        ),
    };
    let mut result = outcome;
    result["resolvedLaunch"] = serde_json::Value::Null;
    result["target"] = json!({"terminalContextId":resolved.context,"tabId":resolved.tab,"panelId":resolved.panel,"member":resolved.target});
    result["directory"] = directory.document();
    result["failure"] = json!(failure.as_ref().map(|failure| failure.kind.as_str()));
    *document = Some(json!({"schema":"orchbee.panel.terminal-create","version":1,
        "source":{"sessionId":snapshot.session_id,"requestId":request_id,"baseRevision":snapshot.revision},
        "result":result}));
    if let Some(failure) = failure {
        return Err(failure);
    }
    signals.check_before(deadline)
}
