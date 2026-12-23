//! The Server's own asks over a link: the last answer of an Agent run, read by the `orchbee-files`
//! process of the run's machine while the Agent that started the run waits for its result. An ask
//! waits for a start as a Client's call does, and is lost with the link, the start or the Session;
//! the asker hears of that at once, and otherwise waits no longer than its deadline.

use super::{FileBar, FileBars, State, lifecycle::Demand, link::Link};
use orchbee_files_protocol::{AgentRun, CallId, LinkMessage, RunAnswer, WorkspaceId};
use std::{
    sync::mpsc::{self, Sender},
    time::Instant,
};

/// One ask that is not on a link yet. Dropping it tells its asker that no answer comes.
pub(super) struct Ask {
    id: CallId,
    run: AgentRun,
    answer: Sender<RunAnswer>,
}

impl FileBars {
    /// The last answer of `run`, whose terminal is `terminal`, read on that terminal's machine;
    /// `None` when the machine gave none before `deadline`. Call it with no lock held.
    pub(crate) fn last_answer(
        &self,
        terminal: WorkspaceId,
        run: AgentRun,
        deadline: Instant,
    ) -> Option<RunAnswer> {
        self.of_machine(terminal)?.ask(run, deadline)
    }
}

impl FileBar {
    fn ask(&self, run: AgentRun, deadline: Instant) -> Option<RunAnswer> {
        let (answer, answered) = mpsc::channel();
        let id = self.next_call();
        self.submit_ask(Ask { id, run, answer });
        let wait = deadline.saturating_duration_since(Instant::now());
        let answer = answered.recv_timeout(wait).ok();
        if answer.is_none() {
            self.forget(id);
        }
        answer
    }

    /// Sends `ask` now, keeps it for the start a demand needs, or drops it.
    fn submit_ask(&self, ask: Ask) {
        let mut state = self.lock();
        let retired = self.retire_replaced(&mut state);
        let demand = state.lifecycle.demand(Instant::now());
        match (demand, state.link.clone()) {
            (Demand::Route, Some(link)) => state.send_ask(&link, ask),
            (Demand::Route, None) | (Demand::Queue, _) => state.asks.push(ask),
            (Demand::Refuse(_), _) => {}
        }
        drop(state);
        self.signal.wake();
        if let Some(link) = retired {
            link.close();
        }
    }

    /// Ends the ask `id`, whose asker no longer waits.
    fn forget(&self, id: CallId) {
        let mut state = self.lock();
        state.asks.retain(|ask| ask.id != id);
        if let Some(link) = state.link.clone()
            && link.forget(id)
        {
            state.lifecycle.call_ended(Instant::now(), link.id());
        }
    }
}

impl State {
    /// Sends `ask`, which counts as open, over `link`. One the link does not take is dropped.
    pub(super) fn send_ask(&mut self, link: &Link, ask: Ask) {
        let Ask { id, run, answer } = ask;
        let request = LinkMessage::Answer { call: id, run };
        if !link.ask(id, answer) || (!link.send(&request) && link.forget(id)) {
            self.lifecycle.call_ended(Instant::now(), link.id());
        }
    }
}
