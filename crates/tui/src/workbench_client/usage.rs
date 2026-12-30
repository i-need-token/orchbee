//! What the usage pages of this window know of the Session's machines. Each machine is asked over
//! lanes of its own, so a slow one holds up no other, and no title waits for a machine that looks for
//! new records. One more lane adds up what a page shows. The lanes are there only while a frame of
//! this window shows a page; the reports stay for as long as the Session holds one.

// module-layer: workflow

use super::lane_origin::LaneOrigin;
use super::usage_port::{Job, Reply, UsageLane};
use crate::time::Clock;
use crate::usage_page::count::{
    Choice, LocalTime, Member, TimeOfDay, clock_offsets, minute_on_clock,
};
use crate::usage_page::{Counted, Question, Reports, Titles};
use orchbee_client_exchange::time::Instant;
use orchbee_connection_handshake::WORKBENCH_USAGE;
use orchbee_files_protocol::{UsageAnswer, UsageOffset, UsageQuestion};
use orchbee_workbench_protocol::{
    ProtocolVersion, SessionId, UsageAction, UsageFailure, UsageOutcome, UsageRequest,
    WorkbenchContentId, WorkbenchPlacement,
};
use std::{io, rc::Rc, sync::Arc, time::Duration};

/// How long an answer may take: the ten seconds its machine has for it, and the way there and back.
const ANSWER: Duration = Duration::from_secs(15);

/// How long nothing is counted after the lane that counts ended by a fault.
const COUNT_AGAIN: Duration = Duration::from_secs(20);

const HOUR_MILLISECONDS: u64 = 3_600_000;

/// Wakes the interface once a lane has a reply.
type Wake = Arc<dyn Fn() + Send + Sync>;

/// What a machine was asked and did not answer yet.
enum Asked {
    Report,
    /// The titles of these conversations, by the keys of their members.
    Titles(Vec<String>),
}

/// A lane to a machine, which has another one while it is asked two things.
struct Asking {
    machine: WorkbenchPlacement,
    lane: Box<dyn UsageLane>,
    asked: Option<Asked>,
}

struct Counting {
    lane: Box<dyn UsageLane>,
    /// The page whose question it counts.
    page: Option<WorkbenchContentId>,
}

/// The computer's clocks at one moment.
#[derive(Clone, Copy)]
pub(super) struct Now<'a> {
    pub(super) clock: &'a Clock,
    /// How this computer tells the time of day.
    pub(super) local: &'a LocalTime,
    /// Unix milliseconds.
    pub(super) unix: u64,
}

/// What a Client that replaces this one goes on from: what the machines said last.
#[derive(Clone, Default)]
pub(super) struct Kept {
    reports: Reports,
    titles: Titles,
}

#[derive(Default)]
pub(super) struct Usage {
    origin: Option<(Rc<dyn LaneOrigin>, Wake)>,
    session: Option<SessionId>,
    reports: Reports,
    titles: Titles,
    asking: Vec<Asking>,
    counting: Option<Counting>,
    /// Until when nothing is counted.
    count_at: Option<Instant>,
    /// How far the clock was from UTC, looked up in the hour that comes first.
    offsets: Option<(u64, Vec<UsageOffset>)>,
}

impl Usage {
    pub(super) fn set_origin(&mut self, origin: Rc<dyn LaneOrigin>, wake: Wake) {
        self.rest();
        self.origin = Some((origin, wake));
    }

    /// Ends the lanes and forgets the origin; the composition's connection ended.
    pub(super) fn close(&mut self) {
        self.rest();
        self.origin = None;
    }

    /// Ends the lanes; no frame shows a page. The next one that does asks at once.
    pub(super) fn rest(&mut self) {
        self.asking.clear();
        self.counting = None;
        self.reports.rest();
        self.titles.rest();
    }

    /// Forgets what the machines said; the Session holds no page.
    pub(super) fn forget(&mut self) {
        *self = Self {
            origin: self.origin.take(),
            ..Self::default()
        };
    }

    pub(super) fn kept(&self) -> Kept {
        Kept {
            reports: self.reports.clone(),
            titles: self.titles.clone(),
        }
    }

    /// Goes on from what a Client of `session` that this one replaces knew. Every machine is asked
    /// again at once.
    pub(super) fn inherit(&mut self, session: SessionId, older: Kept) {
        self.session = Some(session);
        self.reports = older.reports;
        self.titles = older.titles;
        self.rest();
    }

