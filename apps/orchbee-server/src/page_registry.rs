//! The Session's page registry and its page host: which Desktop process hosts the Session's pages
//! and whether a Desktop shows the Session, how each live page stands and what operates it, and
//! the page operations that wait for the page host or run there. Its states and the events that
//! change them are explicit, and the caller passes the time, the live pages and the profiles being
//! deleted, the Agent switch and whether a departed Desktop still runs, so every order of events has
//! one answer. No lock, transport, process or clock read happens here.

mod leave;

pub(crate) use leave::{LeaveGate, LeaveTurn};

use orchbee_workbench_protocol::{
    DesktopPresence, MAXIMUM_PAGE_HOST_OPERATIONS, MAXIMUM_PAGE_TIMEOUT_MS,
    MAXIMUM_REGISTERED_PAGES, PageHostDeparture, PageHostFailure, PageHostInbox, PageHostOperation,
    PageOperation, PageOperationFailure, PageOperationOutcome, PageOperator, PageRaised,
    PageRegistry, PageState, PeekPage, RegisteredPage, WebContentAddress, WebContentProfile,
    WebContentTitle, WorkbenchBrowserProfileId, WorkbenchContentId, WorkbenchPlacement,
    WorkbenchRequestId, WorkbenchRevision,
};
use std::{
    collections::{BTreeMap, BTreeSet, VecDeque},
    num::NonZeroU64,
    time::{Duration, Instant},
};

/// How long a page shows its operator after the operator's last operation there ended.
const OPERATOR_LINGER: Duration = Duration::from_secs(3);
/// How long past the timeout it handed over the Server waits for the page host's answer.
const ANSWER_GRACE: Duration = Duration::from_secs(1);
/// How often the Server asks again whether a Desktop that left for another Session still runs.
const DEPARTED_RECHECK: Duration = Duration::from_secs(5);
/// The least time between two commits of what a page of the layout shows.
const UPDATE_INTERVAL: Duration = Duration::from_secs(1);
/// The most page operations the Server holds at once, waiting or handed over, and the most
/// commands whose leave checks it holds.
const MAXIMUM_OPERATIONS: usize = 256;

/// A Desktop's main process: its ID with its start time, so that a later process reusing the ID
/// is another one.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct DesktopProcess {
    pub(crate) pid: u32,
    pub(crate) started: u64,
}

/// The machine and profile a page loads with; another one of either makes a new instance of it.
pub(crate) type Instance = (WorkbenchPlacement, WebContentProfile);

/// A page the Session holds now: one of the layout, or with `peek` a Desktop window's Peek page.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct LivePage {
    pub(crate) instance: Instance,
    pub(crate) peek: Option<PeekPage>,
}

pub(crate) type LivePages = BTreeMap<WorkbenchContentId, LivePage>;

/// The attach stream of a page host: its connection and the request that opened it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct HostStream {
    pub(crate) connection: NonZeroU64,
    pub(crate) request_id: WorkbenchRequestId,
    /// Whether the connection reads the address of a file: one that does not would refuse the
    /// whole inbox for an operation that names one.
    pub(crate) local_pages: bool,
}

/// The moment an event happens: the time, and whether the Agent switch lets Agents use pages.
#[derive(Clone, Copy, Debug)]
pub(crate) struct At {
    pub(crate) now: Instant,
    pub(crate) agent_pages: bool,
}

/// A page operation to run: its page, its operator, whether it came from an Agent through the
/// Session API, and when its timeout ends.
#[derive(Clone, Debug)]
pub(crate) struct Submission {
    pub(crate) content_id: WorkbenchContentId,
    pub(crate) operator: PageOperator,
    pub(crate) operation: PageOperation,
    pub(crate) agent: bool,
    pub(crate) deadline: Instant,
}

/// How a page operation ended, and what the page raised while it ran.
pub(crate) type Ended = (PageOperationOutcome, Vec<PageRaised>);

/// The Server's name for a page operation it holds, or for a command's leave checks.
pub(crate) type Ticket = u64;

/// What a page of the layout shows now, as its page host reports it; an absent field stays.
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub(crate) struct PageUpdate {
    pub(crate) address: Option<WebContentAddress>,
    pub(crate) title: Option<WebContentTitle>,
}

