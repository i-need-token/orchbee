//! Agent startup in one place beside a reference Panel: a new Tab in its Workspace (the default),
//! a new Panel split from it, a new child terminal of it, or that Panel's own prompt. A new
//! terminal runs the Agent as its shell's first command when the start is exactly the catalog
//! command; otherwise one submission is typed at the terminal's confirmed prompt. The start returns
//! after the early check, or with `--wait-ready` once the Agent is idle; a canonical Session that an
//! existing hook reports still confirms readiness. `--task` gives the Agent its first message once
//! it is ready, and `--name` then titles the terminal, by which the Agent commands name its Agent,
//! so no message sent to that name comes before the task. The Session learns which Agent started it.
//! A name that a running Agent has, or a provider the Session's Server does not know, is refused
//! before anything is created or typed. Every failure retains the independently known effects,
//! including a Panel or child terminal this invocation created, which stays. A focus that misses it,
//! or a title it did not get, is reported beside the start, not as a failure.

use super::Failure;
use super::creation::workflow::FocusMiss;
use super::output;
use super::{FailureKind, Output, failure_output};
use crate::cli_text::CliText;
use crate::{
    agent_start::Request,
    cli::{
        agent_answer, agent_message, agent_peer, agent_projection, agent_screen,
        caller_context::{self, CallerTerminal, PanelTarget},
        command_interrupt::{ArmedSignals, Finish},
        stale_retry::stale,
    },
};
use crate::{
    cli_outcome::AgentDisplay,
    cli_text::{AfterStart, PeerMachine, StartedAt},
    invocation::{AgentStartCommand, AgentStartPlace, AgentTarget, OutputFormat, Target, handles},
    localization::Locale,
};
use orchbee_agent_observation_protocol::{AgentProviderId, AgentSessionId};
use orchbee_client_server_protocol::TerminalId;
use orchbee_workbench_protocol::{
    PanelCustomLabel, Snapshot, TerminalPresentationId, WorkbenchDirectoryPath, WorkbenchPanelId,
    WorkbenchPlacement,
};
use serde_json::json;
use std::ffi::OsString;
use std::time::{Duration, Instant};

mod place;
mod ready;
mod report;
mod task;
use report::{Report, Verdict};
use task::{NotRead, Task};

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
    /// The start passes the Agent arguments, which may hold its task.
    arguments: bool,
    /// The title of the Agent's terminal, once it has the one `--name` gives.
    name: Option<PanelCustomLabel>,
    /// The title `--name` gives, where the terminal did not take it.
    unnamed: Option<PanelCustomLabel>,
    /// The machine the Agent runs on, once known, and how text names it to the caller.
    machine: Option<(WorkbenchPlacement, PeerMachine)>,
    /// The folder a new terminal's shell did not start in.
    folder: Option<WorkbenchDirectoryPath>,
    task: Task,
    /// The Agent a failed start left in its terminal, with the end of what that terminal shows.
    left: Option<AgentDisplay>,
}

impl Placed {
    /// A start at `place` that has reached nothing yet.
    const fn at(place: AgentStartPlace) -> Self {
        Self {
            place,
            panel: None,
            created: false,
            child: None,
            focus: None,
            ready: false,
            arguments: false,
            name: None,
            unnamed: None,
            machine: None,
            folder: None,
            task: Task::None,
            left: None,
        }
    }

    /// Record whether the Agent's terminal took the title `name`.
    fn titled(&mut self, name: &PanelCustomLabel, taken: bool) {
        let kept = if taken {
            &mut self.name
        } else {
            &mut self.unnamed
        };
        *kept = Some(name.clone());
    }

    /// What the next commands name the Agent by: its name, else the handle of the Panel or child
    /// terminal it runs in.
    fn address(&self, terminal: Option<&TerminalId>) -> Option<String> {
        match (&self.name, &self.child, &self.panel) {
            (Some(name), ..) => Some(name.as_str().to_owned()),
            (None, Some(_), _) => terminal.map(|terminal| handles::terminal(terminal.as_str())),
            (None, None, panel) => panel.as_ref().map(|panel| handles::panel(panel.as_str())),
        }
    }
}

/// The reference Panel, and for `--here` with an explicit Panel, the caller's own Panel, which
/// `--here` may not type into.
struct Reference {
    target: PanelTarget,
    caller: Option<PanelTarget>,
}

