//! What the files of this machine's Agents say, which the Server asks for the Agents whose terminals
//! run here while it runs on another computer. An ask holds one question, whose answer goes out at
//! once and, for as long as the ask lasts, again each time the files say something else. A few
//! threads look at the files for all of them, and none is left once nothing is asked. What an answer
//! tells of a conversation is kept only to tell the next one from it, and never logged.

use std::{
    sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError},
    thread,
    time::{Duration, Instant},
};

use orchbee_agent_records::{Answer, Ask, Question, Reader};
use orchbee_files_protocol::{
    CallId, Follows, LinkMessage, MAXIMUM_TOLD_BYTES, encode_link_message,
};

use crate::outbound::Outbound;

/// The threads that look at files at once. A home folder that hangs holds one each.
const THREADS: usize = 8;
/// The threads that may wait for something to do; one more ends.
const SPARE: usize = 2;
/// The asks open at once; one past them ends without an answer.
const MAXIMUM_ASKS: usize = 512;
/// The longest an ask lasts, whatever the Server says.
const MAXIMUM_LASTS: Duration = Duration::from_secs(60);
/// How long a thread waits for another ask once there is none. What was read goes with the last one.
const IDLE: Duration = Duration::from_secs(5);
/// While this much waits for the Server to read it, an ask that was told something waits too.
const BEHIND_BYTES: usize = 256 * 1024;

/// The questions of one link and the threads that answer them.
pub(crate) struct AgentFiles(Arc<Shared>);

struct Shared {
    outbound: Arc<Outbound>,
    reader: Reader,
    state: Mutex<State>,
    changed: Condvar,
}

#[derive(Default)]
struct State {
    /// The asks no thread looks at now.
    waiting: Vec<Open>,
    /// Those a thread looks at now, and whether the Server ended each meanwhile.
    looked_at: Vec<(CallId, bool)>,
    threads: usize,
    /// How many of the threads wait for something to do.
    idle: usize,
    ended: bool,
}

/// An open ask.
struct Open {
    call: CallId,
    question: Question,
    /// When to look at the files next, and until when it lasts.
    due: Instant,
    until: Instant,
    told: Option<Answer>,
}

impl AgentFiles {
    /// Reads nothing until it is asked.
    pub(crate) fn new(outbound: Arc<Outbound>) -> Self {
        Self::reading(Reader::new(std::env::home_dir()), outbound)
    }

    fn reading(reader: Reader, outbound: Arc<Outbound>) -> Self {
        Self(Arc::new(Shared {
            outbound,
            reader,
            state: Mutex::default(),
            changed: Condvar::new(),
        }))
    }

    /// Takes the ask `call`, whose JSON is `ask`. One that cannot be taken ends without an answer.
    pub(crate) fn ask(&self, call: CallId, ask: &[u8]) {
        let shared = &self.0;
        let Ok(Ask { question, lasts }) = serde_json::from_slice(ask) else {
            return shared.tell(call, &[], Follows::Nothing);
        };
        let mut state = shared.lock();
        if state.ended || state.waiting.len() + state.looked_at.len() >= MAXIMUM_ASKS {
            drop(state);
            return shared.tell(call, &[], Follows::Nothing);
        }
        let now = Instant::now();
        state.waiting.push(Open {
            call,
            question,
            due: now,
            until: now + Duration::from_millis(lasts.into()).min(MAXIMUM_LASTS),
            told: None,
        });
        shared.staff(&mut state);
        shared.changed.notify_one();
    }

    /// Ends the ask `call`, where it is one of these; false for any other.
    pub(crate) fn cancel(&self, call: CallId) -> bool {
        let mut state = self.0.lock();
        if let Some(at) = state.waiting.iter().position(|ask| ask.call == call) {
            state.waiting.swap_remove(at);
            return true;
        }
        let looked_at = (state.looked_at.iter_mut()).find(|(looked_at, _)| *looked_at == call);
        looked_at.is_some_and(|(_, ended)| {
            *ended = true;
            true
        })
    }

    /// Ends every ask and takes no more.
    pub(crate) fn drain(&self) {
        let mut state = self.0.lock();
        state.ended = true;
        state.waiting.clear();
        self.0.changed.notify_all();
    }
}

