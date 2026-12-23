//! `port` and `process`: what listens on a port and what runs in the Session's terminals, parsed
//! before any effect. The `--machine` prefix fills in the machine; which service or process is
//! meant is settled against the Session's report when the command runs.

use super::{
    ExpectedValue, FailureEnvelope, Options, OutputFormat, ParseFailure, Request, Resource, Target,
    UsageContext, UsageReason, check_scope, grammar::values, missing_command, missing_required,
    process_id, target, terminal_target, unexpected_argument, unknown_command, usage_with,
};
use orchbee_workbench_protocol::ProcessReference;
use std::num::NonZeroU16;

pub(crate) use values::ProcessSort;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PortCommand {
    List(PortList),
    Get(MachinePort),
    /// The page of ports and processes, on its services.
    Open,
    Stop(PortStop),
    Forward(MachinePort),
    Unforward(MachinePort),
}

/// `port list`: the services, narrowed to a Workspace, to a machine or to both.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct PortList {
    pub(crate) workspace: Option<Target>,
    pub(crate) machine: Option<String>,
    /// Also the programs that hold a port and are no service.
    pub(crate) others: bool,
}

/// One port of the machine named, or of the one the command runs on.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct MachinePort {
    pub(crate) port: NonZeroU16,
    pub(crate) machine: Option<String>,
}

/// `port stop <port> --confirm`: a stop ends programs, so it is always confirmed.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct PortStop {
    pub(crate) port: NonZeroU16,
    pub(crate) workspace: Option<Target>,
    pub(crate) machine: Option<String>,
    /// The terminal may close with the service that is what it runs.
    pub(crate) close_terminal: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ProcessCommand {
    List(ProcessList),
    /// The page of ports and processes, on its processes.
    Open,
    End(ProcessEnd),
}

/// `process end <id> --confirm`, of a process as `process list` names it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ProcessEnd {
    pub(crate) process: ProcessReference,
    pub(crate) machine: Option<String>,
    /// As [`PortStop::close_terminal`].
    pub(crate) close_terminal: bool,
}

/// `process list`: the terminals, narrowed by each filter given, and the order they come in.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ProcessList {
    pub(crate) workspace: Option<Target>,
    pub(crate) terminal: Option<Target>,
    pub(crate) machine: Option<String>,
    pub(crate) sort: ProcessSort,
}

