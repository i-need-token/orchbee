//! What the files the Agents keep on their own machine say, whichever machine their terminals run
//! on. For this computer it is read on the asking thread. For another machine its `orchbee-files`
//! process reads it, and who may not wait takes what was heard last: the first question about a run
//! or a conversation has the machine asked, which then tells each change by itself for as long as
//! somebody goes on asking here. Questions about the same are one ask. Who acts for a person has the
//! machine asked once, for how it is this moment, and waits for that no longer than it says.
//!
//! A machine that does not serve is asked nothing, and what was heard of it last stands until it
//! serves again; one whose process fails is asked again after ever longer pauses. What is heard is
//! never logged, and goes from memory soon after nobody asks for it any more; of it all only which
//! sessions an Agent comes back to is stored, by who asks.

use crate::file_bar::{FileBars, Heard, Hears};
use orchbee_agent_records::{
    Agent, Answer, Ask, Location, OpenConversation, Question, Reader, RunAnchor, RunFiles,
    RunProbe, Seen, SessionSource, SideExchange, Titled, WrittenAnswer,
};
use orchbee_files_protocol::CallId;
use orchbee_workbench_protocol::{
    AgentCommandList, AgentConversation, AgentConversationAbsence, AgentConversationList,
    AgentConversationName, AgentConversationPresence, AgentConversationProvider,
    WorkbenchPlacement,
};
use std::{
    collections::BTreeMap,
    path::PathBuf,
    sync::{
        Arc, Mutex, MutexGuard, OnceLock, PoisonError, Weak,
        mpsc::{self, RecvTimeoutError},
    },
    thread,
    time::{Duration, Instant},
};

#[cfg(test)]
mod tests;

/// How long a machine goes on telling after one ask.
const LASTS: Duration = Duration::from_secs(60);
/// How long a machine may take for the first answer. One that has to start its process for it needs
/// most of that.
const ANSWERS_WITHIN: Duration = Duration::from_secs(10);
/// How long an answer that [takes a later question](Question::goes_on) to change stands for one.
const STANDS: Duration = Duration::from_secs(5);
/// How soon a machine that does not serve is asked again.
const AWAY: Duration = Duration::from_secs(1);
/// The longest pause before a machine that failed is asked again.
const LONGEST_PAUSE: Duration = Duration::from_secs(30);
/// After so many failures in a row, what was never told counts as not to be had.
const FAILURES: u32 = 3;

/// The way to the processes that read the files of other machines.
pub(crate) trait Exchange: Send + Sync {
    /// Has the process of `machine` answer the JSON `ask`: `hears` takes each answer on another
    /// thread until it is dropped, when no more comes. None where the machine does not serve now. It
    /// never waits, and no node is started or connected for it.
    fn ask(&self, machine: &WorkbenchPlacement, ask: Vec<u8>, hears: Arc<Hears>) -> Option<CallId>;

    /// Ends the ask `call`, whose `hears` is dropped.
    fn end(&self, machine: &WorkbenchPlacement, call: CallId);
}

impl Exchange for Arc<FileBars> {
    fn ask(&self, machine: &WorkbenchPlacement, ask: Vec<u8>, hears: Arc<Hears>) -> Option<CallId> {
        self.ask_agent_files(machine, ask, hears)
    }

    fn end(&self, machine: &WorkbenchPlacement, call: CallId) {
        self.end_agent_files_ask(machine, call);
    }
}

/// Why nothing is known of what was asked.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Unsaid {
    /// The machine has yet to say, or does not serve now.
    Yet,
    /// It was asked again and again, and its process fails.
    Failed,
    /// It has no process of this build to ask.
    Unread,
}

impl From<Unsaid> for AgentConversationAbsence {
    fn from(unsaid: Unsaid) -> Self {
        match unsaid {
            Unsaid::Yet => Self::Unsettled,
            Unsaid::Failed => Self::NotFound,
            Unsaid::Unread => Self::OtherMachine,
        }
    }
}

