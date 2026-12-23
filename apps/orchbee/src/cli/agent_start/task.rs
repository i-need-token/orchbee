//! The task of a start: its text and its sender, read before anything starts, and its delivery as
//! the Agent's first message once the Agent takes one.
use super::{Failure, FailureKind, failure};
use crate::{
    cli::{
        agent_message::{self, Kind, Undelivered},
        caller_context::CallerTerminal,
        command_interrupt::ArmedSignals,
        submitted_text::{self, Unread},
    },
    invocation::{
        AgentTarget, ExpectedValue, MAXIMUM_SEND_PASTE_BYTES, Target, TextSource, UsageContext,
        UsageReason,
    },
    localization::Locale,
};
use orchbee_client_server_protocol::TerminalId;
use std::time::Instant;

/// The longest task, which leaves room in one paste for the line that names its sender.
const MAXIMUM_BYTES: usize = MAXIMUM_SEND_PASTE_BYTES - 4096;

/// What became of the task of a start.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Task {
    /// The start has none.
    None,
    NotGiven,
    /// It was typed and submitted, and the Agent was not seen to act on it.
    Unconfirmed,
    Given,
}

impl Task {
    /// The token of a document, and none for a start without a task.
    pub(super) const fn as_str(self) -> Option<&'static str> {
        match self {
            Self::None => None,
            Self::NotGiven => Some("not-given"),
            Self::Unconfirmed => Some("unconfirmed"),
            Self::Given => Some("given"),
        }
    }
}

/// A task as the start holds it until its Agent takes it.
pub(super) struct Prepared {
    text: String,
    caller: Option<CallerTerminal>,
}

impl Prepared {
    /// The terminal the command runs in.
    pub(super) const fn caller(&self) -> Option<&CallerTerminal> {
        self.caller.as_ref()
    }
}

/// Why a task was not read.
pub(super) enum NotRead {
    /// As its source, or the terminal the command runs in, tells.
    Refused(Failure),
    /// The start ended first.
    Ended(Failure),
}

/// Read the text `source` gives, and the terminal the command runs in, whose Agent sends it.
pub(super) fn read(
    source: &TextSource,
    deadline: &mut Instant,
    armed: &mut ArmedSignals,
) -> Result<Prepared, NotRead> {
    let text = match submitted_text::read(source, deadline, armed) {
        Ok(text) if text.len() <= MAXIMUM_BYTES => text,
        Ok(_) | Err(Unread::NoText) => return Err(NotRead::Refused(unusable(source))),
        Err(Unread::Source(refusal)) => return Err(NotRead::Refused(refusal)),
        Err(Unread::Ended(FailureKind::Timeout)) => {
            let ended = failure(FailureKind::Timeout, "start-deadline");
            return Err(NotRead::Ended(ended));
        }
        Err(Unread::Ended(kind)) => return Err(NotRead::Ended(failure(kind, "cancelled"))),
    };
    CallerTerminal::read_optional(|name| std::env::var_os(name))
        .map(|caller| Prepared { text, caller })
        .map_err(NotRead::Refused)
}

/// The usage failure of a source whose text no message can carry.
fn unusable(source: &TextSource) -> Failure {
    let (option, value) = match source {
        TextSource::Argument(_) => ("--task", String::new()),
        TextSource::File(path) => ("--task-file", path.clone()),
        TextSource::Stdin => ("--task-file", "-".to_owned()),
    };
    let mut failure = Failure::new(FailureKind::InvalidUsage);
    failure.usage = Some(Box::new(UsageReason::InvalidValue {
        context: UsageContext::Path("agent start"),
        option,
        value,
        expected: ExpectedValue::PromptText,
    }));
    failure
}

/// Give `task` to the Agent that was started in `terminal` under `name`, or tell why that Agent has
/// none, or no confirmed one.
pub(super) fn give(
    task: &Prepared,
    name: Option<&str>,
    terminal: &TerminalId,
    locale: Locale,
    deadline: Instant,
    armed: &mut ArmedSignals,
) -> Result<(), (Failure, Task)> {
    let target = AgentTarget::Terminal {
        target: Target::Id(terminal.as_str().to_owned()),
    };
    let kind = Kind::Task { name };
    agent_message::ends(&target, kind, task.caller.as_ref(), deadline, armed)
        .map_err(Undelivered::Failed)
        .and_then(|ends| ends.deliver(kind, &task.text, locale, deadline, armed))
        .map(drop)
        .map_err(|undelivered| match undelivered {
            Undelivered::Blocked => (
                failure(FailureKind::Rejected, "agent-blocked"),
                Task::NotGiven,
            ),
            Undelivered::NotAccepted(_) => (
                failure(FailureKind::Rejected, "input-not-accepted"),
                Task::NotGiven,
            ),
            Undelivered::Unseen(_) => (
                failure(FailureKind::OutcomeUnknown, "reply-not-confirmed"),
                Task::Unconfirmed,
            ),
            // The Agent took a prompt a moment before, so it left.
            Undelivered::Failed(gone) if gone.kind == FailureKind::NotFound => (
                failure(FailureKind::Rejected, "agent-exited"),
                Task::NotGiven,
            ),
            Undelivered::Failed(lost) if lost.kind == FailureKind::OutcomeUnknown => (
                failure(FailureKind::OutcomeUnknown, "reply-not-confirmed"),
                Task::Unconfirmed,
            ),
            Undelivered::Failed(failure) => (failure, Task::NotGiven),
            Undelivered::Own | Undelivered::TooLong => {
                (Failure::new(FailureKind::InternalFailure), Task::NotGiven)
            }
        })
}
