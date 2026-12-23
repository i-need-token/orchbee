//! `port stop`, `process end`, `port forward` and `port unforward`: each finds the one service,
//! process or forward it means in what the Session lists, submits one request for it, and answers
//! once what was told to end is gone.

use super::{
    Answer, CHANGE, detail,
    listing::{
        Ended, Forward, Ports, Process, Processes, Scope, Service, Stopped, Viewer, forward,
    },
    machine_named, of_machine, on_machine,
    places::Machine,
    refusal, run,
    session::Session,
    text::Writer,
    unanswered,
};
use crate::{
    cli::{Failure, FailureKind, Output, machines::routing},
    invocation::{MachinePort, OutputFormat, PortStop, ProcessEnd, ProcessSort, process_id},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    ListedProcess, ListedService, ProcessReference, ProcessesAction, ProcessesFailure,
    ProcessesMachineState, ProcessesOutcome, ProcessesReport, ProcessesView, WorkbenchMachineId,
    WorkbenchPlacement,
};
use serde_json::{Value, json};
use std::{collections::BTreeSet, num::NonZeroU16};

/// The most candidates a refusal names.
const CANDIDATES: usize = 8;

pub(super) fn stop_port(command: &PortStop, format: OutputFormat, locale: Locale) -> Output {
    let machine = match machine_named(command.machine.as_deref()) {
        Ok(machine) => machine,
        Err(refusal) => return routing::refused(refusal, format, locale),
    };
    run(
        CHANGE,
        (format, locale),
        "orchbee.port.stop",
        |session| {
            let service = service(session, command, machine.as_ref(), locale)?;
            let listed = &service.listed;
            let action = ProcessesAction::StopService {
                machine: listed.machine.clone(),
                port: listed.port,
                process: listed.process,
                end_terminal: command.end_terminal,
            };
            let subject = Subject {
                machine: &service.machine,
                process: listed.process,
                program: &listed.program,
                command: &listed.command,
                terminal: service.place.title.as_deref(),
                service: Some(listed),
            };
            let (source, stopped) = end(session, action, &subject)?;
            Ok(Answer {
                source,
                result: Stopped { service, stopped },
            })
        },
        Stopped::document,
        Writer::stopped,
    )
}

/// The service `command` means.
///
/// # Errors
/// A port no service listens on, and one whose service the command does not single out: it names
/// each candidate with the options that do.
fn service(
    session: &mut Session<'_>,
    command: &PortStop,
    machine: Option<&WorkbenchPlacement>,
    locale: Locale,
) -> Result<Service, Failure> {
    let workspace = session.workspace(command.workspace.as_ref())?;
    let scope = Scope {
        workspace: workspace.as_deref(),
        machine,
        ..Scope::default()
    };
    let report = session.report(ProcessesView::Ports, false, |machine| {
        scope.machine(machine)
    })?;
    session.name(&Ports::terminals(&report), locale)?;
    let listed = Ports::new(report, &session.places, scope)
        .ok_or_else(|| Failure::new(FailureKind::ProtocolInvalid))?;
    if let Some(asked) = &listed.unread {
        return Err(of_machine(FailureKind::Rejected, "machine-not-read", asked));
    }
    let on_port: Vec<_> = listed
        .services
        .into_iter()
        .filter(|service| service.listed.port == command.port)
        .collect();
    if on_port.is_empty()
        && machine.is_some()
        && let Some(failure) = listed.machines.first().and_then(unanswered)
    {
        return Err(failure);
    }
    choose(on_port, &listed.viewer, workspace.is_some()).map_err(|unclear| {
        let selector = |machine: &Machine| session.places.selector(machine);
        let mut failure = unclear.failure(command.port, machine.is_some(), selector);
        if machine.is_some()
            && let Some(asked) = listed.machines.first()
        {
            on_machine(&mut failure, &asked.machine);
        }
        failure
    })
}

