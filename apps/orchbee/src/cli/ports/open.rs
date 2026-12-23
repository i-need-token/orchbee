//! `port open` and `process open`: the page of ports and processes of the Workspace the command
//! runs in, on the category it names. Only a window whose focused Panel is the command's own gives
//! the page its keyboard, so an Agent never takes the keys from the Panel a person types in.

use super::refusal;
use crate::{
    cli::{
        Failure, FailureKind, Output, answer,
        caller_context::CallerTerminal,
        client_control::{exchange as control, selection},
        command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch,
        execution, mutation, output,
        placed_content::{Focus, PlacedContent, focus_json},
        query,
    },
    cli_text::CliText,
    invocation::{OutputFormat, Target, handles},
    local_client::LocalClient,
    localization::Locale,
};
use orchbee_workbench_protocol::{
    ClientViewAction, ClientViewAvailability, ClientViewOutcome, ClientViewRecord, ProcessesView,
    Snapshot, WorkbenchAction, WorkbenchClientId, WorkbenchTerminalContextId, Workspace,
};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

const BUDGET: Duration = Duration::from_secs(10);

/// The receipt, and the label of the Workspace its text names.
struct Opened {
    document: Value,
    workspace: String,
}

pub(super) fn run(view: ProcessesView, format: OutputFormat, locale: Locale) -> Output {
    answer::run(
        execution::Capability::WorkbenchMutation,
        BUDGET,
        (format, locale),
        |deadline, signals| execute(view, deadline, signals),
        |opened| match format {
            OutputFormat::Json => output::encode_document(&opened.document),
            OutputFormat::Text => output::encode_text(
                &CliText::new(locale)
                    .cli_processes_opened(&opened.document["result"], &opened.workspace),
            ),
        },
    )
}

/// Where the command was typed.
enum Origin {
    /// In an Orchbee terminal.
    Terminal(CallerTerminal),
    /// Outside, for the one window that shows a Workspace of the Session.
    Window(WorkbenchClientId, WorkbenchTerminalContextId),
}

/// The Workspace a command opens the page in, as one snapshot has it, with the Panel of the
/// command's own terminal.
struct Place {
    workspace: Workspace,
    panel: Option<Target>,
}

impl Origin {
    fn place(&self, snapshot: &Snapshot) -> Result<Place, Failure> {
        let (context, panel) = match self {
            Self::Terminal(caller) => {
                let row = caller.row(snapshot).ok_or_else(|| caller.stale())?;
                let context = WorkbenchTerminalContextId::parse(&row.terminal_context_id)
                    .map_err(|_| Failure::new(FailureKind::ProtocolInvalid))?;
                (context, Some(Target::Id(row.panel_id)))
            }
            Self::Window(_, context) => (context.clone(), None),
        };
        let workspace = snapshot
            .navigation
            .context_workspace(&context)
            .ok_or_else(|| Failure::new(FailureKind::NotFound))?;
        Ok(Place {
            workspace: workspace.clone(),
            panel,
        })
    }
}

fn execute(
    view: ProcessesView,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Opened, Failure> {
    let caller = CallerTerminal::read_optional(|name| std::env::var_os(name))?;
    signals.check_before(deadline)?;
    let connected = query::stream_snapshot(deadline, signals.poll_fd());
    signals.check_before(deadline)?;
    let (mut client, mut snapshot) = connected?;
    let origin = match caller {
        Some(caller) => Origin::Terminal(caller),
        None => only_window(&mut client, &snapshot, deadline, signals)?,
    };
    let mut place = None;
    let receipt =
        mutation::submit_fresh_action(&mut client, &mut snapshot, deadline, signals, |snapshot| {
            let found = place.insert(origin.place(snapshot)?);
            Ok(WorkbenchAction::ProcessesContentOpen {
                workspace_id: found.workspace.workspace_id.clone(),
                view,
                raised: true,
            })
        })?;
    let Place { workspace, panel } =
        place.ok_or_else(|| Failure::new(FailureKind::InternalFailure))?;
    let placed = PlacedContent::read(&receipt)?;
    let windows = placed.windows(&mut client, &snapshot.session_id, deadline, signals);
    let asked = |window: &ClientViewRecord| match &origin {
        Origin::Terminal(_) => panel
            .as_ref()
            .is_some_and(|panel| selection::focuses(window, panel)),
        Origin::Window(client_id, _) => window.client_id == *client_id,
    };
    let mut focus = None;
    let mut rows = Vec::new();
    for window in windows.iter().flatten() {
        let mut moved = false;
        if asked(window) {
            let answer = placed.focus(
                &mut client,
                &snapshot.session_id,
                window,
                asked,
                deadline,
                signals,
            );
            moved = matches!(answer, Focus::Moved);
            // One window that moved is what the command was typed for.
            if moved || focus.is_none() {
                focus = Some(answer);
            }
        }
        if let Some(mut row) = placed.shown(window, &workspace) {
            if moved {
                row["shows"] = json!("shown");
            }
            rows.push(row);
        }
    }
    Ok(Opened {
        document: json!({
            "schema": "orchbee.processes.open",
            "version": 1,
            "source": {
                "kind": "workbench-command",
                "sessionId": snapshot.session_id,
                "requestId": receipt.request_id(),
                "expectedRevision": snapshot.revision,
            },
            "result": {
                "outcome": if receipt.outcome() == "existing" { "existing" } else { "opened" },
                "view": view,
                "contentId": placed.content.as_str(),
                "handle": handles::content(placed.content.as_str()),
                "revision": placed.revision,
                "workspaceId": workspace.workspace_id,
                "terminalContextId": placed.context.as_str(),
                "tabId": placed.tab.as_str(),
                "panelId": placed.panel.as_str(),
                "windows": windows.is_some().then_some(rows),
                "focus": focus_json(focus.is_some(), focus),
            },
        }),
        workspace: workspace.label.as_str().to_owned(),
    })
}

/// The one current window that shows a Workspace.
///
/// # Errors
/// Several windows, or none: nothing says which Workspace is meant.
fn only_window(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Origin, Failure> {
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
        _ => return Err(Failure::new(FailureKind::ProtocolInvalid)),
    };
    let mut showing = clients
        .into_iter()
        .filter(|window| window.availability == ClientViewAvailability::Current)
        .filter_map(|window| Some((window.client_id, window.view.selection?.terminal_context_id)));
    match (showing.next(), showing.next()) {
        (Some((client_id, context)), None) => Ok(Origin::Window(client_id, context)),
        (None, _) => Err(refusal(FailureKind::NotFound, "no-window")),
        (Some(_), Some(_)) => Err(refusal(FailureKind::Ambiguous, "several-windows")),
    }
}