/// What is known of a run by its own files.
#[derive(Debug, Default)]
pub(crate) struct KnownRun {
    /// Whether it started only a moment ago; none while its machine has yet to say.
    pub(crate) starting: Option<bool>,
    pub(crate) files: Option<RunFiles>,
}

/// The runs of one Agent on one machine, all there are, with what the Session saw of each.
pub(crate) type SeenRuns = Vec<(RunProbe, Seen)>;

/// Which session the files of a run's Agent name as the one it holds.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct RunSession {
    pub(crate) agent: Agent,
    pub(crate) run: RunAnchor,
    /// The clock of the run's machine as they were read, in Unix milliseconds.
    pub(crate) read: u64,
    /// The session and where it is named, or none where they name none.
    pub(crate) session: Option<(SessionSource, String)>,
}

/// The sessions `answer` names for the runs `question` asks about; none of any other question.
fn run_sessions((question, answer): (Question, Answer)) -> Vec<RunSession> {
    let (Question::Sessions { runs, .. }, Answer::Sessions { read, sessions }) = (question, answer)
    else {
        return Vec::new();
    };
    (runs.into_iter().zip(sessions))
        .map(|((probe, _), session)| RunSession {
            agent: probe.agent,
            run: probe.anchor,
            read,
            session,
        })
        .collect()
}

/// The sessions `told` names, as far as they still hold for `question`, which asks the same by now.
/// What only a store tells, or that nothing does, rests on which runs there are and on the session
/// each was known in, so it holds while those are the same.
fn still_held(told: (Question, Answer), question: &Question) -> Vec<RunSession> {
    let known = |question: &Question| match question {
        Question::Sessions { runs, .. } => (runs.iter())
            .map(|(probe, seen)| {
                let run = (probe.anchor.pid, probe.anchor.created);
                (run, seen.known.clone())
            })
            .collect(),
        _ => BTreeMap::new(),
    };
    let (then, now) = (known(&told.0), known(question));
    let same_runs = now.keys().all(|run| then.contains_key(run));
    (run_sessions(told).into_iter())
        .filter(|told| {
            let run = (told.run.pid, told.run.created);
            let by_itself = (told.session.as_ref())
                .is_some_and(|(source, _)| *source != SessionSource::SessionStore);
            by_itself || (same_runs && then.get(&run) == now.get(&run))
        })
        .collect()
}

/// Something on a machine that is asked about.
type Key = (WorkbenchPlacement, String);

/// The files of the Agents of every machine.
pub(crate) struct AgentFiles {
    here: Reader,
    exchange: OnceLock<Box<dyn Exchange>>,
    there: Mutex<There>,
}

/// What is known of other machines.
#[derive(Default)]
struct There {
    subjects: BTreeMap<Key, Subject>,
    /// The machines without a process of this build to ask, and when each is asked again.
    unread: BTreeMap<WorkbenchPlacement, Instant>,
    /// How many asks were made.
    asks: u64,
    /// How often a machine told another session of a run than before.
    sessions: u64,
}

/// What is known of one subject.
struct Subject {
    /// What was heard last, and the question that it answers.
    heard: Option<(Question, Answer)>,
    /// How often something was heard.
    changes: u64,
    /// When somebody last asked here, and how long an ask goes on after that.
    wanted: Instant,
    stays: Duration,
    open: Option<Open>,
    failures: u32,
    /// When the machine may be asked next.
    again: Instant,
}

/// An ask the machine goes on answering.
struct Open {
    id: u64,
    /// None until it is out.
    call: Option<CallId>,
    question: Question,
    since: Instant,
    told: bool,
}

impl Subject {
    const fn new(question: &Question, now: Instant) -> Self {
        Self {
            heard: None,
            changes: 0,
            wanted: now,
            stays: question.outlasts(),
            open: None,
            failures: 0,
            again: now,
        }
    }

