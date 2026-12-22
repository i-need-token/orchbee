//! `agent send`: one message to an Agent. From an Agent it names its sender and the way to answer;
//! a person's or a script's is the text alone.

use super::{
    Failure, FailureKind, Output,
    agent_message::{self, Ends, Kind, Undelivered},
    agent_peer::{Caller, Peer},
    agent_screen,
    caller_context::CallerTerminal,
    command_interrupt::{ArmedSignals, Finish},
    execution, failure_output, output, send, stage_reason_details,
    submitted_text::{self, Unread},
};
use crate::{
    cli_text::{CliText, MessageSender, SentMessage},
    invocation::{AgentTarget, ExpectedValue, OutputFormat, TextSource, UsageContext, UsageReason},
    localization::Locale,
};
use serde_json::{Value, json};
use std::time::{Duration, Instant};

const FAILURE_SCHEMA: &str = "orchbee.cli.failure.agent-send";
/// The whole command: its text read, its receiver found, and the delivery.
const BUDGET: Duration = Duration::from_mins(1);

/// A message its receiver has.
struct Sent {
    ends: Ends,
    receipt: Value,
    state: &'static str,
}

/// Why no message is known to have reached its receiver.
enum Unsent {
    Failed(Failure),
    /// The terminal did not take the whole text, which its receipt reports.
    NotAccepted(Box<send::Receipt>),
}

pub(super) fn run(
    target: &AgentTarget,
    text: &TextSource,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    if let Err(failure) = execution::admit(execution::Capability::AgentPrompt) {
        return failure_output(failure, Some(format), locale);
    }
    // The caller is read before any runtime access, as every caller-mode command reads it.
    let caller = match CallerTerminal::read_optional(|name| std::env::var_os(name)) {
        Ok(caller) => caller,
        Err(failure) => return failure_output(failure, Some(format), locale),
    };
    let mut signals = match ArmedSignals::arm_interrupts() {
        Ok(signals) => signals,
        Err(_) => {
            return failure_output(
                Failure::new(FailureKind::InternalFailure),
                Some(format),
                locale,
            );
        }
    };
    let attempt = send_once(target, text, caller.as_ref(), locale, &mut signals);
    let (cancelled, finalization) = match signals.finish() {
        Ok(Finish::Clear) => (false, None),
        Ok(Finish::Cancelled { finalization }) => (true, Some(finalization)),
        Err(_) => {
            return failure_output(
                Failure::new(FailureKind::InternalFailure),
                Some(format),
                locale,
            );
        }
    };
    let mut output = match attempt {
        Ok(sent) => success(&sent, format, locale),
        Err(Unsent::NotAccepted(receipt)) => send::receipt_output(*receipt, format, locale),
        // An interruption before the text was typed; one after it leaves the typed text reported.
        Err(Unsent::Failed(failure))
            if cancelled
                && failure.kind != FailureKind::OutcomeUnknown
                && failure.agent().is_none() =>
        {
            failure_output(
                refusal(FailureKind::Cancelled, "cancelled"),
                Some(format),
                locale,
            )
        }
        Err(Unsent::Failed(failure)) => failure_output(failure, Some(format), locale),
    };
    output.finalization = finalization;
    output
}

fn send_once(
    target: &AgentTarget,
    source: &TextSource,
    caller: Option<&CallerTerminal>,
    locale: Locale,
    signals: &mut ArmedSignals,
) -> Result<Sent, Unsent> {
    let mut deadline = Instant::now() + BUDGET;
    let text = submitted_text::read(source, &mut deadline, signals).map_err(|unread| {
        Unsent::Failed(match unread {
            Unread::Source(failure) => failure,
            Unread::Ended(kind) => refusal(kind, "input-unavailable"),
            Unread::NoText => unusable(source),
        })
    })?;
    let ends = agent_message::ends(target, Kind::Message, caller, deadline, signals)
        .map_err(Unsent::Failed)?;
    let (receipt, state) = ends
        .deliver(Kind::Message, &text, locale, deadline, signals)
        .map_err(|undelivered| match undelivered {
            Undelivered::Own => {
                Unsent::Failed(about(FailureKind::Rejected, "own-agent", &ends.receiver))
            }
            Undelivered::Blocked => Unsent::Failed(about(
                FailureKind::Rejected,
                "agent-blocked",
                &ends.receiver,
            )),
            Undelivered::TooLong => Unsent::Failed(unusable(source)),
            Undelivered::NotAccepted(receipt) => Unsent::NotAccepted(receipt),
            Undelivered::Unseen(receipt) => {
                let mut failure = about(FailureKind::OutcomeUnknown, "no-activity", &ends.receiver);
                failure
                    .details
                    .get_or_insert_default()
                    .insert("submission".into(), receipt.document());
                Unsent::Failed(failure)
            }
            Undelivered::Failed(failure) => Unsent::Failed(failure),
        })?;
    Ok(Sent {
        receipt: receipt.document(),
        state,
        ends,
    })
}

fn refusal(kind: FailureKind, reason: &str) -> Failure {
    Failure::new(kind)
        .failure_schema(FAILURE_SCHEMA)
        .details(stage_reason_details("agent-send", reason))
}

/// A refusal that names the Agent it is about, and shows the end of its screen where that is what
/// the sender needs next.
fn about(kind: FailureKind, reason: &str, receiver: &Peer) -> Failure {
    let screen = agent_screen::visible(&receiver.terminal);
    let mut failure = refusal(kind, reason).agent_display(receiver.display(screen));
    failure
        .details
        .get_or_insert_default()
        .insert("agent".into(), receiver.document());
    failure
}

/// The usage failure of a source whose text no message can carry.
fn unusable(source: &TextSource) -> Failure {
    let (option, value) = match source {
        TextSource::Argument(_) => ("<text>", ""),
        TextSource::File(path) => ("--file", path.as_str()),
        TextSource::Stdin => ("--stdin", ""),
    };
    let mut failure = Failure::new(FailureKind::InvalidUsage);
    failure.usage = Some(Box::new(UsageReason::InvalidValue {
        context: UsageContext::Path("agent send"),
        option,
        value: value.to_owned(),
        expected: ExpectedValue::PromptText,
    }));
    failure
}

fn success(sent: &Sent, format: OutputFormat, locale: Locale) -> Output {
    let Sent {
        ends: Ends { receiver, sender },
        receipt,
        state,
    } = sent;
    let encoded = match format {
        OutputFormat::Json => output::encode_document(&json!({
            "schema": "orchbee.agent.send",
            "version": 1,
            "source": receipt["source"],
            "result": {
                "kind": "sent",
                "agent": receiver.document(),
                "sender": match sender {
                    Caller::Agent(sender) => {
                        let mut document = sender.document();
                        document["kind"] = json!("agent");
                        document
                    }
                    Caller::NoAgent => json!({"kind": "none"}),
                    Caller::Unknown => json!({"kind": "unknown"}),
                },
                "state": state,
                "submission": receipt,
            },
        })),
        OutputFormat::Text => {
            output::encode_text(&CliText::new(locale).cli_message_sent(SentMessage {
                address: &receiver.address,
                product: receiver.product(),
                before: receiver.status(),
                state,
                sender: match sender {
                    Caller::Agent(_) => MessageSender::Agent,
                    Caller::NoAgent => MessageSender::NoAgent,
                    Caller::Unknown => MessageSender::Unknown,
                },
            }))
        }
    };
    match encoded {
        Ok(stdout) => Output {
            status: 0,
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
