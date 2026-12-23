//! `browser open`: one page placed where the Agent asks, on its terminal's machine unless
//! `--machine` names another, and the receipt of what that did: what was created and where, which
//! windows show it once they drew the commit, and whether the keyboard moved to it. A page goes
//! into the layout with no window running, and loads once Desktop shows the Session.

use super::{
    address, answer, choice_json, from_server, machine_label, own_machine, profile_choice, refusal,
    registry,
};
use crate::{
    cli::{
        Failure, FailureKind, Output,
        caller_context::CallerTerminal,
        client_control::{exchange as control, selection},
        command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch,
        creation::placement::{self, Parent},
        execution, failure_output, machines, mutation,
        placed_content::{Focus, PlacedContent, focus_json},
        query, results,
    },
    invocation::{
        BrowserOpen, BrowserPlace, BrowserPlacement, OutputFormat, Target, UsageContext,
        UsageReason,
    },
    local_client::LocalClient,
    localization::Locale,
};
use orchbee_workbench_protocol::{
    ClientKind, ClientViewAction, ClientViewAvailability, ClientViewControl,
    ClientViewControlReason, ClientViewControlStatus, ClientViewIntent, ClientViewOutcome,
    ClientViewPhase, ClientViewRecord, PageRegistry, Snapshot, TerminalPresentationId,
    WebContentOpener, WebContentPlacement, WebContentPlacementFallback, WebContentProfileChoice,
    WebContentUrl, WorkbenchAction, WorkbenchClientId, WorkbenchContentId, WorkbenchPanelId,
    WorkbenchPlacement, WorkbenchTabInsertIndex, WorkbenchWebOpenDestination, WorkbenchWorkspaceId,
    Workspace,
};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

pub(super) fn run(open: &BrowserOpen, format: OutputFormat, locale: Locale) -> Output {
    // The address is read before anything reaches the Session.
    let Some(url) = address::complete(&open.url) else {
        return failure_output(
            refusal(FailureKind::Rejected, "url-invalid"),
            Some(format),
            locale,
        );
    };
    let machine = match open
        .machine
        .as_deref()
        .map(machines::routing::placement)
        .transpose()
    {
        Ok(machine) => machine,
        Err(refused) => return machines::routing::refused(refused, format, locale),
    };
    answer(
        execution::Capability::WorkbenchMutation,
        Duration::from_secs(10),
        (format, locale),
        |deadline, signals| execute(open, &url, machine.as_ref(), deadline, signals),
        |text, document| text.cli_browser_opened(document),
    )
}

