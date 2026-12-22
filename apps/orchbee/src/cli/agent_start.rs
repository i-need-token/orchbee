//! Agent startup in one place beside a reference Panel: a new Tab in its Workspace (the default),
//! a new Panel split from it, a new child terminal of it, or that Panel's own prompt. A new
//! terminal runs the Agent as its shell's first command when the start is exactly the catalog
//! command; otherwise one submission is typed at the terminal's confirmed prompt. The start returns
//! after the early check, or with `--wait-ready` once the Agent is idle; a canonical Session that an
//! existing hook reports still confirms readiness.
//! A place whose terminal would run on another machine than this computer, or a provider the
//! Session's Server does not know, is refused before anything is created or typed. Every failure
//! retains the independently known effects, including a Panel or child terminal this invocation
//! created, which stays. A focus that misses it is reported beside the start, not as a failure.

use super::Failure;
use super::creation::workflow::FocusMiss;
use super::output;
use super::{FailureKind, Output, failure_output};
use crate::cli_text::CliText;
use crate::{
    agent_start::Request,
    cli::{
        caller_context::PanelTarget,
        command_interrupt::{ArmedSignals, Finish},
    },
};
use crate::{
    cli_text::StartedAt,
    invocation::{AgentStartCommand, AgentStartPlace, AgentTarget, OutputFormat, Target},
    localization::Locale,
};
use orchbee_agent_observation_protocol::AgentProviderId;
use orchbee_client_server_protocol::TerminalId;
use orchbee_workbench_protocol::{Snapshot, TerminalPresentationId, WorkbenchPanelId};
use serde_json::json;
use std::ffi::OsString;
use std::time::{Duration, Instant};

mod place;
mod ready;
mod report;
use report::{Report, Verdict};

const FAILURE_SCHEMA: &str = "orchbee.cli.failure.agent-start";
/// The pause before starting again on a new terminal whose shell is not ready yet.
const PROMPT_RETRY: Duration = Duration::from_millis(250);
/// How long a new terminal's prompt gate refusals, each of which typed nothing, are attempted
/// again: a shell that still runs its profile redraws its prompt for seconds. The picker's
/// first-prompt fallback waits as long.
const NEW_SHELL_SETTLE: Duration = Duration::from_secs(30);
/// How long `--here` waits for zero-mark shells (`Unmarked`) to emit initial prompt marks.
const UNMARKED_SHELL_SETTLE: Duration = Duration::from_secs(10);

#[derive(Clone, Copy)]
enum PromptRetryPolicy {
    NewShell,
    HereUnmarked,
}

#[cfg(test)]
mod tests;

/// Where this start ran: the requested place, the Panel the Agent was started in once known,
/// whether this invocation created that Panel or, with `child`, that child terminal of it, and the
/// focus that missed it, if any.
#[derive(Debug)]
struct Placed {
    place: AgentStartPlace,
    panel: Option<WorkbenchPanelId>,
    created: bool,
    /// The child terminal of `panel` the Agent was started in.
    child: Option<TerminalPresentationId>,
    focus: Option<FocusMiss>,
    /// `--wait-ready` saw the Agent take a prompt after a start that ended at its early check.
    ready: bool,
}

/// The reference Panel, and for `--here` with an explicit Panel, the caller's own Panel, which
/// `--here` may not type into.
struct Reference {
    target: PanelTarget,
    caller: Option<PanelTarget>,
}

