//! The last answer of a run: the message its conversation's last turn ended with, word for word, as
//! the record its Agent writes holds it. A turn that still runs, was stopped or failed has none, and
//! the answer of an earlier turn is never given in its place. A record is read backwards from its
//! end only as far as the last turn's end takes, and nothing of it is kept.

use self::backwards::Lines;
use crate::{Agent, Run, antigravity, claude, codex};
use orchbee_workbench_protocol::AgentConversationProvider as Provider;
use serde_json::Value;
use std::{
    path::{Path, PathBuf},
    thread,
    time::{Duration, Instant},
};

mod backwards;
mod turns;

/// How long a read waits between two looks at a record its Agent may still be writing.
const RETRY: Duration = Duration::from_millis(100);

/// The last answer of a run, as its Agent's record gives it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum LastAnswer {
    /// The message the last turn ended with.
    Given(String),
    /// The last turn has ended with no message: it goes on, was stopped or failed.
    Unfinished,
    /// No record is named as the run's, or none that holds its last turn.
    NotFound,
}

/// The last answer of `run` of `agent`. An Agent can show the end of a turn before its record holds
/// it, so an unfinished turn is read again until `until`. Call it with no lock held: it lists
/// folders, asks the system for the run's open files and sleeps between two reads.
#[must_use]
pub fn last_answer(agent: Agent, run: &Run<'_>, until: Instant) -> LastAnswer {
    let Some(agent) = agent.recorded() else {
        return LastAnswer::NotFound;
    };
    let mut headers = codex::Headers::default();
    loop {
        let answer = record(agent, run, &mut headers)
            .map_or(LastAnswer::NotFound, |record| read(agent, &record));
        let now = Instant::now();
        if answer != LastAnswer::Unfinished || now >= until {
            return answer;
        }
        thread::sleep(RETRY.min(until - now));
    }
}

/// The record `run` writes now, if one is named.
fn record(agent: Provider, run: &Run<'_>, headers: &mut codex::Headers) -> Option<PathBuf> {
    match agent {
        Provider::ClaudeCode => match claude::held(&std::env::home_dir()?, run.processes) {
            claude::Held::Written { transcript, .. } => Some(transcript),
            claude::Held::Unknown | claude::Held::Unwritten => None,
        },
        Provider::Codex => codex::current(&std::env::home_dir()?, run, headers)
            .ok()
            .map(|(_, record)| record),
        Provider::Antigravity => {
            let root = std::env::home_dir()?
                .join(".gemini")
                .join("antigravity-cli");
            let id = antigravity::open_conversation(&root, run.processes).ok()?;
            antigravity::transcripts(&root.join("brain").join(id)).find(|record| record.is_file())
        }
    }
}

/// The last answer `record` of `agent` holds.
fn read(agent: Provider, record: &Path) -> LastAnswer {
    let Ok(lines) = Lines::of(record) else {
        return LastAnswer::NotFound;
    };
    let lines = lines.map(|line| serde_json::from_slice(&line).unwrap_or(Value::Null));
    match agent {
        Provider::ClaudeCode => turns::claude_code(lines),
        Provider::Codex => turns::codex(lines),
        Provider::Antigravity => turns::antigravity(lines),
    }
}

#[cfg(test)]
mod tests;