fn execute(
    open: &BrowserOpen,
    url: &WebContentUrl,
    machine: Option<&WorkbenchPlacement>,
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    let caller = CallerTerminal::read_optional(|name| std::env::var_os(name))?;
    let peek = open.placement() == BrowserPlacement::Peek;
    if open.place.is_none() && caller.is_none() && !peek {
        return Err(target_required());
    }
    signals.check_before(deadline)?;
    let connected = query::stream_snapshot(deadline, signals.poll_fd());
    signals.check_before(deadline)?;
    let (mut client, mut snapshot) = connected?;
    if peek {
        return self::peek(
            &mut client,
            &snapshot,
            (open, url, machine, caller.as_ref()),
            deadline,
            signals,
        );
    }
    let mut prepared = None;
    let receipt =
        mutation::submit_fresh_action(&mut client, &mut snapshot, deadline, signals, |snapshot| {
            let place = prepare(open, url, machine, caller.as_ref(), snapshot)?;
            let action = place.action.clone();
            prepared = Some(place);
            Ok(action)
        })
        .map_err(from_server)?;
    let prepared = prepared.ok_or_else(|| Failure::new(FailureKind::InternalFailure))?;
    let placed = PlacedContent::read(&receipt)?;
    // How the page was shown; none when the Area already showed that address.
    let placement = receipt.web_placement();
    // What follows observes the commit; none of it undoes or repeats it.
    let registry = registry(&mut client, &snapshot, deadline, signals)
        .ok()
        .flatten();
    let windows = placed.windows(&mut client, &snapshot.session_id, deadline, signals);
    let focus = open.client.as_ref().filter(|_| open.focus).map(|asked| {
        windows
            .iter()
            .flatten()
            .find(|window| &window.client_id == asked)
            .map_or(Focus::NotMoved("client-not-found"), |window| {
                placed.focus(
                    &mut client,
                    &snapshot.session_id,
                    window,
                    |_| true,
                    deadline,
                    signals,
                )
            })
    });
    drop(client);
    // The snapshot is the one the command was planned on, which holds no Area the page opened.
    let workspace = snapshot
        .navigation
        .context_workspace(&placed.context)
        .or_else(|| {
            snapshot
                .navigation
                .workspaces
                .iter()
                .find(|workspace| workspace.workspace_id == prepared.workspace)
        });
    Ok(json!({
        "schema": "orchbee.browser.open",
        "version": 1,
        "source": {
            "kind": "workbench-command",
            "sessionId": snapshot.session_id,
            "requestId": receipt.request_id(),
            "expectedRevision": snapshot.revision,
        },
        "result": {
            "outcome": if placement.is_some() { "opened" } else { "existing" },
            "url": url.as_str(),
            "contentId": placed.content.as_str(),
            "handle": crate::invocation::handles::content(placed.content.as_str()),
            "placed": placement.map(|(placed, _)| placement_token(placed)),
            "fallback": placement.and_then(|(_, fallback)| fallback).map(fallback_token),
            "revision": placed.revision,
            "workspaceId": workspace.map_or(&prepared.workspace, |workspace| &workspace.workspace_id),
            "terminalContextId": placed.context.as_str(),
            "tabId": placed.tab.as_str(),
            "panelId": placed.panel.as_str(),
            "clientId": null,
            "machine": prepared.machine.as_str(),
            "machineLabel": machine_label(&prepared.machine),
            "onThisComputer": prepared.machine == own_machine(&snapshot),
            "profile": choice_json(&snapshot, &prepared.profile),
            "desktop": desktop(registry.as_ref(), windows.as_deref()),
            "state": state(registry.as_ref(), &placed.content),
            "windows": windows.as_deref().map(|windows| windows
                .iter()
                .filter_map(|window| placed.shown(window, workspace?))
                .collect::<Vec<_>>()),
            "focus": focus_json(open.focus, focus),
        },
    }))
}

/// One attempt's command, and the facts the receipt names from the snapshot it came from.
struct Prepared {
    action: WorkbenchAction,
    workspace: WorkbenchWorkspaceId,
    machine: WorkbenchPlacement,
    profile: WebContentProfileChoice,
}