impl PageUpdate {
    /// `later` over this one, field by field.
    fn then(self, later: Self) -> Self {
        Self {
            address: later.address.or(self.address),
            title: later.title.or(self.title),
        }
    }
}

/// When what the page host reports a page shows commits.
#[derive(Debug, Eq, PartialEq)]
pub(crate) enum UpdateTurn {
    /// Now, with what waited for the page's turn before it.
    Now(PageUpdate),
    /// Within [`UPDATE_INTERVAL`] of the page's last commit: it waits for
    /// [`Registry::due_updates`].
    Held,
    /// No page of the layout has that identity.
    NoPage,
}

/// Who hosts the Session's pages.
#[derive(Debug)]
enum Host {
    /// No page host is attached. `departed` is the Desktop whose page host left for another
    /// Session, while it may still run; `ended` is the attach stream that left last, which
    /// attaches no more.
    Detached {
        departed: Option<Departed>,
        ended: Option<HostStream>,
    },
    Attached {
        stream: HostStream,
        desktop: Option<DesktopProcess>,
    },
}

#[derive(Debug)]
struct Departed {
    desktop: DesktopProcess,
    running: bool,
    checked: Instant,
}

/// What the page host last reported about a page, for the instance it had then.
#[derive(Debug)]
struct Reported {
    instance: Instance,
    state: PageState,
    confirms_leaving: bool,
    debug_connection: bool,
}

/// The operator a page shows: while an operation of its runs there, and until `until` after.
#[derive(Debug)]
struct Mark {
    operator: PageOperator,
    until: Option<Instant>,
}

#[derive(Debug, Default)]
struct Page {
    reported: Option<Reported>,
    mark: Option<Mark>,
    /// When what the page shows was last committed, and what waits for the next commit.
    updated: Option<Instant>,
    held: Option<PageUpdate>,
}

#[derive(Debug)]
enum Stage {
    Waiting,
    /// Handed to the page host as `operation_id` for the page's `instance`, with what remained
    /// of the timeout then.
    Dispatched {
        operation_id: WorkbenchRequestId,
        timeout_ms: u32,
        instance: Instance,
    },
    Ended(Ended),
}

#[derive(Debug)]
struct Operation {
    submission: Submission,
    stage: Stage,
}

#[derive(Debug)]
pub(crate) struct Registry {
    host: Host,
    /// Whether a Desktop window shows the Session.
    desktop_shown: bool,
    live: LivePages,
    /// The commit count the live pages were read at.
    live_seen: Option<u64>,
    pages: BTreeMap<WorkbenchContentId, Page>,
    operations: BTreeMap<Ticket, Operation>,
    leaves: BTreeMap<Ticket, leave::Leave>,
    reloads: VecDeque<leave::Reload>,
    withdrawn: VecDeque<leave::Withdrawn>,
    next_ticket: Ticket,
    /// The high half of each identity the page host is handed, the Server's own, and the count of
    /// those handed over below it, so an answer meant for an earlier Server never names a later
    /// one.
    dispatch_prefix: u64,
    dispatched: u64,
    inbox_revision: u64,
    /// The named profiles being deleted, which the page host clears.
    profile_clears: Vec<WorkbenchBrowserProfileId>,
    /// Whether the Agent switch let Agents use pages at the last event.
    agent_pages: bool,
    published: Option<(DesktopPresence, Vec<RegisteredPage>)>,
    revision: u64,
    changed: bool,
}

impl Registry {
    /// An empty registry whose operation identities start with `dispatch_prefix`.
    pub(crate) fn new(dispatch_prefix: u64) -> Self {
        Self {
            host: Host::Detached {
                departed: None,
                ended: None,
            },
            desktop_shown: false,
            live: LivePages::new(),
            live_seen: None,
            pages: BTreeMap::new(),
            operations: BTreeMap::new(),
            leaves: BTreeMap::new(),
            reloads: VecDeque::new(),
            withdrawn: VecDeque::new(),
            next_ticket: 1,
            dispatch_prefix,
            dispatched: 0,
            inbox_revision: 1,
            profile_clears: Vec::new(),
            agent_pages: true,
            published: None,
            revision: 0,
            changed: false,
        }
    }