    /// Takes the open ask away where it is over at `now`: one that was told, once `question` knows more
    /// than it did or it has lasted, and one that was not, which counts as a failure, once it took too
    /// long. Until then it stands whatever changed, so that a machine far away is heard at all.
    fn over(&mut self, question: &Question, now: Instant) -> Option<Open> {
        let open = self.open.as_ref()?;
        let since = now.saturating_duration_since(open.since);
        let told = open.told;
        let over = if told {
            open.question != *question || since >= LASTS + ANSWERS_WITHIN
        } else {
            since >= ANSWERS_WITHIN
        };
        if over && !told {
            self.fails(now);
        }
        self.open.take_if(|_| over)
    }

    fn fails(&mut self, now: Instant) {
        let pause = Duration::from_secs(1 << self.failures.min(5));
        self.failures = self.failures.saturating_add(1);
        self.again = now + pause.min(LONGEST_PAUSE);
    }

    /// Takes `answer` to `question` for what was heard last; whether it tells another session of a
    /// run than the one before.
    fn takes(&mut self, question: Question, answer: Answer) -> bool {
        self.failures = 0;
        self.changes += 1;
        let heard = (question, answer);
        let before = (self.heard.replace(heard.clone())).map_or_else(Vec::new, run_sessions);
        run_sessions(heard).iter().any(|now| {
            let known = before.iter().find(|known| known.run == now.run);
            known.and_then(|known| known.session.as_ref()) != now.session.as_ref()
        })
    }
}

impl AgentFiles {
    /// Reads the files of this computer's Agents in `home`, the home folder of the Server's account.
    pub(crate) fn new(home: Option<PathBuf>) -> Arc<Self> {
        Arc::new(Self {
            here: Reader::new(home),
            exchange: OnceLock::new(),
            there: Mutex::default(),
        })
    }

    /// Reaches other machines through `exchange` from now on, unless it does already.
    pub(crate) fn connect(&self, exchange: Box<dyn Exchange>) {
        let _ = self.exchange.set(exchange);
    }

    /// Which conversation the run of `probe` on `machine` is in, and the record it writes there, or that
    /// of the conversation's subagent `subagent`, with the probe it was found by, which is an earlier
    /// one while the machine has yet to answer this one.
    pub(crate) fn record(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        probe: RunProbe,
        subagent: Option<&str>,
    ) -> Result<(RunProbe, Location), Unsaid> {
        let question = Question::Record {
            probe: Box::new(probe),
            subagent: subagent.map(str::to_owned),
        };
        match self.kept(machine, question, Instant::now())? {
            (Question::Record { probe, .. }, Answer::Record { location }) => Ok((*probe, location)),
            _ => Err(Unsaid::Failed),
        }
    }

    /// The record of the conversation `known` on `machine`, or that of the subagent `subagent` of it,
    /// while its Agent is where `presence` says; none for a conversation without a record.
    pub(crate) fn known(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        known: AgentConversationName,
        presence: AgentConversationPresence,
        subagent: Option<&str>,
    ) -> Result<Option<AgentConversation>, Unsaid> {
        let question = Question::Known {
            conversation: known,
            subagent: subagent.map(str::to_owned),
        };
        match self.kept(machine, question, Instant::now())? {
            (_, Answer::Known { mut conversation }) => {
                if let Some(AgentConversation::Located { agent, .. }) = &mut conversation {
                    *agent = presence;
                }
                Ok(conversation)
            }
            _ => Err(Unsaid::Failed),
        }
    }

    /// The title of the conversation the run of `probe` on `machine` is in or comes back to, as far as
    /// it was told, with the probe it was found by, as [`Self::record`] says.
    pub(crate) fn title(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        probe: RunProbe,
    ) -> Result<(RunProbe, Titled), Unsaid> {
        let question = Question::Title {
            probe: Box::new(probe),
        };
        match self.kept(machine, question, Instant::now())? {
            (Question::Title { probe }, Answer::Title { title }) => Ok((*probe, title)),
            _ => Err(Unsaid::Failed),
        }
    }

