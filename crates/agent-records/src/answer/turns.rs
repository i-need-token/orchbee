//! How each Agent's record shows the end of a turn, read from its last line back. A line that is no
//! JSON object, such as one the Agent is still writing, says nothing of the turn it belongs to, so
//! that turn is unfinished.

use super::LastAnswer;
use crate::files::text;
use serde_json::Value;

/// Claude Code writes one `assistant` line for each block of a message, all with the message's id
/// and with the reason the model stopped, and a `user` line for each prompt, tool result and notice
/// it gives the model. So the last turn ended with the last message when no `user` line follows it
/// and the model stopped by itself. Lines of other types, and those of a subagent's own
/// conversation, are no part of it.
pub(super) fn claude_code(lines: impl Iterator<Item = Value>) -> LastAnswer {
    let is = |line: &Value, field: &str| line.get(field) == Some(&Value::Bool(true));
    let mut last: Option<Option<Value>> = None;
    let mut said: Vec<String> = Vec::new();
    for line in lines {
        let kind = text(&line, "type");
        let aside = is(&line, "isSidechain") || !matches!(kind, Some("assistant" | "user"));
        if line.is_object() && aside {
            continue;
        }
        let message = line
            .get("message")
            .filter(|_| kind == Some("assistant") && !is(&line, "isApiErrorMessage"));
        let Some(message) = message else {
            break;
        };
        let id = message.get("id").cloned();
        match &last {
            None if matches!(
                text(message, "stop_reason"),
                Some("end_turn" | "stop_sequence")
            ) =>
            {
                last = Some(id);
            }
            Some(last) if last.is_some() && *last == id => {}
            _ => break,
        }
        let blocks = message.get("content").and_then(Value::as_array);
        said.extend(
            blocks
                .into_iter()
                .flatten()
                .rev()
                .filter(|block| text(block, "type") == Some("text"))
                .filter_map(|block| text(block, "text"))
                .filter(|said| !said.trim().is_empty())
                .map(str::to_owned),
        );
    }
    said.reverse();
    given(&said.join("\n\n"))
}

/// Codex ends each turn with a `task_complete` event that repeats the turn's last message, or with
/// `turn_aborted`, and starts the next with `task_started`. A person who takes the thread back to an
/// earlier message takes back that answer with it.
pub(super) fn codex(lines: impl Iterator<Item = Value>) -> LastAnswer {
    for line in lines {
        let payload = match text(&line, "type") {
            Some("event_msg") => line.get("payload"),
            Some(_) => continue,
            None => return LastAnswer::Unfinished,
        };
        match payload.and_then(|payload| text(payload, "type")) {
            Some("task_complete") => {
                let ended =
                    payload.filter(|payload| payload.get("error").is_none_or(Value::is_null));
                let answer = ended.and_then(|payload| text(payload, "last_agent_message"));
                return given(answer.unwrap_or_default());
            }
            Some("task_started" | "turn_aborted" | "thread_rolled_back") => {
                return LastAnswer::Unfinished;
            }
            _ => {}
        }
    }
    LastAnswer::NotFound
}

/// Antigravity writes one line for each step, and a turn ends with a `PLANNER_RESPONSE` that calls
/// no tool. A `CHECKPOINT` only sums up what came before it. One whose own content Antigravity cut
/// is not the whole answer.
pub(super) fn antigravity(mut lines: impl Iterator<Item = Value>) -> LastAnswer {
    let Some(step) = lines.find(|line| text(line, "type") != Some("CHECKPOINT")) else {
        return LastAnswer::NotFound;
    };
    let filled = |field: &str| match step.get(field) {
        None | Some(Value::Null) => false,
        Some(Value::Array(items)) => !items.is_empty(),
        Some(Value::String(text)) => !text.is_empty(),
        Some(_) => true,
    };
    let cut = step
        .get("truncated_fields")
        .and_then(Value::as_array)
        .is_some_and(|fields| fields.iter().any(|field| field == "content"));
    if text(&step, "type") != Some("PLANNER_RESPONSE") || filled("tool_calls") || filled("error") {
        LastAnswer::Unfinished
    } else if cut {
        LastAnswer::NotFound
    } else {
        given(text(&step, "content").unwrap_or_default())
    }
}

/// `said` as the last answer, unless it says nothing.
fn given(said: &str) -> LastAnswer {
    if said.trim().is_empty() {
        LastAnswer::Unfinished
    } else {
        LastAnswer::Given(said.to_owned())
    }
}