    /// Whether anything a reader or the page host reads changed since the last call.
    pub(crate) fn take_changed(&mut self) -> bool {
        std::mem::take(&mut self.changed)
    }

    /// The commit count the live pages were last read at.
    pub(crate) const fn live_seen(&self) -> Option<u64> {
        self.live_seen
    }

    /// The Session holds `live` pages now, read at the commit count `seen`. A page that left
    /// takes what the registry knew of it along, and one that runs as another instance keeps no
    /// report of the earlier one.
    pub(crate) fn live(&mut self, live: LivePages, seen: Option<u64>, at: At) {
        self.live_seen = seen;
        if live != self.live {
            self.live = live;
            self.changed = true;
        }
        let current = &self.live;
        self.pages.retain(|content_id, page| {
            let Some(live) = current.get(content_id) else {
                return false;
            };
            if page
                .reported
                .as_ref()
                .is_some_and(|reported| reported.instance != live.instance)
            {
                page.reported = None;
            }
            true
        });
        self.settle(at);
    }

    /// The Session's named profiles being deleted now, read with the live pages.
    pub(crate) fn profile_clears(&mut self, clears: Vec<WorkbenchBrowserProfileId>) {
        if clears != self.profile_clears {
            self.profile_clears = clears;
            self.inbox_revision += 1;
            self.changed = true;
        }
    }

    /// Whether a Desktop window shows the Session now. What that ends waits for the next event or
    /// [`Self::maintain`], which a change brings at once.
    pub(crate) fn desktop_views(&mut self, shown: bool) {
        if self.desktop_shown != shown {
            self.desktop_shown = shown;
            self.changed = true;
        }
    }

    /// Makes `stream` the page host, run by `desktop`, and answers its inbox: again for the stream
    /// that is the page host, `busy` while another is, and `not-attached` for the stream that
    /// left last.
    pub(crate) fn attach(
        &mut self,
        stream: HostStream,
        desktop: Option<DesktopProcess>,
        at: At,
    ) -> Result<PageHostInbox, PageHostFailure> {
        match &self.host {
            Host::Attached {
                stream: current, ..
            } if *current == stream => {}
            Host::Attached { .. } => return Err(PageHostFailure::Busy),
            Host::Detached {
                ended: Some(ended), ..
            } if *ended == stream => return Err(PageHostFailure::NotAttached),
            Host::Detached { .. } => {
                self.host = Host::Attached { stream, desktop };
                self.changed = true;
                self.settle(at);
            }
        }
        Ok(self.inbox())
    }

    /// Whether `connection` is the page host's.
    pub(crate) fn hosts(&self, connection: NonZeroU64) -> bool {
        matches!(&self.host, Host::Attached { stream, .. } if stream.connection == connection)
    }

    /// The page host of `connection` leaves, for `departure`, or without one when its stream or
    /// connection ended. A Desktop that switched Sessions is recorded with its process; the
    /// operations handed over end as their kind requires. Answers whether it was the page host.
    pub(crate) fn detach(
        &mut self,
        connection: NonZeroU64,
        departure: Option<PageHostDeparture>,
        at: At,
    ) -> bool {
        let Host::Attached { stream, desktop } = &self.host else {
            return false;
        };
        if stream.connection != connection {
            return false;
        }
        let departed = match (departure, desktop) {
            (Some(PageHostDeparture::SessionSwitched), Some(desktop)) => Some(Departed {
                desktop: *desktop,
                running: true,
                checked: at.now,
            }),
            _ => None,
        };
        self.host = Host::Detached {
            departed,
            ended: Some(stream.clone()),
        };
        self.changed = true;
        for page in self.pages.values_mut() {
            page.reported = None;
        }
        self.leave_host_left();
        for operation in self.operations.values_mut() {
            if matches!(operation.stage, Stage::Dispatched { .. }) {
                // A read changed nothing and runs again for the next page host; an action may have
                // run, so it is never run again.
                operation.stage = if operation.submission.operation.reads() {
                    Stage::Waiting
                } else {
                    Stage::Ended((
                        PageOperationOutcome::failed(PageOperationFailure::OutcomeUnknown),
                        Vec::new(),
                    ))
                };
                if let Some(mark) = self
                    .pages
                    .get_mut(&operation.submission.content_id)
                    .and_then(|page| page.mark.as_mut())
                {
                    mark.until = Some(at.now + OPERATOR_LINGER);
                }
                self.inbox_revision += 1;
            }
        }
        self.settle(at);
        true
    }

