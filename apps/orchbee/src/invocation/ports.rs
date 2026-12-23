//! `port` and `process`: what listens on a port and what runs in the Session's terminals, parsed
//! before any effect. The `--machine` prefix fills in the machine; which service or process is
//! meant is settled against the Session's report when the command runs.

use super::{
    ExpectedValue, FailureEnvelope, Options, OutputFormat, ParseFailure, Request, Resource, Target,
    UsageContext, UsageReason, check_scope, grammar::values, missing_command, missing_required,
    target, terminal_target, unexpected_argument, unknown_command, usage_with,
};
use std::num::NonZeroU16;

pub(crate) use values::ProcessSort;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PortCommand {
    List(PortList),
    Get(MachinePort),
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

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ProcessCommand {
    List(ProcessList),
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
        ["get", rest @ ..] => PortCommand::Get(MachinePort {
            port: port(rest, options, UsageContext::Path("port get"), envelope)?,
            machine: None,
        }),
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

/// The one port `operands` name.
fn port(
    operands: &[&str],
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<NonZeroU16, ParseFailure> {
    check_scope(options, context, envelope)?;
    let value = match operands {
        [] => return Err(missing_required(context, "<port>", envelope)),
        [value] => *value,
        [_, extra, ..] => return Err(unexpected_argument(context, extra, envelope)),
    };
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
