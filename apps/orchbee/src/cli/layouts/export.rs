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
        query, results,
    },
    invocation::{ClientLayoutTarget, LayoutExportCommand, LayoutExportScope, Resource, Target},
    local_client::LocalClient,
};
use orchbee_client_server_protocol::{
    TerminalId, TerminalLaunchReadOutcome, TerminalLaunchReadRequest, TerminalLaunchState,
};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewOutcome, ClientViewPhase, ClientViewRecord, Presentation, Snapshot,
    TerminalPresentationId, WorkbenchDirectoryPath, WorkbenchPanelId, WorkbenchSplitRatio,
    WorkbenchTabId, WorkbenchTerminalContextId,
};
use serde_json::{Value, json};
use std::{collections::BTreeMap, time::Instant};

/// The export document version: Panels hold a terminal, a file or a page, and a Workspace scope
/// writes its Areas. Apply reads it and version 1.
const VERSION: u32 = 2;

pub(super) fn execute(
    command: &LayoutExportCommand,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    signals.check_before(deadline)?;
    let implicit = matches!(
        command.scope,
        LayoutExportScope::Tab(ClientLayoutTarget::Panel(None))
    );
    let caller = if implicit && command.client.is_none() {
        PanelTarget::prepare_optional(|name| std::env::var_os(name))?
    } else {
        None
    };
    let session = query::stream_snapshot(deadline, signals.poll_fd());
    signals.check_before(deadline)?;
    let (mut client, snapshot) = session?;
    let caller = caller.map(|caller| caller.resolve(&snapshot)).transpose()?;
    scoped(command, &mut client, &snapshot, caller, deadline, signals)
}

pub(super) fn from_snapshot(
    command: &LayoutExportCommand,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    scoped(command, client, snapshot, None, deadline, signals)
}

fn scoped(
    command: &LayoutExportCommand,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    caller: Option<Target>,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    match &command.scope {
        LayoutExportScope::Tab(target) => {
            observe(command, target, client, snapshot, caller, deadline, signals)
        }
        LayoutExportScope::Workspace(target) => {
            workspace(target, client, snapshot, deadline, signals)
        }
    }
}

fn observe(
    command: &LayoutExportCommand,
    target: &ClientLayoutTarget,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    caller: Option<Target>,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    let implicit = matches!(target, ClientLayoutTarget::Panel(None));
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
    let target = resolve(snapshot, target, caller.as_ref(), selected.as_ref())?;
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
        .filter(|panel| {
            tab.root
                .panels()
                .into_iter()
                .any(|found| &found.panel_id == *panel)
        })
        .cloned();
    let facts = facts(
        client,
        snapshot,
        &context.terminal_context_id,
        &tab.tab_id,
        leaves,
        deadline,
        signals,
    )?;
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
    let document = json!({"schema":"orchbee.layout.export","version":VERSION,
        "source":{"kind":"layout-observation","scope":if selected.is_some() {"client"} else {"shared"},"sessionId":snapshot.session_id,"revision":snapshot.revision,
            "clientId":selected.as_ref().map(|client| &client.client_id),"viewRevision":selected.as_ref().map(|client| client.view_revision)},
        "result":{"layout":{"workspaceId":&workspace.workspace_id,
            "terminalContextId":context.terminal_context_id,"tabId":tab.tab_id,
            "maximized":maximized,"focusedPanelId":focused,"root":root}}});
    bounded(document)
}

