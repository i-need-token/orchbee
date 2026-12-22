//! One retained member launch; no rollback or Client focus side effect, and a retry only after a
//! refusal that applied nothing.
mod receipt;
mod targeting;
use super::{
    Failure, FailureKind, Output,
    caller_context::{self, PanelTarget},
    client_control::{exchange::exchange, selection},
    command_interrupt::{ArmedSignals, Finish},
    console_interrupt::SignalWatch,
    creation::{directory, placement::Parent},
    failure_output, mutation, query,
    stale_retry::{Ended, StaleRetry},
};
use crate::{
    invocation::{
        CreationDirectory, OutputFormat, Target,
        panel_terminal_creation::PanelTerminalCreationCommand,
    },
    local_client::{CreationRequest, CreationSubmission, LocalClient},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewOutcome, LaunchOptions, ProtocolVersion, Snapshot, WorkbenchAction,
    WorkbenchCommand, WorkbenchCommandOutcome, WorkbenchPanelTerminalTarget,
    WorkbenchRejectionReason,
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
    let (mut client, mut snapshot) = session?;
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
    let mut creation = Creation {
        command,
        panel,
        resolved: None,
        directory: requested,
        options,
        configured,
    };
    let mut retry = StaleRetry::until_deadline();
    let mut refused = None;
    loop {
        // A preparation that now fails or differs leaves the last refusal, with its document.
        let prepared = match creation.prepare(&mut client, &snapshot, deadline, signals) {
            Ok(prepared) => prepared,
            Err(failure) => return Err(refused.unwrap_or(failure)),
        };
        creation
            .resolved
            .get_or_insert_with(|| prepared.directory.clone());
        let identity = (
            mutation::without_default_label(&prepared.action),
            prepared.directory.document(),
        );
        if !retry.submit(identity) {
            return Err(refused.unwrap_or_else(|| Failure::new(FailureKind::InternalFailure)));
        }
        let request_id = query::request_id()?;
        let request = CreationRequest::try_from(WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id: request_id.clone(),
            session_id: snapshot.session_id.clone(),
            expected_revision: snapshot.revision,
            action: prepared.action,
        })
        .map_err(|_| Failure::new(FailureKind::InternalFailure))?;
        let submission = client.submit_workbench_creation(request, deadline, signals.poll_fd());
        let stale = matches!(
            &submission,
            CreationSubmission::Outcome(outcome) if matches!(
                **outcome,
                WorkbenchCommandOutcome::Rejected {
                    reason: WorkbenchRejectionReason::RevisionMismatch,
                    ..
                }
            )
        );
        let resolved = prepared.resolved;
        let (mut result, failure) = settle(command, &resolved, &snapshot, submission);
        result["resolvedLaunch"] = serde_json::Value::Null;
        result["target"] = json!({"terminalContextId":resolved.context,"tabId":resolved.tab,"panelId":resolved.panel,"member":resolved.target});
        result["directory"] = prepared.directory.document();
        result["failure"] = json!(failure.as_ref().map(|failure| failure.kind.as_str()));
        *document = Some(json!({"schema":"orchbee.panel.terminal-create","version":1,
            "source":{"sessionId":snapshot.session_id,"requestId":request_id,"baseRevision":snapshot.revision},
            "result":result}));
        let Some(failure) = failure else {
            return signals.check_before(deadline);
        };
        if !(stale && retry.reread(Ended::Stale)) {
            return Err(failure);
        }
        let Ok(fresh) = query::refresh_snapshot(
            &mut client,
            &snapshot.session_id,
            snapshot.revision,
            deadline,
            signals,
        ) else {
            return Err(failure);
        };
        snapshot = fresh;
        refused = Some(failure);
    }
}

/// The requested creation, prepared from a snapshot as often as a refusal leaves it unapplied.
struct Creation<'a> {
    command: &'a PanelTerminalCreationCommand,
    panel: Target,
    directory: CreationDirectory,
    /// The directory the first attempt resolved.
    resolved: Option<directory::Resolution>,
    options: LaunchOptions,
    configured: bool,
}

struct Prepared {
    resolved: targeting::Resolved,
    directory: directory::Resolution,
    action: WorkbenchAction,
}

impl Creation<'_> {
    fn prepare(
        &self,
        client: &mut LocalClient,
        snapshot: &Snapshot,
        deadline: Instant,
        signals: &mut ArmedSignals,
    ) -> Result<Prepared, Failure> {
        let resolved = targeting::resolve(snapshot, &self.panel, self.command)?;
        let mut options = self.options.clone();
        let parent = match &resolved.target {
            WorkbenchPanelTerminalTarget::Child { .. } => Parent::MainTerminal,
            WorkbenchPanelTerminalTarget::Unbound { presentation_id } => {
                Parent::Presentation(presentation_id)
            }
        };
        let source = Target::Id(resolved.panel.to_string());
        let place = directory::Place {
            machine: directory::machine(snapshot, &source, parent, options.machine.as_ref()),
            here: caller_context::machine(snapshot),
            folder: self.command.folder.as_deref(),
            source: Some(&source),
            earlier: self.resolved.as_ref(),
            command: "panel create-terminal",
            configured: self.configured,
        };
        let directory = directory::resolve_options(
            self.directory,
            &mut options,
            snapshot,
            &place,
            client,
            deadline,
            signals,
        )?;
        signals.check_before(deadline)?;
        // A Session that did not list the capability refuses a machine for a new child terminal,
        // so the option is never sent to it.
        if options.machine.is_some()
            && !client.server_serves(orchbee_connection_handshake::MACHINE_PLACEMENT)
        {
            return Err(Failure::new(FailureKind::Incompatible).details(
                super::stage_reason_details("capability", "machine-placement"),
            ));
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
            return Err(Failure::new(FailureKind::Incompatible).details(
                super::stage_reason_details("capability", "child-terminal-label"),
            ));
        }
        let action = WorkbenchAction::PanelCreateTerminal {
            terminal_context_id: resolved.context.clone(),
            tab_id: resolved.tab.clone(),
            panel_id: resolved.panel.clone(),
            target: resolved.target.clone(),
            geometry: self.command.geometry,
            launch: self.command.launch.clone(),
            profile: self.command.profile.clone(),
            options: Box::new(options),
        };
        Ok(Prepared {
            resolved,
            directory,
            action,
        })
    }
}

/// The outcome a submission reports, and the failure it is.
fn settle(
    command: &PanelTerminalCreationCommand,
    resolved: &targeting::Resolved,
    snapshot: &Snapshot,
    submission: CreationSubmission,
) -> (Value, Option<Failure>) {
    match submission {
        CreationSubmission::Outcome(outcome) => {
            let reused = matches!(&resolved.target, WorkbenchPanelTerminalTarget::Child { .. })
                && match &*outcome {
                    WorkbenchCommandOutcome::PanelTerminalPending {
                        presentation_id, ..
                    }
                    | WorkbenchCommandOutcome::PanelTerminalCreated {
                        presentation_id, ..
                    } => targeting::presentation_exists(snapshot, presentation_id),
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
    }
}