    /// The page host's attach stream `stream` closed: when it is the page host's, it left.
    pub(crate) fn stream_ended(&mut self, stream: &HostStream, at: At) -> bool {
        match &self.host {
            Host::Attached {
                stream: current, ..
            } if current == stream => self.detach(stream.connection, None, at),
            _ => false,
        }
    }

    /// Records what the page host of `connection` reports about the page `content_id` now.
    pub(crate) fn report(
        &mut self,
        connection: NonZeroU64,
        content_id: &WorkbenchContentId,
        state: PageState,
        confirms_leaving: bool,
        debug_connection: bool,
    ) -> Result<(), PageHostFailure> {
        if !self.hosts(connection) {
            return Err(PageHostFailure::NotAttached);
        }
        let live = self
            .live
            .get(content_id)
            .ok_or(PageHostFailure::ContentUnavailable)?;
        let reported = Reported {
            instance: live.instance.clone(),
            state,
            confirms_leaving,
            debug_connection,
        };
        let page = self.pages.entry(content_id.clone()).or_default();
        let same = page.reported.as_ref().is_some_and(|current| {
            current.instance == reported.instance
                && current.state == reported.state
                && current.confirms_leaving == reported.confirms_leaving
                && current.debug_connection == reported.debug_connection
        });
        if !same {
            page.reported = Some(reported);
            self.changed = true;
        }
        Ok(())
    }

    /// Ends the operation `operation_id` handed to the page host of `connection` with `outcome`.
    /// An outcome the operation cannot end with leaves an action's unknown and fails a read.
    pub(crate) fn answer(
        &mut self,
        connection: NonZeroU64,
        operation_id: &WorkbenchRequestId,
        outcome: PageOperationOutcome,
        raised: Vec<PageRaised>,
        at: At,
    ) -> Result<(), PageHostFailure> {
        if !self.hosts(connection) {
            return Err(PageHostFailure::NotAttached);
        }
        let operation = self
            .operations
            .values_mut()
            .find(|operation| {
                matches!(&operation.stage, Stage::Dispatched { operation_id: id, .. } if id == operation_id)
            })
            .ok_or(PageHostFailure::EntryUnavailable)?;
        let operation_kind = &operation.submission.operation;
        let outcome = if operation_kind.admits(&outcome) {
            outcome
        } else if operation_kind.reads() {
            PageOperationOutcome::failed(PageOperationFailure::Unavailable)
        } else {
            PageOperationOutcome::failed(PageOperationFailure::OutcomeUnknown)
        };
        let content_id = operation.submission.content_id.clone();
        operation.stage = Stage::Ended((outcome, raised));
        self.handed_back(&content_id, at.now);
        self.settle(at);
        Ok(())
    }

    /// Holds `submission` until it runs or ends: a page no layout or Peek holds, or one more than
    /// the Server holds, answers at once.
    pub(crate) fn submit(
        &mut self,
        submission: Submission,
        at: At,
    ) -> Result<Ticket, PageOperationFailure> {
        if !self.live.contains_key(&submission.content_id) {
            return Err(PageOperationFailure::ContentUnavailable);
        }
        if self.operations.len() >= MAXIMUM_OPERATIONS {
            return Err(PageOperationFailure::Unavailable);
        }
        let ticket = self.next_ticket;
        self.next_ticket += 1;
        self.operations.insert(
            ticket,
            Operation {
                submission,
                stage: Stage::Waiting,
            },
        );
        self.settle(at);
        Ok(ticket)
    }

    /// How the operation `ticket` ended, once it did; the registry forgets it then. An unknown
    /// ticket ended as unavailable.
    pub(crate) fn poll(&mut self, ticket: Ticket, at: At) -> Option<Ended> {
        self.settle(at);
        match self
            .operations
            .get(&ticket)
            .map(|operation| &operation.stage)
        {
            None => Some((
                PageOperationOutcome::failed(PageOperationFailure::Unavailable),
                Vec::new(),
            )),
            Some(Stage::Ended(_)) => match self.operations.remove(&ticket) {
                Some(Operation {
                    stage: Stage::Ended(ended),
                    ..
                }) => Some(ended),
                _ => None,
            },
            Some(Stage::Waiting | Stage::Dispatched { .. }) => None,
        }
    }