pub(crate) fn run(command: &AgentStartCommand, format: OutputFormat, locale: Locale) -> Output {
    let started = Instant::now();
    let provider = AgentProviderId::parse(&command.provider)
        .expect("agent start parser admits only canonical providers");
    let request = Request::new(None, provider, command.args.clone());
    let mut placed = Placed {
        place: command.place,
        panel: None,
        created: false,
        child: None,
        focus: None,
        ready: false,
    };
    if !crate::agent_start::command_valid(&request) {
        return project(
            Report::preflight(
                request,
                started,
                failure(FailureKind::InvalidUsage, "command-too-long"),
            ),
            &placed,
            format,
            locale,
            None,
        );
    }
    let deadline = started + Duration::from_millis(u64::from(command.timeout_ms));
    let mut armed = match ArmedSignals::arm_interrupts() {
        Ok(armed) => armed,
        Err(_) => {
            return project(
                Report::preflight(
                    request,
                    started,
                    failure(FailureKind::InternalFailure, "signal-registration-failed"),
                ),
                &placed,
                format,
                locale,
                None,
            );
        }
    };
    let mut report = match reference(command, |name| std::env::var_os(name)) {
        Ok(reference) => run_local(
            request,
            command,
            (started, deadline),
            &mut armed,
            &reference,
            &mut placed,
        ),
        Err(failure) => Report::preflight(request, started, failure),
    };
    if command.wait_ready
        && let Verdict::Sent { panel } = &report.verdict
    {
        // A start that was sent names the terminal it ran in.
        let waited = match report.terminal.as_ref() {
            Some(terminal) => ready::wait(
                &ready::Start {
                    agent: ready_target(&placed, panel, terminal),
                    provider: report.provider.as_str(),
                    terminal,
                    delivered: report.submission.is_none(),
                    run_token: report.run_token.as_ref(),
                },
                deadline,
                &mut armed,
            ),
            None => Err(Failure::new(FailureKind::InternalFailure)),
        };
        match waited {
            Ok(()) => placed.ready = true,
            Err(failure) => report.replace_failure(failure),
        }
    }
    let finalization = match armed.finish() {
        Ok(Finish::Clear) => None,
        Ok(Finish::Cancelled { finalization }) => {
            if !report.completed() && report.failure_kind() != Some(FailureKind::OutcomeUnknown) {
                report.replace_failure(failure(FailureKind::Cancelled, "cancelled"));
            }
            Some(finalization)
        }
        Err(_) => {
            if !report.completed() && report.failure_kind() != Some(FailureKind::OutcomeUnknown) {
                report.replace_failure(failure(
                    FailureKind::InternalFailure,
                    "signal-finalization-failed",
                ));
            }
            None
        }
    };
    // The CLI's elapsed fact includes its process-wide signal arbitration,
    // matching the former direct owner. Native surfaces have no such adapter
    // boundary and keep the workflow's own settlement time.
    report.elapsed_ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    project(report, &placed, format, locale, finalization)
}

/// The Agent `--wait-ready` waits for: the Panel's the start ran in, or the child terminal's it
/// ran in, which only that terminal names.
fn ready_target(placed: &Placed, panel: &WorkbenchPanelId, terminal: &TerminalId) -> AgentTarget {
    if placed.child.is_none() {
        AgentTarget::Panel {
            target: Target::Id(panel.as_str().to_owned()),
        }
    } else {
        AgentTarget::Terminal {
            target: Target::Id(terminal.as_str().to_owned()),
        }
    }
}

/// Name the reference Panel from the arguments and caller context alone. `--here` without an
/// explicit Panel aims at the caller's own Panel, whose shell is running this command, so it is
/// refused here, before any runtime access.
fn reference(
    command: &AgentStartCommand,
    environment: impl Fn(&str) -> Option<OsString>,
) -> Result<Reference, Failure> {
    let target = PanelTarget::prepare(command.panel.as_ref(), &environment)?;
    let caller = match (command.place, &command.panel) {
        (AgentStartPlace::Here, None) => {
            return Err(failure(FailureKind::InvalidUsage, "own-panel"));
        }
        // Without readable caller metadata there is no own Panel to compare with.
        (AgentStartPlace::Here, Some(_)) => {
            PanelTarget::prepare_optional(&environment).ok().flatten()
        }
        // A new Tab, split or child terminal focuses the Client that holds the caller's own Panel,
        // as `tab create` does, so unreadable caller metadata refuses the start before any effect.
        _ if command.focus => PanelTarget::prepare_optional(&environment)?,
        _ => None,
    };
    Ok(Reference { target, caller })
}

