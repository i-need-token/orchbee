//! Constructs typed machine commands from admitted options and validates machine selectors, names,
//! remote targets, Session names, and scope. It performs no catalog persistence, SSH connection,
//! hub request, or machine discovery.

use super::{
    ExpectedValue, FailureEnvelope, Options, OutputFormat, ParseFailure, Request, UsageContext,
    UsageReason, check_scope, missing_command, missing_required, unexpected_argument,
    unknown_command, usage_with,
};
use crate::machines::{Draft, MachineColor, RemoteInstall, default_label, valid_label};
use orchbee_workbench_client::application::machine_address::{self, LeftOut};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum MachineCommand {
    List,
    /// Without a color, the machine takes the one the fewest saved machines use. With `install`,
    /// a remote without this computer's release receives it before the machine is saved.
    Add {
        draft: Draft,
        /// What of a command the person gave is not kept, which the command says.
        left_out: Vec<LeftOut>,
        color: Option<MachineColor>,
        install: bool,
    },
    /// `machine` names one saved machine by ID or exact label; the catalog resolves it.
    Rename {
        machine: String,
        label: String,
    },
    SetColor {
        machine: String,
        color: MachineColor,
    },
    /// Keeps the machine on this computer's version (`managed`), or asks before installing there
    /// (`manual`).
    SetUpdates {
        machine: String,
        remote_install: RemoteInstall,
    },
    /// The Session releases the machine first, ending its terminals there; `--confirm` confirms
    /// that, and the command requires it.
    Remove(String),
    Enable {
        machine: String,
        enabled: bool,
    },
    /// Connect the machine the selector names through the machine hub; with `remember`, an answer
    /// typed at its login is remembered once the login succeeds, and with `install` a remote
    /// without this computer's release receives it first.
    Connect {
        machine: String,
        remember: bool,
        install: bool,
    },
    /// End the hub's connection to the machine the selector names.
    Disconnect(String),
    /// A verb or option whose slice has not landed. The whole invocation was parsed and is
    /// refused before any effect.
    NotYetAvailable(&'static str),
}
impl MachineCommand {
    pub(crate) fn operation(&self) -> &'static str {
        match self {
            Self::List => "list",
            Self::Add { .. } => "add",
            Self::Rename { .. } => "rename",
            Self::SetColor { .. } => "set-color",
            Self::SetUpdates { .. } => "set-updates",
            Self::Remove(_) => "remove",
            Self::Enable { enabled: true, .. } => "enable",
            Self::Enable { enabled: false, .. } => "disable",
            Self::Connect { .. } => "connect",
            Self::Disconnect(_) => "disconnect",
            Self::NotYetAvailable(operation) => operation,
        }
    }
}
/// Whether a word can name a saved machine: the label grammar, as the `--machine` prefix admits.
pub(crate) fn valid_selector(value: &str) -> bool {
    valid_label(value) && !value.starts_with('-')
}
pub(super) fn parse(
    words: &[&str],
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let (verb, args) = match words {
        ["machine"] => return Err(missing_command(UsageContext::Path("machine"), envelope)),
        ["machine", verb, args @ ..] => (*verb, args),
        _ => unreachable!("machine dispatch"),
    };
    let path = match verb {
        "list" => "machine list",
        "add" => "machine add",
        "rename" => "machine rename",
        "set-color" => "machine set-color",
        "set-updates" => "machine set-updates",
        "remove" => "machine remove",
        "enable" => "machine enable",
        "disable" => "machine disable",
        "connect" => "machine connect",
        "disconnect" => "machine disconnect",
        _ => {
            return Err(unknown_command(
                UsageContext::Path("machine"),
                verb,
                envelope,
            ));
        }
    };
    let context = UsageContext::Path(path);
    check_scope(options, context, envelope)?;
    let invalid = |option, value: &str, expected| {
        usage_with(
            UsageReason::InvalidValue {
                context,
                option,
                value: value.to_owned(),
                expected,
            },
            envelope,
        )
    };
    let format = options.format.unwrap_or(OutputFormat::Text);
    if verb == "list" {
        if let Some(arg) = args.first() {
            return Err(unexpected_argument(context, arg, envelope));
        }
        return Ok(Request::Machine {
            command: MachineCommand::List,
            format,
        });
    }
    let operand = if verb == "add" {
        "<address>"
    } else {
        "<id|label>"
    };
    let [arg] = args else {
        return Err(if args.is_empty() {
            missing_required(context, operand, envelope)
        } else {
            unexpected_argument(context, args[1], envelope)
        });
    };
    let label = match (verb, options.label.as_deref()) {
        (_, Some(value)) if !valid_label(value) => {
            return Err(invalid("--label", value, ExpectedValue::MachineLabel));
        }
        (_, Some(value)) => value.to_owned(),
        ("rename", None) => return Err(missing_required(context, "'--label'", envelope)),
        _ => String::new(),
    };
    let color = match (verb, options.color.as_deref()) {
        (_, Some(value)) => Some(
            MachineColor::parse(value)
                .ok_or_else(|| invalid("--color", value, ExpectedValue::MachineColor))?,
        ),
        ("set-color", None) => return Err(missing_required(context, "'--color'", envelope)),
        _ => None,
    };
    let seen = |flag| options.seen.contains(&flag);
    let command = if verb == "add" {
        let wrong = |wrong| usage_with(UsageReason::MachineAddress { context, wrong }, envelope);
        let address = machine_address::parse(arg).map_err(wrong)?;
        let label = if label.is_empty() {
            default_label(&address.target)
        } else {
            label
        };
        // A new record names the remote computer's `default` Session, which an earlier release
        // reads.
        let draft = Draft::of(&label, &address, "default")
            .ok_or_else(|| invalid("--label", &label, ExpectedValue::MachineLabel))?;
        if seen("--no-install") {
            MachineCommand::NotYetAvailable("add")
        } else {
            MachineCommand::Add {
                draft,
                left_out: address.left_out,
                color,
                install: seen("--install"),
            }
        }
    } else {
        if !valid_selector(arg) {
            return Err(invalid("<id|label>", arg, ExpectedValue::MachineSelector));
        }
        let machine = (*arg).to_owned();
        match verb {
            "rename" => MachineCommand::Rename { machine, label },
            "set-color" => MachineCommand::SetColor {
                machine,
                // Present: `set-color` without it was refused above.
                color: color.unwrap_or(MachineColor::DEFAULT),
            },
            "set-updates" => {
                let Some(value) = options.to.as_deref() else {
                    return Err(missing_required(context, "'--to'", envelope));
                };
                MachineCommand::SetUpdates {
                    machine,
                    remote_install: RemoteInstall::parse(value)
                        .ok_or_else(|| invalid("--to", value, ExpectedValue::DeclaredValue))?,
                }
            }
            // Removing the machine ends the Session's terminals there, so it is confirmed.
            "remove" => {
                if !options.confirm {
                    return Err(missing_required(context, "'--confirm'", envelope));
                }
                MachineCommand::Remove(machine)
            }
            "enable" | "disable" => MachineCommand::Enable {
                machine,
                enabled: verb == "enable",
            },
            "connect" => MachineCommand::Connect {
                machine,
                remember: seen("--remember"),
                install: seen("--install"),
            },
            _ => MachineCommand::Disconnect(machine),
        }
    };
    Ok(Request::Machine { command, format })
}
#[cfg(test)]
mod tests;