    pub(super) const fn reports(&self) -> &Reports {
        &self.reports
    }

    pub(super) const fn titles(&self) -> &Titles {
        &self.titles
    }

    /// The reports there are, with the minute they are counted at on the clock `local`. Without
    /// `limits` nothing is said of what an account may still use.
    pub(super) fn question(
        &self,
        now: Now<'_>,
        local: TimeOfDay,
        limits: bool,
        choice: Choice,
    ) -> Question {
        Question {
            sources: self.reports.sources(),
            now: now.unix,
            minute: minute_on_clock(now.local, now.unix),
            local,
            complete: self.reports.complete(),
            limits,
            choice,
        }
    }

    /// Reads what the machines of `session` answered, and asks those whose turn it is, for the titles
    /// of `shown` as well. Whether a page shows something else now.
    pub(super) fn ask(&mut self, session: &SessionId, shown: &[&Member], now: Now<'_>) -> bool {
        if self.session.as_ref() != Some(session) {
            self.forget();
            self.session = Some(session.clone());
        }
        let instant = now.clock.now();
        self.count_at = self.count_at.filter(|at| instant < *at);
        let mut changed = self.read_answers(instant);
        changed |= self.ask_reports(now);
        self.ask_titles(shown, now);
        changed
    }

    /// Has `question` counted for the page `content`, once no other count is under way.
    pub(super) fn count(&mut self, content: &WorkbenchContentId, question: Question, now: Instant) {
        if self.count_at.is_some_and(|at| now < at) {
            return;
        }
        if self.counting.is_none()
            && let Some((origin, wake)) = &self.origin
        {
            self.counting = origin
                .usage_lane(Arc::clone(wake))
                .ok()
                .map(|lane| Counting { lane, page: None });
        }
        let Some(counting) = &mut self.counting else {
            self.count_at = Some(now + COUNT_AGAIN);
            return;
        };
        if counting.lane.idle() && counting.lane.submit(Job::Count(Box::new(question))) {
            counting.page = Some(content.clone());
        }
    }

    /// The count that is done, and the page it is for.
    pub(super) fn counted(&mut self, now: Instant) -> Option<(WorkbenchContentId, Counted)> {
        let counting = self.counting.as_mut()?;
        if let Some(Reply::Counted(counted)) = counting.lane.take() {
            return Some((counting.page.take()?, *counted));
        }
        if counting.lane.failed() {
            self.counting = None;
            self.count_at = Some(now + COUNT_AGAIN);
        }
        None
    }

    /// When a machine is to be asked again, or to be counted for again.
    pub(super) fn wake(&self) -> Option<Instant> {
        self.reports
            .turns()
            .map(|(_, at)| at)
            .chain(self.count_at.filter(|_| self.counting.is_none()))
            .min()
    }

    pub(super) fn request_stop(&mut self) {
        for lane in self.lanes() {
            lane.request_stop();
        }
    }

