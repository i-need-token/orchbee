//! An answer is given only while it is what the conversation's last turn ended with, in the form
//! each Agent writes it, and an earlier turn's never stands in for it.
use super::{LastAnswer, read};
use orchbee_workbench_protocol::AgentConversationProvider as Agent;
use serde_json::{Value, json};
use std::{fs, path::PathBuf};

/// One record under the system temporary directory, removed on drop.
struct Record(PathBuf);

impl Record {
    fn new() -> Self {
        let mut nonce = [0; 16];
        getrandom::fill(&mut nonce).unwrap();
        Self(std::env::temp_dir().join(format!(
            "orchbee-last-answer-{:032x}.jsonl",
            u128::from_le_bytes(nonce)
        )))
    }

    fn holds(&self, agent: Agent, lines: &[Value]) -> LastAnswer {
        let lines: String = lines.iter().map(|line| format!("{line}\n")).collect();
        self.says(agent, &lines)
    }

    fn says(&self, agent: Agent, text: &str) -> LastAnswer {
        fs::write(&self.0, text).unwrap();
        read(agent, &self.0)
    }
}

impl Drop for Record {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

fn given(text: &str) -> LastAnswer {
    LastAnswer::Given(text.to_owned())
}

#[test]
fn a_claude_code_turn_ends_with_the_message_its_model_stopped_at_by_itself() {
    let record = Record::new();
    let line = |id: &str, stop: &str, block: Value| {
        json!({ "type": "assistant", "isSidechain": false,
                "message": { "id": id, "stop_reason": stop, "content": [block] } })
    };
    let text = |text: &str| json!({ "type": "text", "text": text });
    let user = |content: &str| json!({ "type": "user", "message": { "content": content } });
    let mut lines = vec![
        user("first"),
        line("m1", "end_turn", text("first answer")),
        json!({ "type": "system", "subtype": "turn_duration" }),
        user("second"),
    ];
    // The next prompt is there and its answer is not: the first answer is not the last.
    assert_eq!(
        record.holds(Agent::ClaudeCode, &lines),
        LastAnswer::Unfinished
    );
    lines.push(line("m2", "tool_use", text("looking")));
    lines.push(line(
        "m2",
        "tool_use",
        json!({ "type": "tool_use", "id": "t", "input": {} }),
    ));
    assert_eq!(
        record.holds(Agent::ClaudeCode, &lines),
        LastAnswer::Unfinished
    );
    lines.push(user("result"));
    assert_eq!(
        record.holds(Agent::ClaudeCode, &lines),
        LastAnswer::Unfinished
    );
    // One message over several lines, and what Claude Code writes after a turn.
    lines.push(line(
        "m3",
        "end_turn",
        json!({ "type": "thinking", "thinking": "hm" }),
    ));
    lines.push(line("m3", "end_turn", text("# Second\n\n- answer é")));
    lines.push(line("m3", "end_turn", text("and its end")));
    let mut aside = line("s1", "end_turn", text("a subagent's"));
    aside["isSidechain"] = true.into();
    lines.push(aside);
    lines.push(json!({ "type": "attachment", "attachment": {} }));
    lines.push(json!({ "type": "last-prompt", "lastPrompt": "second" }));
    let answer = given("# Second\n\n- answer é\n\nand its end");
    assert_eq!(record.holds(Agent::ClaudeCode, &lines), answer);
    // A line that is not whole yet may be the next prompt's.
    let mut written: String = lines.iter().map(|line| format!("{line}\n")).collect();
    written.push_str("{\"type\":\"us");
    assert_eq!(
        record.says(Agent::ClaudeCode, &written),
        LastAnswer::Unfinished
    );
    // What Claude Code says itself when a request fails is no answer.
    let mut failed = line("m4", "stop_sequence", text("API Error: 529"));
    failed["isApiErrorMessage"] = true.into();
    lines.extend([user("third"), failed]);
    assert_eq!(
        record.holds(Agent::ClaudeCode, &lines),
        LastAnswer::Unfinished
    );
}

#[test]
fn a_codex_turn_ends_with_the_message_its_end_repeats() {
    let record = Record::new();
    let event = |payload: Value| json!({ "type": "event_msg", "payload": payload });
    let started = event(json!({ "type": "task_started", "turn_id": "1" }));
    let ended = |said: Value| event(json!({ "type": "task_complete", "last_agent_message": said }));
    let mut lines = vec![started.clone(), ended("first answer".into())];
    let trailing = [
        event(json!({ "type": "token_count" })),
        json!({ "type": "token_usage_record", "payload": {} }),
    ];
    lines.extend(trailing);
    assert_eq!(record.holds(Agent::Codex, &lines), given("first answer"));
    let after = |line: Value| {
        let mut lines = lines.clone();
        lines.push(line);
        record.holds(Agent::Codex, &lines)
    };
    assert_eq!(after(started), LastAnswer::Unfinished);
    let aborted = event(json!({ "type": "turn_aborted", "reason": "interrupted" }));
    assert_eq!(after(aborted), LastAnswer::Unfinished);
    let taken_back = event(json!({ "type": "thread_rolled_back", "num_turns": 1 }));
    assert_eq!(after(taken_back), LastAnswer::Unfinished);
    assert_eq!(after(ended(Value::Null)), LastAnswer::Unfinished);
    let mut failed = ended("half".into());
    failed["payload"]["error"] = json!({ "message": "usage limit" });
    assert_eq!(after(failed), LastAnswer::Unfinished);
    // A thread that has only been opened has no turn.
    let opened = json!({ "type": "session_meta", "payload": {} });
    assert_eq!(record.holds(Agent::Codex, &[opened]), LastAnswer::NotFound);
}

#[test]
fn an_antigravity_turn_ends_with_the_response_that_calls_no_tool() {
    let record = Record::new();
    let step = |kind: &str, content: &str| json!({ "type": kind, "content": content });
    let answer = step("PLANNER_RESPONSE", "first answer");
    let after = |steps: &[Value]| {
        let mut lines = vec![step("USER_INPUT", "first"), answer.clone()];
        lines.extend_from_slice(steps);
        record.holds(Agent::Antigravity, &lines)
    };
    assert_eq!(after(&[]), given("first answer"));
    assert_eq!(
        after(&[step("CHECKPOINT", "summed up")]),
        given("first answer")
    );
    assert_eq!(
        after(&[step("SYSTEM_MESSAGE", "a task ended")]),
        LastAnswer::Unfinished
    );
    assert_eq!(
        after(&[step("USER_INPUT", "second")]),
        LastAnswer::Unfinished
    );
    let mut calls = step("PLANNER_RESPONSE", "looking");
    calls["tool_calls"] = json!([{ "name": "run_command" }]);
    assert_eq!(after(&[calls]), LastAnswer::Unfinished);
    let mut stopped = step("PLANNER_RESPONSE", "half");
    stopped["error"] = "context canceled by user".into();
    assert_eq!(after(&[stopped]), LastAnswer::Unfinished);
    let mut cut = step("PLANNER_RESPONSE", "a long ans");
    cut["truncated_fields"] = json!(["content"]);
    assert_eq!(after(&[cut]), LastAnswer::NotFound);
}

#[test]
fn an_answer_longer_than_one_read_comes_whole() {
    let record = Record::new();
    let long = "eine längere Antwort – ".repeat(20_000);
    let ended = json!({ "type": "event_msg",
        "payload": { "type": "task_complete", "last_agent_message": long } });
    let before = json!({ "type": "world_state", "payload": { "state": "x".repeat(600_000) } });
    assert_eq!(record.holds(Agent::Codex, &[before, ended]), given(&long));
}