pub(super) fn parse_port(
    words: &[&str],
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let command = match words {
        ["list", rest @ ..] => {
            bare(rest, options, UsageContext::Path("port list"), envelope)?;
            PortCommand::List(PortList {
                workspace: workspace(options, envelope)?,
                machine: None,
                others: options.others,
            })
        }
        ["get", rest @ ..] => PortCommand::Get(machine_port(rest, options, "port get", envelope)?),
        ["open", rest @ ..] => {
            bare(rest, options, UsageContext::Path("port open"), envelope)?;
            PortCommand::Open
        }
        ["stop", rest @ ..] => {
            let context = UsageContext::Path("port stop");
            let port = port(rest, options, context, envelope)?;
            confirmed(options, context, envelope)?;
            PortCommand::Stop(PortStop {
                port,
                workspace: workspace(options, envelope)?,
                machine: None,
                close_terminal: options.close_terminal,
            })
        }
        ["forward", rest @ ..] => {
            PortCommand::Forward(machine_port(rest, options, "port forward", envelope)?)
        }
        ["unforward", rest @ ..] => {
            PortCommand::Unforward(machine_port(rest, options, "port unforward", envelope)?)
        }
        [verb, ..] => return Err(unknown_command(UsageContext::Path("port"), verb, envelope)),
        [] => return Err(missing_command(UsageContext::Path("port"), envelope)),
    };
    Ok(Request::Port {
        command,
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}

pub(super) fn parse_process(
    words: &[&str],
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let command = match words {
        ["list", rest @ ..] => {
            let context = UsageContext::Path("process list");
            bare(rest, options, context, envelope)?;
            ProcessCommand::List(ProcessList {
                workspace: workspace(options, envelope)?,
                terminal: options
                    .terminal
                    .as_deref()
                    .map(|terminal| terminal_target::terminal_or_panel(terminal, envelope))
                    .transpose()?,
                machine: None,
                sort: sort(options, context, envelope)?,
            })
        }
        ["open", rest @ ..] => {
            bare(rest, options, UsageContext::Path("process open"), envelope)?;
            ProcessCommand::Open
        }
        ["end", rest @ ..] => {
            let context = UsageContext::Path("process end");
            let process = process(rest, options, context, envelope)?;
            confirmed(options, context, envelope)?;
            ProcessCommand::End(ProcessEnd {
                process,
                machine: None,
                close_terminal: options.close_terminal,
            })
        }
        [verb, ..] => {
            return Err(unknown_command(
                UsageContext::Path("process"),
                verb,
                envelope,
            ));
        }
        [] => return Err(missing_command(UsageContext::Path("process"), envelope)),
    };
    Ok(Request::Process {
        command,
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}

/// Refuses an operand of a command that takes none.
fn bare(
    operands: &[&str],
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<(), ParseFailure> {
    check_scope(options, context, envelope)?;
    match operands {
        [] => Ok(()),
        [extra, ..] => Err(unexpected_argument(context, extra, envelope)),
    }
}

fn confirmed(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<(), ParseFailure> {
    if options.confirm {
        Ok(())
    } else {
        Err(missing_required(context, "'--confirm'", envelope))
    }
}

/// The one operand of a command that takes exactly `name`.
fn sole<'a>(
    operands: &[&'a str],
    name: &'static str,
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<&'a str, ParseFailure> {
    check_scope(options, context, envelope)?;
    match operands {
        [] => Err(missing_required(context, name, envelope)),
        [value] => Ok(value),
        [_, extra, ..] => Err(unexpected_argument(context, extra, envelope)),
    }
}

fn machine_port(
    operands: &[&str],
    options: &Options,
    path: &'static str,
    envelope: FailureEnvelope,
) -> Result<MachinePort, ParseFailure> {
    Ok(MachinePort {
        port: port(operands, options, UsageContext::Path(path), envelope)?,
        machine: None,
    })
}

/// The process `operands` name, by its ID as `process list` prints it.
fn process(
    operands: &[&str],
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<ProcessReference, ParseFailure> {
    let value = sole(operands, "<id>", options, context, envelope)?;
    process_id::parse(value).ok_or_else(|| {
        usage_with(
            UsageReason::InvalidValue {
                context,
                option: "<id>",
                value: value.to_owned(),
                expected: ExpectedValue::ProcessId,
            },
            envelope,
        )
    })
}

/// The one port `operands` name.
fn port(
    operands: &[&str],
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<NonZeroU16, ParseFailure> {
    let value = sole(operands, "<port>", options, context, envelope)?;
    value
        .parse()
        .ok()
        .filter(|port: &NonZeroU16| port.to_string() == value)
        .ok_or_else(|| {
            usage_with(
                UsageReason::InvalidValue {
                    context,
                    option: "<port>",
                    value: value.to_owned(),
                    expected: ExpectedValue::PortNumber,
                },
                envelope,
            )
        })
}

fn workspace(options: &Options, envelope: FailureEnvelope) -> Result<Option<Target>, ParseFailure> {
    options
        .workspace
        .clone()
        .map(|workspace| target(workspace, Resource::Workspace, envelope))
        .transpose()
}

fn sort(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<ProcessSort, ParseFailure> {
    options.sort.as_deref().map_or_else(
        || Ok(ProcessSort::default()),
        |word| {
            values::process_sort(word).ok_or_else(|| {
                usage_with(
                    UsageReason::InvalidValue {
                        context,
                        option: "--sort",
                        value: word.to_owned(),
                        expected: ExpectedValue::DeclaredValue,
                    },
                    envelope,
                )
            })
        },
    )
}
