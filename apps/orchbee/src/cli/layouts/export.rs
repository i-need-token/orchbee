//! One bounded read-only join. Temporary viewers never take terminal control, and a Client is
//! only observed through the view it publishes.
use super::{failure, model};
use crate::{
    cli::{
        Failure, FailureKind,
        caller_context::PanelTarget,
        client_control::{exchange as control, selection},
        command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch,
        query,
    },
    invocation::{ClientLayoutTarget, LayoutExportCommand, Target},
    local_client::LocalClient,
};
use orchbee_client_server_protocol::{
    TerminalId, TerminalLaunchReadOutcome, TerminalLaunchReadRequest, TerminalLaunchState,
};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewOutcome, ClientViewPhase, ClientViewRecord, Snapshot,
    WorkbenchDirectoryPath,
};
use serde_json::{Value, json};
use std::{collections::BTreeMap, time::Instant};

pub(super) fn execute(
    command: &LayoutExportCommand,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    signals.check_before(deadline)?;
    let implicit = matches!(command.target, ClientLayoutTarget::Panel(None));
    let caller = if implicit && command.client.is_none() {
        PanelTarget::prepare_optional(|name| std::env::var_os(name))?
    } else {
        None
    };
    let session = query::stream_snapshot(deadline, signals.poll_fd());
    signals.check_before(deadline)?;
    let (mut client, snapshot) = session?;
    let caller = caller.map(|caller| caller.resolve(&snapshot)).transpose()?;
    observe(command, &mut client, &snapshot, caller, deadline, signals)
}

pub(super) fn from_snapshot(
    command: &LayoutExportCommand,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    observe(command, client, snapshot, None, deadline, signals)
}