/// Why a port does not say which service is meant, with the services it could be.
pub(super) struct Unclear {
    kind: FailureKind,
    pub(super) reason: &'static str,
    candidates: Vec<Service>,
}

/// The service a stop means among those on its port. In a terminal that is one of the caller's own
/// Workspace unless a Workspace is `named`, so a number alone never stops the server of another.
pub(super) fn choose(
    mut services: Vec<Service>,
    viewer: &Viewer,
    named: bool,
) -> Result<Service, Unclear> {
    if viewer.in_terminal && !named && !services.is_empty() {
        let (own, others): (Vec<_>, Vec<_>) = services.into_iter().partition(|service| {
            let workspace = service.place.workspace.as_ref();
            workspace.is_some_and(|it| Some(&it.id) == viewer.workspace.as_ref())
        });
        if own.is_empty() {
            return Err(Unclear {
                kind: FailureKind::Rejected,
                reason: if viewer.workspace.is_some() {
                    "other-workspace"
                } else {
                    "workspace-unknown"
                },
                candidates: others,
            });
        }
        services = own;
    }
    match services.len() {
        1 => Ok(services.remove(0)),
        count => Err(Unclear {
            kind: if count == 0 {
                FailureKind::NotFound
            } else {
                FailureKind::Ambiguous
            },
            reason: if count == 0 {
                "no-service"
            } else {
                "several-services"
            },
            candidates: services,
        }),
    }
}

impl Unclear {
    /// `selector` is what names a machine to `--machine`, which the command had when
    /// `machine_named`.
    pub(super) fn failure(
        &self,
        port: NonZeroU16,
        machine_named: bool,
        selector: impl Fn(&Machine) -> Option<String>,
    ) -> Failure {
        let mut failure = refusal(self.kind, self.reason);
        detail(&mut failure, "port", json!(port));
        if !self.candidates.is_empty() {
            let candidates: Vec<_> = self
                .candidates
                .iter()
                .take(CANDIDATES)
                .map(|service| candidate(service, self.options(service, machine_named, &selector)))
                .collect();
            detail(&mut failure, "candidates", json!(candidates));
            detail(&mut failure, "totalCount", json!(self.candidates.len()));
        }
        failure
    }

    /// The options that make `port stop` mean `service` alone, or none where another candidate
    /// shares its Workspace and its machine, or `--machine` cannot name that machine from here.
    fn options(
        &self,
        service: &Service,
        machine_named: bool,
        selector: impl Fn(&Machine) -> Option<String>,
    ) -> Option<Vec<String>> {
        let workspace = service.place.workspace.as_ref()?;
        let beside: Vec<_> = self
            .candidates
            .iter()
            .filter(|other| {
                let theirs = other.place.workspace.as_ref();
                theirs.is_some_and(|theirs| theirs.id == workspace.id)
            })
            .collect();
        let same_machine = |other: &&&Service| other.machine == service.machine;
        if beside.iter().filter(same_machine).count() > 1 {
            return None;
        }
        let mut options = vec!["--workspace".to_owned(), workspace.handle.clone()];
        if machine_named || beside.len() > 1 {
            options.extend(["--machine".to_owned(), selector(&service.machine)?]);
        }
        Some(options)
    }
}

fn candidate(service: &Service, options: Option<Vec<String>>) -> Value {
    let workspace = service.place.workspace.as_ref();
    json!({
        "workspaceId": workspace.map(|workspace| &workspace.id),
        "workspaceLabel": workspace.map(|workspace| &workspace.label),
        "machine": service.machine.placement.as_str(),
        "machineLabel": service.machine.label,
        "program": service.listed.program,
        "command": service.listed.command,
        "processId": process_id::print(service.listed.process),
        "options": options,
    })
}

