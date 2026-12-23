//! The last answer of an Agent run on this machine, which the Server asks for while the Agent that
//! started that run waits for its result. The Server decides who may have it and names the run; this
//! process finds the run's record, reads its last answer and returns it, and keeps nothing.

use std::{
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

use orchbee_agent_records::{Agent, LastAnswer, Run, RunAnchor, last_answer};
use orchbee_files_protocol::{
    AgentRun, CallId, LinkMessage, MAXIMUM_ANSWER_BYTES, RunAnswer, encode_link_message,
};

use crate::outbound::Outbound;

/// How long a read waits for an Agent to write down the end of a turn it already shows.
const SETTLE: Duration = Duration::from_secs(2);
/// The reads served at once. A home folder that hangs holds one each, and past the bound a run
/// counts as one without a record.
const MAXIMUM_READS: usize = 16;

/// The reads of last answers, each on a thread of its own.
pub(crate) struct Answers {
    outbound: Arc<Outbound>,
    reading: Arc<AtomicUsize>,
}

impl Answers {
    pub(crate) fn new(outbound: Arc<Outbound>) -> Self {
        Self {
            outbound,
            reading: Arc::default(),
        }
    }

    /// Reads the last answer of `run` and queues it as what the ask `call` found.
    pub(crate) fn read(&self, call: CallId, run: AgentRun) {
        let reading = Reading::new(&self.reading);
        let outbound = Arc::clone(&self.outbound);
        let started = reading.is_some()
            && thread::Builder::new()
                .name("orchbee-files-answer".into())
                .spawn(move || {
                    answered(&outbound, call, found(&run));
                    drop(reading);
                })
                .is_ok();
        if !started {
            answered(&self.outbound, call, RunAnswer::NotFound);
        }
    }
}

/// One read that counts toward [`MAXIMUM_READS`] until it is dropped.
struct Reading(Arc<AtomicUsize>);

impl Reading {
    fn new(count: &Arc<AtomicUsize>) -> Option<Self> {
        let reading = Self(Arc::clone(count));
        (count.fetch_add(1, Ordering::AcqRel) < MAXIMUM_READS).then_some(reading)
    }
}

impl Drop for Reading {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::AcqRel);
    }
}

fn answered(outbound: &Outbound, call: CallId, answer: RunAnswer) {
    let frame = encode_link_message(&LinkMessage::Answered { call, answer })
        .expect("an answer is cut to its bound");
    outbound.push(frame);
}

fn found(run: &AgentRun) -> RunAnswer {
    let processes: Vec<RunAnchor> = run
        .processes
        .iter()
        .map(|process| RunAnchor {
            pid: process.process_id,
            created: process.created,
        })
        .collect();
    let (Some(agent), Some(&anchor)) = (Agent::from_id(&run.provider), processes.first()) else {
        return RunAnswer::NotFound;
    };
    let run = Run {
        anchor,
        processes: &processes,
        directory: run.directory.as_deref(),
        named: run.named.as_deref(),
        shared_directory: run.shared_directory,
    };
    match last_answer(agent, &run, Instant::now() + SETTLE) {
        LastAnswer::Given(text) => cut(text),
        LastAnswer::Unfinished => RunAnswer::Unfinished,
        LastAnswer::NotFound => RunAnswer::NotFound,
    }
}

/// `text`, whose end past [`MAXIMUM_ANSWER_BYTES`] is left out.
fn cut(mut text: String) -> RunAnswer {
    let whole = text.len();
    text.truncate(text.floor_char_boundary(MAXIMUM_ANSWER_BYTES));
    let omitted = u64::try_from(whole - text.len()).unwrap_or(u64::MAX);
    RunAnswer::Given { text, omitted }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_answer_past_the_bound_keeps_whole_characters_and_counts_the_rest() {
        let short = "fertig".to_owned();
        let whole = RunAnswer::Given {
            text: short.clone(),
            omitted: 0,
        };
        assert_eq!(cut(short), whole);
        // The bound falls inside the last character that starts before it.
        let long = format!("a{}", "é".repeat(MAXIMUM_ANSWER_BYTES / 2 + 1));
        let bytes = u64::try_from(long.len()).unwrap();
        let RunAnswer::Given { text, omitted } = cut(long) else {
            panic!("an answer");
        };
        assert_eq!(text.len(), MAXIMUM_ANSWER_BYTES - 1);
        assert_eq!(u64::try_from(text.len()).unwrap() + omitted, bytes);
    }
}
