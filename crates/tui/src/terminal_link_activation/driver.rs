//! The UI-thread owner of link activation: one admitted job at a time, never queued behind another,
//! run by a lane that the Session's origin opens, and the notice its outcome leaves, or the web
//! address a click leaves for the Open Link box. The native lane reads the clicked cell afresh and
//! runs the one effect; a host without one answers every job as unavailable.

use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::WebContentUrl;
use std::{io, ops::Range, rc::Rc, time::Duration};

use crate::link_opening::LinkOpening;
use crate::{
    terminal_content::SnapshotMember, terminal_link_activation::PaintedLinkSource, time::Clock,
};

const JOB_BUDGET: Duration = Duration::from_secs(5);
const NOTICE_FOR: Duration = Duration::from_secs(3);

/// The immediate single-flight admission result returned to the pointer owner.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Admission {
    Accepted,
    Busy,
    Unavailable,
}

/// The localized terminal outcome that remains visible after one admitted click.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Notice {
    Opened,
    Handled,
    NoLink,
    Failed,
    Unknown,
    Unsupported,
}

/// How one admitted job ended.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Outcome {
    /// The notice it leaves on the status line.
    Notice(Notice),
    /// No plugin takes the clicked web address and it opens in Orchbee, so the window offers it in
    /// the Open Link box.
    LinkBox(WebContentUrl),
}

impl From<Notice> for Outcome {
    fn from(notice: Notice) -> Self {
        Self::Notice(notice)
    }
}

/// One admitted job.
#[derive(Clone)]
pub enum Job {
    Click(Box<Click>),
    /// The system browser opens `url` before `deadline`: the Open Link box's other way.
    Browser {
        url: WebContentUrl,
        deadline: Instant,
    },
}

/// One admitted click: the painted cell it hit, where a web address no plugin takes goes, and the
/// deadline by which its lane ends it.
#[derive(Clone)]
pub struct Click {
    pub source: PaintedLinkSource,
    pub column: u16,
    pub row: u64,
    pub viewport: Range<u64>,
    pub web: WebRoute,
    pub deadline: Instant,
}

/// Where a clicked web address that no plugin takes goes.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WebRoute {
    /// The link setting; `None` while the Session's Server offers no web pages, so every address
    /// opens in the system browser.
    pub opening: Option<LinkOpening>,
    /// Whether the clicked terminal runs on another machine than this computer.
    pub remote: bool,
    /// Whether this window's host opens addresses in a system browser, as one over SSH does not.
    pub browser: bool,
}

impl WebRoute {
    /// Whether `url` opens in Orchbee rather than the system browser.
    pub fn in_orchbee(self, url: &str) -> bool {
        self.opening
            .is_some_and(|opening| opening.in_orchbee(url, self.remote))
    }

    /// Whether some web address may open in Orchbee: the Server offers web pages, and the setting
    /// sends one there, or the terminal runs on another machine, whose local addresses always do.
    pub fn reaches_orchbee(self) -> bool {
        self.opening
            .is_some_and(|opening| opening != LinkOpening::SystemBrowser || self.remote)
    }
}

/// Opens the lanes that run one Session's link activations.
pub trait LinkLaneOrigin {
    /// Opens a lane.
    fn link_lane(&self) -> io::Result<Box<dyn LinkLane>>;
}

/// Why a lane did not take a job.
pub enum Refusal {
    /// The last job is still queued.
    Busy,
    /// The lane ended; the next job opens another.
    Ended,
}

/// The lane that runs one job at a time and answers each with its outcome.
pub trait LinkLane {
    /// Queues `job` without waiting.
    fn send(&self, job: Job) -> Result<(), Refusal>;
    /// The next outcome, once one is ready.
    fn take_outcome(&self) -> Option<Outcome>;
    /// Whether the lane ended, with or without an outcome.
    fn finished(&self) -> bool;
    /// Asks the lane to end without waiting; an activation in flight is abandoned.
    fn interrupt(&mut self);
    /// Process exit: ends the lane and waits for it until `deadline`.
    fn stop_before(&mut self, deadline: Instant) -> io::Result<()>;
    /// Ends the lane and returns once it has stopped.
    fn close(self: Box<Self>);
}

/// UI-thread owner for one bounded worker lane, its admission bit, and expiring notice.
pub struct Driver {
    clock: Clock,
    origin: Option<Rc<dyn LinkLaneOrigin>>,
    lane: Option<Box<dyn LinkLane>>,
    inflight: bool,
    /// The terminal of the click in flight.
    clicked: Option<SnapshotMember>,
    notice: Option<(Notice, Instant)>,
    /// The web address a click left for the Open Link box, and its terminal.
    link_box: Option<(SnapshotMember, WebContentUrl)>,
}

impl Driver {
    /// Create an inactive owner using the session's monotonic operation clock.
    pub(crate) fn new(clock: Clock) -> Self {
        Self {
            clock,
            origin: None,
            lane: None,
            inflight: false,
            clicked: None,
            notice: None,
            link_box: None,
        }
    }

    /// Replace the reconnect origin after joining and clearing any older lane.
    pub(crate) fn set_origin(&mut self, origin: Rc<dyn LinkLaneOrigin>) {
        self.close();
        self.origin = Some(origin);
    }

    /// Stop admission, interrupt waits, join the owned lane, and clear transient state.
    pub(crate) fn close(&mut self) {
        if let Some(lane) = self.lane.take() {
            lane.close();
        }
        self.origin = None;
        self.inflight = false;
        self.clicked = None;
        self.notice = None;
        self.link_box = None;
    }