    /// The title of `conversation` on `machine`, which its Agent comes back to, as far as it was told.
    pub(crate) fn known_title(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        conversation: AgentConversationName,
    ) -> Result<Titled, Unsaid> {
        let question = Question::KnownTitle { conversation };
        match self.kept(machine, question, Instant::now())? {
            (_, Answer::Title { title }) => Ok(title),
            _ => Err(Unsaid::Failed),
        }
    }

    /// What the own files of the run `anchor` of `agent` on `machine` say of it by now.
    pub(crate) fn run(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        agent: Agent,
        anchor: RunAnchor,
    ) -> KnownRun {
        let question = Question::Run {
            agent,
            anchor,
            // Another machine looks for them on a thread that nobody waits for.
            patient: *machine != WorkbenchPlacement::Local,
        };
        match self.kept(machine, question, Instant::now()) {
            Ok((_, Answer::Run { starting, files })) => KnownRun {
                starting: Some(starting),
                files,
            },
            _ => KnownRun::default(),
        }
    }

    /// How often `machine` has told something of that run by now, which this asks for too: what was
    /// made of [`Self::run`] before is made anew once it told more. This computer's files are read
    /// only when they are asked about, so it is always zero for them.
    pub(crate) fn run_changes(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        agent: Agent,
        anchor: RunAnchor,
    ) -> u64 {
        if *machine == WorkbenchPlacement::Local {
            return 0;
        }
        let question = Question::Run {
            agent,
            anchor,
            patient: true,
        };
        let key = (machine.clone(), question.subject());
        let _known = self.kept(machine, question, Instant::now());
        (self.lock().subjects.get(&key)).map_or(0, |subject| subject.changes)
    }

    /// [`Self::run`] for an action, which waits up to `within` for a machine that has yet to say.
    pub(crate) fn run_within(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        agent: Agent,
        anchor: RunAnchor,
        within: Duration,
    ) -> Option<RunFiles> {
        if *machine != WorkbenchPlacement::Local
            && let KnownRun {
                files: Some(files), ..
            } = self.run(machine, agent, anchor)
        {
            return Some(files);
        }
        let question = Question::Run {
            agent,
            anchor,
            patient: true,
        };
        match self.asked(machine, question, within) {
            Ok(Answer::Run { files, .. }) => files,
            _ => None,
        }
    }

    /// Which conversation the run of `probe` on `machine` has open this moment, for an action that takes
    /// it to `wanted`, and whether the person deleted that one, or without it the open one. The files
    /// do not tell where the machine does not say within `within`.
    pub(crate) fn open(
        &self,
        machine: &WorkbenchPlacement,
        probe: &RunProbe,
        wanted: Option<&str>,
        within: Duration,
    ) -> (OpenConversation, bool) {
        let question = Question::Open {
            probe: Box::new(probe.clone()),
            wanted: wanted.map(str::to_owned),
        };
        match self.asked(machine, question, within) {
            Ok(Answer::Open { open, deleted }) => (open, deleted),
            _ => (OpenConversation::Untold, false),
        }
    }

    /// The answer that is being written in `conversation` on `machine` now, as far as it was heard.
    pub(crate) fn written(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        conversation: &AgentConversationName,
    ) -> Option<WrittenAnswer> {
        let question = Question::Written {
            conversation: conversation.clone(),
        };
        match self.kept(machine, question, Instant::now()) {
            Ok((_, Answer::Written { answer })) => answer,
            _ => None,
        }
    }

    /// The question that the screen of the run `probe` on `machine` shows as `shown` beside the
    /// conversation it has open, as the Agent's record holds it, as far as it was heard.
    pub(crate) fn side(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        probe: &RunProbe,
        shown: &str,
    ) -> Option<SideExchange> {
        let question = Question::Side {
            probe: Box::new(probe.clone()),
            shown: shown.to_owned(),
        };
        match self.kept(machine, question, Instant::now()) {
            Ok((Question::Side { shown: asked, .. }, Answer::Side { exchange })) => {
                exchange.filter(|_| asked == shown)
            }
            _ => None,
        }
    }

