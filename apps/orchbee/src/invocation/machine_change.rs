//! `set-machine` at each level. Where remote nodes run, `workspace`, `tab`, `panel` and `terminal
//! set-machine` change the machine that level places its terminals on within this computer's
//! Session; a Panel's or a terminal's change starts that terminal again there, which ends what ran
//! in it, so it needs `--confirm`. Elsewhere `workspace set-machine` takes the Workspace operand,
//! the machine it goes to, and whether the command only previews; the `--machine` prefix names
//! the machine that holds the Workspace and never routes it. Parsing performs no catalog read, hub
//! request or Session exchange.

use super::{
    ExpectedValue, FailureEnvelope, MachineLevel, MutationCommand, Options, OutputFormat,
    ParseFailure, Request, Resource, UsageContext, UsageReason, check_scope,
    machines::valid_selector, missing_required, required, target, usage_with,
};

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct SetMachine {
    /// The Workspace operand as typed; the machine that holds the Workspace resolves it.
    pub(crate) workspace: String,
    /// `--to`: `local`, or a saved machine's ID or exact name.
    pub(crate) to: String,
    /// The `--machine` prefix: the machine that holds the Workspace; `None` is this computer.
    pub(crate) from: Option<String>,
    /// `--dry-run`: names what would close and changes nothing.
    pub(crate) dry_run: bool,
    /// `--confirm`: the move may end the Workspace's terminals. Without it or `--dry-run` the
    /// command reads what the move would stop, says so, and refuses.
    pub(crate) confirm: bool,
    pub(crate) format: OutputFormat,
}

pub(super) fn parse(
    value: &str,
    options: &Options,
    envelope: FailureEnvelope,
) -> Result<Request, ParseFailure> {
    if orchbee_machine_hub_client::nodes() {
        return placement(MachineLevel::Workspace, value, options, envelope);
    }
    let context = UsageContext::Path("workspace set-machine");
    check_scope(options, context, envelope)?;
    target(value.to_owned(), Resource::Workspace, envelope)?;
    let to = machine(options, context, envelope)?;
    // A missing `--confirm` is refused only after the machine that holds the Workspace says what
    // the move would stop, so the refusal can name it.
    Ok(Request::WorkspaceSetMachine(SetMachine {
        workspace: value.to_owned(),
        to,
        from: None,
        dry_run: options.dry_run,
        confirm: options.confirm,
        format: options.format.unwrap_or(OutputFormat::Text),
    }))
}

/// `<level> set-machine` where remote nodes run.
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
