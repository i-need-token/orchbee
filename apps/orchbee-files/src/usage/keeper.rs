//! The thread that keeps the ledger while somebody looks at a report, answers the Server's
//! questions from it and has the readers bring it up to date. Who has no report yet gets what is
//! known, and the next question waits a moment for what is new. Reading the records of some years
//! for the first time takes a while, so then every question is answered with what is read, which
//! the report says of itself.
//!
//! Nothing here runs unless it is asked: the readers stop, the ledger is saved and the thread ends
//! once the questions stop coming.

use std::{
    collections::HashSet,
    hash::{BuildHasher, RandomState},
    path::PathBuf,
    sync::Arc,
    thread,
    time::{Duration, Instant, SystemTime},
};

use orchbee_agent_records::{
    system_milliseconds,
    usage::{Record, UsageAgent},
};
use orchbee_files_protocol::{
    CallId, LinkMessage, MAXIMUM_USAGE_ANSWER_BYTES, MAXIMUM_USAGE_ROWS, MAXIMUM_USED_BYTES,
    UsageAnswer, UsageOffset, UsageProgress, UsageQuestion, encode_link_message,
};
use orchbee_local_runtime::{LogLevel, LogValue, log_event};

use super::{
    accounts::Accounts,
    allowances::Allowances,
    inbox::{Ask, Inbox, Item, Part},
    known::Known,
    ledger::{DAY, Ledger},
    prices::Prices,
    report::Making,
    scan::{Job, Readers, Refresh},
    source::{Source, record_name},
    store::{self, Store},
    titles,
};
use crate::outbound::Outbound;

/// How long a question waits for what is new.
const PATIENCE: Duration = Duration::from_secs(2);
/// How long it waits where the Client has nothing to show yet.
const FIRST_PATIENCE: Duration = Duration::from_millis(300);
/// How old a look at the records may be when a question comes, for that look to answer it.
const FRESH: Duration = Duration::from_secs(1);
/// A question does not wait while more than this is still to read, and the report says so.
const MUCH_BYTES: u64 = 32 * 1024 * 1024;
/// How long the readers go on after the last question.
const WATCHED: Duration = Duration::from_secs(60);
/// How long the ledger stays in memory after the last question.
const KEPT: Duration = Duration::from_secs(120);
/// How long after the last time the ledger is saved again: when much was read since, and otherwise.
const SAVED_AFTER_MUCH: Duration = Duration::from_secs(15);
const SAVED: Duration = Duration::from_secs(600);
/// How long a report stays as it is though nothing new is read, in milliseconds: its windows end
/// with time, and its rows of five minutes become rows of hours.
const HOUR: u64 = 3_600_000;
/// How long before a look Codex may have written a record last that it still goes on in, in
/// milliseconds.
const GOES_ON: u64 = 2 * DAY;

pub(super) struct Keeper {
    outbound: Arc<Outbound>,
    /// What the accounts may still use, which it hears of sooner than the records are read.
    allowances: Arc<Allowances>,
    /// Where the ledger is saved, unless it must not be replaced.
    store: Option<Arc<Store>>,
    prices: Prices,
    ledger: Ledger,
    readers: Readers,
    /// Tells the versions of this keeper's reports from another's.
    instance: RandomState,
    /// The questions that wait for what is new.
    waiting: Vec<Ask>,
    asked: Instant,
    refresh: Option<Refresh>,
    /// When the last look that came to its end began.
    refreshed: Option<Instant>,
    /// The bytes of all records.
    total: u64,
    /// Codex's records that the look under way found written lately.
    going_on: Vec<Record>,
    /// Records that could not be read, as they stood then.
    passed_over: HashSet<(String, u64, u64)>,
    saving: bool,
    saved: Instant,
    /// Whether much was read since then. A machine whose connection ends has its processes killed.
    much_unsaved: bool,
    /// The state of the ledger that was saved last.
    kept: u64,
}

