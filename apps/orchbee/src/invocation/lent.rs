//! Constructs typed `lent` commands, which concern the terminals other computers' Sessions run on
//! this computer. It reads nothing.

use super::{
    ExpectedValue, FailureEnvelope, Options, OutputFormat, ParseFailure, Request, UsageContext,
    UsageReason, check_scope, missing_command, missing_required, unexpected_argument,
    unknown_command, usage_with,
};
use orchbee_local_runtime::NodeName;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum LentCommand {
    List,
    /// Reclaims the terminals the node runs here: they stop, and the programs in them end.
    Close(NodeName),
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
        ["lent", "close", rest @ ..] => close(rest, options, envelope)?,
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

/// `lent close <id> --confirm`: reclaiming ends programs, so it is always confirmed.
fn close(
    operands: &[&str],
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<LentCommand, ParseFailure> {
    let context = UsageContext::Path("lent close");
    check_scope(options, context, envelope)?;
    let id = match operands {
        [] => return Err(missing_required(context, "<id>", envelope)),
        [id] => *id,
        [_, extra, ..] => return Err(unexpected_argument(context, extra, envelope)),
    };
    let node = NodeName::from_id(id).ok_or_else(|| {
        usage_with(
            UsageReason::InvalidValue {
                context,
                option: "<id>",
                value: id.to_owned(),
                expected: ExpectedValue::LentNodeId,
            },
            envelope,
        )
    })?;
    if !options.confirm {
        return Err(missing_required(context, "'--confirm'", envelope));
    }
    Ok(LentCommand::Close(node))
}