fn run_local(
    request: Request,
    command: &AgentStartCommand,
    (started, deadline): (Instant, Instant),
    armed: &mut ArmedSignals,
    reference: &Reference,
    placed: &mut Placed,
) -> Report {
    let admitted = admit(deadline, armed.poll_fd()).and_then(|(client, snapshot)| {
        let panel = exact_panel(&reference.target, &snapshot)?;
        Ok((client, snapshot, panel))
    });
    let (mut client, mut snapshot, panel) = match settle(admitted, armed.poll_fd()) {
        Ok(admitted) => admitted,
        Err(error) => return Report::preflight(request, started, error),
    };
    if placed.place == AgentStartPlace::Here {
        let own = reference
            .caller
            .as_ref()
            .and_then(|caller| exact_panel(caller, &snapshot).ok());
        if own.as_ref() == Some(&panel) {
            return Report::preflight(
                request,
                started,
                failure(FailureKind::InvalidUsage, "own-panel"),
            );
        }
    }
    // `--here` types into, and `--child` adds to, the one terminal the reference Panel stands for.
    if matches!(placed.place, AgentStartPlace::Here | AgentStartPlace::Child)
        && let Err(error) = reference
            .target
            .resolve(&snapshot)
            .and_then(|target| super::results::panel_terminal(&snapshot, &target).map(drop))
    {
        return Report::preflight(request, started, error);
    }
    if place::elsewhere(&snapshot, &panel, placed.place) {
        return Report::preflight(
            request,
            started,
            failure(FailureKind::Rejected, "other-machine"),
        );
    }
    if let Some(refusal) = unknown_provider(&request.provider, |capability| {
        client.server_serves(capability)
    }) {
        return Report::preflight(request, started, refusal);
    }
    if placed.place == AgentStartPlace::Here {
        placed.panel = Some(panel.clone());
        return run_with_prompt_retry(
            &request,
            (started, deadline),
            armed.poll_fd(),
            &crate::agent_start::Target::main(panel),
            Some((client, snapshot)),
            PromptRetryPolicy::HereUnmarked,
        );
    }
    let selector = first_command(command);
    let created = place::create(
        &mut client,
        &mut snapshot,
        deadline,
        armed,
        place::Placement {
            reference: &reference.target,
            caller: reference.caller.as_ref(),
            place: placed.place,
            directory: command.directory,
            cwd: command.cwd.as_ref(),
            focus: command.focus,
            client: command.client.as_ref(),
            agent_start: selector,
        },
    );
    drop(client);
    let (opened, focus) = match created {
        Ok(opened) => opened,
        Err(refusal) => {
            let place::Refusal {
                failure,
                created,
                focus,
            } = *refusal;
            placed.created = created.is_some();
            if let Some(opened) = created {
                placed.panel = Some(opened.panel);
                placed.child = opened.child;
            }
            placed.focus = focus;
            return Report::place_failed(request, started, failure, place::operation(placed.place));
        }
    };
    placed.panel = Some(opened.panel.clone());
    placed.child.clone_from(&opened.child);
    placed.created = true;
    placed.focus = focus;
    let request = if selector.is_some() {
        request.started_as_command_unwatched()
    } else {
        request
    };
    run_with_prompt_retry(
        &request,
        (started, deadline),
        armed.poll_fd(),
        &crate::agent_start::Target {
            panel: opened.panel,
            child: opened.child,
        },
        None,
        PromptRetryPolicy::NewShell,
    )
}

/// The refusal of a start whose provider joined the startable Agent catalog after a release sealed
/// it, in a Session whose Server did not list that provider's capability: such a Server cannot read
/// the provider as a new terminal's first command and does not know the Agent it would run, so
/// nothing names the provider to it.
fn unknown_provider(provider: &AgentProviderId, serves: impl Fn(&str) -> bool) -> Option<Failure> {
    let capability = match provider.as_str() {
        "doubao" => orchbee_connection_handshake::AGENT_PROVIDER_DOUBAO,
        _ => return None,
    };
    (!serves(capability)).then(|| {
        Failure::new(FailureKind::Incompatible)
            .details(super::stage_reason_details("capability", capability))
    })
}

/// The catalog Agent a new terminal's shell runs as its first command. Only a start that is exactly
/// the catalog command, with no arguments, takes this form; every other start is typed once at
/// a confirmed prompt.
fn first_command(
    command: &AgentStartCommand,
) -> Option<orchbee_workbench_protocol::AgentStartSelector> {
    if command.place == AgentStartPlace::Here || !command.args.is_empty() {
        return None;
    }
    orchbee_workbench_protocol::AgentStartSelector::parse(&command.provider)
}

