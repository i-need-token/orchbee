//! Bounded admitted layout application; retained effects survive incomplete composition.
mod engine;
mod exchange;
mod launch;
mod ownership;
mod receipt;
mod targeting;
use super::{template, workflow};
use crate::{
    cli::{
        Failure, FailureKind, Output,
        caller_context::{CallerTerminal, PanelTarget},
        client_control::{exchange as control, selection},
        command_interrupt::{self as source, ArmedSignals, Finish},
        console_interrupt::{SignalWatch, SourceFailure},
        query,
    },
    invocation::{
        LayoutApplyCommand, LayoutDestination, LayoutTabDestination, OutputFormat, Target,
    },
    local_client::LocalClient,
    localization::Locale,
};
use orchbee_connection_handshake::{WORKBENCH_AREAS, WORKBENCH_PROCESSES, WORKBENCH_WEB_PAGES};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewControlReason, ClientViewOutcome, ClientViewPhase,
    ClientViewRecord, Snapshot, WorkbenchWorkspaceLayoutTemplate,
};
use serde_json::{Map, json};
use std::time::{Duration, Instant};
use targeting::Destination;

pub(super) fn error(kind: FailureKind, reason: &'static str) -> Failure {
    Failure::new(kind)
        .failure_schema("orchbee.cli.failure.layout-apply")
        .details(Map::from_iter([("reason".into(), json!(reason))]))
}

/// The Client refused, or did not finish, a step of this layout for `reason`.
fn client_refused(reason: ClientViewControlReason) -> Failure {
    let mut failure = error(FailureKind::Rejected, "client-refused");
    if let Some(details) = &mut failure.details {
        details.insert("clientReason".into(), json!(reason));
    }
    failure
}

/// Apply a fully admitted template and retain every known effect when later phases fail.
pub(crate) fn run(command: &LayoutApplyCommand, format: OutputFormat, locale: Locale) -> Output {
    if let Err(failure) = crate::cli::execution::admit(crate::cli::execution::Capability::Layout) {
        return crate::cli::failure_output(failure, Some(format), locale);
    }
    let total = Duration::from_millis(u64::from(command.timeout_ms));
    let deadline = Instant::now() + total;
    let work_deadline = deadline - total.div_f32(5.0).min(Duration::from_secs(2));
    let mut receipt = receipt::Receipt::new(match &command.destination {
        LayoutDestination::Tab(_) => receipt::Change::Tab {
            old: None,
            new: None,
        },
        LayoutDestination::Workspace(_) => receipt::Change::Workspace {
            id: None,
            tabs: Vec::new(),
        },
    });
    let mut signals = match ArmedSignals::arm_interrupts() {
        Ok(value) => value,
        Err(_) => {
            return crate::cli::failure_output(
                Failure::new(FailureKind::InternalFailure),
                Some(format),
                locale,
            );
        }
    };
    let mut result = execute(command, work_deadline, deadline, &mut signals, &mut receipt);
    let mut finalization = None;
    let mut cancelled = false;
    match signals.finish() {
        Ok(Finish::Clear) => {}
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            cancelled = true;
            if !matches!(&result,Err(failure) if failure.kind==FailureKind::OutcomeUnknown) {
                result = Err(error(FailureKind::Cancelled, "interrupted"));
            }
        }
        Err(_) => {
            if result.is_ok() {
                result = Err(error(FailureKind::InternalFailure, "interrupted"));
            }
        }
    }
    let mut output = receipt.emit(result.err(), format, locale);
    if cancelled {
        output.status = 130;
    }
    output.finalization = finalization;
    output
}