pub(crate) fn run(command: &AgentStartCommand, format: OutputFormat, locale: Locale) -> Output {
    let started = Instant::now();
    let machine = match command
        .machine
        .as_deref()
        .map(super::machines::routing::placement)
        .transpose()
    {
        Ok(machine) => machine,
        Err(refusal) => return super::machines::routing::refused(refusal, format, locale),
    };
    let provider = AgentProviderId::parse(&command.provider)
        .expect("agent start parser yields only canonical providers");
    let request = Request::new(None, provider, command.args.clone());
    let mut placed = Placed {
        arguments: !command.args.is_empty(),
        task: if command.task.is_some() {
            Task::NotGiven
        } else {
            Task::None
        },
        ..Placed::at(command.place)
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
    let mut deadline = started + Duration::from_millis(u64::from(command.timeout_ms));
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
    // The task is read before anything starts.
    let read = command
        .task
        .as_ref()
        .map(|source| task::read(source, &mut deadline, &mut armed))
        .transpose();
    let (task, mut report) = match (read, reference(command, |name| std::env::var_os(name))) {
        (Err(NotRead::Refused(refusal)), _) => {
            let finalization = match armed.finish() {
                Ok(Finish::Cancelled { finalization }) => Some(finalization),
                Ok(Finish::Clear) | Err(_) => None,
            };
            let mut output = failure_output(refusal, Some(format), locale);
            output.finalization = finalization;
            return output;
        }
        (Err(NotRead::Ended(failure)), _) | (Ok(_), Err(failure)) => {
            (None, Report::preflight(request, started, failure))
        }
        (Ok(task), Ok(reference)) => {
            let report = run_local(
                request,
                command,
                machine.as_ref(),
                (started, deadline),
                &mut armed,
                &reference,
                &mut placed,
            );
            (task, report)
        }
    };
    let launched = report.completed();
    if let Some(terminal) = &report.terminal
        && (launched || placed.created)
    {
        tell_starter(task.as_ref(), terminal, deadline, &armed);
    }
    if task.is_none() {
        title(command, launched, &mut placed, deadline, &mut armed);
    }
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
                ready_until(deadline, task.is_some()),
                &mut armed,
            ),
            None => Err(Failure::new(FailureKind::InternalFailure)),
        };
        match waited {
            Ok(()) => placed.ready = true,
            Err(failure) => report.replace_failure(failure),
        }
    }
    if let Some(task) = &task
        && report.completed()
    {
        let name = command.name.as_ref().map(PanelCustomLabel::as_str);
        let given = match report.terminal.as_ref() {
            Some(terminal) => task::give(task, name, terminal, locale, deadline, &mut armed),
            None => Err((Failure::new(FailureKind::InternalFailure), Task::NotGiven)),
        };
        placed.task = match given {
            Ok(()) => Task::Given,
            Err((failure, became)) => {
                report.task_failed(failure);
                became
            }
        };
    }
    // Whoever waits for the name writes to the Agent as soon as it has one.
    if task.is_some() {
        title(command, launched, &mut placed, deadline, &mut armed);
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
    if let Verdict::Failed { reason, .. } = &report.verdict {
        placed.left = left(reason, &placed, &report);
    }
    // The CLI's elapsed fact includes its process-wide signal arbitration,
    // matching the former direct owner. Native surfaces have no such adapter
    // boundary and keep the workflow's own settlement time.
    report.elapsed_ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    project(report, &placed, format, locale, finalization)
}

/// Tell the Session that the Agent which runs this command started the one in `terminal`, whose
/// last answer a later wait then gives it.
fn tell_starter(
    task: Option<&task::Prepared>,
    terminal: &TerminalId,
    deadline: Instant,
    armed: &ArmedSignals,
) {
    let read = if task.is_none() {
        CallerTerminal::read_optional(|name| std::env::var_os(name))
            .ok()
            .flatten()
    } else {
        None
    };
    if let Some(caller) = task.and_then(task::Prepared::caller).or(read.as_ref()) {
        agent_answer::started(caller, terminal.as_str(), deadline, armed);
    }
}

/// Give the Panel of the start the title `--name` gives: a new Panel whatever became of its Agent,
/// and an existing one only where the Agent was `launched`. A child terminal has its title since its
/// creation, because nothing titles one later.
fn title(
    command: &AgentStartCommand,
    launched: bool,
    placed: &mut Placed,
    deadline: Instant,
    armed: &mut ArmedSignals,
) {
    let (Some(name), Some(panel), None) = (&command.name, &placed.panel, &placed.child) else {
        return;
    };
    if !(placed.created || launched) {
        return;
    }
    let named = admit(deadline, armed.poll_fd()).and_then(|(mut client, mut snapshot)| {
        place::name_panel(&mut client, &mut snapshot, panel, name, deadline, armed)
    });
    placed.titled(name, named.is_ok());
}