    /// The conversations `provider` held in `folder` on `machine`, the most recently active first, and
    /// those of them that a run there has open as far as its locks tell.
    pub(crate) fn earlier(
        &self,
        machine: &WorkbenchPlacement,
        provider: AgentConversationProvider,
        folder: &str,
        within: Duration,
    ) -> Result<(AgentConversationList, Vec<String>), Unsaid> {
        let question = Question::Earlier {
            provider,
            folder: folder.to_owned(),
        };
        match self.asked(machine, question, within)? {
            Answer::Earlier {
                conversations,
                open,
            } => Ok((conversations, open)),
            _ => Err(Unsaid::Failed),
        }
    }

    /// The commands of the person's own that `agent` takes in `folder` on `machine`; none where that
    /// machine does not say.
    pub(crate) fn commands(
        &self,
        machine: &WorkbenchPlacement,
        agent: Agent,
        folder: &str,
        within: Duration,
    ) -> Option<AgentCommandList> {
        let question = Question::Commands {
            agent,
            folder: folder.to_owned(),
        };
        match self.asked(machine, question, within) {
            Ok(Answer::Commands { commands }) => Some(commands),
            _ => None,
        }
    }

    /// The model a run of `agent` on `machine` starts with by its settings there, or by `settings`, the
    /// value the person has it started with in their place, and whether it may be started for a list of
    /// its models. None where that machine does not say.
    pub(crate) fn model(
        &self,
        machine: &WorkbenchPlacement,
        agent: Agent,
        settings: Option<&str>,
        within: Duration,
    ) -> Option<(Option<String>, bool)> {
        let question = Question::Model {
            agent,
            settings: settings.map(str::to_owned),
        };
        match self.asked(machine, question, within) {
            Ok(Answer::Model { model, lists }) => Some((model, lists)),
            _ => None,
        }
    }

    /// Which sessions `runs`, all there are of one Agent on `machine`, hold, as far as the files
    /// there told so far. Of another machine it is what was heard last that
    /// [still holds](still_held).
    pub(crate) fn sessions(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        runs: SeenRuns,
    ) -> Vec<RunSession> {
        let question = Question::sessions(runs);
        (self.kept(machine, question.clone(), Instant::now()))
            .map_or_else(|_| Vec::new(), |told| still_held(told, &question))
    }

    /// Has each other machine of `asked` tell [the sessions](Self::sessions) of its runs anew, and
    /// waits for all of them no longer than `within`. Call it with no lock held.
    pub(crate) fn hear_sessions(
        &self,
        asked: Vec<(WorkbenchPlacement, SeenRuns)>,
        within: Duration,
    ) {
        let deadline = Instant::now() + within;
        thread::scope(|scope| {
            for (machine, runs) in asked {
                if machine == WorkbenchPlacement::Local {
                    continue;
                }
                let hears = move || {
                    let question = Question::sessions(runs);
                    let within = deadline.saturating_duration_since(Instant::now());
                    if let Ok(answer) = self.asked(&machine, question.clone(), within) {
                        self.hear_now(machine, question, answer);
                    }
                };
                // Where no thread can be started, what was heard last stands.
                let _unheard = thread::Builder::new()
                    .name("orchbee-server-agent-sessions".into())
                    .spawn_scoped(scope, hears);
            }
        });
    }

    /// Keeps `answer`, what `machine` says to `question` this moment, in the place of what an open
    /// ask about the same may still tell.
    fn hear_now(&self, machine: WorkbenchPlacement, question: Question, answer: Answer) {
        let now = Instant::now();
        let over = {
            let mut there = self.lock();
            let subject = (there.subjects)
                .entry((machine.clone(), question.subject()))
                .or_insert_with(|| Subject::new(&question, now));
            subject.wanted = now;
            subject.again = now + STANDS;
            let over = subject.open.take();
            let other = subject.takes(question, answer);
            there.sessions += u64::from(other);
            over
        };
        if let Some(call) = over.and_then(|open| open.call) {
            self.end(&machine, call);
        }
    }

