//! Source-based listing has its own envelope; the registered-directory format is stable.
use super::{Failure, FailureKind, Output, failure_output};
use crate::cli_text::CliText;
use crate::{
    invocation::{OutputFormat, ParsedWorktreeQueryCommand},
    localization::Locale,
};

mod workflow;

pub(crate) fn run(
    command: ParsedWorktreeQueryCommand,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if let Err(failure) = super::execution::admit(super::execution::Capability::WorktreeOperation) {
        return failure_output(failure, Some(format), locale);
    }
    let command = match command.into_resolved(
        crate::invocation::UsageContext::Path("worktree list"),
        format,
        crate::invocation::user_path::HOST_GRAMMAR,
        |name| std::env::var_os(name),
        std::env::current_dir,
    ) {
        Ok(command) => command,
        Err(failure) => return super::parse_failure(failure, locale),
    };
    workflow::run(&command, format, locale)
}

fn emit(
    result: orchbee_workbench_protocol::WorkbenchWorktreeQueryResult,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    use orchbee_workbench_protocol::{
        WorkbenchWorktreeQueryOutcome as O, WorktreeQueryFailure as F,
    };
    let status = match &result.outcome {
        O::Found { .. } => 0,
        O::Failed { reason } => match reason {
            F::NotFound {} | F::Denied {} | F::SourceChanged {} | F::GitFailed { .. } => 3,
            F::Unsupported {} | F::Unavailable { .. } | F::SpawnUnavailable { .. } => 4,
            F::TransportLoss {} | F::MalformedListing {} => 5,
            F::Timeout {} => 7,
            F::OwnerIo { .. } | F::SpawnFailed { .. } | F::TooLarge { .. } => 1,
        },
    };
    let encoded = match format {
        OutputFormat::Json => super::output::encode_document(&serde_json::json!({
            "schema":"orchbee.worktree.query", "version":1, "result":result,
        })),
        OutputFormat::Text => {
            super::output::encode_text(&CliText::new(locale).cli_worktree_query(&result.outcome))
        }
    };
    match encoded {
        Ok(stdout) => Output {
            status,
            stdout,
            stderr: String::new(),
            finalization: None,
        },
        Err(_) => failure_output(
            Failure::new(FailureKind::OutputTooLarge),
            Some(format),
            locale,
        ),
    }
}

#[cfg(test)]
mod tests;
