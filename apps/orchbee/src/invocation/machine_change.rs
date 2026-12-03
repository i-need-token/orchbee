//! `set-machine` at each level: `workspace`, `tab`, `panel` and `terminal set-machine` change the
//! machine that level places its terminals on within this computer's Session; a Panel's or a
//! terminal's change starts that terminal again there, which ends what ran in it, so it needs
//! `--confirm`. Parsing performs no catalog read, hub request or Session exchange.

use super::{
    ExpectedValue, FailureEnvelope, MachineLevel, MutationCommand, Options, OutputFormat,
    ParseFailure, Request, Resource, UsageContext, UsageReason, check_scope,
    machines::valid_selector, missing_required, required, target, usage_with,
};

/// `<level> set-machine`.
pub(super) fn placement(
    level: MachineLevel,
    value: &str,
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    let (path, resource) = match level {
        MachineLevel::Workspace => ("workspace set-machine", Resource::Workspace),
        MachineLevel::Tab => ("tab set-machine", Resource::Tab),
        MachineLevel::Panel => ("panel set-machine", Resource::Panel),
        MachineLevel::Terminal => ("terminal set-machine", Resource::Terminal),
    };
    let context = UsageContext::Path(path);
    check_scope(options, context, envelope)?;
    let target = target(value.to_owned(), resource, envelope)?;
    let to = machine(options, context, envelope)?;
    // Starting a terminal again ends what ran in it.
    if matches!(level, MachineLevel::Panel | MachineLevel::Terminal) && !options.confirm {
        return Err(missing_required(context, "'--confirm'", envelope));
    }
    Ok(Request::Mutation {
        command: MutationCommand::SetMachine {
            level,
            target,
            to,
            machine: None,
        },
        format: options.format.unwrap_or(OutputFormat::Text),
    })
}

/// `--to`, which names a machine by the catalog's one selector rule; `local` always names this
/// computer.
fn machine(
    options: &Options,
    context: UsageContext,
    envelope: FailureEnvelope,
) -> Result<String, ParseFailure> {
    let to = required(&options.to, context, "'--to'", envelope)?;
    if !valid_selector(&to) {
        return Err(usage_with(
            UsageReason::InvalidValue {
                context,
                option: "--to",
                value: to,
                expected: ExpectedValue::MachineSelector,
            },
            envelope,
        ));
    }
    Ok(to)
}
