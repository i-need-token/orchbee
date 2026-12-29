//! The Server's own asks over a link: the last answer of an Agent run, while the Agent that started
//! the run waits for its result, what the Agents on a machine used, while a Client shows it, and
//! what the files its Agents keep say, which an ask is told again with each change for as long as
//! it lasts. The `orchbee-files` process of the machine reads them all. An ask waits for a start as
//! a Client's call does, and is lost with the link, the start or the Session; the asker hears of
//! that at once, and one that waits for its answer waits no longer than its deadline.

use super::{
    FileBar, FileBars, State,
    lifecycle::Demand,
    link::{Asker, Heard, Hears, Link},
};
use orchbee_files_protocol::{
    AgentRun, CallId, LinkMessage, RunAnswer, UsageAnswer, UsageQuestion, WorkspaceId,
};
use orchbee_workbench_protocol::{UsageFailure, WorkbenchPlacement};
use std::{
    sync::{
        Arc,
        mpsc::{self, Sender},
    },
    time::Instant,
};

/// One ask that is not on a link yet. Dropping it tells its asker that no answer comes.
pub(super) struct Ask {
    id: CallId,
    request: LinkMessage,
    asker: Asker,
}

impl Ask {
    /// Ends the ask with the start it waited for; `absent` when the machine has no process to ask.
    pub(super) fn unanswered(self, absent: bool) {
        if absent {
            self.asker.absent();
        }
    }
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
        let heard = self
            .of_machine(terminal)?
            .ask(deadline, Asker::whole, |call| LinkMessage::Answer {
                call,
                run,
            })?;
        match heard {
            Heard::Run(answer) => Some(answer),
            Heard::Parts(_) | Heard::Absent => None,
        }
    }

    /// What the Agents on `machine` used, as `question` asks, or why the machine did not say before
    /// `deadline`. Call it with no lock held.
    pub(crate) fn usage(
        &self,
        machine: &WorkbenchPlacement,
        question: &UsageQuestion,
        deadline: Instant,
    ) -> Result<UsageAnswer, UsageFailure> {
        let asked = question.clone();
        let heard = self.on(machine).and_then(|bar| {
            bar.ask(deadline, Asker::in_parts, |call| LinkMessage::Usage {
                call,
                question: asked,
            })
        });
        match heard {
            Some(Heard::Parts(answer)) => serde_json::from_slice::<UsageAnswer>(&answer)
                .ok()
                .filter(|answer| answer.answers(question))
                .ok_or(UsageFailure::Unavailable),
            Some(Heard::Absent) => Err(UsageFailure::Unsupported),
            Some(Heard::Run(_)) | None => Err(UsageFailure::Unavailable),
        }
    }

    /// Has the process of `machine` answer `ask`, the JSON of a question about the files its Agents
    /// keep: `hears` takes each answer until it is dropped, when no more comes. None where the
    /// machine does not serve now. It never waits, and no node is started or connected for it.
    pub(crate) fn ask_agent_files(
        &self,
        machine: &WorkbenchPlacement,
        ask: Vec<u8>,
        hears: Arc<Hears>,
    ) -> Option<CallId> {
        let bar = self.on(machine)?;
        (bar.host.worker)()?;
        let id = bar.next_call();
        bar.submit_ask(Ask {
            id,
            request: LinkMessage::Ask { call: id, ask },
            asker: Asker::told(hears),
        });
        Some(id)
    }

    /// Ends the ask `call` that [`Self::ask_agent_files`] put to the process of `machine`.
    pub(crate) fn end_agent_files_ask(&self, machine: &WorkbenchPlacement, call: CallId) {
        if let Some(link) = self.on(machine).and_then(|bar| bar.forget(call)) {
            link.send(&LinkMessage::Cancel { call });
        }
    }
}

impl FileBar {
    /// Sends the request `request` makes of its call, and waits for what `asker` hears of it;
    /// `None` when no answer came before `deadline`.
    fn ask(
        &self,
        deadline: Instant,
        asker: impl FnOnce(Sender<Heard>) -> Asker,
        request: impl FnOnce(CallId) -> LinkMessage,
    ) -> Option<Heard> {
        let (heard, hears) = mpsc::channel();
        let id = self.next_call();
        self.submit_ask(Ask {
            id,
            request: request(id),
            asker: asker(heard),
        });
        let wait = deadline.saturating_duration_since(Instant::now());
        let answer = hears.recv_timeout(wait).ok();
        if answer.is_none() {
            self.forget(id);
        }
        answer
    }

    /// Sends `ask` now, keeps it for the start a demand needs, or ends it.
    fn submit_ask(&self, ask: Ask) {
        let mut state = self.lock();
        let retired = self.retire_replaced(&mut state);
        let demand = state.lifecycle.demand(Instant::now());
        match (demand, state.link.clone()) {
            (Demand::Route, Some(link)) => state.send_ask(&link, ask),
            (Demand::Route, None) | (Demand::Queue, _) => state.asks.push(ask),
            (Demand::Refuse(_), _) => ask.unanswered(state.absent),
        }
        drop(state);
        self.signal.wake();
        if let Some(link) = retired {
            link.close();
        }
    }

    /// Ends the ask `id`, whose asker no longer waits, and gives the link it was sent over, if any.
    fn forget(&self, id: CallId) -> Option<Arc<Link>> {
        let mut state = self.lock();
        state.asks.retain(|ask| ask.id != id);
        let link = state.link.clone().filter(|link| link.forget(id))?;
        state.lifecycle.call_ended(Instant::now(), link.id());
        Some(link)
    }
}

impl State {
    /// Sends `ask`, which counts as open, over `link`. One the link does not take is dropped.
    pub(super) fn send_ask(&mut self, link: &Link, ask: Ask) {
        let Ask { id, request, asker } = ask;
        if !link.ask(id, asker) || (!link.send(&request) && link.forget(id)) {
            self.lifecycle.call_ended(Instant::now(), link.id());
        }
    }
}