    /// Forgets the operation `ticket`, whose caller left; one handed over leaves the inbox.
    pub(crate) fn abandon(&mut self, ticket: Ticket, at: At) {
        let Some(operation) = self.operations.remove(&ticket) else {
            return;
        };
        if matches!(operation.stage, Stage::Dispatched { .. }) {
            self.handed_back(&operation.submission.content_id, at.now);
        }
        self.settle(at);
    }

    /// Ends what is due at `at` and answers when something is due next.
    pub(crate) fn maintain(&mut self, at: At) -> Option<Instant> {
        self.settle(at);
        for page in self.pages.values_mut() {
            if page
                .mark
                .as_ref()
                .is_some_and(|mark| mark.until.is_some_and(|until| until <= at.now))
            {
                page.mark = None;
                self.changed = true;
            }
        }
        let operations = self
            .operations
            .values()
            .filter_map(|operation| match operation.stage {
                Stage::Waiting => Some(operation.submission.deadline),
                Stage::Dispatched { .. } => Some(operation.submission.deadline + ANSWER_GRACE),
                Stage::Ended(_) => None,
            });
        let pages = self.pages.values().flat_map(|page| {
            let mark = page.mark.as_ref().and_then(|mark| mark.until);
            let held = page
                .held
                .as_ref()
                .and(page.updated)
                .map(|updated| updated + UPDATE_INTERVAL);
            mark.into_iter().chain(held)
        });
        let departed = match &self.host {
            Host::Detached {
                departed: Some(departed),
                ..
            } if departed.running => Some(departed.checked + DEPARTED_RECHECK),
            _ => None,
        };
        operations
            .chain(pages)
            .chain(departed)
            .chain(self.leave_deadline())
            .min()
    }

    /// The Desktop that left for another Session, when it is time to ask whether it still runs.
    pub(crate) fn departed_due(&self, now: Instant) -> Option<DesktopProcess> {
        match &self.host {
            Host::Detached {
                departed: Some(departed),
                ..
            } if departed.running && departed.checked + DEPARTED_RECHECK <= now => {
                Some(departed.desktop)
            }
            _ => None,
        }
    }

    /// Whether the Desktop `desktop` that left for another Session still runs, asked at `at`.
    pub(crate) fn departed_checked(&mut self, desktop: DesktopProcess, running: bool, at: At) {
        if let Host::Detached {
            departed: Some(departed),
            ..
        } = &mut self.host
            && departed.desktop == desktop
        {
            departed.checked = at.now;
            if departed.running != running {
                departed.running = running;
                self.changed = true;
            }
        }
        self.settle(at);
    }

    /// Takes what the page host reports the page `content_id` of the layout shows, and answers
    /// when it commits.
    pub(crate) fn page_update(
        &mut self,
        content_id: &WorkbenchContentId,
        update: PageUpdate,
        now: Instant,
    ) -> UpdateTurn {
        if !self
            .live
            .get(content_id)
            .is_some_and(|live| live.peek.is_none())
        {
            return UpdateTurn::NoPage;
        }
        let page = self.pages.entry(content_id.clone()).or_default();
        let update = page.held.take().unwrap_or_default().then(update);
        if page
            .updated
            .is_some_and(|updated| now < updated + UPDATE_INTERVAL)
        {
            page.held = Some(update);
            return UpdateTurn::Held;
        }
        page.updated = Some(now);
        UpdateTurn::Now(update)
    }

    /// The updates whose turn came, to commit now.
    pub(crate) fn due_updates(&mut self, now: Instant) -> Vec<(WorkbenchContentId, PageUpdate)> {
        let mut due = Vec::new();
        for (content_id, page) in &mut self.pages {
            if page
                .updated
                .is_none_or(|updated| updated + UPDATE_INTERVAL <= now)
                && let Some(update) = page.held.take()
            {
                page.updated = Some(now);
                due.push((content_id.clone(), update));
            }
        }
        due
    }