/// When a wait for the Agent to take a prompt ends: `deadline`, less what the delivery of a task
/// after it may take.
fn ready_until(deadline: Instant, task: bool) -> Instant {
    if !task {
        return deadline;
    }
    let remaining = deadline.saturating_duration_since(Instant::now());
    deadline
        .checked_sub(agent_message::DELIVERS.min(remaining / 2))
        .unwrap_or(deadline)
}

/// The Agent a failed start left in its terminal, as the next commands name it, with the end of
/// what that terminal shows; none where the start reached no terminal, or `reason` has nothing to
/// do with what it shows.
fn left(reason: &str, placed: &Placed, report: &Report) -> Option<AgentDisplay> {
    let terminal = report.terminal.as_ref().filter(|_| {
        matches!(
            reason,
            "agent-blocked"
                | "agent-exited"
                | "command-not-found"
                | "input-not-accepted"
                | "launch-command-failed"
                | "reply-not-confirmed"
                | "start-deadline"
                | "task-not-delivered"
        )
    })?;
    Some(AgentDisplay {
        address: placed.address(Some(terminal))?,
        product: crate::agent_provider::product_name(report.provider.as_str()).to_owned(),
        screen: agent_screen::visible(terminal.as_str()),
        unreachable: (placed.machine.as_ref())
            .and_then(|(machine, _)| super::session_machines::away(machine)),
    })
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
    machine: Option<&WorkbenchPlacement>,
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
    if let Some(refusal) = unknown_provider(&request.provider, |capability| {
        client.server_serves(capability)
    }) {
        return Report::preflight(request, started, refusal);
    }
    if let Some(name) = &command.name {
        let taken = name_taken(&mut client, &mut snapshot, name, deadline, armed);
        match settle(taken, armed.poll_fd()) {
            Ok(false) => {}
            Ok(true) => {
                return Report::preflight(
                    request,
                    started,
                    failure(FailureKind::Rejected, "name-in-use"),
                );
            }
            Err(error) => return Report::preflight(request, started, error),
        }
    }
    // Text names the Agent's machine to a caller on another one.
    let here = caller_context::machine(&snapshot);
    let runs_on = |machine: WorkbenchPlacement| {
        let seen = agent_peer::machine_seen(&machine, &here);
        (machine, seen)
    };
    if placed.place == AgentStartPlace::Here {
        placed.machine = Some(runs_on(place::inherited(&snapshot, &panel, placed.place)));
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
    let machine = match machine {
        None if command.panel.is_none() => {
            place::beside_own(&snapshot, &panel, placed.place, &here)
        }
        given => given.cloned(),
    };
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
            name: command.name.as_ref(),
            machine: machine.as_ref(),
            here: &here,
            directory: command.directory,
            cwd: command.cwd.as_ref(),
            folder: command.folder.as_deref(),
            focus: command.focus,
            client: command.client.as_ref(),
            agent_start: selector,
        },
    );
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
                placed.machine = Some(runs_on(opened.machine));
                placed.folder = opened.folder;
            }
            placed.focus = focus;
            return Report::place_failed(request, started, failure, place::operation(placed.place));
        }
    };
    drop(client);
    if let (Some(name), Some(_)) = (&command.name, &opened.child) {
        placed.titled(name, true);
    }
    placed.panel = Some(opened.panel.clone());
    placed.child.clone_from(&opened.child);
    placed.machine = Some(runs_on(opened.machine));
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

