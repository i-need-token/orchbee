//! Constructs typed `lent` commands, which concern the terminals other computers' Sessions run on
//! this computer. It reads nothing.

use super::{
    FailureEnvelope, Options, OutputFormat, ParseFailure, Request, UsageContext, check_scope,
    missing_command, unexpected_argument, unknown_command,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum LentCommand {
    List,
}

pub(super) fn parse(
    words: &[&str],
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let command = match words {
        ["lent", "list"] => {
            check_scope(options, UsageContext::Path("lent list"), envelope)?;
            LentCommand::List
        }
        ["lent", "list", extra, ..] => {
            return Err(unexpected_argument(
                UsageContext::Path("lent list"),
                extra,
                envelope,
            ));
        }
        ["lent", verb, ..] => {
            return Err(unknown_command(UsageContext::Path("lent"), verb, envelope));
        }
        _ => return Err(missing_command(UsageContext::Path("lent"), envelope)),
    };
    Ok(Request::Lent {
        command,
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}