pub(super) fn end_process(command: &ProcessEnd, format: OutputFormat, locale: Locale) -> Output {
    let machine = match machine_named(command.machine.as_deref()) {
        Ok(machine) => machine,
        Err(refusal) => return routing::refused(refusal, format, locale),
    };
    run(
        CHANGE,
        (format, locale),
        "orchbee.process.end",
        |session| {
            let process = process(session, command.process, machine.as_ref(), locale)?;
            let action = ProcessesAction::EndProcess {
                machine: process.machine.placement.clone(),
                process: command.process,
                end_terminal: command.end_terminal,
            };
            let subject = Subject {
                machine: &process.machine,
                process: command.process,
                program: &process.listed.program,
                command: &process.listed.command,
                terminal: process.place.title.as_deref(),
                service: None,
            };
            let (source, ended) = end(session, action, &subject)?;
            Ok(Answer {
                source,
                result: Ended { process, ended },
            })
        },
        Ended::document,
        Writer::ended,
    )
}

/// The process of a terminal that `reference` names, on `machine` or on any.
fn process(
    session: &mut Session<'_>,
    reference: ProcessReference,
    machine: Option<&WorkbenchPlacement>,
    locale: Locale,
) -> Result<Process, Failure> {
    let scope = Scope {
        machine,
        ..Scope::default()
    };
    let report = session.report(ProcessesView::Processes, false, |machine| {
        scope.machine(machine)
    })?;
    session.name(&Ports::terminals(&report), locale)?;
    let listed = Processes::new(report, &session.places, scope, ProcessSort::default())
        .ok_or_else(|| Failure::new(FailureKind::ProtocolInvalid))?;
    if let Some(asked) = &listed.unread {
        return Err(of_machine(FailureKind::Rejected, "machine-not-read", asked));
    }
    let mut found = listed.named(reference);
    if found.is_empty()
        && machine.is_some()
        && let Some(failure) = listed.machines.first().and_then(unanswered)
    {
        return Err(failure);
    }
    // Two machines may have given a process the same PID at the same time.
    let mut failure = match found.len() {
        1 => return Ok(found.remove(0)),
        0 => refusal(FailureKind::NotFound, "no-process"),
        _ => refusal(FailureKind::Ambiguous, "several-processes"),
    };
    detail(
        &mut failure,
        "processId",
        json!(process_id::print(reference)),
    );
    Err(failure)
}

/// What a request ends, for the words of its refusal and to see that it is gone.
struct Subject<'a> {
    machine: &'a Machine,
    process: ProcessReference,
    program: &'a str,
    command: &'a str,
    /// The title of the terminal it runs in.
    terminal: Option<&'a str>,
    /// The service it is, which ends with all that was started to run it.
    service: Option<&'a ListedService>,
}

impl Subject<'_> {
    /// `failure` with what it is about, where the failure is one of these commands' own.
    fn describe(&self, mut failure: Failure) -> Failure {
        if failure.failure_schema.is_none() {
            return failure;
        }
        if let Some(service) = self.service {
            detail(&mut failure, "port", json!(service.port));
        }
        let process = process_id::print(self.process);
        detail(&mut failure, "processId", json!(process));
        detail(&mut failure, "program", json!(self.program));
        detail(&mut failure, "command", json!(self.command));
        detail(&mut failure, "terminalTitle", json!(self.terminal));
        failure
    }

    /// What `report` lists on its machine, or none while that cannot be read.
    fn processes<'r>(&self, report: &'r ProcessesReport) -> Option<Vec<&'r ListedProcess>> {
        let ProcessesReport::Processes {
            machines,
            terminals,
        } = report
        else {
            return None;
        };
        let here = &self.machine.placement;
        // A machine that runs no terminal of the Session any more is not in the report.
        machines
            .iter()
            .find(|row| row.machine == *here)
            .is_none_or(|row| matches!(row.state, ProcessesMachineState::Current {}))
            .then(|| {
                terminals
                    .iter()
                    .filter(|terminal| terminal.machine == *here)
                    .flat_map(|terminal| &terminal.processes)
                    .collect()
            })
    }

    /// Those of `processes` its end was to end.
    fn told(&self, processes: &[&ListedProcess]) -> BTreeSet<ProcessReference> {
        let mut told = BTreeSet::new();
        // Each comes after the process that started it.
        for listed in processes {
            let named = listed.process == self.process
                || self.service.is_some_and(|service| {
                    listed.command == service.command && listed.started_at == service.started_at
                });
            let under = self.service.is_some()
                && listed.parent.is_some_and(|parent| {
                    told.iter()
                        .any(|above: &ProcessReference| above.pid == parent)
                });
            if named || under {
                told.insert(listed.process);
            }
        }
        told
    }
}

