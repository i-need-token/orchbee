//! Current-Panel query composition; identity and Client records retain their existing owners.
use super::{
    Failure, Output, caller_context::PanelTarget, execution, failure_output, query, results,
    success_output,
};
use crate::{
    invocation::{OutputFormat, PanelQueryTarget, QueryCommand, Target},
    localization::Locale,
};
use serde_json::Value;

mod workflow;

pub(super) fn run(
    command: &QueryCommand,
    target: &PanelQueryTarget,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if execution::admit(execution::Capability::WorkbenchInspection).is_ok() {
        workflow::run(command, target, format, locale)
    } else {
        let explicit = match target {
            PanelQueryTarget::Panel(target) => Some(target),
            PanelQueryTarget::Current => None,
            PanelQueryTarget::Client(_) => {
                return failure_output(
                    Failure::new(super::FailureKind::ServiceUnavailable).details(
                        super::stage_reason_details("platform", "unsupported-platform"),
                    ),
                    Some(format),
                    locale,
                );
            }
        };
        let result = match command {
            QueryCommand::PanelCurrent(_) => super::caller_context::read(
                explicit,
                |name| std::env::var_os(name),
                query::read_snapshot,
            ),
            _ => process_info(explicit),
        };
        match result {
            Ok((source, projection)) => success_output(projection, source, command, format, locale),
            Err(error) => failure_output(error, Some(format), locale),
        }
    }
}

/// The processes of the terminal the target Panel stands for, read once from its Host.
fn process_info(target: Option<&Target>) -> Result<(Value, results::Projection), Failure> {
    execution::admit(execution::Capability::CanonicalPanelProcess)?;
    let prepared = PanelTarget::prepare(target, |name| std::env::var_os(name))?;
    let (mut client, deadline, snapshot) = query::snapshot_session()?;
    let read = prepared
        .resolve(&snapshot)
        .and_then(|panel| query::primary_terminal(&snapshot, &panel))
        .and_then(|terminal| {
            query::read_terminal_processes(&mut client, deadline, &snapshot, &terminal)
        });
    drop(client);
    read.map(|(source, document)| (source, results::Projection::PanelProcessInfo(document)))
        .map_err(|error| error.source(results::snapshot_source(&snapshot)))
}
