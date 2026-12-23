//! `port` and `process`: what listens on a port and what runs in the Session's terminals, on this
//! computer and on every machine that runs one of them.

mod change;
mod listing;
mod open;
mod places;
mod session;
mod text;

use super::{Failure, FailureKind, Output, answer, execution, output, stage_reason_details};
use crate::{
    cli::{machines::routing, results},
    invocation::{
        MachinePort, OutputFormat, PortCommand, PortList, ProcessCommand, ProcessList,
        grammar::schemas::PROCESSES_FAILURE_ID,
    },
    localization::Locale,
};
use listing::{MachineRow, PortHolders, Ports, Processes, Scope};
use orchbee_workbench_protocol::{ProcessesMachineState, ProcessesView, WorkbenchPlacement};
use serde_json::{Value, json};
use session::Session;
use std::{num::NonZeroU16, time::Duration};
use text::Writer;

/// What a command may do, and how long it takes at most.
type Allowance = (execution::Capability, Duration);

/// The first readings of every machine, and the names after.
const READ: Allowance = (
    execution::Capability::WorkbenchInspection,
    Duration::from_secs(12),
);
/// That, the readings a machine takes before it ends anything, and the time a program has to leave.
const CHANGE: Allowance = (
    execution::Capability::WorkbenchMutation,
    Duration::from_secs(45),
);

pub(crate) fn run_port(command: &PortCommand, format: OutputFormat, locale: Locale) -> Output {
    match command {
        PortCommand::List(command) => list_ports(command, format, locale),
        PortCommand::Get(command) => get_port(command, format, locale),
        PortCommand::Open => open::run(ProcessesView::Ports, format, locale),
        PortCommand::Stop(command) => change::stop_port(command, format, locale),
        PortCommand::Forward(command) => change::forward_port(command, format, locale),
        PortCommand::Unforward(command) => change::unforward_port(command, format, locale),
    }
}

pub(crate) fn run_process(
    command: &ProcessCommand,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    match command {
        ProcessCommand::List(command) => list_processes(command, format, locale),
        ProcessCommand::Open => open::run(ProcessesView::Processes, format, locale),
        ProcessCommand::End(command) => change::end_process(command, format, locale),
    }
}

/// A result with what it came from: a snapshot, or the request that changed something.
struct Answer<T> {
    source: Value,
    result: T,
}

/// Runs a command that only reads.
fn read<T>(
    options: (OutputFormat, Locale),
    schema: &str,
    body: impl FnOnce(&mut Session<'_>) -> Result<T, Failure>,
    document: impl FnOnce(&T) -> Value,
    render: impl FnOnce(Writer, &mut output::Bounded, &T) -> Result<(), output::TooLarge>,
) -> Output {
    let body = |session: &mut Session<'_>| {
        body(session).map(|result| Answer {
            source: results::snapshot_source(&session.snapshot),
            result,
        })
    };
    run(READ, options, schema, body, document, render)
}