/// Submits the end `action` of `subject` and waits until it is gone. False when it had ended
/// before the request came.
fn end(
    session: &mut Session<'_>,
    action: ProcessesAction,
    subject: &Subject<'_>,
) -> Result<(Value, bool), Failure> {
    let (source, outcome) = session.change(action)?;
    let ended = match outcome {
        ProcessesOutcome::Ended { ending: false } => Ok(true),
        ProcessesOutcome::Ended { ending: true } => settle(session, subject).map(|()| true),
        ProcessesOutcome::Failed {
            reason: ProcessesFailure::Gone,
        } => Ok(false),
        ProcessesOutcome::Failed { reason } => Err(declined(session, reason, subject.machine)),
        _ => Err(Failure::new(FailureKind::ProtocolInvalid)),
    };
    match ended {
        Ok(ended) => Ok((source, ended)),
        Err(failure) => Err(subject.describe(failure).source(source)),
    }
}

/// Waits until nothing runs any more that the end of `subject` was to end.
///
/// # Errors
/// `still-running` when the deadline passes first. Where the last reading could not say, the
/// outcome is unknown.
fn settle(session: &mut Session<'_>, subject: &Subject<'_>) -> Result<(), Failure> {
    let unknown = || refusal(FailureKind::OutcomeUnknown, "outcome-unknown");
    let mut told = None;
    let mut runs = false;
    loop {
        match session.read(ProcessesView::Processes, false) {
            Ok(report) => {
                let processes = subject.processes(&report);
                runs = processes.is_some();
                if let Some(processes) = processes {
                    let told = told.get_or_insert_with(|| subject.told(&processes));
                    if !processes
                        .iter()
                        .any(|listed| told.contains(&listed.process))
                    {
                        return Ok(());
                    }
                }
            }
            Err(failure) if failure.kind == FailureKind::Cancelled => return Err(failure),
            // The deadline: what the last reading said stands.
            Err(failure) if failure.kind == FailureKind::Timeout => {}
            Err(_) => return Err(unknown()),
        }
        if !session.pause()? {
            return Err(if runs {
                of_machine(FailureKind::Timeout, "still-running", subject.machine)
            } else {
                unknown()
            });
        }
    }
}

/// Why the Session did not do what was asked of `machine`.
fn declined(session: &mut Session<'_>, reason: ProcessesFailure, machine: &Machine) -> Failure {
    let (kind, reason) = match reason {
        ProcessesFailure::Denied => return Failure::new(FailureKind::Denied),
        ProcessesFailure::Unavailable => return Failure::new(FailureKind::ServiceUnavailable),
        // Only an end is answered so, and it takes that for its outcome.
        ProcessesFailure::Gone => return Failure::new(FailureKind::ProtocolInvalid),
        ProcessesFailure::MachineUnreachable => {
            let mut failure = of_machine(
                FailureKind::ServiceUnavailable,
                "machine-unreachable",
                machine,
            );
            if let Some(state) = session.unreachable(&machine.placement) {
                detail(&mut failure, "machineState", json!(state));
            }
            return failure;
        }
        ProcessesFailure::Unsupported => (FailureKind::Incompatible, "machine-unsupported"),
        ProcessesFailure::NotStoppable => (FailureKind::Rejected, "not-stoppable"),
        ProcessesFailure::Refused => (FailureKind::Rejected, "refused"),
        ProcessesFailure::EndsTerminal => (FailureKind::Rejected, "ends-terminal"),
        ProcessesFailure::NoPortFree => (FailureKind::ServiceUnavailable, "no-port-free"),
    };
    of_machine(kind, reason, machine)
}

