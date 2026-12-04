//! Maps an observed Panel terminal-creation outcome to public failure classes, structured
//! receipt, and exit status. It does not submit the operation or turn a pending or unknown
//! physical launch into success.

use crate::cli_text::CliText;
use crate::{
    cli::{Failure, FailureKind, Output, failure_output, output},
    invocation::OutputFormat,
    localization::Locale,
};
use orchbee_workbench_protocol::{
    WorkbenchCommandOutcome as Outcome, WorkbenchTerminalOutcome as Terminal,
};
use serde_json::Value;
/// The failure `outcome` names; a refused launch profile names `profile`, the selector the command
/// carried, as every launch-profile refusal does.
pub(super) fn failure(outcome: &Outcome, profile: &str) -> Option<Failure> {
    match outcome {
        Outcome::LaunchProfileUnavailable {} => {
            Some(super::super::launch_profile_not_found(profile))
        }
        Outcome::LaunchProfileAmbiguous { candidate_ids } => Some(
            super::super::launch_profile_ambiguous(profile, candidate_ids),
        ),
        _ => kind(outcome).map(Failure::new),
    }
}

fn kind(outcome: &Outcome) -> Option<FailureKind> {
    match outcome {
        Outcome::PanelTerminalPending { .. }
        | Outcome::PanelTerminalCreated {
            terminal_outcome: Terminal::Started { .. },
            ..
        } => None,
        Outcome::PanelTerminalCreated {
            terminal_outcome: Terminal::OutcomeUnknown {},
            ..
        } => Some(FailureKind::OutcomeUnknown),
        Outcome::PanelTerminalCreated {
            terminal_outcome: Terminal::Unavailable { .. },
            ..
        }
        | Outcome::Unavailable { .. } => Some(FailureKind::ServiceUnavailable),
        Outcome::PanelTerminalCreated {
            terminal_outcome: Terminal::Failed { .. },
            ..
        }
        | Outcome::Rejected { .. } => Some(FailureKind::Rejected),
        Outcome::Denied {} => Some(FailureKind::Denied),
        // This step consumes its specific mutation receipt; other command results cannot confirm the requested postcondition.
        _ => Some(FailureKind::ProtocolInvalid),
    }
}
pub(super) fn emit(
    document: &Value,
    failure: Option<&Failure>,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let status = failure.map_or(0, |failure| failure.kind.exit_code());
    let bytes = match format {
        OutputFormat::Json => output::encode_document(document),
        OutputFormat::Text => {
            let mut text = CliText::new(locale).cli_panel_terminal_create(document);
            if let Some(failure) = failure {
                text.push_str(&CliText::new(locale).cli_failure(failure));
            }
            output::encode_text(&text)
        }
    };
    match bytes {
        Ok(bytes) if status != 0 && format == OutputFormat::Text => Output {
            status,
            stdout: vec![],
            stderr: String::from_utf8(bytes).expect("UTF-8 output"),
            finalization: None,
        },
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