    /// How often another machine told another session of a run than before, by now.
    pub(crate) fn sessions_told(&self) -> u64 {
        self.lock().sessions
    }

    /// Ends the asks nobody wants any more at `now` and forgets what was heard of them, and what was
    /// read here for who asks no more.
    pub(crate) fn settle(&self, now: Instant) {
        self.here.settle();
        let mut over = Vec::new();
        self.lock().subjects.retain(|(machine, _), subject| {
            let wanted = now.saturating_duration_since(subject.wanted) < subject.stays;
            if !wanted && let Some(call) = subject.open.as_ref().and_then(|open| open.call) {
                over.push((machine.clone(), call));
            }
            wanted
        });
        for (machine, call) in over {
            self.end(&machine, call);
        }
    }

    /// What the files on `machine` say to `question`: as they are now on this computer, and as that
    /// machine told last on another one, which is asked where it is due. Of two questions about the
    /// same the answer may be the earlier one's, so it comes with its question. It never waits for
    /// another machine; call it with no lock held all the same, as it reads this computer's files.
    fn kept(
        self: &Arc<Self>,
        machine: &WorkbenchPlacement,
        question: Question,
        now: Instant,
    ) -> Result<(Question, Answer), Unsaid> {
        if *machine == WorkbenchPlacement::Local {
            let answer = self.here.answer(&question);
            return Ok((question, answer));
        }
        let key = (machine.clone(), question.subject());
        let (known, over, asks) = {
            let mut there = self.lock();
            let id = there.asks + 1;
            let unread = there.unread.get(machine).copied();
            let subject = (there.subjects)
                .entry(key.clone())
                .or_insert_with(|| Subject::new(&question, now));
            subject.wanted = now;
            let over = subject.over(&question, now);
            let due = now >= unread.map_or(subject.again, |again| again.max(subject.again));
            let asks = (subject.open.is_none() && due).then(|| question.clone());
            if let Some(question) = &asks {
                subject.open = Some(Open {
                    id,
                    call: None,
                    question: question.clone(),
                    since: now,
                    told: false,
                });
            }
            let known = subject.heard.clone().ok_or(if unread.is_some() {
                Unsaid::Unread
            } else if subject.failures >= FAILURES {
                Unsaid::Failed
            } else {
                Unsaid::Yet
            });
            there.asks += u64::from(asks.is_some());
            (known, over, asks.map(|question| (id, question)))
        };
        if let Some(call) = over.and_then(|open| open.call) {
            self.end(machine, call);
        }
        if let Some((id, question)) = asks {
            self.ask(key, id, question);
        }
        known
    }

    /// What the files on `machine` say to `question` this moment, which another machine is waited for no
    /// longer than `within`: with no time at all it is not even asked. Call it with no lock held, on a
    /// thread that serves nobody else meanwhile.
    fn asked(
        &self,
        machine: &WorkbenchPlacement,
        question: Question,
        within: Duration,
    ) -> Result<Answer, Unsaid> {
        if *machine == WorkbenchPlacement::Local {
            return Ok(self.here.answer(&question));
        }
        let exchange = (self.exchange.get())
            .filter(|_| !within.is_zero())
            .ok_or(Unsaid::Yet)?;
        let ask = Ask { question, lasts: 0 };
        let json = serde_json::to_vec(&ask).unwrap_or_default();
        let (tells, told) = mpsc::channel();
        // Dropped as the ask is over, which ends the wait for one that is lost.
        let hears: Arc<Hears> = Arc::new(move |heard| {
            let _waits_no_more = tells.send(heard);
        });
        let call = exchange.ask(machine, json, hears).ok_or(Unsaid::Yet)?;
        match told.recv_timeout(within) {
            Ok(Heard::Parts(json)) => (serde_json::from_slice::<Answer>(&json).ok())
                .filter(|answer| answer.answers(&ask.question))
                .ok_or(Unsaid::Failed),
            Ok(Heard::Absent) => Err(Unsaid::Unread),
            Ok(Heard::Run(_)) | Err(RecvTimeoutError::Disconnected) => Err(Unsaid::Failed),
            Err(RecvTimeoutError::Timeout) => {
                self.end(machine, call);
                Err(Unsaid::Yet)
            }
        }
    }