    /// Admit one exact painted cell without queueing behind an in-flight job; a web address no
    /// plugin takes goes where `web` says.
    pub(crate) fn admit(
        &mut self,
        source: PaintedLinkSource,
        (local_column, local_row): (u16, u16),
        web: WebRoute,
    ) -> Admission {
        if self.inflight {
            return Admission::Busy;
        }
        let Some((column, row)) = source.rows.point(local_column, local_row) else {
            return Admission::Unavailable;
        };
        let Some(deadline) = self.clock.now().checked_add(JOB_BUDGET) else {
            return Admission::Unavailable;
        };
        let Some(viewport_end) = source
            .rows
            .start_row
            .checked_add(u64::from(source.rows.row_count))
        else {
            return Admission::Unavailable;
        };
        let member = source.member.clone();
        let job = Job::Click(Box::new(Click {
            viewport: source.rows.start_row..viewport_end.min(source.rows.total_rows),
            source,
            column,
            row,
            web,
            deadline,
        }));
        let admission = self.send(job);
        if admission == Admission::Accepted {
            self.clicked = Some(member);
        }
        admission
    }

    /// Admit opening `url` in the system browser without queueing behind an in-flight job.
    pub(crate) fn admit_browser(&mut self, url: WebContentUrl) -> Admission {
        if self.inflight {
            return Admission::Busy;
        }
        let Some(deadline) = self.clock.now().checked_add(JOB_BUDGET) else {
            return Admission::Unavailable;
        };
        self.send(Job::Browser { url, deadline })
    }

    fn send(&mut self, job: Job) -> Admission {
        let Some(origin) = self.origin.clone() else {
            return Admission::Unavailable;
        };
        if self.lane.is_none() {
            let Ok(lane) = origin.link_lane() else {
                return Admission::Unavailable;
            };
            self.lane = Some(lane);
        }
        let Some(lane) = self.lane.as_ref() else {
            return Admission::Unavailable;
        };
        match lane.send(job) {
            Ok(()) => {
                self.inflight = true;
                self.clicked = None;
                self.notice = None;
                Admission::Accepted
            }
            Err(Refusal::Busy) => Admission::Busy,
            Err(Refusal::Ended) => {
                self.lane.take();
                Admission::Unavailable
            }
        }
    }

    /// Drain at most one outcome and expire its notice; returns whether the UI must redraw.
    pub(crate) fn tick(&mut self) -> bool {
        let now = self.clock.now();
        let mut changed = false;
        if let Some(result) = self.lane.as_ref().and_then(|lane| lane.take_outcome()) {
            self.inflight = false;
            let clicked = self.clicked.take();
            match (result, clicked) {
                (Outcome::LinkBox(url), Some(member)) => self.link_box = Some((member, url)),
                (Outcome::LinkBox(_), None) => {
                    self.notice = now
                        .checked_add(NOTICE_FOR)
                        .map(|until| (Notice::Failed, until));
                }
                (Outcome::Notice(notice), _) => {
                    self.notice = now.checked_add(NOTICE_FOR).map(|until| (notice, until));
                }
            }
            changed = true;
        }
        if self.lane.as_ref().is_some_and(|lane| lane.finished()) {
            self.lane.take();
            if self.inflight {
                self.inflight = false;
                self.clicked = None;
                self.notice = now
                    .checked_add(NOTICE_FOR)
                    .map(|until| (Notice::Unknown, until));
                changed = true;
            }
        }
        if self.notice.is_some_and(|(_, until)| now >= until) {
            self.notice = None;
            changed = true;
        }
        changed
    }

    /// Whether the lane still looks up a clicked cell in the text it was painted with.
    pub(crate) const fn looks_up_click(&self) -> bool {
        self.clicked.is_some()
    }

    /// Return the unexpired outcome notice without changing lane state.
    pub(crate) fn notice(&self) -> Option<Notice> {
        self.notice
            .filter(|(_, until)| self.clock.now() < *until)
            .map(|(notice, _)| notice)
    }

    /// Retire an older completed-job notice before a newer synchronous
    /// admission failure is published by the UI owner.
    pub(crate) fn clear_notice(&mut self) {
        self.notice = None;
    }

    /// The web address a click left for the Open Link box, and its terminal, once.
    pub(crate) fn take_link_box(&mut self) -> Option<(SnapshotMember, WebContentUrl)> {
        self.link_box.take()
    }

    #[cfg(test)]
    pub(crate) fn set_notice_for_test(&mut self, notice: Notice) {
        self.notice = self
            .clock
            .now()
            .checked_add(NOTICE_FOR)
            .map(|until| (notice, until));
    }
}

impl Driver {
    /// Process exit: asks the lane thread to stop without waiting.
    pub(crate) fn request_stop(&mut self) {
        if let Some(lane) = &mut self.lane {
            lane.interrupt();
        }
    }

    /// Process exit: observes the lane thread's end against the shared deadline.
    pub(crate) fn stop_before(&mut self, deadline: Instant) -> std::io::Result<()> {
        self.lane
            .as_mut()
            .map_or(Ok(()), |lane| lane.stop_before(deadline))
    }
}
impl Drop for Driver {
    fn drop(&mut self) {
        self.request_stop();
    }
}

#[cfg(test)]
mod tests;