/// Start in the terminal `target` names, retrying transient prompt-unready responses according to
/// `policy` while sharing the original command deadline.
fn run_with_prompt_retry(
    request: &Request,
    (started, deadline): (Instant, Instant),
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
    target: &crate::agent_start::Target,
    mut initial: Option<(crate::local_client::LocalClient, Snapshot)>,
    policy: PromptRetryPolicy,
) -> Report {
    let settle_until = Instant::now()
        + match policy {
            PromptRetryPolicy::NewShell => NEW_SHELL_SETTLE,
            PromptRetryPolicy::HereUnmarked => UNMARKED_SHELL_SETTLE,
        };
    let min_remaining = PROMPT_RETRY * 8;
    let mut prior: Option<Report> = None;
    loop {
        let session = match initial.take() {
            Some(pair) => Ok(pair),
            None => settle(admit(deadline, wake), wake),
        };
        let client_report = match session {
            Ok((client, snapshot)) => crate::agent_start::run_on_client(
                request.clone(),
                started,
                deadline,
                wake,
                client,
                snapshot,
                target.clone(),
            ),
            Err(error) => {
                if let Some(previous) = prior
                    && error.kind == FailureKind::Timeout
                {
                    return previous;
                }
                return Report::preflight(request.clone(), started, error);
            }
        };
        let should_retry = match policy {
            PromptRetryPolicy::NewShell => {
                let gate_refusal = client_report.submission.is_some();
                client_report.awaits_new_shell() && (!gate_refusal || Instant::now() < settle_until)
            }
            PromptRetryPolicy::HereUnmarked => {
                client_report.awaits_unmarked() && Instant::now() < settle_until
            }
        } && deadline.saturating_duration_since(Instant::now()) > min_remaining;
        let report: Report = client_report.into();
        // Only an attempt that timed out before its command was typed falls back to the earlier
        // attempt's report.
        if report.failure_kind() == Some(FailureKind::Timeout)
            && report.submission.is_none()
            && let Some(previous) = prior
        {
            return previous;
        }
        // An interruption ends the wait here; signal finalization reports the cancellation.
        if !should_retry || crate::agent_runtime::wait_backoff(wake, PROMPT_RETRY) {
            return report;
        }
        prior = Some(report);
    }
}