impl Keeper {
    /// Takes up the ledger stored in `folder`; without one it starts from nothing and keeps nothing.
    pub(super) fn new(
        inbox: Arc<Inbox>,
        outbound: Arc<Outbound>,
        folder: Option<PathBuf>,
        allowances: Arc<Allowances>,
    ) -> Self {
        let store = folder.map(|folder| Arc::new(Store::new(folder)));
        let (store, ledger) = match store.as_ref().map(|store| store.load()).transpose() {
            Ok(ledger) => (store, ledger.unwrap_or_default()),
            Err(error) => {
                failed("usage-not-loaded", error.kind());
                (None, Ledger::default())
            }
        };
        let now = Instant::now();
        Self {
            outbound,
            allowances,
            store,
            prices: Prices::bundled(),
            kept: ledger.changes(),
            ledger,
            readers: Readers::new(inbox),
            instance: RandomState::new(),
            waiting: Vec::new(),
            asked: now,
            refresh: None,
            refreshed: None,
            total: 0,
            going_on: Vec::new(),
            passed_over: HashSet::new(),
            saving: false,
            saved: now,
            much_unsaved: false,
        }
    }

    /// Serves the inbox until nobody asks any more or the process ends.
    pub(super) fn run(mut self) {
        let inbox = Arc::clone(&self.readers.inbox);
        loop {
            match inbox.next(self.due()) {
                Some(Item::Ask(ask)) => self.ask(ask),
                Some(Item::Part(part)) => self.take(part),
                Some(Item::Drained) => {
                    self.stop();
                    if let Some(store) = self.unsaved()
                        && let Err(error) =
                            store::packed(&self.ledger).and_then(|packed| store.save(&packed))
                    {
                        failed("usage-not-saved", error.kind());
                    }
                    inbox.end();
                    return;
                }
                None => {}
            }
            self.answer_due();
            self.save_due();
            if self.idle() && inbox.end() {
                return;
            }
        }
    }

    /// When something is to be done next though nothing comes in.
    fn due(&self) -> Instant {
        let mut due = self.asked + KEPT;
        for ask in &self.waiting {
            due = due.min(patience_ends(ask));
        }
        if self.refresh.is_some() {
            due = due.min(self.asked + WATCHED);
        }
        if self.unsaved().is_some() && !self.saving {
            due = due.min(self.saved + self.save_after());
        }
        // What is overdue waits for a thread that will report, so a pause keeps this one from
        // turning round and round.
        due.max(Instant::now() + Duration::from_millis(5))
    }

    fn ask(&mut self, ask: Ask) {
        self.asked = ask.at;
        match &ask.question {
            UsageQuestion::Titles { agent, ids } => self.titles(ask.call, agent, ids),
            UsageQuestion::Report { .. } => self.waiting.push(ask),
            // Those need no ledger and never come here.
            UsageQuestion::Limits { .. } | UsageQuestion::Ask { .. } => {}
        }
    }

    fn take(&mut self, part: Part) {
        match part {
            Part::Listed(sources) => self.listed(sources),
            Part::Account(source, account) => self.ledger.sign_in(&source, account),
            Part::Answers(source, batch) => self.ledger.count(&source, &batch),
            Part::Limits(source, limits) => self.ledger.tell(&source, limits),
            Part::Placed(directory, place, certain) => {
                self.ledger.place(directory, place, certain);
            }
            Part::Read(source, reading, read) => {
                if read.is_err() {
                    self.passed_over.insert(as_it_is(&source));
                }
                self.ledger.read(&source, reading, read.unwrap_or(false));
            }
            Part::Ended => {
                if self.refresh.as_mut().is_some_and(Refresh::ended) {
                    self.refresh_ended();
                }
            }
            Part::Saved(saved) => {
                self.saving = false;
                // The next change has it saved again; until then the records still hold what is new.
                if let Err(error) = saved {
                    failed("usage-not-saved", error);
                }
            }
        }
    }

    fn listed(&mut self, sources: Vec<Source>) {
        self.ledger.listed(&sources, now() / DAY);
        self.total = sources.iter().map(|source| source.record.size).sum();
        let records = sources.iter().map(|source| &source.record);
        let going_on = records.filter(|record| {
            record.agent == UsageAgent::Codex && !record.shared && record.modified + GOES_ON > now()
        });
        self.going_on = going_on.cloned().collect();
        let known = std::mem::take(&mut self.passed_over);
        let mut jobs = Vec::new();
        for source in sources {
            let stands = as_it_is(&source);
            if known.contains(&stands) {
                self.passed_over.insert(stands);
                continue;
            }
            if let Some(reading) = self.ledger.unread(&source) {
                jobs.push(Job { source, reading });
            }
        }
        let reads = self
            .refresh
            .as_mut()
            .is_some_and(|refresh| refresh.read(jobs, &self.readers));
        self.much_unsaved |= self.much_left();
        if !reads {
            self.refresh_ended();
        }
    }