    /// Whether a Desktop runs the Session's pages: one hosts them or shows the Session, or the
    /// one that left for another Session still runs.
    fn presence(&self) -> DesktopPresence {
        match &self.host {
            Host::Attached { .. } => DesktopPresence::Running,
            Host::Detached { .. } if self.desktop_shown => DesktopPresence::Running,
            Host::Detached {
                departed: Some(departed),
                ..
            } if departed.running => DesktopPresence::Elsewhere,
            Host::Detached { .. } => DesktopPresence::NotRunning,
        }
    }

    /// The registry as readers read it, with a revision that advances on each change.
    pub(crate) fn publish(&mut self, now: Instant) -> PageRegistry {
        let desktop = self.presence();
        let pages = self
            .live
            .iter()
            .take(MAXIMUM_REGISTERED_PAGES)
            .map(|(content_id, live)| {
                let page = self.pages.get(content_id);
                let reported = page
                    .and_then(|page| page.reported.as_ref())
                    .filter(|reported| reported.instance == live.instance);
                let state = match (desktop, reported) {
                    (DesktopPresence::Running, Some(reported)) => reported.state.clone(),
                    (DesktopPresence::Running, None) => PageState::Placed {},
                    _ => PageState::WaitingForDesktop {},
                };
                let operator = page
                    .and_then(|page| page.mark.as_ref())
                    .filter(|mark| mark.until.is_none_or(|until| now < until))
                    .map(|mark| mark.operator.clone());
                RegisteredPage {
                    content_id: content_id.clone(),
                    confirms_leaving: reported.is_some_and(|reported| reported.confirms_leaving),
                    debug_connection: reported.is_some_and(|reported| reported.debug_connection),
                    operator,
                    peek: live.peek.clone(),
                    state,
                }
            })
            .collect::<Vec<_>>();
        let current = (desktop, pages);
        if self.published.as_ref() != Some(&current) {
            self.revision += 1;
            self.published = Some(current.clone());
        }
        let (desktop, pages) = current;
        PageRegistry {
            revision: WorkbenchRevision::new(self.revision),
            desktop,
            pages,
        }
    }

    /// What the page host runs now: the operations and unloads handed over, in the order they
    /// came, and the pages it loads again.
    pub(crate) fn inbox(&self) -> PageHostInbox {
        PageHostInbox {
            revision: WorkbenchRevision::new(self.inbox_revision),
            operations: self
                .operations
                .values()
                .filter_map(|operation| match &operation.stage {
                    Stage::Dispatched {
                        operation_id,
                        timeout_ms,
                        ..
                    } => Some(PageHostOperation {
                        operation_id: operation_id.clone(),
                        content_id: operation.submission.content_id.clone(),
                        operator: operation.submission.operator.clone(),
                        timeout_ms: *timeout_ms,
                        operation: operation.submission.operation.clone(),
                    }),
                    Stage::Waiting | Stage::Ended(_) => None,
                })
                .collect(),
            unloads: self.inbox_unloads(),
            reloads: self.inbox_reloads(),
            profile_clears: self.profile_clears.clone(),
            agent_pages: self.agent_pages,
        }
    }

    /// An operation handed over for `content_id` left the inbox: the page keeps showing its
    /// operator a little longer.
    fn handed_back(&mut self, content_id: &WorkbenchContentId, now: Instant) {
        if let Some(mark) = self
            .pages
            .get_mut(content_id)
            .and_then(|page| page.mark.as_mut())
        {
            mark.until = Some(now + OPERATOR_LINGER);
        }
        self.inbox_revision += 1;
        self.changed = true;
    }

