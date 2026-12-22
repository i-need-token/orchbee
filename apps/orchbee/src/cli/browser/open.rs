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
        client_control::{Answer, exchange as control, selection},
        command_interrupt::ArmedSignals,
        console_interrupt::SignalWatch,
        creation::placement::{self, Parent},
        execution, failure_output, machines, mutation, query, results,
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
    ClientViewPhase, ClientViewRecord, PageRegistry, SessionId, Snapshot, TerminalPresentationId,
    WebContentOpener, WebContentPlacement, WebContentPlacementFallback, WebContentProfileChoice,
    WebContentUrl, WorkbenchAction, WorkbenchClientId, WorkbenchContentId, WorkbenchPanelId,
    WorkbenchPlacement, WorkbenchRevision, WorkbenchTabId, WorkbenchTabInsertIndex,
    WorkbenchTerminalContextId, WorkbenchWebOpenDestination, WorkbenchWorkspaceId, Workspace,
};
use serde_json::{Value, json};
use std::{
    thread,
    time::{Duration, Instant},
};

/// The longest a receipt waits for the windows to draw the commit before it reports them.
const WINDOWS_CATCH_UP: Duration = Duration::from_millis(1_500);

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
    let id = |name| {
        receipt
            .id_value(name)
            .ok_or_else(|| Failure::new(FailureKind::InternalFailure))
    };
    let placed = Placed {
        revision: receipt
            .committed_revision()
            .ok_or_else(|| Failure::new(FailureKind::InternalFailure))?,
        content: WorkbenchContentId::parse(id("contentId")?)
            .map_err(|_| Failure::new(FailureKind::InternalFailure))?,
        context: WorkbenchTerminalContextId::parse(id("terminalContextId")?)
            .map_err(|_| Failure::new(FailureKind::InternalFailure))?,
        tab: WorkbenchTabId::parse(id("tabId")?)
            .map_err(|_| Failure::new(FailureKind::InternalFailure))?,
        panel: WorkbenchPanelId::parse(id("panelId")?)
            .map_err(|_| Failure::new(FailureKind::InternalFailure))?,
        placement: receipt.web_placement(),
    };
    // What follows observes the commit; none of it undoes or repeats it.
    let registry = registry(&mut client, &snapshot, deadline, signals)
        .ok()
        .flatten();
    let windows = windows(
        &mut client,
        &snapshot.session_id,
        placed.revision,
        deadline.min(Instant::now() + WINDOWS_CATCH_UP),
        signals,
    );
    let focus = match &open.client {
        Some(client_id) if open.focus => Some(focus(
            &mut client,
            &snapshot.session_id,
            client_id,
            &placed,
            windows.as_deref().unwrap_or_default(),
            deadline,
            signals,
        )),
        _ => None,
    };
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
            "outcome": if placed.placement.is_some() { "opened" } else { "existing" },
            "url": url.as_str(),
            "contentId": placed.content.as_str(),
            "handle": crate::invocation::handles::content(placed.content.as_str()),
            "placed": placed.placement.map(|(placed, _)| placement_token(placed)),
            "fallback": placed.placement.and_then(|(_, fallback)| fallback).map(fallback_token),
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
                .filter_map(|window| shown(window, workspace?, &placed))
                .collect::<Vec<_>>()),
            "focus": focus_json(open.focus, focus),
        },
    }))
}

