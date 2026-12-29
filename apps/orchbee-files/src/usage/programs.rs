//! Which Agents a press can ask on this machine: those a new terminal finds the program of. The
//! look runs no Agent, and beside the answers, which never wait long for it: a folder of the search
//! path may lie on a drive that does not answer.

use std::{
    sync::{Arc, Mutex, MutexGuard, PoisonError, mpsc},
    thread,
    time::{Duration, Instant},
};

use orchbee_agent_records::usage::{UsageAgent, homes};
use orchbee_local_runtime::finds_command;

/// How long what was found counts. An Agent installed meanwhile is asked after that at the latest.
const COUNTS: Duration = Duration::from_secs(60 * 60);
/// How long an answer waits for a look, which most often is done by then.
const WAITS: Duration = Duration::from_millis(2_500);
/// How long a look at one program lasts at most.
const LOOK: Duration = Duration::from_secs(10);

#[derive(Default)]
pub(super) struct Programs(Arc<Mutex<Looked>>);

#[derive(Default)]
struct Looked {
    begun: Option<Instant>,
    found: Vec<UsageAgent>,
}

impl Programs {
    /// Those of `agents` that a press can ask, as far as that is known now.
    pub(super) fn found(&self, agents: &'static [UsageAgent]) -> Vec<UsageAgent> {
        let mut looked = lock(&self.0);
        if looked.begun.is_some_and(|begun| begun.elapsed() < COUNTS) {
            return looked.found.clone();
        }
        looked.begun = Some(Instant::now());
        drop(looked);
        let state = Arc::clone(&self.0);
        let (done, ended) = mpsc::channel();
        let started = thread::Builder::new()
            .name("orchbee-files-programs".into())
            .spawn(move || {
                let found = agents.iter().copied().filter(|agent| can_be_asked(*agent));
                let found = found.collect();
                lock(&state).found = found;
                // Nobody waits any longer when it took long.
                let _ = done.send(());
            });
        if started.is_ok() {
            let _in_time = ended.recv_timeout(WAITS);
        }
        lock(&self.0).found.clone()
    }
}

/// Whether `agent` has a command to ask with, was used here, and is found.
fn can_be_asked(agent: UsageAgent) -> bool {
    agent.own_command().is_some_and(|command| {
        !homes(agent).is_empty() && finds_command(command.program, Instant::now() + LOOK)
    })
}

/// A panic ends the process, so a poisoned lock is never observed.
fn lock(looked: &Mutex<Looked>) -> MutexGuard<'_, Looked> {
    looked.lock().unwrap_or_else(PoisonError::into_inner)
}