    /// Puts `question` to the machine of `key` as the ask `id`.
    fn ask(self: &Arc<Self>, key: Key, id: u64, question: Question) {
        let lasts = LASTS.as_millis() * u128::from(question.goes_on());
        let ask = Ask {
            question,
            lasts: u32::try_from(lasts).unwrap_or(u32::MAX),
        };
        let json = serde_json::to_vec(&ask).unwrap_or_default();
        let listener = Listener {
            files: Arc::downgrade(self),
            key: key.clone(),
            id,
            question: ask.question,
        };
        // Held until the call is noted, so that one that is lost at once is noted as lost after it.
        let hears: Arc<Hears> = Arc::new(move |heard| listener.hear(heard));
        let call = (self.exchange.get())
            .and_then(|exchange| exchange.ask(&key.0, json, Arc::clone(&hears)));
        let unwanted = {
            let mut there = self.lock();
            let subject = there.subjects.get_mut(&key);
            match subject.filter(|subject| subject.open.as_ref().is_some_and(|open| open.id == id))
            {
                Some(subject) if call.is_none() => {
                    subject.open = None;
                    subject.again = Instant::now() + AWAY;
                    None
                }
                Some(subject) => {
                    if let Some(open) = &mut subject.open {
                        open.call = call;
                    }
                    None
                }
                None => call,
            }
        };
        if let Some(call) = unwanted {
            self.end(&key.0, call);
        }
    }

    fn end(&self, machine: &WorkbenchPlacement, call: CallId) {
        if let Some(exchange) = self.exchange.get() {
            exchange.end(machine, call);
        }
    }

    fn lock(&self) -> MutexGuard<'_, There> {
        self.there.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Takes what the ask `id` about the subject of `key` is told, and notes that it is over when it is
/// dropped.
struct Listener {
    files: Weak<AgentFiles>,
    key: Key,
    id: u64,
    question: Question,
}

impl Listener {
    /// Keeps `heard` for as long as somebody wants it. An answer that is none to the question ends
    /// nothing: the machine is asked anew once the ask is over.
    fn hear(&self, heard: Heard) {
        let Some(files) = self.files.upgrade() else {
            return;
        };
        let answer = match heard {
            Heard::Parts(json) => serde_json::from_slice::<Answer>(&json).ok(),
            Heard::Absent => {
                let again = Instant::now() + LONGEST_PAUSE;
                files.lock().unread.insert(self.key.0.clone(), again);
                return;
            }
            Heard::Run(_) => None,
        };
        let mut there = files.lock();
        let Some(answer) = answer else {
            return;
        };
        there.unread.remove(&self.key.0);
        let Some(subject) = there.subjects.get_mut(&self.key) else {
            return;
        };
        let Some(open) = subject.open.as_mut().filter(|open| open.id == self.id) else {
            return;
        };
        // What the machine leaves out of an answer, it told this ask before.
        let before = subject.heard.as_ref().filter(|_| open.told);
        let answer = (answer.onto(before.map(|(_, answer)| answer)))
            .filter(|answer| answer.answers(&self.question));
        if let Some(answer) = answer {
            open.told = true;
            let other = subject.takes(self.question.clone(), answer);
            there.sessions += u64::from(other);
        }
    }
}

impl Drop for Listener {
    fn drop(&mut self) {
        let Some(files) = self.files.upgrade() else {
            return;
        };
        let mut there = files.lock();
        let unread = there.unread.contains_key(&self.key.0);
        let subject = there.subjects.get_mut(&self.key);
        if let Some(subject) = subject
            && let Some(open) = subject.open.take_if(|open| open.id == self.id)
        {
            if open.told {
                if !self.question.goes_on() {
                    subject.again = open.since + STANDS;
                }
            } else if !unread {
                subject.fails(Instant::now());
            }
        }
    }
}