pub(super) fn forward_port(command: &MachinePort, format: OutputFormat, locale: Locale) -> Output {
    let named = match remote_named(command) {
        Ok(named) => named,
        Err(refusal) => return routing::refused(refusal, format, locale),
    };
    run(
        CHANGE,
        (format, locale),
        "orchbee.port.forward",
        |session| {
            let machine = remote(session, named)?;
            let (source, outcome) = session.change(ProcessesAction::Forward {
                machine: machine.clone(),
                port: command.port,
            })?;
            match outcome {
                ProcessesOutcome::Forwarded { forward: made } => Ok(Answer {
                    source,
                    result: forward(&made, &session.places),
                }),
                ProcessesOutcome::Failed { reason } => {
                    let machine = session
                        .places
                        .machine(&WorkbenchPlacement::Machine(machine));
                    let mut failure = declined(session, reason, &machine);
                    if failure.failure_schema.is_some() {
                        detail(&mut failure, "port", json!(command.port));
                    }
                    Err(failure.source(source))
                }
                _ => Err(Failure::new(FailureKind::ProtocolInvalid).source(source)),
            }
        },
        |forward| forward.answer("forwarded"),
        Writer::forwarded,
    )
}

pub(super) fn unforward_port(
    command: &MachinePort,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let named = match remote_named(command) {
        Ok(named) => named,
        Err(refusal) => return routing::refused(refusal, format, locale),
    };
    run(
        CHANGE,
        (format, locale),
        "orchbee.port.forward",
        |session| {
            let machine = remote(session, named)?;
            // The Session answers alike for a port it does not forward, so what ends is read first.
            let forward = forwarded(session, &machine, command.port)?;
            let (source, outcome) = session.change(ProcessesAction::Unforward {
                machine,
                port: command.port,
            })?;
            match outcome {
                ProcessesOutcome::Unforwarded {} => Ok(Answer {
                    source,
                    result: forward,
                }),
                ProcessesOutcome::Failed { reason } => {
                    Err(declined(session, reason, &forward.machine).source(source))
                }
                _ => Err(Failure::new(FailureKind::ProtocolInvalid).source(source)),
            }
        },
        |forward| forward.answer("unforwarded"),
        Writer::unforwarded,
    )
}

/// The forward of `port` of `machine`.
fn forwarded(
    session: &mut Session<'_>,
    machine: &WorkbenchMachineId,
    port: NonZeroU16,
) -> Result<Forward, Failure> {
    let ProcessesReport::Ports { forwards, .. } = session.read(ProcessesView::Ports, false)? else {
        return Err(Failure::new(FailureKind::ProtocolInvalid));
    };
    let found = forwards
        .iter()
        .find(|forward| forward.machine == *machine && forward.port == port);
    if let Some(found) = found {
        return Ok(forward(found, &session.places));
    }
    let machine = WorkbenchPlacement::Machine(machine.clone());
    let mut failure = of_machine(
        FailureKind::NotFound,
        "no-forward",
        &session.places.machine(&machine),
    );
    detail(&mut failure, "port", json!(port));
    Err(failure)
}

/// The saved machine `--machine` names.
fn remote_named(command: &MachinePort) -> Result<Option<WorkbenchMachineId>, routing::Refusal> {
    let machine = command.machine.as_deref();
    machine.map(routing::node_machine).transpose()
}

/// `named`, or the machine the command runs on when that is not the Session's computer, to which a
/// port is forwarded.
fn remote(
    session: &Session<'_>,
    named: Option<WorkbenchMachineId>,
) -> Result<WorkbenchMachineId, Failure> {
    named
        .or_else(|| session.places.here().machine().cloned())
        .ok_or_else(|| refusal(FailureKind::Rejected, "machine-required"))
}