    /// Ends what can no longer run, then hands each free page its next operation and each command
    /// its next leave check.
    fn settle(&mut self, at: At) {
        if self.agent_pages != at.agent_pages {
            self.agent_pages = at.agent_pages;
            self.inbox_revision += 1;
            self.changed = true;
        }
        let presence = self.presence();
        let (attached, local_pages) = match &self.host {
            Host::Attached { stream, .. } => (true, stream.local_pages),
            Host::Detached { .. } => (false, true),
        };
        let mut handed_back = Vec::new();
        for operation in self.operations.values_mut() {
            let submission = &operation.submission;
            let reads = submission.operation.reads();
            let live = self.live.get(&submission.content_id);
            let failure = match &operation.stage {
                Stage::Ended(_) => continue,
                _ if submission.agent && !at.agent_pages => {
                    Some(PageOperationFailure::AgentPagesDisabled)
                }
                Stage::Waiting => {
                    if live.is_none() {
                        Some(PageOperationFailure::ContentUnavailable)
                    } else if at.now >= submission.deadline {
                        Some(PageOperationFailure::TimedOut)
                    } else if !local_pages && submission.operation.names_local_pages() {
                        Some(PageOperationFailure::Unavailable)
                    } else if attached {
                        None
                    } else {
                        match presence {
                            DesktopPresence::Running => None,
                            DesktopPresence::Elsewhere => {
                                Some(PageOperationFailure::DesktopElsewhere)
                            }
                            DesktopPresence::NotRunning => {
                                Some(PageOperationFailure::DesktopNotRunning)
                            }
                        }
                    }
                }
                Stage::Dispatched { instance, .. } => {
                    let gone = live.is_none_or(|live| &live.instance != instance);
                    if gone && reads && live.is_some() {
                        // The page loads as another instance: the read runs there instead.
                        handed_back.push(submission.content_id.clone());
                        operation.stage = Stage::Waiting;
                        continue;
                    }
                    if gone {
                        Some(if reads {
                            PageOperationFailure::ContentUnavailable
                        } else {
                            PageOperationFailure::OutcomeUnknown
                        })
                    } else if at.now >= submission.deadline + ANSWER_GRACE {
                        Some(if reads {
                            PageOperationFailure::TimedOut
                        } else {
                            PageOperationFailure::OutcomeUnknown
                        })
                    } else {
                        None
                    }
                }
            };
            if let Some(failure) = failure {
                if matches!(operation.stage, Stage::Dispatched { .. }) {
                    handed_back.push(submission.content_id.clone());
                }
                operation.stage = Stage::Ended((PageOperationOutcome::failed(failure), Vec::new()));
                self.changed = true;
            }
        }
        for content_id in handed_back {
            self.handed_back(&content_id, at.now);
        }
        if attached {
            self.dispatch(at.now);
        }
        self.settle_leaves(at.now);
    }

    /// Hands each page without an operation at the page host its earliest waiting one, within the
    /// inbox's bound.
    fn dispatch(&mut self, now: Instant) {
        let mut busy = self
            .operations
            .values()
            .filter(|operation| matches!(operation.stage, Stage::Dispatched { .. }))
            .map(|operation| operation.submission.content_id.clone())
            .collect::<BTreeSet<_>>();
        for operation in self.operations.values_mut() {
            if busy.len() >= MAXIMUM_PAGE_HOST_OPERATIONS {
                break;
            }
            let content_id = &operation.submission.content_id;
            if !matches!(operation.stage, Stage::Waiting) || busy.contains(content_id) {
                continue;
            }
            let Some(live) = self.live.get(content_id) else {
                continue;
            };
            let Some(operation_id) = handed_identity(self.dispatch_prefix, &mut self.dispatched)
            else {
                continue;
            };
            let remaining = operation
                .submission
                .deadline
                .saturating_duration_since(now)
                .as_millis();
            let timeout_ms = u32::try_from(remaining)
                .unwrap_or(MAXIMUM_PAGE_TIMEOUT_MS)
                .clamp(1, MAXIMUM_PAGE_TIMEOUT_MS);
            operation.stage = Stage::Dispatched {
                operation_id,
                timeout_ms,
                instance: live.instance.clone(),
            };
            busy.insert(content_id.clone());
            self.pages.entry(content_id.clone()).or_default().mark = Some(Mark {
                operator: operation.submission.operator.clone(),
                until: None,
            });
            self.inbox_revision += 1;
            self.changed = true;
        }
    }

    /// The next identity the page host is handed.
    fn next_id(&mut self) -> Option<WorkbenchRequestId> {
        handed_identity(self.dispatch_prefix, &mut self.dispatched)
    }
}

/// The identity after the `dispatched` ones the Server with `prefix` handed over, which it counts.
fn handed_identity(prefix: u64, dispatched: &mut u64) -> Option<WorkbenchRequestId> {
    let identity =
        WorkbenchRequestId::parse(&format!("{prefix:016x}{:016x}", *dispatched + 1)).ok()?;
    *dispatched += 1;
    Some(identity)
}

#[cfg(test)]
mod tests;
