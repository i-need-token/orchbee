//! Retained terminal relocation with atomic directory binding and acknowledged Client effects.
mod canonical;
mod receipt;
mod targeting;
mod view;
use super::{
    Failure, FailureKind, Output,
    caller_context::PanelTarget,
    client_control::{exchange as control, selection},
    command_interrupt::{ArmedSignals, Finish},
    console_interrupt::SignalWatch,
    failure_output, mutation, query, results,
};
use crate::{
    invocation::{
        OutputFormat, PanelRelocationCommand, PanelRelocationDestination, Resource, Target,
        grammar::schemas::PANEL_MOVE_FAILURE_ID, user_path,
    },
    local_client::LocalClient,
    localization::Locale,
};
use orchbee_workbench_protocol::{
    ClientSplitIdentity, ClientViewAction, ClientViewIntent, ClientViewOutcome, ClientViewPhase,
    ClientViewRecord, Snapshot, WorkbenchAction, WorkbenchDirectoryPath, WorkbenchLabel,
    WorkbenchPanelRelocateDestination, WorkbenchPanelSlotId, WorkbenchSplitId, WorkbenchTabId,
};
use receipt::{Receipt, applied, applied_view};
use serde_json::{Map, json};
use std::time::{Duration, Instant};
use targeting::Panel;

fn internal() -> Failure {
    Failure::new(FailureKind::InternalFailure)
}
fn refusal(kind: FailureKind, reason: &'static str) -> Failure {
    Failure::new(kind)
        .failure_schema(PANEL_MOVE_FAILURE_ID)
        .details(Map::from_iter([("reason".to_owned(), json!(reason))]))
}
/// The Panels the move names are no longer where the command found or put them.
fn workbench_changed() -> Failure {
    refusal(FailureKind::Rejected, "workbench-changed")
}
/// `failure`, naming the Client's own reason where the Client refused the step it answers.
fn client_refused(failure: Failure) -> Failure {
    let Some(reason) = failure.client_refusal else {
        return failure;
    };
    let mut named = refusal(FailureKind::Rejected, "client-refused");
    if let Some(details) = &mut named.details {
        details.insert("clientReason".to_owned(), json!(reason));
    }
    named
}
pub(crate) fn run(
    command: &PanelRelocationCommand,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if super::execution::admit(super::execution::Capability::ExtendedCreation).is_ok() {
        run_extended(command, format, locale)
    } else {
        canonical::run(command, format, locale)
    }
}

fn run_extended(command: &PanelRelocationCommand, format: OutputFormat, locale: Locale) -> Output {
    let deadline =
        Instant::now() + Duration::from_millis(u64::from(command.timeout_ms.unwrap_or(30_000)));
    let mut signals = match ArmedSignals::arm_interrupts() {
        Ok(signals) => signals,
        Err(_) => return failure_output(internal(), Some(format), locale),
    };
    let mut receipt = None;
    let mut result = execute(command, deadline, &mut signals, &mut receipt, locale);
    let mut finalization = None;
    let mut cancelled = false;
    match signals.finish() {
        Ok(Finish::Clear) => {}
        Ok(Finish::Cancelled {
            finalization: owed, ..
        }) => {
            finalization = Some(owed);
            cancelled = true;
            if !matches!(&result, Err(error) if error.kind == FailureKind::OutcomeUnknown) {
                result = Err(Failure::new(FailureKind::Cancelled));
            }
        }
        Err(_) => {
            if !matches!(&result, Err(error) if error.kind == FailureKind::OutcomeUnknown) {
                result = Err(internal());
            }
        }
    }
    let mut output = if let Some(mut receipt) = receipt {
        if let Err(failure) = result {
            receipt.failure = Some(failure);
        }
        receipt.emit(format, locale)
    } else {
        failure_output(result.err().unwrap_or_else(internal), Some(format), locale)
    };
    if cancelled {
        output.status = 130;
    }
    output.finalization = finalization;
    output
}