/// Whether an Agent that runs has the name `name` already. A terminal of that title without an
/// Agent is no obstacle, and one Agent's terminal among several of that title is.
fn name_taken(
    client: &mut crate::local_client::LocalClient,
    snapshot: &mut Snapshot,
    name: &PanelCustomLabel,
    deadline: Instant,
    armed: &ArmedSignals,
) -> Result<bool, Failure> {
    loop {
        let wake = armed.poll_fd();
        let step = crate::agent_start::step_deadline(deadline).map_err(report::domain_failure)?;
        match agent_projection::named(client, snapshot, name.as_str(), step, wake) {
            Ok(found) => return Ok(found.is_some()),
            Err(error) if error.kind == FailureKind::Ambiguous => return Ok(true),
            Err(error) if error.kind == FailureKind::NotFound => return Ok(false),
            Err(error) if stale(&error) && Instant::now() < step => {
                *snapshot = super::query::read_agent_snapshot(client, step, wake)?;
            }
            Err(error) => return Err(error),
        }
    }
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

/// Admit one Session and read its Snapshot within the original deadline.
fn admit(
    deadline: Instant,
    wake: Option<orchbee_local_ipc::LocalIo<'_>>,
) -> Result<(crate::local_client::LocalClient, Snapshot), Failure> {
    crate::agent_start::step_deadline(deadline).map_err(report::domain_failure)?;
    let deadline = deadline.min(Instant::now() + super::query::ADMITS);
    super::query::stream_snapshot(deadline, wake)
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
    // The workflow names the Panel it confirmed; a canonical Session confirms the Panel it ran in.
    // A new shell that ran the Agent as its first command had nothing typed into it.
    let started = match &report.verdict {
        Verdict::Started { session } => placed
            .panel
            .as_ref()
            .map(|panel| ("session", Some(session), panel)),
        Verdict::Observed { panel } => Some(("observed", None, panel)),
        Verdict::Sent { panel } if report.submission.is_none() => Some(("launched", None, panel)),
        Verdict::Sent { panel } => Some(("sent", None, panel)),
        Verdict::Failed { .. } => None,
    };
    if let Some((confirmation, session, panel)) = started {
        // A start in a child terminal reports that terminal, the one the commands after it address.
        let terminal = report.terminal.as_ref().filter(|_| placed.child.is_some());
        // A start that ends when its line is typed or its shell is seen promises no ready Agent
        // unless `--wait-ready` then saw it take a prompt.
        let ready = placed.ready || !matches!(confirmation, "sent" | "launched");
        let mut document = json!({"schema":"orchbee.agent.start", "version":1, "result":{
            "kind":"started", "confirmation":confirmation,
            "interactiveReady":ready,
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
        if placed.name.is_some() || placed.unnamed.is_some() {
            document["result"]["name"] = json!(placed.name);
        }
        if let Some((machine, seen)) = &placed.machine {
            document["result"]["machine"] = json!(machine.as_str());
            document["result"]["machineLabel"] = match seen {
                PeerMachine::Labelled(label) => json!(label),
                PeerMachine::Same | PeerMachine::Local | PeerMachine::Other => {
                    serde_json::Value::Null
                }
            };
        }
        if let Some(task) = placed.task.as_str() {
            document["result"]["task"] = json!(task);
        }
        // Text names the Panel and terminal by the handles a person types next; the document keeps
        // their canonical IDs.
        let panel = handles::panel(panel.as_str());
        let terminal = terminal.map(|terminal| handles::terminal(terminal.as_str()));
        let at = StartedAt {
            place: placed.place,
            panel: &panel,
            terminal: terminal.as_deref(),
            product: crate::agent_provider::product_name(report.provider.as_str()),
            name: placed.name.as_ref().map(PanelCustomLabel::as_str),
            machine: placed
                .machine
                .as_ref()
                .map_or(&PeerMachine::Same, |(_, seen)| seen),
        };
        let after = match placed.task {
            Task::None if ready => AfterStart::Ready(session.map(AgentSessionId::as_str)),
            Task::None => AfterStart::Launched {
                arguments: placed.arguments,
            },
            Task::NotGiven | Task::Unconfirmed | Task::Given => AfterStart::Tasked,
        };
        let text = CliText::new(locale);
        let mut rendered = text.cli_agent_started(at, after);
        if let Some(name) = &placed.unnamed {
            rendered += &text.cli_agent_unnamed(at, name.as_str());
        }
        if let Some(miss) = &placed.focus {
            rendered += &text.cli_agent_focus_missed(at, miss.without_client());
        }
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
    // A creation refuses what an option of the command gave before it creates anything.
    if reason == "place-failed" && failure.usage.is_some() {
        let mut answer = failure_output(failure, Some(format), locale);
        answer.finalization = finalization;
        return answer;
    }
    if let Some(left) = &placed.left {
        failure = failure.agent_display(left.clone());
    }
    if let Some((_, PeerMachine::Labelled(machine))) = &placed.machine {
        failure = failure.machine_named(machine);
    }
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
    if let Some(details) = failure.details.as_mut() {
        if let Some(miss) = &placed.focus {
            details.insert("focus".into(), miss.document());
        }
        if let Some(name) = &placed.name {
            details.insert("name".into(), json!(name));
        }
        if let Some(task) = placed.task.as_str() {
            details.insert("task".into(), json!(task));
        }
        if let Some(folder) = &placed.folder {
            details.insert("directory".into(), json!(folder));
        }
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