impl Shared {
    /// Looks at the files for one ask after another until there is none.
    fn answer_asks(self: &Arc<Self>) {
        while let Some(ask) = self.next() {
            let call = ask.call;
            let ask = self.look(ask);
            self.put_back(call, ask);
        }
    }

    /// Looks at the files for `ask` and tells what they say that it was not told yet; none once it has
    /// lasted.
    fn look(&self, mut ask: Open) -> Option<Open> {
        let ends = Instant::now() >= ask.until;
        if ends || ask.told.is_none() || !self.outbound.behind(BEHIND_BYTES) {
            let answer = self.reader.answer(&ask.question);
            let follows = if ends {
                Follows::Nothing
            } else {
                Follows::Newer
            };
            if ask.told.as_ref() != Some(&answer) {
                let gained = answer.since(ask.told.as_ref());
                let news = gained.as_ref().unwrap_or(&answer);
                let news = serde_json::to_vec(news).unwrap_or_default();
                self.tell(ask.call, &news, follows);
                ask.told = Some(answer);
            } else if ends {
                self.tell(ask.call, &[], follows);
            }
        }
        ask.due = Instant::now() + ask.question.pause();
        (!ends).then_some(ask)
    }

    /// Ends a thread's look at the ask `call`, which goes on as `ask` unless the Server ended it.
    fn put_back(&self, call: CallId, ask: Option<Open>) {
        let mut state = self.lock();
        let looked_at = state.looked_at.iter().position(|(of, _)| *of == call);
        let ended = looked_at.is_none_or(|at| state.looked_at.swap_remove(at).1);
        if let Some(ask) = ask
            && !ended
            && !state.ended
        {
            state.waiting.push(ask);
            self.changed.notify_one();
        }
    }

    /// The next ask that is due, waiting for one; none once the thread is no longer needed.
    fn next(self: &Arc<Self>) -> Option<Open> {
        let mut state = self.lock();
        let mut waited = false;
        loop {
            let now = Instant::now();
            let first = (state.waiting.iter().enumerate())
                .min_by_key(|(_, ask)| ask.due)
                .map(|(at, ask)| (at, ask.due.saturating_duration_since(now)));
            if let Some((at, Duration::ZERO)) = first {
                let ask = state.waiting.swap_remove(at);
                state.looked_at.push((ask.call, false));
                self.staff(&mut state);
                return Some(ask);
            }
            if state.ended || state.idle >= SPARE || (first.is_none() && waited) {
                state.threads -= 1;
                if state.threads == 0 {
                    self.reader.forget();
                }
                return None;
            }
            state.idle += 1;
            let (next, timeout) = self
                .changed
                .wait_timeout(state, first.map_or(IDLE, |(_, due)| due))
                .unwrap_or_else(PoisonError::into_inner);
            state = next;
            state.idle -= 1;
            waited = timeout.timed_out();
        }
    }

    /// Starts a thread where asks wait and none is free for them. Where none can be started, the
    /// Server gives them up at its own bound.
    fn staff(self: &Arc<Self>, state: &mut State) {
        if state.waiting.is_empty() || state.idle > 0 || state.threads >= THREADS {
            return;
        }
        let shared = Arc::clone(self);
        let started = thread::Builder::new()
            .name("orchbee-files-agents".into())
            .spawn(move || shared.answer_asks());
        state.threads += usize::from(started.is_ok());
    }

    /// Queues the JSON `answer` as what the ask `call` is told, whole with its last part, which says
    /// what `follows`. An empty one tells nothing.
    fn tell(&self, call: CallId, answer: &[u8], follows: Follows) {
        let parts = answer.len().div_ceil(MAXIMUM_TOLD_BYTES).max(1);
        for at in 1..=parts {
            let start = (at - 1) * MAXIMUM_TOLD_BYTES;
            let message = LinkMessage::Told {
                call,
                follows: if at < parts { Follows::Rest } else { follows },
                part: answer[start..answer.len().min(at * MAXIMUM_TOLD_BYTES)].to_vec(),
            };
            self.outbound
                .push(encode_link_message(&message).expect("a part keeps within its bound"));
        }
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests;