/// The place a page is opened from: a Panel, the caller's or the one `--panel` names, or an Area
/// of Tabs or a Workspace.
enum Anchor<'a> {
    Panel(results::LocatedPanel<'a>),
    Area(
        &'a Workspace,
        &'a orchbee_workbench_protocol::TerminalContext,
    ),
    Workspace(&'a Workspace),
}

fn prepare(
    open: &BrowserOpen,
    url: &WebContentUrl,
    machine: Option<&WorkbenchPlacement>,
    caller: Option<&CallerTerminal>,
    snapshot: &Snapshot,
) -> Result<Prepared, Failure> {
    let row = caller_row(caller, snapshot)?;
    let anchor = match &open.place {
        Some(BrowserPlace::Panel(target)) => {
            Anchor::Panel(results::locate_panel(snapshot, target)?)
        }
        Some(BrowserPlace::Area(target)) => {
            let (workspace, context) = results::locate_tab_area(snapshot, target)?;
            Anchor::Area(workspace, context)
        }
        Some(BrowserPlace::Workspace(target)) => {
            Anchor::Workspace(results::resolve_workspace(snapshot, target)?)
        }
        None => {
            let row = row.as_ref().ok_or_else(target_required)?;
            Anchor::Panel(results::locate_panel(
                snapshot,
                &Target::Id(row.panel_id.clone()),
            )?)
        }
    };
    let workspace = match &anchor {
        Anchor::Panel(located) => snapshot
            .navigation
            .context_workspace(&located.context.terminal_context_id)
            .ok_or_else(|| Failure::new(FailureKind::NotFound))?,
        Anchor::Area(workspace, _) | Anchor::Workspace(workspace) => workspace,
    };
    let destination = match (open.placement(), &anchor) {
        (BrowserPlacement::Beside, Anchor::Panel(located)) => WorkbenchWebOpenDestination::Beside {
            terminal_context_id: located.context.terminal_context_id.clone(),
            tab_id: located.tab.tab_id.clone(),
            panel_id: located.panel.panel_id.clone(),
        },
        (BrowserPlacement::Tab, Anchor::Panel(located)) => {
            let after = located
                .context
                .tabs
                .iter()
                .position(|tab| tab.tab_id == located.tab.tab_id)
                .map_or(located.context.tabs.len(), |position| position + 1);
            WorkbenchWebOpenDestination::NewTab {
                terminal_context_id: located.context.terminal_context_id.clone(),
                index: Some(
                    WorkbenchTabInsertIndex::new(after)
                        .map_err(|_| Failure::new(FailureKind::InternalFailure))?,
                ),
            }
        }
        (BrowserPlacement::Tab, Anchor::Area(_, context)) => WorkbenchWebOpenDestination::NewTab {
            terminal_context_id: context.terminal_context_id.clone(),
            index: None,
        },
        (BrowserPlacement::Tab, Anchor::Workspace(workspace)) => {
            WorkbenchWebOpenDestination::NewTab {
                terminal_context_id: workspace.terminal_context_id.clone(),
                index: None,
            }
        }
        (BrowserPlacement::Float, _) => WorkbenchWebOpenDestination::Float { raised: true },
        // The parser admits beside only from a Panel, and a Peek never reaches the layout.
        (BrowserPlacement::Beside | BrowserPlacement::Peek, _) => {
            return Err(Failure::new(FailureKind::InternalFailure));
        }
    };
    let machine = match (machine, &row, &anchor) {
        (Some(machine), ..) => machine.clone(),
        // A page an Agent opens runs where the Agent's terminal runs.
        (None, Some(row), _) => terminal_machine(snapshot, row)?,
        (None, None, Anchor::Panel(located)) => {
            placement::machines(snapshot, &located.panel.panel_id, Parent::Tab)
                .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?
                .new_terminal
        }
        (None, None, Anchor::Area(_, context)) => snapshot
            .navigation
            .context_placement(&context.terminal_context_id),
        (None, None, Anchor::Workspace(workspace)) => snapshot
            .navigation
            .context_placement(&workspace.terminal_context_id),
    };
    let profile = profile_choice(snapshot, &open.profile)?;
    Ok(Prepared {
        action: WorkbenchAction::WebContentOpen {
            workspace_id: workspace.workspace_id.clone(),
            machine: machine.clone(),
            profile: profile.clone(),
            url: Some(url.clone()),
            opener: opener(row.as_ref())?,
            adopt: None,
            destination,
        },
        workspace: workspace.workspace_id.clone(),
        machine,
        profile,
    })
}

/// The caller's own terminal row; a caller no row binds is stale, and never falls back to the
/// place a window focuses.
fn caller_row(
    caller: Option<&CallerTerminal>,
    snapshot: &Snapshot,
) -> Result<Option<results::TerminalRow>, Failure> {
    caller
        .map(|caller| caller.row(snapshot).ok_or_else(|| caller.stale()))
        .transpose()
}

/// Where the caller's terminal runs: its own machine, a child terminal's included.
pub(super) fn terminal_machine(
    snapshot: &Snapshot,
    row: &results::TerminalRow,
) -> Result<WorkbenchPlacement, Failure> {
    let internal = || Failure::new(FailureKind::InternalFailure);
    let panel = WorkbenchPanelId::parse(&row.panel_id).map_err(|_| internal())?;
    let presentation =
        TerminalPresentationId::parse(&row.presentation_id).map_err(|_| internal())?;
    placement::machines(snapshot, &panel, Parent::Presentation(&presentation))
        .map(|machines| machines.new_terminal)
        .ok_or_else(internal)
}

fn opener(row: Option<&results::TerminalRow>) -> Result<Option<WebContentOpener>, Failure> {
    row.map(|row| {
        TerminalPresentationId::parse(&row.presentation_id)
            .map(|presentation_id| WebContentOpener::Terminal { presentation_id })
            .map_err(|_| Failure::new(FailureKind::InternalFailure))
    })
    .transpose()
}

/// Outside an Orchbee terminal there is no caller to place a page beside.
fn target_required() -> Failure {
    let mut failure = Failure::new(FailureKind::InvalidUsage);
    failure.usage = Some(Box::new(UsageReason::MissingRequired {
        context: UsageContext::Path("browser open"),
        requirement: "'--panel', '--area' or '--workspace'",
    }));
    failure
}

/// Whether Desktop shows the Session, as the page registry says, else as the windows say when one
/// of them is Desktop; `null` when neither says.
fn desktop(registry: Option<&PageRegistry>, windows: Option<&[ClientViewRecord]>) -> Value {
    if let Some(registry) = registry {
        return json!(registry.desktop);
    }
    match windows {
        Some(windows)
            if windows
                .iter()
                .any(|window| window.client_kind == Some(ClientKind::Desktop)) =>
        {
            json!("running")
        }
        _ => Value::Null,
    }
}

/// The page's state in the registry, `null` while the Session keeps none.
fn state(registry: Option<&PageRegistry>, content: &WorkbenchContentId) -> Value {
    registry
        .and_then(|registry| {
            registry
                .pages
                .iter()
                .find(|page| &page.content_id == content)
        })
        .map_or(Value::Null, |page| json!(page.state))
}

fn placement_token(placement: WebContentPlacement) -> &'static str {
    match placement {
        WebContentPlacement::NewTab => "new-tab",
        WebContentPlacement::NewArea => "new-area",
        WebContentPlacement::Split => "split",
        WebContentPlacement::Float => "float",
    }
}

