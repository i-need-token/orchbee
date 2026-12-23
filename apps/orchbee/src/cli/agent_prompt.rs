//! Prompt composition retains delivery evidence independently of observation.
//! The shared terminal send owner alone constructs input and delivery receipts.

use super::{Output, agent_peer, failure_output};
use crate::cli_text::CliText;
use crate::invocation::AgentTarget;
use crate::invocation::{AgentPromptWait, OutputFormat};
use crate::localization::Locale;

mod workflow;
pub(super) use workflow::{Delivery, deliver};

struct ResolvedWait {
    client: Option<orchbee_workbench_protocol::WorkbenchClientId>,
    until: Vec<crate::invocation::AgentWaitCondition>,
    timeout_ms: Option<u32>,
    /// How long each step may take: to find the Agent, to read it and type, and until it is seen to
    /// act on the prompt.
    step: std::time::Duration,
}

pub(super) fn run(
    target: &AgentTarget,
    text: &str,
    wait: Option<&AgentPromptWait>,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if let Err(failure) = super::execution::admit(super::execution::Capability::AgentPrompt) {
        return failure_output(failure, Some(format), locale);
    }
    let wait = wait.map(|request| ResolvedWait {
        client: request.client.clone(),
        until: super::agent_request::wait_conditions(request.until.as_deref()).to_vec(),
        timeout_ms: super::agent_request::wait_timeout(request.timeout_ms),
        step: workflow::READ_BUDGET,
    });
    let mut output = workflow::run(target, text, wait.as_ref(), format, locale);
    // An Agent that writes to another this way is taken for the user and gets no answer.
    if format == OutputFormat::Text
        && output.status == 0
        && !text.starts_with('/')
        && agent_peer::called_by_agent()
    {
        let hint = CliText::new(locale).cli_prompt_names_no_sender();
        output.stdout.extend_from_slice(hint.as_bytes());
    }
    output
}