    fn refresh_ended(&mut self) {
        // A look that was stopped has not seen all there is.
        let ended = self.refresh.take().filter(|refresh| !refresh.stopped());
        if ended.is_some() {
            self.ledger.read_whole(now() / DAY);
            let known = Accounts::of(&self.ledger, &[]).known(&self.ledger);
            self.allowances
                .learn(known, std::mem::take(&mut self.going_on));
        }
        self.refreshed = ended.map(|refresh| refresh.began).or(self.refreshed);
    }

    /// Answers every question that has what it waits for or waited long enough, and has the
    /// records looked at for the others. A Client's first question waits for nothing once anything
    /// is known: its next one brings what is new.
    fn answer_due(&mut self) {
        let now = Instant::now();
        let asks = std::mem::take(&mut self.waiting);
        let much = self.much_left();
        let known = !self.ledger.records.is_empty();
        let fresh = |ask: &Ask| self.refreshed.is_some_and(|began| began + FRESH >= ask.at);
        let (due, waiting): (Vec<_>, Vec<_>) = asks.into_iter().partition(|ask| {
            much || now >= patience_ends(ask) || fresh(ask) || (known && ask.first())
        });
        let look = !waiting.is_empty() || due.iter().any(|ask| ask.first() && !fresh(ask));
        self.waiting = waiting;
        if look && self.refresh.is_none() {
            match Refresh::begin(&self.readers.inbox) {
                Ok(refresh) => self.refresh = Some(refresh),
                Err(error) => failed("usage-not-read", error.kind()),
            }
        }
        for ask in due {
            self.answer(ask);
        }
        if now >= self.asked + WATCHED {
            self.stop();
        }
    }

    fn answer(&self, ask: Ask) {
        let UsageQuestion::Report { offsets, known } = ask.question else {
            return;
        };
        let progress = self.progress();
        let now = now();
        let (told, changes) = self.allowances.known();
        let version = self.version(&offsets, (progress.is_some(), changes), now);
        let answer = if known.is_some_and(|known| known == version) {
            serde_json::to_vec(&UsageAnswer::Unchanged {})
        } else {
            self.report(&version, &offsets, (progress, &told), now)
        };
        // A report is numbers and text, which JSON takes as they are.
        answered(&self.outbound, ask.call, &answer.unwrap_or_default());
    }

    fn report(
        &self,
        version: &str,
        offsets: &[UsageOffset],
        (progress, known): (Option<UsageProgress>, &[Known]),
        now: u64,
    ) -> serde_json::Result<Vec<u8>> {
        let making = Making {
            ledger: &self.ledger,
            known,
            prices: &self.prices,
            offsets,
            now,
            unread: u32::try_from(self.passed_over.len()).unwrap_or(u32::MAX),
        };
        let mut maximum = MAXIMUM_USAGE_ROWS;
        loop {
            let report = Box::new(making.report(version.to_owned(), progress, maximum));
            let answer = serde_json::to_vec(&UsageAnswer::Report { report })?;
            if answer.len() <= MAXIMUM_USAGE_ANSWER_BYTES || maximum == 0 {
                return Ok(answer);
            }
            maximum /= 2;
        }
    }

    /// Names what a report by the clock `offsets` holds at `now`, whether it is still `reading`, and
    /// what the accounts were told, which a number stands for.
    fn version(&self, offsets: &[UsageOffset], reading: (bool, u64), now: u64) -> String {
        let clock: Vec<(i64, i16)> = offsets
            .iter()
            .map(|offset| (offset.from, offset.minutes))
            .collect();
        let read = (self.ledger.changes(), self.passed_over.len(), reading);
        let state = (read, clock, now / HOUR);
        format!("{:016x}", self.instance.hash_one(state))
    }

    /// The bytes still to read, when that is known.
    fn left(&self) -> Option<u64> {
        self.refresh.as_ref().and_then(Refresh::left)
    }

    fn much_left(&self) -> bool {
        self.left().is_some_and(|left| left > MUCH_BYTES)
    }