/// What the command changes and what it changes to: a Tab takes the one plan read beside it, and a
/// Workspace its whole layout.
enum Scope<'a> {
    Tab(&'a LayoutTabDestination),
    Workspace(&'a Target, WorkbenchWorkspaceLayoutTemplate),
}

fn execute(
    command: &LayoutApplyCommand,
    mut work_deadline: Instant,
    mut deadline: Instant,
    signals: &mut ArmedSignals,
    receipt: &mut receipt::Receipt,
) -> Result<(), Failure> {
    signals.check_before(work_deadline)?;
    let requested = work_deadline;
    let bytes = source::acquire_document(
        command.file.as_deref(),
        template::MAX_BYTES,
        &mut work_deadline,
        signals,
    )
    .map_err(|failure| match failure {
        SourceFailure::Standard(failure) => failure,
        SourceFailure::Timeout { .. } => error(FailureKind::Timeout, "input-unavailable"),
        SourceFailure::Cancelled { .. } => error(FailureKind::Cancelled, "input-unavailable"),
    })?;
    // A Windows stdin helper's start moved the work deadline; settlement keeps its allowance.
    deadline += work_deadline.saturating_duration_since(requested);
    let layout = template::parse(&bytes)
        .map_err(|error| self::error(FailureKind::InvalidUsage, error.reason()))?;
    let (plans, scope) = match (layout, &command.destination) {
        (template::Layout::Tab(root), LayoutDestination::Tab(destination)) => {
            (vec![root.plan()], Scope::Tab(destination))
        }
        (template::Layout::Workspace(workspace), LayoutDestination::Workspace(target)) => {
            (workspace.plans, Scope::Workspace(target, workspace.layout))
        }
        (template::Layout::Tab(_), LayoutDestination::Workspace(_))
        | (template::Layout::Workspace(_), LayoutDestination::Tab(_)) => {
            return Err(error(FailureKind::InvalidUsage, "layout-scope-mismatch"));
        }
    };
    let prepared = plans
        .iter()
        .map(|plan| launch::prepare(plan, work_deadline, signals))
        .collect::<Result<Vec<_>, _>>()?;
    receipt.stage = "discovery";
    let needs_client = command.client.is_some()
        || command.focus
        || matches!(scope, Scope::Tab(LayoutTabDestination::New(None)));
    let caller = if needs_client && command.client.is_none() {
        PanelTarget::prepare_optional(|name| std::env::var_os(name))?
    } else {
        None
    };
    // Replacing a Workspace's layout closes every terminal in it, this command's own included.
    let own = match scope {
        Scope::Workspace(..) => CallerTerminal::read_optional(|name| std::env::var_os(name))?,
        Scope::Tab(_) => None,
    };
    let session = query::stream_snapshot(work_deadline, signals.poll_fd());
    signals.check_before(work_deadline)?;
    let (mut client, snapshot) = session?;
    if matches!(scope, Scope::Workspace(..)) && !client.server_serves(WORKBENCH_AREAS) {
        return Err(error(
            FailureKind::Incompatible,
            "workspace-template-unsupported",
        ));
    }
    // A Session that did not list the capability holds no file or page of its own to open.
    if (plans.iter().any(template::Plan::holds_file) && !client.server_serves(WORKBENCH_AREAS))
        || (plans.iter().any(template::Plan::holds_page)
            && !client.server_serves(WORKBENCH_WEB_PAGES))
        || (plans.iter().any(template::Plan::holds_processes)
            && !client.server_serves(WORKBENCH_PROCESSES))
    {
        return Err(error(
            FailureKind::Incompatible,
            super::model::CONTENT_UNSUPPORTED,
        ));
    }
    let caller = caller.map(|value| value.resolve(&snapshot)).transpose()?;
    let selected = needs_client
        .then(|| {
            select_client(
                command,
                &mut client,
                &snapshot,
                caller.as_ref(),
                work_deadline,
                signals,
            )
        })
        .transpose()?;
    let destination = match &scope {
        Scope::Tab(destination) => {
            let new = targeting::tab(
                command,
                destination,
                &snapshot,
                selected.as_ref(),
                caller.as_ref(),
            )?;
            if let receipt::Change::Tab { old, .. } = &mut receipt.change {
                *old = new.old.as_ref().map(|tab| tab.tab_id.clone());
            }
            Destination::Tab(Box::new(new))
        }
        Scope::Workspace(target, layout) => {
            let workspace_id = targeting::workspace(target, &snapshot, own.as_ref())?;
            if let receipt::Change::Workspace { id, .. } = &mut receipt.change {
                *id = Some(workspace_id.clone());
            }
            Destination::Workspace {
                workspace_id,
                layout,
            }
        }
    };
    receipt.source = Some(
        json!({"kind":"layout-application","sessionId":snapshot.session_id,"baseRevision":snapshot.revision,"clientId":selected.as_ref().map(|client| &client.client_id)}),
    );
    let mut engine = engine::Engine::new(
        command.timeout_ms,
        &plans,
        prepared,
        destination,
        client,
        snapshot,
        selected,
        work_deadline,
        deadline,
        signals,
        receipt,
    );
    match scope {
        Scope::Tab(_) => {
            engine.prepare_directory()?;
            workflow::open_tab(&plans[0], &mut engine)
        }
        Scope::Workspace(..) => workflow::replace_workspace(&plans, &mut engine),
    }
}

/// The one Ready Client the command names, its caller is shown by, or that stands alone.
fn select_client(
    command: &LayoutApplyCommand,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    caller: Option<&Target>,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<ClientViewRecord, Failure> {
    let reply = control::exchange(
        client,
        &snapshot.session_id,
        ClientViewAction::List {},
        deadline,
        signals,
    )?;
    let clients = match reply.outcome {
        ClientViewOutcome::Listed { clients } => clients,
        ClientViewOutcome::Denied {} => {
            return Err(error(FailureKind::Denied, "client-unavailable"));
        }
        ClientViewOutcome::Synchronized { .. }
        | ClientViewOutcome::Found { .. }
        | ClientViewOutcome::Operation { .. }
        | ClientViewOutcome::NotFound { .. }
        | ClientViewOutcome::Conflict { .. }
        | ClientViewOutcome::Unavailable { .. } => {
            return Err(error(FailureKind::ServiceUnavailable, "client-unavailable"));
        }
    };
    let selected = selection::select(&clients, command.client.as_ref(), caller, snapshot)?.clone();
    if selected.view.phase != ClientViewPhase::Ready {
        return Err(error(FailureKind::ServiceUnavailable, "client-unavailable"));
    }
    Ok(selected)
}
