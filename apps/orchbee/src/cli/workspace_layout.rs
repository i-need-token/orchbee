//! `workspace layout`: one Workspace's shared layout, read from the snapshot with no window
//! running, and how one explicitly named window shows it. The two parts carry their own
//! revisions; the read never waits for them to meet.
mod shared;
mod window;

use super::{
    Failure, FailureKind, Output,
    caller_context::CallerTerminal,
    client_control::{exchange, workspace_view},
    command_interrupt::{ArmedSignals, Finish},
    console_interrupt::SignalWatch,
    execution, failure_output, output, query, results, session_machines, workbench_agents,
};
use crate::{
    cli_text::CliText,
    invocation::{OutputFormat, UsageContext, UsageReason, WorkspaceLayoutCommand},
    local_client::LocalClient,
    localization::Locale,
};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewOutcome, ClientViewRecord, Snapshot, WorkbenchTerminalContextId,
    Workspace,
};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

pub(crate) fn run(
    command: &WorkspaceLayoutCommand,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if let Err(failure) = execution::admit(execution::Capability::WorkbenchInspection) {
        return failure_output(failure, Some(format), locale);
    }
    let deadline = Instant::now() + Duration::from_secs(5);
    let Ok(mut signals) = ArmedSignals::arm_interrupts() else {
        return failure_output(
            Failure::new(FailureKind::InternalFailure),
            Some(format),
            locale,
        );
    };
    let result = collect(command, deadline, &mut signals);
    let mut finalization = None;
    let result = match signals.finish() {
        Ok(Finish::Clear) => result,
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            Err(Failure::new(FailureKind::Cancelled))
        }
        Err(_) => Err(Failure::new(FailureKind::InternalFailure)),
    };
    let mut answer = match result {
        Ok(document) => {
            let encoded = match format {
                OutputFormat::Json => output::encode_document(&document),
                OutputFormat::Text => {
                    output::encode_text(&CliText::new(locale).cli_workspace_layout(&document))
                }
            };
            match encoded {
                Ok(stdout) => Output {
                    status: 0,
                    stdout,
                    stderr: String::new(),
                    finalization: None,
                },
                Err(_) => failure_output(
                    Failure::new(FailureKind::OutputTooLarge),
                    Some(format),
                    locale,
                ),
            }
        }
        Err(failure) => failure_output(failure, Some(format), locale),
    };
    answer.finalization = finalization;
    answer
}

fn collect(
    command: &WorkspaceLayoutCommand,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    // The caller marks its own content and, with no operand, names the Workspace.
    let caller = CallerTerminal::read_optional(|name| std::env::var_os(name))?;
    if command.workspace.is_none() && caller.is_none() && command.client.is_none() {
        return Err(workspace_required());
    }
    signals.check_before(deadline)?;
    let snapshot_result = query::stream_snapshot(deadline, signals.poll_fd());
    signals.check_before(deadline)?;
    let (mut client, snapshot) = snapshot_result?;
    let clients = list(&mut client, &snapshot, deadline, signals)?;
    let selected = command
        .client
        .as_ref()
        .map(|id| workspace_view::select(&clients, id, &snapshot))
        .transpose()?;
    let rows = results::terminal_rows(&snapshot);
    let caller_row = caller
        .as_ref()
        .and_then(|caller| rows.iter().find(|row| caller.binds(row)));
    let workspace = match (&command.workspace, &caller, caller_row) {
        (Some(target), ..) => results::resolve_workspace(&snapshot, target)?,
        (None, Some(_), Some(row)) => row_workspace(&snapshot, row)?,
        (None, Some(caller), None) => return Err(caller.stale()),
        // Outside an Orchbee terminal, the Workspace the named window shows.
        (None, None, _) => selected
            .and_then(|record| record.view.selection.as_ref())
            .and_then(|selection| {
                snapshot
                    .navigation
                    .context_workspace(&selection.terminal_context_id)
            })
            .ok_or_else(workspace_required)?,
    };
    let caller_row = caller_row.filter(|row| {
        row_workspace(&snapshot, row)
            .is_ok_and(|owner| owner.workspace_id == workspace.workspace_id)
    });
    let agents = workbench_agents::agents(&mut client, &snapshot, deadline, signals)?;
    let window = selected
        .map(|record| {
            window::read(
                &mut client,
                &snapshot,
                record,
                &workspace.workspace_id,
                deadline,
                signals,
            )
        })
        .transpose()?;
    signals.check_before(deadline)?;
    let shared = shared::Shared {
        snapshot: &snapshot,
        workspace,
        agents: &agents,
        caller: caller_row,
    };
    let ready = clients
        .iter()
        .filter(|record| workspace_view::ready(record))
        .map(|record| ready_client(record, workspace))
        .collect();
    Ok(document(
        &snapshot,
        shared.document(session_machines::labels),
        ready,
        window,
    ))
}

/// The `orchbee.workspace.layout` document.
fn document(snapshot: &Snapshot, shared: Value, ready: Vec<Value>, window: Option<Value>) -> Value {
    json!({
        "schema": "orchbee.workspace.layout",
        "version": 1,
        "source": results::snapshot_source(snapshot),
        "result": {
            "shared": shared,
            "readyClients": ready,
            "window": window,
        },
    })
}

/// A window a read can name now, and whether its selection is in `workspace`.
fn ready_client(record: &ClientViewRecord, workspace: &Workspace) -> Value {
    json!({
        "clientId": record.client_id,
        "clientKind": record.client_kind,
        "showsWorkspace": record.view.selection.as_ref().is_some_and(|selection| {
            workspace.holds_terminal_context(&selection.terminal_context_id)
        }),
    })
}

/// Every window the Session knows, to name the ready ones and find the one `--client` names.
fn list(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Vec<ClientViewRecord>, Failure> {
    let reply = exchange::exchange(
        client,
        &snapshot.session_id,
        ClientViewAction::List {},
        deadline,
        signals,
    );
    signals.check_before(deadline)?;
    match reply?.outcome {
        ClientViewOutcome::Listed { clients } => Ok(clients),
        ClientViewOutcome::Denied {} => Err(Failure::new(FailureKind::Denied)),
        ClientViewOutcome::Unavailable { .. } => Err(Failure::new(FailureKind::ServiceUnavailable)),
        ClientViewOutcome::Synchronized { .. }
        | ClientViewOutcome::Found { .. }
        | ClientViewOutcome::Operation { .. }
        | ClientViewOutcome::NotFound {}
        | ClientViewOutcome::Conflict {} => Err(Failure::new(FailureKind::ProtocolInvalid)),
    }
}

/// The Workspace that holds the Area of Tabs `row` stands in.
fn row_workspace<'a>(
    snapshot: &'a Snapshot,
    row: &results::TerminalRow,
) -> Result<&'a Workspace, Failure> {
    WorkbenchTerminalContextId::parse(&row.terminal_context_id)
        .ok()
        .and_then(|context| snapshot.navigation.context_workspace(&context))
        .ok_or_else(|| Failure::new(FailureKind::ProtocolInvalid))
}

/// Nothing names the Workspace: no operand, no calling terminal and no window that shows one.
fn workspace_required() -> Failure {
    let mut failure = Failure::new(FailureKind::InvalidUsage);
    failure.usage = Some(Box::new(UsageReason::MissingRequired {
        context: UsageContext::Path("workspace layout"),
        requirement: "<target>",
    }));
    failure
}

#[cfg(test)]
mod tests;