fn observe(
    command: &LayoutExportCommand,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    caller: Option<Target>,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    let implicit = matches!(command.target, ClientLayoutTarget::Panel(None));
    signals.check_before(deadline)?;
    let selected = if command.client.is_some() || implicit {
        let observed = control::exchange(
            client,
            &snapshot.session_id,
            ClientViewAction::List {},
            deadline,
            signals,
        )?;
        let clients = match observed.outcome {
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
        let selected =
            selection::select(&clients, command.client.as_ref(), caller.as_ref(), snapshot)?;
        if selected.view.phase != ClientViewPhase::Ready {
            return Err(failure(FailureKind::ServiceUnavailable, "client-not-ready"));
        }
        Some(selected.clone())
    } else {
        None
    };
    let target = target(
        snapshot,
        &command.target,
        caller.as_ref(),
        selected.as_ref(),
    )?;
    let context = target.context;
    let tab = target.tab;
    if !model::portable(&tab.root) {
        return Err(failure(FailureKind::Denied, model::CONTENT_UNSUPPORTED));
    }
    let leaves =
        model::leaves(&tab.root).map_err(|reason| failure(FailureKind::CheckFailed, reason))?;
    // A selected Client's view reports the maximized state and the focused Panel of the Tab its
    // focused Area of Tabs shows, and reports any other Tab neither maximized nor focused.
    let shown = selected
        .as_ref()
        .and_then(|client| client.view.selection.as_ref())
        .filter(|selection| {
            selection.terminal_context_id == context.terminal_context_id
                && selection.tab_id.as_ref() == Some(&tab.tab_id)
        });
    let maximized = selected
        .as_ref()
        .map(|_| shown.is_some_and(|selection| selection.zoomed));
    let focused = shown
        .and_then(|selection| selection.panel_id.as_ref())
        .filter(|panel| leaves.iter().any(|(id, _)| id == panel))
        .cloned();
    let mut facts = BTreeMap::new();
    for (panel_id, presentation) in leaves {
        signals.check_before(deadline)?;
        let Some(binding) = presentation.binding.as_ref() else {
            continue;
        };
        let request = TerminalLaunchReadRequest::new(
            query::obcs_request_id()?,
            TerminalId::parse(binding.terminal_id.as_str())
                .map_err(|_| Failure::new(FailureKind::InternalFailure))?,
        );
        let read =
            client.submit_terminal_launch_read_cancellable(request, deadline, signals.poll_fd());
        signals.check_before(deadline)?;
        let result = read.map_err(query::classify_launch_read)?;
        let TerminalLaunchReadOutcome::Found {
            session_id,
            workbench_revision,
            terminal,
            launch,
            launch_selection,
            ..
        } = result.outcome()
        else {
            return Err(failure(
                FailureKind::ServiceUnavailable,
                "layout-unavailable",
            ));
        };
        let route = terminal.bound_to();
        if session_id.as_str() != snapshot.session_id.as_str()
            || *workbench_revision != snapshot.revision.value()
            || terminal.terminal_id().as_str() != binding.terminal_id.as_str()
            || terminal.worker_id().as_str() != binding.worker_id.as_str()
            || route.presentation_id().as_str() != presentation.presentation_id.as_str()
            || route.panel_id().as_str() != panel_id.as_str()
            || route.tab_id().as_str() != tab.tab_id.as_str()
            || route.terminal_context_id().as_str() != context.terminal_context_id.as_str()
        {
            return Err(failure(FailureKind::Denied, "terminal-binding-changed"));
        }
        if launch.state() == TerminalLaunchState::NotTracked {
            return Err(failure(FailureKind::ServiceUnavailable, "launch-untracked"));
        }
        let (_, processes) = query::read_terminal_processes_cancellable(
            client,
            deadline,
            snapshot,
            &Target::Id(binding.terminal_id.to_string()),
            signals.poll_fd(),
        )?;
        signals.check_before(deadline)?;
        let cwd = processes
            .info
            .processes
            .iter()
            .find(|process| process.pid == processes.info.root_pid)
            .and_then(|process| process.current_directory.as_ref())
            .cloned();
        if let Some(path) = &cwd {
            WorkbenchDirectoryPath::parse(path)
                .map_err(|_| failure(FailureKind::ProtocolInvalid, "layout-unavailable"))?;
        }
        facts.insert(
            presentation.presentation_id.clone(),
            model::Leaf {
                cwd,
                launch: launch_selection.as_deref().cloned(),
            },
        );
    }
    let root = model::shared_tree(&tab.root, &facts)
        .map_err(|reason| failure(FailureKind::Denied, reason))?;
    let after = query::refresh_snapshot(
        client,
        &snapshot.session_id,
        snapshot.revision,
        deadline,
        signals,
    )?;
    if after.revision != snapshot.revision {
        return Err(failure(FailureKind::Denied, "layout-changed"));
    }
    let workspace = snapshot
        .navigation
        .context_workspace(&context.terminal_context_id)
        .ok_or_else(|| failure(FailureKind::ProtocolInvalid, "workspace-unavailable"))?;
    let document = json!({"schema":"orchbee.layout.export","version":1,
        "source":{"kind":"layout-observation","scope":if selected.is_some() {"client"} else {"shared"},"sessionId":snapshot.session_id,"revision":snapshot.revision,
            "clientId":selected.as_ref().map(|client| &client.client_id),"viewRevision":selected.as_ref().map(|client| client.view_revision)},
        "result":{"layout":{"workspaceId":&workspace.workspace_id,
            "terminalContextId":context.terminal_context_id,"tabId":tab.tab_id,
            "maximized":maximized,"focusedPanelId":focused,"root":root}}});
    if !crate::cli::output::encode_document(&document)
        .is_ok_and(|bytes| bytes.len() <= super::template::MAX_BYTES)
    {
        return Err(Failure::new(FailureKind::OutputTooLarge));
    }
    Ok(document)
}

type LayoutTarget<'a> = crate::cli::layout_topology::Resolved<'a>;

fn target<'a>(
    snapshot: &'a Snapshot,
    target: &ClientLayoutTarget,
    caller: Option<&Target>,
    selected: Option<&ClientViewRecord>,
) -> Result<LayoutTarget<'a>, Failure> {
    if matches!(target, ClientLayoutTarget::Panel(None)) {
        let target = caller.cloned().map(Ok).unwrap_or_else(|| {
            selection::current_panel(
                selected.ok_or_else(|| failure(FailureKind::NotFound, "client-not-ready"))?,
                snapshot,
            )
        })?;
        crate::cli::layout_topology::resolve(snapshot, &ClientLayoutTarget::Panel(Some(target)))
    } else {
        crate::cli::layout_topology::resolve(snapshot, target)
    }
}