    /// How much is read, while a report leaves much out.
    fn progress(&self) -> Option<UsageProgress> {
        if let Some(left) = self.left() {
            let read = self.total.saturating_sub(left);
            return (left > MUCH_BYTES).then_some(UsageProgress {
                read,
                total: self.total,
            });
        }
        // Nobody has looked yet what there is.
        self.refreshed
            .is_none()
            .then_some(UsageProgress { read: 0, total: 0 })
    }

    /// Reads the titles of conversations on a thread of its own, from the files the ledger names.
    fn titles(&self, call: CallId, agent: &str, ids: &[String]) {
        let mut agents = UsageAgent::ALL.into_iter();
        let agent = agents.find(|known| known.id() == agent);
        let own = |id: &String| {
            let mut records = self.ledger.records.iter();
            let (name, entry) = records.find(|(_, entry)| {
                Some(entry.agent) == agent
                    && !entry.reading.subagent
                    && entry.reading.conversation.as_ref() == Some(id)
            })?;
            Some(titles::Kept {
                id: id.clone(),
                home: entry.home.clone(),
                record: record_name(name).to_owned(),
            })
        };
        let kept: Vec<_> = ids.iter().map(own).collect();
        let outbound = Arc::clone(&self.outbound);
        let started = thread::Builder::new()
            .name("orchbee-files-usage-titles".into())
            .spawn(move || {
                let titles = titles::titles(agent, &kept);
                let answer = serde_json::to_vec(&UsageAnswer::Titles { titles });
                answered(&outbound, call, &answer.unwrap_or_default());
            });
        if let Err(error) = started {
            failed("usage-not-read", error.kind());
        }
    }

    fn stop(&self) {
        if let Some(refresh) = &self.refresh {
            refresh.stop();
        }
    }

    /// The store, when the ledger has something it does not.
    fn unsaved(&self) -> Option<&Arc<Store>> {
        self.store
            .as_ref()
            .filter(|_| self.kept != self.ledger.changes())
    }

    fn save_after(&self) -> Duration {
        if self.much_unsaved {
            SAVED_AFTER_MUCH
        } else if self.refresh.is_none() && Instant::now() >= self.asked + WATCHED {
            Duration::ZERO
        } else {
            SAVED
        }
    }

    fn save_due(&mut self) {
        let due = Instant::now() >= self.saved + self.save_after();
        let Some(store) = self.unsaved().filter(|_| due && !self.saving) else {
            return;
        };
        let store = Arc::clone(store);
        (self.saved, self.kept) = (Instant::now(), self.ledger.changes());
        self.much_unsaved = self.much_left();
        let packed = store::packed(&self.ledger);
        let inbox = Arc::clone(&self.readers.inbox);
        let started = thread::Builder::new()
            .name("orchbee-files-usage-save".into())
            .spawn(move || {
                let saved = packed.and_then(|packed| store.save(&packed));
                inbox.found(Part::Saved(saved.map_err(|error| error.kind())));
            });
        self.saving = started.is_ok();
    }

    /// Whether nobody has asked for long and nothing is left to do.
    fn idle(&self) -> bool {
        self.refresh.is_none()
            && !self.saving
            && self.unsaved().is_none()
            && Instant::now() >= self.asked + KEPT
    }
}

/// When `ask` is answered whether or not there is anything new.
fn patience_ends(ask: &Ask) -> Instant {
    ask.at
        + if ask.first() {
            FIRST_PATIENCE
        } else {
            PATIENCE
        }
}

/// Queues `answer`, in parts, as what the ask `call` found.
pub(super) fn answered(outbound: &Outbound, call: CallId, answer: &[u8]) {
    let mut parts = answer.chunks(MAXIMUM_USED_BYTES).peekable();
    while let Some(part) = parts.next() {
        let message = LinkMessage::Used {
            call,
            last: parts.peek().is_none(),
            part: part.to_vec(),
        };
        let frame = encode_link_message(&message).expect("a part is cut to its bound");
        outbound.push(frame);
    }
}

/// The time in Unix milliseconds.
fn now() -> u64 {
    system_milliseconds(Ok(SystemTime::now())).unwrap_or(0)
}

/// A record and how it stands on disk.
fn as_it_is(source: &Source) -> (String, u64, u64) {
    let Source { name, record, .. } = source;
    (name.clone(), record.size, record.modified)
}

fn failed(event: &'static str, error: std::io::ErrorKind) {
    log_event(
        LogLevel::Warning,
        event,
        &[("error", LogValue::from(error))],
    );
}
