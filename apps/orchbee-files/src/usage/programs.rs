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

/// How long what was found counts, unless an Agent is used here for the first time meanwhile.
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
    /// The Agents that had a folder here as the look began.
    used: Vec<UsageAgent>,
    found: Vec<UsageAgent>,
}

impl Programs {
    /// Those of `agents` that a press can ask, as far as that is known now.
    pub(super) fn found(&self, agents: &[UsageAgent]) -> Vec<UsageAgent> {
        let used = agents.iter().copied();
        let used: Vec<_> = used.filter(|agent| !homes(*agent).is_empty()).collect();
        let mut looked = lock(&self.0);
        let counts = looked.begun.is_some_and(|begun| begun.elapsed() < COUNTS);
        if counts && looked.used == used {
            return looked.found.clone();
        }
        looked.begun = Some(Instant::now());
        looked.used.clone_from(&used);
        drop(looked);
        let state = Arc::clone(&self.0);
        let (done, ended) = mpsc::channel();
        let started = thread::Builder::new()
            .name("orchbee-files-programs".into())
            .spawn(move || {
                let found = used.iter().copied().filter(|agent| can_be_asked(*agent));
                let found = found.collect();
                let mut looked = lock(&state);
                // A slow look does not take back what a later one found.
                if looked.used == used {
                    looked.found = found;
                }
                drop(looked);
                // Nobody waits any longer when it took long.
                let _ = done.send(());
            });
        if started.is_ok() {
            let _in_time = ended.recv_timeout(WAITS);
        }
        lock(&self.0).found.clone()
    }
}

/// Whether `agent` has a command to ask with, and its program is found.
fn can_be_asked(agent: UsageAgent) -> bool {
    let command = agent.own_command();
    command.is_some_and(|command| finds_command(command.program, Instant::now() + LOOK))
}

/// A panic ends the process, so a poisoned lock is never observed.
fn lock(looked: &Mutex<Looked>) -> MutexGuard<'_, Looked> {
    looked.lock().unwrap_or_else(PoisonError::into_inner)
}
