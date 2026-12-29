//! One look at the Agents' records: a thread lists them, and a few others read what is new in
//! them, the latest first. They take a part of the processor only, since the person's Agents,
//! builds and terminals run beside them.

use std::{
    collections::HashSet,
    io,
    sync::{Arc, Mutex, PoisonError},
    thread,
    time::{Instant, SystemTime},
};

use orchbee_agent_records::{
    system_milliseconds,
    usage::{Answer, Found, Reading, UsageAgent, Watch, records},
};

use super::{
    inbox::{Inbox, Part},
    ledger::{Batch, Given, Sum},
    places::Place,
    source::Source,
};

const MAXIMUM_READERS: usize = 3;
/// The answers a reader gathers before it hands them over.
const BATCH: usize = 4_096;
const DAY: u64 = 86_400_000;

/// A look under way.
pub(super) struct Refresh {
    pub(super) began: Instant,
    watch: Arc<Watch>,
    /// The bytes on disk the readers have to read; none is known while the records are listed.
    bytes: Option<u64>,
    /// How many readers run.
    readers: usize,
}

/// A record with something new in it, and where its reading goes on.
pub(super) struct Job {
    pub(super) source: Source,
    pub(super) reading: Reading,
}

/// What the readers of one keeper share.
#[derive(Clone)]
pub(super) struct Readers {
    pub(super) inbox: Arc<Inbox>,
    /// The folders this keeper has looked up.
    placed: Arc<Mutex<HashSet<String>>>,
}

impl Refresh {
    /// Lists the records on a thread of its own, which hands them to `inbox`.
    pub(super) fn begin(inbox: &Arc<Inbox>) -> io::Result<Self> {
        let began = Instant::now();
        let inbox = Arc::clone(inbox);
        thread::Builder::new()
            .name("orchbee-files-usage-list".into())
            .spawn(move || {
                let listed = UsageAgent::ALL.into_iter().flat_map(records);
                inbox.found(Part::Listed(listed.map(Source::of).collect()));
            })?;
        Ok(Self {
            began,
            watch: Arc::default(),
            bytes: None,
            readers: 0,
        })
    }

    /// Starts reading `jobs`. Answers whether anything is read.
    pub(super) fn read(&mut self, mut jobs: Vec<Job>, readers: &Readers) -> bool {
        let left = |job: &Job| job.source.record.left(&job.reading);
        self.bytes = Some(jobs.iter().map(left).sum());
        // The readers take the jobs from the end.
        jobs.sort_unstable_by_key(|job| job.source.record.modified);
        let most = thread::available_parallelism().map_or(1, |threads| threads.get() / 4);
        let count = jobs.len().min(most.clamp(1, MAXIMUM_READERS));
        let jobs = Arc::new(Mutex::new(jobs));
        for _ in 0..count {
            let (jobs, readers, watch) =
                (Arc::clone(&jobs), readers.clone(), Arc::clone(&self.watch));
            let started = thread::Builder::new()
                .name("orchbee-files-usage-read".into())
                .spawn(move || {
                    let next = || jobs.lock().unwrap_or_else(PoisonError::into_inner).pop();
                    while !watch.stopped()
                        && let Some(job) = next()
                    {
                        readers.read(job, &watch);
                    }
                    readers.inbox.found(Part::Ended);
                });
            self.readers += usize::from(started.is_ok());
        }
        self.readers > 0
    }

    /// Notes that one reader ended. Answers whether it was the last.
    pub(super) const fn ended(&mut self) -> bool {
        self.readers = self.readers.saturating_sub(1);
        self.readers == 0
    }

    /// The bytes still to read; `None` while the records are listed.
    pub(super) fn left(&self) -> Option<u64> {
        Some(self.bytes?.saturating_sub(self.watch.read()))
    }

    /// Ends the readers at their next line. What they read counts.
    pub(super) fn stop(&self) {
        self.watch.stop();
    }

    pub(super) fn stopped(&self) -> bool {
        self.watch.stopped()
    }
}

impl Readers {
    pub(super) fn new(inbox: Arc<Inbox>) -> Self {
        Self {
            inbox,
            placed: Arc::default(),
        }
    }

    fn read(&self, job: Job, watch: &Watch) {
        let record = Arc::new(job.source);
        let mut reading = job.reading;
        let latest = system_milliseconds(Ok(SystemTime::now())).map_or(u64::MAX, |now| now + DAY);
        let mut batch = Batch::default();
        // Whose the answers of the batch are: the record's, or those of a conversation in it.
        let mut source = Arc::clone(&record);
        let hand = |batch: &mut Batch, source: &Arc<Source>| {
            if !batch.answers.is_empty() {
                let batch = std::mem::take(batch);
                self.inbox.found(Part::Answers(Arc::clone(source), batch));
            }
        };
        let read = record
            .record
            .read(&mut reading, watch, |found| match found {
                Found::Conversation(conversation) => {
                    hand(&mut batch, &source);
                    if let Some(directory) = &conversation.directory {
                        self.place(directory);
                    }
                    source = Arc::new(record.within(conversation));
                }
                Found::Account(account) => {
                    hand(&mut batch, &source);
                    let named = Part::Account(Arc::clone(&source), account);
                    self.inbox.found(named);
                }
                Found::Answer(answer) => {
                    // A record without a time, or with one still to come, was written by now.
                    let known = (1..latest).contains(&answer.at);
                    let at = if known {
                        answer.at
                    } else {
                        record.record.modified
                    };
                    batch.add(&answer, at);
                    if batch.answers.len() >= BATCH {
                        hand(&mut batch, &source);
                    }
                }
                Found::Limits(limits) => {
                    let told = Part::Limits(Arc::clone(&record), limits);
                    self.inbox.found(told);
                }
            });
        hand(&mut batch, &source);
        if let Some(directory) = &reading.directory {
            self.place(directory);
        }
        let read = read
            .map(|()| !watch.stopped())
            .map_err(|error| error.kind());
        self.inbox.found(Part::Read(record, reading, read));
    }

    fn place(&self, directory: &str) {
        let mut placed = self.placed.lock().unwrap_or_else(PoisonError::into_inner);
        if !placed.insert(directory.to_owned()) {
            return;
        }
        drop(placed);
        let (place, certain) = Place::of(directory, std::env::home_dir().as_deref());
        let placed = Part::Placed(directory.to_owned(), place, certain);
        self.inbox.found(placed);
    }
}

impl Batch {
    fn add(&mut self, answer: &Answer<'_>, at: u64) {
        let known = self.models.iter().position(|model| model == answer.model);
        let model = known.unwrap_or_else(|| {
            self.models.push(answer.model.to_owned());
            self.models.len() - 1
        });
        self.answers.push(Given {
            key: answer.key,
            at,
            model,
            speed: answer.speed,
            sum: Sum {
                answers: answer.answers,
                tokens: answer.tokens,
                searches: answer.searches,
                cost: answer.cost.unwrap_or(0),
            },
            charged: answer.cost.is_some(),
        });
    }
}