/// What the Server committed for a page in the layout: where it sits, and how it was shown, which
/// `None` means the Area already showed that address.
struct Placed {
    revision: WorkbenchRevision,
    content: WorkbenchContentId,
    context: WorkbenchTerminalContextId,
    tab: WorkbenchTabId,
    panel: WorkbenchPanelId,
    placement: Option<(WebContentPlacement, Option<WebContentPlacementFallback>)>,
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
    let Some(caller) = caller else {
        return Ok(None);
    };
    results::terminal_rows(snapshot)
        .into_iter()
        .find(|row| caller.binds(row))
        .map(Some)
        .ok_or_else(|| caller.stale())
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

/// The Session's current windows once each drew `revision`, or as they stand when `until` passes
/// first; `None` when they could not be read.
fn windows(
    client: &mut LocalClient,
    session: &SessionId,
    revision: WorkbenchRevision,
    until: Instant,
    signals: &mut ArmedSignals,
) -> Option<Vec<ClientViewRecord>> {
    loop {
        let reply = control::exchange(client, session, ClientViewAction::List {}, until, signals);
        let ClientViewOutcome::Listed { clients } = reply.ok()?.outcome else {
            return None;
        };
        let current: Vec<_> = clients
            .into_iter()
            .filter(|window| window.availability == ClientViewAvailability::Current)
            .collect();
        let drawn = current.iter().all(|window| {
            window.view.phase == ClientViewPhase::Unavailable
                || window.view.workbench_revision >= revision
        });
        if drawn || Instant::now() + Duration::from_millis(50) >= until {
            return Some(current);
        }
        thread::sleep(Duration::from_millis(50));
    }
}

/// How `window` shows the page, which `workspace` holds: among the Tabs it shows, in the background
/// of the Workspace it shows, or not known before it drew the commit. A window on another Workspace
/// is not listed.
fn shown(window: &ClientViewRecord, workspace: &Workspace, placed: &Placed) -> Option<Value> {
    let selected = &window.view.selection.as_ref()?.terminal_context_id;
    if selected != &placed.context && !workspace.holds_terminal_context(selected) {
        return None;
    }
    let shows = if window.view.workbench_revision < placed.revision {
        "unknown"
    } else if window
        .view
        .shown_tab_ids
        .as_ref()
        .is_some_and(|shown| shown.ids().contains(&placed.tab))
        || window
            .view
            .selection
            .as_ref()
            .is_some_and(|selection| selection.tab_id.as_ref() == Some(&placed.tab))
    {
        "shown"
    } else {
        "background"
    };
    Some(json!({
        "clientId": window.client_id.as_str(),
        "kind": window.client_kind.map(kind_token),
        "shows": shows,
    }))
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

fn kind_token(kind: ClientKind) -> &'static str {
    match kind {
        ClientKind::Desktop => "desktop",
        ClientKind::Tui => "tui",
    }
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

/// How a focus the Agent asked for ended: moved, or why not.
enum Focus {
    Moved,
    NotMoved(&'static str),
}

fn focus_json(requested: bool, focus: Option<Focus>) -> Value {
    match (requested, focus) {
        (false, _) | (true, None) => {
            json!({"requested": requested, "moved": false, "reason": null})
        }
        (true, Some(Focus::Moved)) => json!({"requested": true, "moved": true, "reason": null}),
        (true, Some(Focus::NotMoved(reason))) => {
            json!({"requested": true, "moved": false, "reason": reason})
        }
    }
}

/// Move `client_id`'s keyboard to the new page once that window drew it. A focus that does not
/// apply leaves the page where it is: the receipt says why, and the command still succeeds.
fn focus(
    client: &mut LocalClient,
    session: &SessionId,
    client_id: &WorkbenchClientId,
    placed: &Placed,
    windows: &[ClientViewRecord],
    deadline: Instant,
    signals: &mut ArmedSignals,
) -> Focus {
    let Some(mut window) = windows
        .iter()
        .find(|window| &window.client_id == client_id)
        .cloned()
    else {
        return Focus::NotMoved("client-not-found");
    };
    for _ in 0..3 {
        if window.view.workbench_revision < placed.revision
            || window.view.phase != ClientViewPhase::Ready
        {
            return Focus::NotMoved("client-not-ready");
        }
        let Ok(operation_id) = query::request_id() else {
            return Focus::NotMoved("internal-failure");
        };
        let answer = control::submit_control(
            client,
            session,
            ClientViewControl {
                operation_id,
                client_id: client_id.clone(),
                expected_view_revision: window.view_revision,
                minimum_workbench_revision: placed.revision,
                intent: ClientViewIntent::ContentFocus {
                    terminal_context_id: placed.context.clone(),
                    tab_id: placed.tab.clone(),
                    panel_id: placed.panel.clone(),
                    content_id: placed.content.clone(),
                },
            },
            deadline,
            signals,
        );
        let answer = match answer {
            Ok(answer) if applied(&answer) => return Focus::Moved,
            Ok(answer) if answer.stale_refusal() => answer,
            Ok(answer) => return Focus::NotMoved(refused(&answer)),
            Err(failure) => return Focus::NotMoved(failure.kind.as_str()),
        };
        drop(answer);
        match control::exchange(
            client,
            session,
            ClientViewAction::Get {
                client_id: client_id.clone(),
            },
            deadline,
            signals,
        )
        .map(|reply| reply.outcome)
        {
            Ok(ClientViewOutcome::Found { client }) => window = *client,
            _ => return Focus::NotMoved("client-not-found"),
        }
    }
    Focus::NotMoved("stale-view")
}

fn applied(answer: &Answer) -> bool {
    answer.exit_code() == 0
        && matches!(
            answer.reply.as_ref().map(|reply| &reply.outcome),
            Some(ClientViewOutcome::Operation { operation })
                if matches!(operation.status, ClientViewControlStatus::Applied { .. })
        )
}

/// Why a window did not apply a control: its own reason, else how the wait ended.
fn refused(answer: &Answer) -> &'static str {
    match control::refusal_reason(answer.reply.as_ref().map(|reply| &reply.outcome)) {
        Some(reason) => reason_token(reason),
        None => match answer.exit_code() {
            7 => "timeout",
            8 => "outcome-unknown",
            130 => "cancelled",
            5 => "transport-loss",
            _ => "not-applied",
        },
    }
}

/// A window's reason as the receipt names it, in the protocol's words.
const fn reason_token(reason: ClientViewControlReason) -> &'static str {
    match reason {
        ClientViewControlReason::Busy => "busy",
        ClientViewControlReason::ModalOpen => "modal-open",
        ClientViewControlReason::InsufficientSpace => "insufficient-space",
        ClientViewControlReason::StaleView => "stale-view",
        ClientViewControlReason::TargetUnavailable => "target-unavailable",
        ClientViewControlReason::ProjectionUnavailable => "projection-unavailable",
        ClientViewControlReason::Interrupted => "interrupted",
        ClientViewControlReason::ClientDisconnected => "client-disconnected",
        ClientViewControlReason::Expired => "expired",
        ClientViewControlReason::Unsupported => "unsupported",
        ClientViewControlReason::PeekBusy => "peek-busy",
        ClientViewControlReason::AgentPagesDisabled => "agent-pages-disabled",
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