/// A whole Workspace from shared structure: each Area of Tabs with every Tab, in the docked tree
/// and floating, and the File Bar where it sits. Every Tab is checked before any terminal read.
fn workspace(
    target: &Target,
    client: &mut LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    signals.check_before(deadline)?;
    let workspace = results::resolve_or_fail(
        snapshot.navigation.workspaces.iter().map(|workspace| {
            (
                workspace.workspace_id.as_str(),
                workspace.label.as_str(),
                workspace,
            )
        }),
        target,
        Resource::Workspace,
    )?;
    let mut areas = Vec::new();
    for terminal_context_id in workspace.terminal_contexts() {
        let context = snapshot
            .terminal_contexts
            .iter()
            .find(|context| &context.terminal_context_id == terminal_context_id)
            .ok_or_else(|| failure(FailureKind::ProtocolInvalid, "workspace-unavailable"))?;
        for tab in &context.tabs {
            if !model::portable(&tab.root) {
                return Err(failure(FailureKind::Denied, model::CONTENT_UNSUPPORTED));
            }
            model::leaves(&tab.root).map_err(|reason| failure(FailureKind::CheckFailed, reason))?;
        }
        areas.push(context);
    }
    let mut written = BTreeMap::new();
    for context in areas {
        let mut tabs = Vec::new();
        for tab in &context.tabs {
            let leaves = model::leaves(&tab.root)
                .map_err(|reason| failure(FailureKind::CheckFailed, reason))?;
            let facts = facts(
                client,
                snapshot,
                &context.terminal_context_id,
                &tab.tab_id,
                leaves,
                deadline,
                signals,
            )?;
            let root = model::shared_tree(&tab.root, &facts)
                .map_err(|reason| failure(FailureKind::Denied, reason))?;
            tabs.push(json!({"tabId":tab.tab_id,
                "label":(!tab.automatic_label).then_some(&tab.label),"root":root}));
        }
        written.insert(context.terminal_context_id.clone(), tabs);
    }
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
    let tabs = |terminal_context_id: &WorkbenchTerminalContextId| {
        json!({"type":"tabs","terminalContextId":terminal_context_id,
            "tabs":written.get(terminal_context_id).cloned().unwrap_or_default()})
    };
    let (root, floating) = match &workspace.layout {
        Some(layout) => (
            model::area_tree(&layout.root, &tabs),
            layout
                .floating
                .iter()
                .map(|area| model::floating_area(area, &tabs))
                .collect(),
        ),
        // The Server leaves out a layout equal to the implicit one: the Workspace's one Area of
        // Tabs with the File Bar on its right at even shares and nothing floating, which names no
        // Area for that File Bar.
        None => (
            json!({"type":"split","direction":"right","ratio":WorkbenchSplitRatio::HALF,
                "first":tabs(&workspace.terminal_context_id),
                "second":{"type":"file-bar","areaId":null}}),
            Vec::new(),
        ),
    };
    let document = json!({"schema":"orchbee.layout.export","version":VERSION,
        "source":{"kind":"layout-observation","scope":"shared","sessionId":snapshot.session_id,
            "revision":snapshot.revision,"clientId":null,"viewRevision":null},
        "result":{"workspace":{"workspaceId":workspace.workspace_id,"root":root,
            "floating":floating}}});
    bounded(document)
}

/// The launch facts of the bound members `leaves` names in one Tab, each fenced by its exact
/// binding and route at the snapshot's revision.
fn facts(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    terminal_context_id: &WorkbenchTerminalContextId,
    tab_id: &WorkbenchTabId,
    leaves: Vec<(&WorkbenchPanelId, &Presentation)>,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<BTreeMap<TerminalPresentationId, model::Leaf>, Failure> {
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
            || route.tab_id().as_str() != tab_id.as_str()
            || route.terminal_context_id().as_str() != terminal_context_id.as_str()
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
    Ok(facts)
}

/// `document` within the export bound.
fn bounded(document: Value) -> Result<Value, Failure> {
    if !crate::cli::output::encode_document(&document)
        .is_ok_and(|bytes| bytes.len() <= super::template::MAX_BYTES)
    {
        return Err(Failure::new(FailureKind::OutputTooLarge));
    }
    Ok(document)
}

type LayoutTarget<'a> = crate::cli::layout_topology::Resolved<'a>;

fn resolve<'a>(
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