fn select_client(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    command: &PanelRelocationCommand,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Option<ClientViewRecord>, Failure> {
    let caller = if command.client.is_none() {
        PanelTarget::prepare_optional(|name| std::env::var_os(name))?
            .map(|caller| caller.resolve(snapshot))
            .transpose()?
    } else {
        None
    };
    let reply = control::exchange(
        client,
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
    if clients.is_empty()
        && command.client.is_none()
        && !command.focus.unwrap_or(true)
        && command.ratio().is_none()
    {
        return Ok(None);
    }
    let selected = selection::select(&clients, command.client.as_ref(), caller.as_ref(), snapshot)?;
    if selected.view.phase != ClientViewPhase::Ready {
        return Err(selection::refusal(
            FailureKind::ServiceUnavailable,
            "client-not-ready",
            &[selected],
        ));
    }
    Ok(Some(selected.clone()))
}

fn execute(
    command: &PanelRelocationCommand,
    deadline: Instant,
    signals: &mut ArmedSignals,
    output: &mut Option<Receipt>,
    locale: Locale,
) -> Result<(), Failure> {
    signals.check_before(deadline)?;
    let (mut client, _, mut snapshot) = query::snapshot_session_until(deadline)?;
    let source = targeting::panel(&snapshot, &command.source)?;
    let selected = select_client(&mut client, &snapshot, command, deadline, signals)?;
    *output = Some(Receipt {
        session_id: snapshot.session_id.clone(),
        base_revision: snapshot.revision,
        source: source.clone(),
        client_id: selected.as_ref().map(|client| client.client_id.clone()),
        requested_focus: command.focus.unwrap_or(true),
        requested_ratio: command.ratio(),
        directory_path: None,
        directory_source: None,
        movement: None,
        directory: None,
        ratio: None,
        focus: None,
        source_layout: None,
        target_layout: None,
        stage: "preflight",
        reason: None,
        failure: None,
    });
    let receipt = output.as_mut().ok_or_else(internal)?;
    if let Some(selected) = &selected {
        let shown = view::shown(
            &mut client,
            selected,
            &snapshot,
            &source,
            true,
            deadline,
            signals,
        )?;
        receipt.source_layout = shown.layout;
        if shown.zoomed {
            return unchanged(receipt, "maximized-tab");
        }
    }
    let layouts = receipt.source_layout.is_some();
    let destination = match &command.destination {
        PanelRelocationDestination::Tab {
            tab,
            panel,
            direction,
            ..
        } => {
            let mut target = targeting::tab(&snapshot, tab)?;
            if let Some(selected) = &selected {
                let shown = view::shown(
                    &mut client,
                    selected,
                    &snapshot,
                    &target,
                    layouts,
                    deadline,
                    signals,
                )?;
                if let Some(focused) = shown.focused_panel_id {
                    target.panel_id = focused;
                }
                receipt.target_layout = shown.layout;
                if shown.zoomed {
                    return unchanged(receipt, "maximized-tab");
                }
            }
            if let Some(panel) = panel {
                let explicit = targeting::panel(&snapshot, panel)?;
                if !target.same_tab(&explicit) {
                    return Err(results::not_found(Resource::Panel, panel));
                }
                target = explicit;
            }
            if !target.exists(&snapshot) {
                return Err(workbench_changed());
            }
            WorkbenchPanelRelocateDestination::Tab {
                terminal_context_id: Some(target.terminal_context_id),
                tab_id: target.tab_id,
                target_panel_id: Some(target.panel_id),
                direction: *direction,
            }
        }
        PanelRelocationDestination::NewTab { context, label } => {
            WorkbenchPanelRelocateDestination::NewTab {
                terminal_context_id: Some(targeting::context(
                    &snapshot,
                    context.as_ref(),
                    &source,
                )?),
                label: label.clone(),
                index: None,
            }
        }
        PanelRelocationDestination::NewWorkspace {
            project,
            label,
            tab_label,
        } => {
            let project = project
                .as_ref()
                .map(|target| {
                    super::results::resolve_project(&snapshot, target)
                        .map(|project| project.project_id.clone())
                })
                .transpose()?;
            let (path, origin) =
                source_directory(&mut client, &snapshot, &source, deadline, signals)?;
            let label = label
                .clone()
                .unwrap_or_else(|| automatic_label(&path, locale));
            receipt.directory_path = Some(path);
            receipt.directory_source = Some(origin);
            WorkbenchPanelRelocateDestination::NewWorkspace {
                project_id: project,
                primary_directory_id: None,
                primary_directory_path: receipt.directory_path.clone(),
                label,
                tab_label: tab_label.clone(),
            }
        }
    };
    // Re-observe after preparation and before the one canonical transfer. View and topology are
    // separate owners; post-transfer checks retain a commit if Client publication later fails.
    if let Some(selected) = &selected {
        let shown = view::shown(
            &mut client,
            selected,
            &snapshot,
            &source,
            layouts,
            deadline,
            signals,
        )?;
        if shown.zoomed {
            return unchanged(receipt, "maximized-tab");
        }
        if let WorkbenchPanelRelocateDestination::Tab {
            terminal_context_id: Some(context),
            tab_id,
            target_panel_id: Some(panel),
            ..
        } = &destination
        {
            let target = Panel {
                terminal_context_id: context.clone(),
                tab_id: tab_id.clone(),
                panel_id: panel.clone(),
            };
            let shown = view::shown(
                &mut client,
                selected,
                &snapshot,
                &target,
                layouts,
                deadline,
                signals,
            )?;
            if shown.zoomed {
                return unchanged(receipt, "maximized-tab");
            }
            let implicit = matches!(
                command.destination,
                PanelRelocationDestination::Tab { panel: None, .. }
            );
            if implicit
                && shown
                    .focused_panel_id
                    .is_some_and(|focused| &focused != panel)
            {
                return Err(refusal(FailureKind::Rejected, "client-selection-changed"));
            }
        }
    }
    receipt.stage = "move";
    signals.check_before(deadline)?;
    let action = match &destination {
        WorkbenchPanelRelocateDestination::Tab {
            terminal_context_id: Some(context),
            tab_id,
            target_panel_id: Some(panel),
            direction,
        } if context == &source.terminal_context_id && tab_id == &source.tab_id => {
            WorkbenchAction::PanelMove {
                terminal_context_id: context.clone(),
                tab_id: tab_id.clone(),
                panel_id: source.panel_id.clone(),
                target_panel_id: panel.clone(),
                direction: *direction,
            }
        }
        _ => WorkbenchAction::PanelRelocate {
            terminal_context_id: source.terminal_context_id.clone(),
            tab_id: source.tab_id.clone(),
            panel_id: source.panel_id.clone(),
            destination,
        },
    };
    let within_tab = matches!(action, WorkbenchAction::PanelMove { .. });
    receipt.movement = Some(mutation::submit_action(
        &mut client,
        &snapshot,
        action,
        deadline,
        signals.poll_fd(),
    )?);
    let movement = receipt.movement.as_ref().ok_or_else(internal)?;
    let revision = movement.committed_revision().ok_or_else(internal)?;
    let target = Panel {
        terminal_context_id: movement
            .transfer()
            .map(|transfer| transfer.target_terminal_context_id.clone())
            .unwrap_or_else(|| source.terminal_context_id.clone()),
        tab_id: WorkbenchTabId::parse(
            movement
                .id_value(if within_tab { "tabId" } else { "targetTabId" })
                .ok_or_else(internal)?,
        )
        .map_err(|_| internal())?,
        panel_id: source.panel_id.clone(),
    };
    snapshot = query::refresh_snapshot(
        &mut client,
        &snapshot.session_id,
        revision,
        deadline,
        signals,
    )?;
    if !target.exists(&snapshot) {
        return Err(workbench_changed());
    }
    if let Some(path) = &receipt.directory_path {
        let terminal =
            query::primary_terminal(&snapshot, &Target::Id(target.panel_id.to_string()))?;
        let terminal = results::terminal_select(&snapshot, &terminal)?;
        let transfer = receipt
            .movement
            .as_ref()
            .and_then(|movement| movement.transfer())
            .ok_or_else(internal)?;
        let workspace_id = transfer
            .created_workspace_id
            .as_ref()
            .ok_or_else(internal)?;
        let directory_id = transfer
            .created_directory_id
            .as_ref()
            .ok_or_else(internal)?;
        let directory = snapshot
            .navigation
            .workspace_directory(workspace_id)
            .filter(|directory| {
                &directory.directory_id == directory_id
                    && &directory.path == path
                    && directory.worker_id.as_str() == terminal.worker_id
            })
            .ok_or_else(|| Failure::new(FailureKind::ProtocolInvalid))?;
        receipt.directory = Some(directory.clone());
    }
    if let Some(selected) = &selected {
        if let Some(ratio) = command.ratio() {
            receipt.stage = "ratio";
            let movement = receipt.movement.as_ref().ok_or_else(internal)?;
            let get = |name| movement.id_value(name).ok_or_else(internal);
            let identity = if within_tab {
                // Placement receipts do not carry the new split identity. Only the exact
                // committed snapshot can establish it without following a concurrent move.
                Some(&snapshot)
                    .filter(|snapshot| snapshot.revision == revision)
                    .and_then(|snapshot| view::parent_split(snapshot, &target))
                    .ok_or_else(workbench_changed)?
            } else {
                ClientSplitIdentity {
                    split_id: WorkbenchSplitId::parse(get("splitId")?).map_err(|_| internal())?,
                    first_slot_id: WorkbenchPanelSlotId::parse(get("firstSlotId")?)
                        .map_err(|_| internal())?,
                    second_slot_id: WorkbenchPanelSlotId::parse(get("secondSlotId")?)
                        .map_err(|_| internal())?,
                }
            };
            let path =
                view::split_path(&snapshot, &target, &identity).ok_or_else(workbench_changed)?;
            receipt.ratio = Some(view::effect(
                &mut client,
                selected,
                &snapshot,
                &ClientViewIntent::SetSplitRatio {
                    terminal_context_id: target.terminal_context_id.clone(),
                    tab_id: target.tab_id.clone(),
                    path,
                    ratio,
                    expected_split: Some(identity),
                },
                deadline,
                signals,
            )?);
            if !receipt
                .ratio
                .as_ref()
                .is_some_and(|answer| applied(answer, true))
            {
                return Ok(());
            }
        }
        if command.focus.unwrap_or(true) {
            receipt.stage = "focus";
            receipt.focus = Some(view::effect(
                &mut client,
                selected,
                &snapshot,
                &ClientViewIntent::Panel {
                    terminal_context_id: target.terminal_context_id.clone(),
                    tab_id: target.tab_id.clone(),
                    panel_id: target.panel_id.clone(),
                },
                deadline,
                signals,
            )?);
            if !receipt
                .focus
                .as_ref()
                .is_some_and(|answer| applied(answer, false))
            {
                return Ok(());
            }
        }
        if layouts {
            receipt.stage = "layouts";
            // The focus changed the selection on purpose, so the view it ended in is the baseline.
            let mut current = selected.clone();
            if let Some(view) = receipt.focus.as_ref().and_then(applied_view) {
                current.view = view.clone();
            }
            receipt.target_layout =
                view::layout(&mut client, &current, &snapshot, &target, deadline, signals)?;
            let remaining = source
                .tab_root(&snapshot)
                .and_then(|root| results::panel_ids_in(root).first().copied().cloned());
            receipt.source_layout = match remaining {
                Some(panel_id) => view::layout(
                    &mut client,
                    &current,
                    &snapshot,
                    &Panel { panel_id, ..source },
                    deadline,
                    signals,
                )?,
                None => None,
            };
        }
    }
    signals.check_before(deadline)?;
    receipt.stage = "complete";
    Ok(())
}
fn unchanged(receipt: &mut Receipt, reason: &'static str) -> Result<(), Failure> {
    receipt.reason = Some(reason);
    receipt.stage = "complete";
    Ok(())
}
fn source_directory(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    source: &Panel,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<(WorkbenchDirectoryPath, &'static str), Failure> {
    let terminal = query::primary_terminal(snapshot, &Target::Id(source.panel_id.to_string()))?;
    let (_, info) = query::read_terminal_processes_cancellable(
        client,
        deadline,
        snapshot,
        &terminal,
        signals.poll_fd(),
    )?;
    signals.check_before(deadline)?;
    let root = info
        .info
        .processes
        .iter()
        .find(|process| process.pid == info.info.root_pid)
        .ok_or_else(|| Failure::new(FailureKind::ServiceUnavailable))?;
    if let Some(path) = &root.current_directory {
        if !std::path::Path::new(path).is_absolute() {
            return Err(Failure::new(FailureKind::ProtocolInvalid));
        }
        Ok((
            WorkbenchDirectoryPath::parse(path)
                .map_err(|_| Failure::new(FailureKind::ProtocolInvalid))?,
            "terminal-process",
        ))
    } else {
        Ok((
            user_path::resolve(
                ".",
                user_path::HOST_GRAMMAR,
                |name| std::env::var_os(name),
                std::env::current_dir,
            )
            .map_err(|_| Failure::new(FailureKind::ServiceUnavailable))?,
            "current",
        ))
    }
}
fn automatic_label(path: &WorkbenchDirectoryPath, locale: Locale) -> WorkbenchLabel {
    let name = std::path::Path::new(path.as_str())
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(locale.cli_default_workspace_label());
    WorkbenchLabel::parse(&name.chars().take(512).collect::<String>()).unwrap_or_else(|_| {
        WorkbenchLabel::parse(locale.cli_default_workspace_label())
            .expect("localized default label")
    })
}