/// Runs one command on one connection to the Session.
fn run<T>(
    (capability, budget): Allowance,
    (format, locale): (OutputFormat, Locale),
    schema: &str,
    body: impl FnOnce(&mut Session<'_>) -> Result<Answer<T>, Failure>,
    document: impl FnOnce(&T) -> Value,
    render: impl FnOnce(Writer, &mut output::Bounded, &T) -> Result<(), output::TooLarge>,
) -> Output {
    answer::run(
        capability,
        budget,
        (format, locale),
        |deadline, signals| {
            let mut session = Session::open(deadline, signals)?;
            body(&mut session).map_err(|failure| session.sourced(failure))
        },
        |answer| match format {
            OutputFormat::Json => output::encode_document(&json!({
                "schema": schema,
                "version": 1,
                "source": answer.source,
                "result": document(&answer.result),
            })),
            OutputFormat::Text => {
                output::render_text(|out| render(Writer::new(locale), out, &answer.result))
            }
        },
    )
}

fn list_ports(command: &PortList, format: OutputFormat, locale: Locale) -> Output {
    let machine = match machine_named(command.machine.as_deref()) {
        Ok(machine) => machine,
        Err(refusal) => return routing::refused(refusal, format, locale),
    };
    read(
        (format, locale),
        "orchbee.port.list",
        |session| {
            let workspace = session.workspace(command.workspace.as_ref())?;
            let scope = Scope {
                workspace: workspace.as_deref(),
                machine: machine.as_ref(),
                ..Scope::default()
            };
            let report = session.report(ProcessesView::Ports, command.others, |machine| {
                scope.machine(machine)
            })?;
            session.name(&Ports::terminals(&report), locale)?;
            Ports::new(report, &session.places, scope)
                .ok_or_else(|| Failure::new(FailureKind::ProtocolInvalid))
        },
        Ports::document,
        Writer::ports,
    )
}

fn get_port(command: &MachinePort, format: OutputFormat, locale: Locale) -> Output {
    let machine = match machine_named(command.machine.as_deref()) {
        Ok(machine) => machine,
        Err(refusal) => return routing::refused(refusal, format, locale),
    };
    read(
        (format, locale),
        "orchbee.port.get",
        |session| holders(session, machine.as_ref(), command.port, locale),
        PortHolders::document,
        Writer::holders,
    )
}

/// Who holds `port` of `machine`, or of the one the command runs on.
///
/// # Errors
/// `port-free` when nothing does. A machine that cannot say who holds it now is a failure of its
/// own, so it never reads as a free port.
fn holders(
    session: &mut Session<'_>,
    machine: Option<&WorkbenchPlacement>,
    port: NonZeroU16,
    locale: Locale,
) -> Result<PortHolders, Failure> {
    let machine = machine.unwrap_or_else(|| session.places.here()).clone();
    let report = session.report(ProcessesView::Ports, true, |row| *row == machine)?;
    session.name(&Ports::terminals(&report), locale)?;
    let scope = Scope {
        machine: Some(&machine),
        ..Scope::default()
    };
    let found = Ports::new(report, &session.places, scope)
        .ok_or_else(|| Failure::new(FailureKind::ProtocolInvalid))?;
    let Some(found) = PortHolders::new(found, &machine, port) else {
        let machine = session.places.machine(&machine);
        return Err(of_machine(
            FailureKind::Rejected,
            "machine-not-read",
            &machine,
        ));
    };
    if let Some(failure) = unanswered(&found.machine) {
        return Err(failure);
    }
    if found.is_empty() {
        let mut failure = of_machine(FailureKind::NotFound, "port-free", &found.machine.machine);
        detail(&mut failure, "port", json!(port));
        return Err(failure);
    }
    Ok(found)
}

fn list_processes(command: &ProcessList, format: OutputFormat, locale: Locale) -> Output {
    let machine = match machine_named(command.machine.as_deref()) {
        Ok(machine) => machine,
        Err(refusal) => return routing::refused(refusal, format, locale),
    };
    // A document sorted by name has the same order in every language.
    let names = match format {
        OutputFormat::Text => locale,
        OutputFormat::Json => Locale::EnUs,
    };
    read(
        (format, locale),
        "orchbee.process.list",
        |session| {
            let workspace = session.workspace(command.workspace.as_ref())?;
            let terminal = session.terminal(command.terminal.as_ref())?;
            let scope = Scope {
                workspace: workspace.as_deref(),
                terminal: terminal.as_deref(),
                machine: machine.as_ref(),
            };
            let report = session.report(ProcessesView::Processes, false, |machine| {
                scope.machine(machine)
            })?;
            session.name(&Ports::terminals(&report), names)?;
            Processes::new(report, &session.places, scope, command.sort)
                .ok_or_else(|| Failure::new(FailureKind::ProtocolInvalid))
        },
        Processes::document,
        Writer::processes,
    )
}

/// The machine `--machine` names.
fn machine_named(selector: Option<&str>) -> Result<Option<WorkbenchPlacement>, routing::Refusal> {
    selector.map(routing::listed).transpose()
}

/// Why what `row` lists cannot stand for what runs there now, or none when it can.
fn unanswered(row: &MachineRow) -> Option<Failure> {
    let (kind, reason) = match &row.state {
        ProcessesMachineState::Current {} => return None,
        ProcessesMachineState::Reading {} => (FailureKind::Timeout, "machine-reading"),
        ProcessesMachineState::Unreachable { .. } => {
            (FailureKind::ServiceUnavailable, "machine-unreachable")
        }
        ProcessesMachineState::Unsupported {} => (FailureKind::Incompatible, "machine-unsupported"),
    };
    let mut failure = of_machine(kind, reason, &row.machine);
    if let ProcessesMachineState::Unreachable { reason } = &row.state {
        detail(&mut failure, "machineState", json!(reason));
    }
    Some(failure)
}

/// A refusal of these commands' own.
fn refusal(kind: FailureKind, reason: &str) -> Failure {
    Failure::new(kind)
        .failure_schema(PROCESSES_FAILURE_ID)
        .details(stage_reason_details("processes", reason))
}

/// A refusal that names the machine it is about.
fn of_machine(kind: FailureKind, reason: &str, machine: &places::Machine) -> Failure {
    let mut failure = refusal(kind, reason);
    on_machine(&mut failure, machine);
    failure
}

/// Says that `failure` is about `machine` alone.
fn on_machine(failure: &mut Failure, machine: &places::Machine) {
    detail(failure, "machine", json!(machine.placement));
    detail(failure, "machineLabel", json!(machine.label));
    detail(failure, "onThisComputer", json!(machine.here));
}

fn detail(failure: &mut Failure, name: &str, value: Value) {
    failure
        .details
        .get_or_insert_default()
        .insert(name.to_owned(), value);
}

#[cfg(test)]
mod tests;
