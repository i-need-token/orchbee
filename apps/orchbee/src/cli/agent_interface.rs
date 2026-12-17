//! A development build's hidden check of the Agent interface actions: it carries one intent to the
//! Agent in a terminal and prints the Server's answer, so an Agent version's interface can be tried
//! before a Client offers it. No release accepts it, and it is outside the command surface.

use super::{Failure, FailureKind, Output, failure_output, query, results};
use crate::invocation::{OutputFormat, Target};
use crate::localization::Locale;
use orchbee_workbench_protocol::{
    AgentInterfaceIntent, PanelAgentAction, PanelAgentRequest, PanelAgentResult,
};
use std::time::{Duration, Instant};

/// Every step waits at most a few seconds on its screen, and an intent takes at most three steps.
const BUDGET: Duration = Duration::from_secs(60);

/// Carries `intent`, an intent's JSON, to the Agent in the terminal `target` names, and prints the
/// Server's answer as JSON.
pub(crate) fn run(target: &str, intent: &str, locale: Locale) -> Output {
    match submit(target, intent) {
        Ok(result) => match serde_json::to_vec(&result) {
            Ok(mut stdout) => {
                stdout.push(b'\n');
                Output {
                    status: 0,
                    stdout,
                    stderr: String::new(),
                    finalization: None,
                }
            }
            Err(_) => failure_output(
                Failure::new(FailureKind::InternalFailure),
                Some(OutputFormat::Json),
                locale,
            ),
        },
        Err(failure) => failure_output(failure, Some(OutputFormat::Json), locale),
    }
}

fn submit(target: &str, intent: &str) -> Result<PanelAgentResult, Failure> {
    let intent: AgentInterfaceIntent =
        serde_json::from_str(intent).map_err(|_| Failure::new(FailureKind::InvalidUsage))?;
    let deadline = Instant::now() + BUDGET;
    let (mut client, snapshot) = query::stream_snapshot(deadline, None)?;
    let found = results::panel_terminal(&snapshot, &Target::TerminalOrPanelId(target.to_owned()))?;
    let presentation = &found.terminal.primary_presentation;
    let presentation_id = presentation.presentation_id.clone();
    let binding = presentation
        .binding
        .clone()
        .ok_or_else(|| Failure::new(FailureKind::Rejected))?;
    let request = PanelAgentRequest {
        protocol_version: snapshot.protocol_version,
        request_id: query::request_id()?,
        session_id: snapshot.session_id,
        action: PanelAgentAction::InterfaceAct {
            presentation_id,
            expected_binding: binding,
            intent,
        },
    };
    // An intent outside the contract's bounds, such as a blank question, is the caller's mistake.
    request
        .validate()
        .map_err(|_| Failure::new(FailureKind::InvalidUsage))?;
    client
        .panel_agent(request, deadline, None)
        .map_err(|error| {
            Failure::new(if error.submitted {
                FailureKind::OutcomeUnknown
            } else {
                FailureKind::ServiceUnavailable
            })
        })
}