/// Admit one Session and read its Snapshot under one step of the original deadline.
fn admit(
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<(crate::local_client::LocalClient, Snapshot), Failure> {
    crate::agent_start::step_deadline(deadline)
        .map_err(report::domain_failure)
        .and_then(|step| super::query::stream_snapshot(step, wake))
}

/// A failure while an interruption is pending reports the cancellation, unless the outcome is
/// unknown.
fn settle<T>(
    result: Result<T, Failure>,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<T, Failure> {
    match result {
        Err(error)
            if error.kind != FailureKind::OutcomeUnknown
                && crate::agent_runtime::wait_backoff(wake, Duration::from_millis(1)) =>
        {
            Err(failure(FailureKind::Cancelled, "cancelled"))
        }
        result => result,
    }
}

/// The exact Panel a prepared target names in `snapshot`.
fn exact_panel(target: &PanelTarget, snapshot: &Snapshot) -> Result<WorkbenchPanelId, Failure> {
    let target = target.resolve(snapshot)?;
    let super::results::Projection::PanelGet(panel) =
        super::results::project(&crate::invocation::QueryCommand::PanelGet(target), snapshot)?
    else {
        return Err(Failure::new(FailureKind::InternalFailure));
    };
    WorkbenchPanelId::parse(&panel.row.panel_id)
        .map_err(|_| Failure::new(FailureKind::InternalFailure))
}

fn failure(kind: FailureKind, reason: &str) -> Failure {
    Failure::new(kind).details(super::stage_reason_details("agent-start", reason))
}

fn project(
    mut report: Report,
    placed: &Placed,
    format: OutputFormat,
    locale: Locale,
    finalization: Option<super::SourceFinalization>,
) -> Output {
    // Every confirmed start names its Panel; the workflow runs only once that Panel is known. A
    // start in a child terminal also names that terminal, which the workflow saw bound.
    if !matches!(report.verdict, Verdict::Failed { .. })
        && ((matches!(report.verdict, Verdict::Started { .. }) && placed.panel.is_none())
            || (placed.child.is_some() && report.terminal.is_none()))
    {
        report.replace_failure(Failure::new(FailureKind::InternalFailure));
    }
    let text = CliText::new(locale);
    // The workflow names the Panel it confirmed; a canonical Session confirms the Panel it ran in.
    let panel = match &report.verdict {
        Verdict::Observed { panel } | Verdict::Sent { panel } => Some(panel),
        Verdict::Started { .. } => placed.panel.as_ref(),
        Verdict::Failed { .. } => None,
    };
    // A start in a child terminal reports that terminal, the one the commands after it address.
    let terminal = report.terminal.as_ref().filter(|_| placed.child.is_some());
    // Text names the Panel and terminal by the handles a person types next; the document keeps
    // their canonical IDs.
    let panel_handle = panel.map(|panel| crate::invocation::handles::panel(panel.as_str()));
    let terminal_handle =
        terminal.map(|terminal| crate::invocation::handles::terminal(terminal.as_str()));
    let at = panel_handle.as_deref().map(|panel| StartedAt {
        place: placed.place,
        panel,
        terminal: terminal_handle.as_deref(),
    });
    let started = match (&report.verdict, panel, at) {
        (Verdict::Started { session }, Some(panel), Some(at)) => Some((
            "session",
            Some(session),
            panel,
            at,
            text.cli_agent_started(session.as_str(), at),
        )),
        (Verdict::Observed { .. }, Some(panel), Some(at)) => {
            Some(("observed", None, panel, at, text.cli_agent_observed(at)))
        }
        // A new shell that ran the Agent as its first command had nothing typed into it.
        (Verdict::Sent { .. }, Some(panel), Some(at)) if placed.ready => Some((
            if report.submission.is_none() {
                "launched"
            } else {
                "sent"
            },
            None,
            panel,
            at,
            text.cli_agent_observed(at),
        )),
        (Verdict::Sent { .. }, Some(panel), Some(at)) => Some((
            if report.submission.is_none() {
                "launched"
            } else {
                "sent"
            },
            None,
            panel,
            at,
            text.cli_agent_sent(
                crate::agent_provider::product_name(report.provider.as_str()),
                at,
            ),
        )),
        _ => None,
    };
    if let Some((confirmation, session, panel, at, rendered)) = started {
        // A start that ends when its line is typed or its shell is seen promises no ready Agent
        // unless `--wait-ready` then saw it take a prompt.
        let mut document = json!({"schema":"orchbee.agent.start", "version":1, "result":{
            "kind":"started", "confirmation":confirmation,
            "interactiveReady":placed.ready || !matches!(confirmation, "sent" | "launched"),
            "providerId":&report.provider,
            "elapsedMs":report.elapsed_ms, "submission":&report.submission,
            "place":placed.place.as_str(), "panelId":panel.as_str(),
        }});
        // Only a canonical Session reports a Session ID; an observed start has none to report.
        if let Some(session) = session {
            document["result"]["sessionId"] = json!(session);
        }
        if let Some(terminal) = terminal {
            document["result"]["terminalId"] = json!(terminal.as_str());
        }
        if let Some(miss) = &placed.focus {
            document["result"]["focus"] = miss.document();
        }
        let rendered = match (&placed.focus, &format) {
            (Some(_), OutputFormat::Text) => rendered + &text.cli_agent_focus_missed(at),
            _ => rendered,
        };
        let bytes = match format {
            OutputFormat::Json => output::encode_document(&document),
            OutputFormat::Text => output::encode_text(&rendered),
        };
        if let Ok(stdout) = bytes {
            return Output {
                status: 0,
                stdout,
                stderr: String::new(),
                finalization,
            };
        }
        report.replace_failure(failure(FailureKind::OutputTooLarge, "output-too-large"));
    }
    let Verdict::Failed {
        mut failure,
        reason,
        cause,
    } = report.verdict
    else {
        unreachable!("started result returned above")
    };
    let prompt_state = failure
        .details
        .as_ref()
        .and_then(|details| details.get(report::PROMPT_STATE))
        .cloned();
    failure.details = Some(serde_json::Map::from_iter([
        ("stage".into(), json!("agent-start")),
        ("reason".into(), json!(reason)),
        ("providerId".into(), json!(report.provider)),
        ("submission".into(), json!(report.submission)),
        ("elapsedMs".into(), json!(report.elapsed_ms)),
        ("cause".into(), json!(cause)),
        ("place".into(), json!(placed.place.as_str())),
        // A Panel this invocation created stays when a later step fails, and so does a child
        // terminal it created in the reference Panel.
        (
            "createdPanelId".into(),
            json!(
                placed
                    .panel
                    .as_ref()
                    .filter(|_| placed.created && placed.child.is_none())
                    .map(WorkbenchPanelId::as_str)
            ),
        ),
        (
            "createdChild".into(),
            match (&placed.panel, &placed.child) {
                (Some(panel), Some(child)) if placed.created => {
                    json!({"panelId": panel.as_str(), "presentationId": child.as_str()})
                }
                _ => serde_json::Value::Null,
            },
        ),
    ]));
    if let (Some(details), Some(state)) = (failure.details.as_mut(), prompt_state) {
        details.insert(report::PROMPT_STATE.into(), state);
    }
    if let (Some(details), Some(miss)) = (failure.details.as_mut(), placed.focus.as_ref()) {
        details.insert("focus".into(), miss.document());
    }
    failure.source = None;

    failure.failure_schema = Some(FAILURE_SCHEMA);
    let submission_status = (reason == "input-not-accepted")
        .then_some(report.submission_status)
        .flatten();
    let mut answer = failure_output(failure, Some(format), locale);
    if let Some(status) = submission_status {
        answer.status = status;
    }
    answer.finalization = finalization;
    answer
}