    pub(super) fn stop_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.lanes()
            .map(|lane| lane.stop_before(deadline))
            .fold(Ok(()), io::Result::and)
    }

    fn lanes(&mut self) -> impl Iterator<Item = &mut Box<dyn UsageLane>> {
        self.asking
            .iter_mut()
            .map(|asking| &mut asking.lane)
            .chain(self.counting.iter_mut().map(|counting| &mut counting.lane))
    }

    /// Takes the answers that came. Whether one of them changes what a page shows.
    fn read_answers(&mut self, now: Instant) -> bool {
        let mut changed = false;
        for asking in &mut self.asking {
            let outcome = match asking.lane.take() {
                Some(Reply::Answered(result)) => result.map(|result| result.outcome),
                _ if asking.asked.is_some() && asking.lane.failed() => None,
                _ => continue,
            };
            match asking.asked.take() {
                Some(Asked::Report) => {
                    if matches!(outcome, Some(UsageOutcome::Answered { .. })) {
                        self.titles.retry();
                    }
                    changed |= self.reports.settle(&asking.machine, outcome, now);
                }
                Some(Asked::Titles(keys)) => {
                    let titles = outcome.and_then(titles);
                    changed |= titles.is_some();
                    self.titles.settle(keys, titles);
                }
                None => {}
            }
        }
        // A machine that is gone is asked no longer; a lane that ended gives way to another.
        self.asking.retain(|asking| {
            let mut readings = self.reports.readings().iter();
            !asking.lane.failed() && readings.any(|reading| reading.machine == asking.machine)
        });
        changed
    }

    /// Asks the machines whose turn it is. Whether one that cannot be asked changes what a page says.
    fn ask_reports(&mut self, now: Now<'_>) -> bool {
        // Without a connection there is nobody to ask, which the status line says.
        let Some(capabilities) = self
            .origin
            .as_ref()
            .and_then(|(origin, _)| origin.session_capabilities())
        else {
            return false;
        };
        let serves = capabilities.contains(WORKBENCH_USAGE);
        let mut changed = false;
        for (machine, known) in self.reports.due(now.clock.now()) {
            let asked = serves && {
                let offsets = self.offsets(now);
                let question = UsageQuestion::Report { offsets, known };
                self.submit(&machine, question, Asked::Report, now)
            };
            if asked {
                self.reports.note_asked(&machine);
                continue;
            }
            let outcome = (!serves).then(|| UsageOutcome::Failed {
                machines: Vec::new(),
                reason: UsageFailure::Unsupported,
            });
            changed |= self.reports.settle(&machine, outcome, now.clock.now());
        }
        changed
    }

    /// Asks for the titles of those of `shown` nobody asked for, each machine one question at a time.
    fn ask_titles(&mut self, shown: &[&Member], now: Now<'_>) {
        let asked = |machine: &WorkbenchPlacement| {
            self.asking.iter().any(|asking| {
                asking.machine == *machine && matches!(asking.asked, Some(Asked::Titles(_)))
            })
        };
        let machines = self.reports.readings().iter();
        let machines: Vec<WorkbenchPlacement> = machines
            .map(|reading| reading.machine.clone())
            .filter(|machine| !asked(machine))
            .collect();
        for machine in machines {
            let question = self.titles.question(&machine, shown.iter().copied());
            if let Some((question, keys)) = question
                && !self.submit(&machine, question, Asked::Titles(keys.clone()), now)
            {
                self.titles.settle(keys, None);
            }
        }
    }

    /// Hands `question` to a lane of `machine` that has nothing to do, a new one when it has none.
    /// Whether it is on its way.
    fn submit(
        &mut self,
        machine: &WorkbenchPlacement,
        question: UsageQuestion,
        asked: Asked,
        now: Now<'_>,
    ) -> bool {
        let (Some((origin, wake)), Some(session)) = (&self.origin, &self.session) else {
            return false;
        };
        let Ok(request_id) = origin.request_id() else {
            return false;
        };
        let request = UsageRequest {
            protocol_version: ProtocolVersion,
            request_id,
            session_id: session.clone(),
            action: UsageAction::Ask {
                machine: machine.clone(),
                question,
            },
        };
        let at = self
            .asking
            .iter()
            .position(|asking| asking.machine == *machine && asking.asked.is_none());
        let at = match at {
            Some(at) => at,
            None => {
                let Ok(lane) = origin.usage_lane(Arc::clone(wake)) else {
                    return false;
                };
                self.asking.push(Asking {
                    machine: machine.clone(),
                    lane,
                    asked: None,
                });
                self.asking.len() - 1
            }
        };
        let asking = &mut self.asking[at];
        let deadline = now.clock.now() + ANSWER;
        let sent = asking.lane.submit(Job::Ask { request, deadline });
        if sent {
            asking.asked = Some(asked);
        }
        sent
    }

    /// How far this computer's clock was from UTC. Looking that up takes a while, and it changes on
    /// few days.
    fn offsets(&mut self, now: Now<'_>) -> Vec<UsageOffset> {
        let hour = now.unix / HOUR_MILLISECONDS;
        match &self.offsets {
            Some((known, offsets)) if *known == hour => offsets.clone(),
            _ => {
                let offsets = clock_offsets(now.local, now.unix);
                self.offsets = Some((hour, offsets.clone()));
                offsets
            }
        }
    }
}

fn titles(outcome: UsageOutcome) -> Option<Vec<Option<String>>> {
    match outcome {
        UsageOutcome::Answered { answer, .. } => match *answer {
            UsageAnswer::Titles { titles } => Some(titles),
            _ => None,
        },
        UsageOutcome::Failed { .. } => None,
    }
}