fn fallback_token(fallback: WebContentPlacementFallback) -> &'static str {
    match fallback {
        WebContentPlacementFallback::AreaLimit => "area-limit",
        WebContentPlacementFallback::SplitLimit => "split-limit",
    }
}

/// `browser open --placement peek`: the page opens in one Desktop window's Peek, over what it
/// shows, and no Workspace holds it.
fn peek(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    (open, url, machine, caller): (
        &BrowserOpen,
        &WebContentUrl,
        Option<&WorkbenchPlacement>,
        Option<&CallerTerminal>,
    ),
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Result<Value, Failure> {
    let row = caller_row(caller, snapshot)?;
    let machine = match (machine, &row) {
        (Some(machine), _) => machine.clone(),
        (None, Some(row)) => terminal_machine(snapshot, row)?,
        // Outside an Orchbee terminal, `localhost` is this computer's, where the command runs.
        (None, None) => WorkbenchPlacement::Local,
    };
    let profile = profile_choice(snapshot, &open.profile)?;
    let opener = opener(row.as_ref())?;
    let mut window = peek_window(client, snapshot, open.client.as_ref(), deadline, signals)?;
    for _ in 0..3 {
        let operation_id = query::request_id()?;
        let answer = control::submit_control(
            client,
            &snapshot.session_id,
            ClientViewControl {
                operation_id: operation_id.clone(),
                client_id: window.client_id.clone(),
                expected_view_revision: window.view_revision,
                minimum_workbench_revision: snapshot.revision,
                intent: ClientViewIntent::Peek {
                    url: url.clone(),
                    machine: machine.clone(),
                    profile: profile.clone(),
                    opener: opener.clone(),
                },
            },
            deadline,
            signals,
        )?;
        if let Some(ClientViewOutcome::Operation { operation }) =
            answer.reply.as_ref().map(|reply| &reply.outcome)
            && let ClientViewControlStatus::PeekOpened { content_id, .. } = &operation.status
            && answer.exit_code() == 0
        {
            let registry = registry(client, snapshot, deadline, signals).ok().flatten();
            return Ok(json!({
                "schema": "orchbee.browser.open",
                "version": 1,
                "source": {
                    "kind": "client-control",
                    "sessionId": snapshot.session_id,
                    "operationId": operation_id,
                },
                "result": {
                    "outcome": "opened",
                    "url": url.as_str(),
                    "contentId": content_id.as_str(),
                    "handle": crate::invocation::handles::content(content_id.as_str()),
                    "placed": "peek",
                    "fallback": null,
                    "revision": null,
                    "workspaceId": null,
                    "terminalContextId": null,
                    "tabId": null,
                    "panelId": null,
                    "clientId": window.client_id.as_str(),
                    "machine": machine.as_str(),
                    "machineLabel": machine_label(&machine),
                    "onThisComputer": machine == own_machine(snapshot),
                    "profile": choice_json(snapshot, &profile),
                    "desktop": desktop(registry.as_ref(), Some(std::slice::from_ref(&window))),
                    "state": state(registry.as_ref(), content_id),
                    "windows": [{
                        "clientId": window.client_id.as_str(),
                        "kind": "desktop",
                        "shows": "shown",
                    }],
                    "focus": focus_json(false, None),
                },
            }));
        }
        match control::refusal_reason(answer.reply.as_ref().map(|reply| &reply.outcome)) {
            Some(ClientViewControlReason::StaleView) => {}
            Some(ClientViewControlReason::PeekBusy) => {
                return Err(refusal(FailureKind::Rejected, "peek-busy"));
            }
            Some(ClientViewControlReason::AgentPagesDisabled) => {
                return Err(refusal(FailureKind::Rejected, "agent-pages-disabled"));
            }
            Some(ClientViewControlReason::Unsupported) => {
                return Err(refusal(FailureKind::NotFound, "no-client"));
            }
            _ => {
                return Err(control::submission_refusal(
                    answer.exit_code(),
                    answer.reply.as_ref().map(|reply| &reply.outcome),
                )
                .unwrap_or_else(|| Failure::new(FailureKind::ProtocolInvalid)));
            }
        }
        window = peek_window(client, snapshot, Some(&window.client_id), deadline, signals)?;
    }
    Err(Failure::new(FailureKind::ServiceUnavailable))
}

/// The Desktop window a Peek opens in: the one `--client` names, or the only ready one. A TUI never
/// takes one, since its Peek takes the keys a person types into a terminal.
fn peek_window(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    explicit: Option<&WorkbenchClientId>,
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
        ClientViewOutcome::Denied {} => return Err(Failure::new(FailureKind::Denied)),
        ClientViewOutcome::Unavailable { .. } => {
            return Err(Failure::new(FailureKind::ServiceUnavailable));
        }
        _ => return Err(Failure::new(FailureKind::ProtocolInvalid)),
    };
    let ready = |window: &&ClientViewRecord| {
        window.availability == ClientViewAvailability::Current
            && window.view.phase == ClientViewPhase::Ready
            && window.client_kind == Some(ClientKind::Desktop)
    };
    if let Some(id) = explicit {
        return clients
            .iter()
            .find(|window| &window.client_id == id)
            .filter(ready)
            .cloned()
            .ok_or_else(|| refusal(FailureKind::NotFound, "no-client"));
    }
    let candidates: Vec<_> = clients.iter().filter(ready).collect();
    match candidates.as_slice() {
        [window] => Ok((*window).clone()),
        [] => Err(refusal(FailureKind::NotFound, "no-client")),
        _ => Err(selection::refusal(
            FailureKind::Ambiguous,
            "client-ambiguous",
            &candidates,
        )),
    }
}
