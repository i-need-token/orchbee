//! Constructs typed named-Session commands with validated names, display names, command-specific
//! scope, and explicit confirmation operands. It does not inspect a runtime namespace or create,
//! activate, stop, or delete a Session.

use super::{
    ExpectedValue, FailureEnvelope, Options, OutputFormat, ParseFailure, Request,
    ServerStopCommand, UsageContext, UsageReason, check_scope, confirm_option_required,
    missing_command, missing_required, reject_extras_scope, reject_filters, stop_command,
    unexpected_argument, unknown_command, usage_with,
};
use orchbee_local_runtime::{SessionLabel, SessionName};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum NamedSessionCommand {
    List,
    Create {
        name: SessionName,
        label: Option<SessionLabel>,
        /// The Session whose Agent settings and saved machines the new one starts with.
        copy: Option<SessionName>,
    },
    Rename {
        name: SessionName,
        label: SessionLabel,
    },
    Attach {
        name: SessionName,
        mouse: bool,
    },
    Stop {
        name: SessionName,
        command: ServerStopCommand,
    },
    Delete {
        name: SessionName,
        /// Whether `--confirm` was given; see [`super::server_stop::confirm_option_required`].
        confirm: bool,
    },
}
impl NamedSessionCommand {
    pub(super) fn name(&self) -> Option<&SessionName> {
        match self {
            Self::List => None,
            Self::Create { name, .. }
            | Self::Rename { name, .. }
            | Self::Attach { name, .. }
            | Self::Stop { name, .. }
            | Self::Delete { name, .. } => Some(name),
        }
    }
}

pub(super) fn parse(
    words: &[&str],
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let command = match words {
        ["session"] => return Err(missing_command(UsageContext::Path("session"), envelope)),
        ["session", "list"] => {
            reject_filters(options, UsageContext::Path("session list"), envelope)?;
            NamedSessionCommand::List
        }
        [
            "session",
            verb @ ("create" | "rename" | "attach" | "stop" | "delete"),
            rest @ ..,
        ] => {
            let context = UsageContext::Path(match *verb {
                "create" => "session create",
                "rename" => "session rename",
                "attach" => "session attach",
                "stop" => "session stop",
                _ => "session delete",
            });
            let [value] = rest else {
                return Err(if rest.is_empty() {
                    missing_required(context, "<name>", envelope)
                } else {
                    unexpected_argument(context, rest[1], envelope)
                });
            };
            let name = session_name(value, "<name>", context, envelope)?;
            match *verb {
                "create" => {
                    check_scope(options, context, envelope)?;
                    NamedSessionCommand::Create {
                        name,
                        label: options
                            .label
                            .as_deref()
                            .map(|label| session_label(label, context, envelope))
                            .transpose()?,
                        copy: options
                            .copy
                            .as_deref()
                            .map(|copy| session_name(copy, "--copy", context, envelope))
                            .transpose()?,
                    }
                }
                "rename" => {
                    check_scope(options, context, envelope)?;
                    let Some(label) = options.label.as_deref() else {
                        return Err(missing_required(context, "'--label'", envelope));
                    };
                    NamedSessionCommand::Rename {
                        name,
                        label: session_label(label, context, envelope)?,
                    }
                }
                "attach" => {
                    reject_extras_scope(options, context, envelope)?;
                    NamedSessionCommand::Attach {
                        name,
                        mouse: options.mouse.unwrap_or(true),
                    }
                }
                "stop" => NamedSessionCommand::Stop {
                    name,
                    command: stop_command(options, context, envelope)?,
                },
                _ => {
                    check_scope(options, context, envelope)?;
                    if !options.confirm && confirm_option_required() {
                        return Err(missing_required(context, "'--confirm'", envelope));
                    }
                    NamedSessionCommand::Delete {
                        name,
                        confirm: options.confirm,
                    }
                }
            }
        }
        ["session", word, ..] => {
            return Err(unknown_command(
                UsageContext::Path("session"),
                word,
                envelope,
            ));
        }
        _ => return Err(missing_command(UsageContext::Path("session"), envelope)),
    };
    Ok(Request::NamedSession {
        command,
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}

fn session_name(
    value: &str,
    option: &'static str,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<SessionName, ParseFailure> {
    SessionName::parse(value).map_err(|_| {
        usage_with(
            UsageReason::InvalidValue {
                context,
                option,
                value: value.to_owned(),
                expected: ExpectedValue::SessionName,
            },
            envelope,
        )
    })
}

fn session_label(
    value: &str,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<SessionLabel, ParseFailure> {
    SessionLabel::parse(value).ok_or_else(|| {
        usage_with(
            UsageReason::InvalidValue {
                context,
                option: "--label",
                value: value.to_owned(),
                expected: ExpectedValue::SessionLabel,
            },
            envelope,
        )
    })
}

#[cfg(test)]
mod tests;
