//! The page host's side of the Session's Server: one promoted connection, the attach stream that
//! hands over the inbox, and the requests Main's lines become, sent one at a time in Main's order,
//! so the Server takes each page's reports and answers in the order the page made them.

use crate::{
    cli::query,
    local_client::{LocalClient, LocalClientOrigin, StreamEvent, Subscription},
    workbench_client::UiWakeup,
};
use orchbee_connection_handshake::WORKBENCH_LOCAL_PAGES;
use orchbee_workbench_protocol::{
    PageHostAction, PageHostDeparture, PageHostInbox, PageHostOperation, PageHostOutcome,
    PageHostReload, PageHostRequest, PageHostUnload, PageOperationFailure, PageOperationOutcome,
    PageRaised, ProtocolVersion, SessionId, StreamMode, WebContentAddress, WebContentProfile,
    WorkbenchAction, WorkbenchBrowserProfileId, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchContentId, WorkbenchRejectionReason, WorkbenchRequest, WorkbenchRequestId,
    WorkbenchResponse, WorkbenchRevision, read_workbench_response,
};
use std::{
    collections::{BTreeSet, VecDeque},
    io::Cursor,
    num::NonZeroU32,
    time::{Duration, Instant},
};

/// How long the Session's Server may take to admit the connection and give its snapshot.
const CONNECT: Duration = Duration::from_secs(5);
/// How long one request may take before the next goes; a Peek page it asked for is refused then.
const REQUEST: Duration = Duration::from_secs(10);
/// How long the process waits before it asks again to attach after the Server refused it.
const REATTACH: Duration = Duration::from_secs(2);

/// What the Server hands Main, and what became of Main's Peek pages.
pub(super) enum Event {
    /// The process became the Session's page host, or stopped being it, when the Server ended the
    /// Peek pages it registered and forgot its reports.
    Hosting(bool),
    /// Agents may use pages, or no longer may: then Main closes every debug connection and opens
    /// none.
    AgentPages(bool),
    Operation(PageHostOperation),
    /// An operation Main was handed left the inbox before Main answered it, so Main stops it.
    Withdraw(WorkbenchRequestId),
    Unload(PageHostUnload),
    Reload(PageHostReload),
    /// The named profile is being deleted, so Main clears its logins on every machine.
    ClearProfile(WorkbenchBrowserProfileId),
    /// The Server named Main's Peek page `request`, or named none.
    Peek {
        request: u64,
        named: Option<(WorkbenchContentId, WebContentProfile)>,
    },
}

/// What a request's answer means to Main.
pub(super) enum Purpose {
    /// Main waits for nothing; a refusal is only a diagnostic.
    Plain,
    /// Main's Peek page `request`, which the answer names.
    Peek(u64),
    /// The deletion of a profile whose logins Main cleared; one that does not complete asks Main
    /// to clear them again with the next inbox.
    Complete(WorkbenchBrowserProfileId),
}

struct Queued {
    request: WorkbenchRequest,
    request_id: WorkbenchRequestId,
    purpose: Purpose,
}

struct Sending {
    stream: Subscription,
    request_id: WorkbenchRequestId,
    purpose: Purpose,
    until: Instant,
}

/// The attach stream, and the inbox entries Main was handed from it.
struct Attachment {
    request_id: WorkbenchRequestId,
    stream: Subscription,
    hosting: bool,
    /// When an attach the Server refused asks again on a new stream.
    again: Option<Instant>,
    operations: BTreeSet<WorkbenchRequestId>,
    /// The operations of the inbox Main answered, which leave it without being withdrawn.
    answered: BTreeSet<WorkbenchRequestId>,
    unloads: BTreeSet<WorkbenchRequestId>,
    reloads: BTreeSet<WorkbenchRequestId>,
    /// The deleting profiles Main was asked to clear.
    clears: BTreeSet<WorkbenchBrowserProfileId>,
    /// Whether Agents may use pages, as Main was last told.
    agent_pages: Option<bool>,
}

impl Attachment {
    /// Hands Main the inbox's entries it was not handed yet; an entry leaves the inbox once
    /// answered or once the Server gave up on it, and an operation that leaves unanswered is
    /// withdrawn.
    fn hand_over(&mut self, inbox: PageHostInbox, events: &mut Vec<Event>) {
        if self.agent_pages != Some(inbox.agent_pages) {
            self.agent_pages = Some(inbox.agent_pages);
            events.push(Event::AgentPages(inbox.agent_pages));
        }
        let operations = inbox
            .operations
            .iter()
            .map(|operation| operation.operation_id.clone())
            .collect::<BTreeSet<_>>();
        for left in self.operations.difference(&operations) {
            if !self.answered.contains(left) {
                events.push(Event::Withdraw(left.clone()));
            }
        }
        for operation in inbox.operations {
            if !self.operations.contains(&operation.operation_id) {
                events.push(Event::Operation(operation));
            }
        }
        self.answered
            .retain(|answered| operations.contains(answered));
        self.operations = operations;
        let clears = inbox.profile_clears.into_iter().collect::<BTreeSet<_>>();
        for profile_id in clears.difference(&self.clears) {
            events.push(Event::ClearProfile(profile_id.clone()));
        }
        self.clears = clears;
        let mut unloads = BTreeSet::new();
        for unload in inbox.unloads {
            unloads.insert(unload.unload_id.clone());
            if !self.unloads.contains(&unload.unload_id) {
                events.push(Event::Unload(unload));
            }
        }
        self.unloads = unloads;
        let mut reloads = BTreeSet::new();
        for reload in inbox.reloads {
            reloads.insert(reload.reload_id.clone());
            if !self.reloads.contains(&reload.reload_id) {
                events.push(Event::Reload(reload));
            }
        }
        self.reloads = reloads;
    }

    /// The process stopped being the page host: what the Server handed it is gone with that.
    fn leave(&mut self, events: &mut Vec<Event>) {
        if !self.hosting {
            return;
        }
        self.hosting = false;
        self.operations.clear();
        self.answered.clear();
        self.unloads.clear();
        self.reloads.clear();
        self.clears.clear();
        self.agent_pages = None;
        events.push(Event::Hosting(false));
    }
}

pub(super) struct Host {
    /// Holds the promoted connection's carrier.
    _client: LocalClient,
    origin: LocalClientOrigin,
    session_id: SessionId,
    /// Whether the Session keeps the address of a page that shows a file.
    local_pages: bool,
    /// The revision a command names: the connection's snapshot's, or the one the last refusal named.
    /// A page host's update only names it, while a profile's deletion completes at the current one.
    revision: WorkbenchRevision,
    desktop: NonZeroU32,
    wakeup: UiWakeup,
    attachment: Option<Attachment>,
    queue: VecDeque<Queued>,
    sending: Option<Sending>,
    /// The attach stream ended, so a new connection has to be made.
    lost: bool,
    /// The window left the Session, so the process never attaches again.
    departed: bool,
}

impl Host {
    /// Joins the Session's running Server, starting none, and asks to become its page host for
    /// the Desktop whose main process is `desktop`.
    pub(super) fn connect(desktop: NonZeroU32, wakeup: UiWakeup) -> Option<Self> {
        let (client, snapshot) = query::stream_snapshot(Instant::now() + CONNECT, None).ok()?;
        let local_pages = client.server_serves(WORKBENCH_LOCAL_PAGES);
        let client = client.into_multiplexed().ok()?;
        let origin = client.origin();
        let mut host = Self {
            _client: client,
            origin,
            session_id: snapshot.session_id,
            local_pages,
            revision: snapshot.revision,
            desktop,
            wakeup,
            attachment: None,
            queue: VecDeque::new(),
            sending: None,
            lost: false,
            departed: false,
        };
        host.attach();
        (!host.lost).then_some(host)
    }

    fn attach(&mut self) {
        let Ok(request_id) = query::request_id() else {
            self.lost = true;
            return;
        };
        let request = WorkbenchRequest::PageHost(PageHostRequest {
            protocol_version: ProtocolVersion,
            request_id: request_id.clone(),
            session_id: self.session_id.clone(),
            action: PageHostAction::Attach {
                desktop_process_id: self.desktop,
            },
        });
        match self.origin.subscribe(&request, StreamMode::State) {
            Ok(stream) => {
                let wakeup = self.wakeup.clone();
                stream.on_ready(move || wakeup.signal());
                self.attachment = Some(Attachment {
                    request_id,
                    stream,
                    hosting: false,
                    again: None,
                    operations: BTreeSet::new(),
                    answered: BTreeSet::new(),
                    unloads: BTreeSet::new(),
                    reloads: BTreeSet::new(),
                    clears: BTreeSet::new(),
                    agent_pages: None,
                });
            }
            Err(_) => self.lost = true,
        }
    }

    pub(super) fn hosting(&self) -> bool {
        self.attachment
            .as_ref()
            .is_some_and(|attachment| attachment.hosting)
    }

    /// Whether the Session keeps `address` for a page.
    pub(super) fn keeps(&self, address: &WebContentAddress) -> bool {
        self.local_pages || !address.is_file()
    }

    pub(super) fn lost(&self) -> bool {
        self.lost
    }

    /// Whether every request Main's lines became has been answered.
    pub(super) fn settled(&self) -> bool {
        self.queue.is_empty() && self.sending.is_none()
    }

    /// When the process next has something to do without a wake.
    pub(super) fn due(&self) -> Option<Instant> {
        let again = self
            .attachment
            .as_ref()
            .and_then(|attachment| attachment.again);
        let until = self.sending.as_ref().map(|sending| sending.until);
        match (again, until) {
            (Some(again), Some(until)) => Some(again.min(until)),
            (again, until) => again.or(until),
        }
    }

    /// Sends `action` once every request before it has been answered.
    pub(super) fn page_host(&mut self, action: PageHostAction, purpose: Purpose) {
        let Ok(request_id) = query::request_id() else {
            eprintln!("desktop-pages: dropped a request without an identity");
            return;
        };
        let mut request = PageHostRequest {
            protocol_version: ProtocolVersion,
            request_id: request_id.clone(),
            session_id: self.session_id.clone(),
            action,
        };
        if request.validate().is_err() {
            // An answer past the protocol's bounds still ends its operation, without its result.
            let PageHostAction::Answer { operation_id, .. } = request.action else {
                eprintln!("desktop-pages: dropped a request outside the protocol's bounds");
                return;
            };
            eprintln!("desktop-pages: an answer outside the protocol's bounds became a failure");
            request.action = PageHostAction::Answer {
                operation_id,
                outcome: PageOperationOutcome::Failed {
                    reason: PageOperationFailure::Unavailable,
                    cause: None,
                },
                raised: Vec::new(),
            };
        }
        self.queue.push_back(Queued {
            request: WorkbenchRequest::PageHost(request),
            request_id,
            purpose,
        });
    }

    /// Sends Main's answer to the operation `operation_id` the inbox handed over.
    pub(super) fn answer(
        &mut self,
        operation_id: WorkbenchRequestId,
        outcome: PageOperationOutcome,
        raised: Vec<PageRaised>,
    ) {
        if let Some(attachment) = &mut self.attachment
            && attachment.operations.contains(&operation_id)
        {
            attachment.answered.insert(operation_id.clone());
        }
        let action = PageHostAction::Answer {
            operation_id,
            outcome,
            raised,
        };
        self.page_host(action, Purpose::Plain);
    }

    /// Tells the Server why the window leaves the Session, after every request before it.
    pub(super) fn detach(&mut self, reason: PageHostDeparture) {
        if self.hosting() {
            self.page_host(PageHostAction::Detach { reason }, Purpose::Plain);
        }
        self.departed = true;
    }

    /// Completes the deletion of the profile `profile_id`, whose logins Main cleared.
    pub(super) fn complete(&mut self, profile_id: WorkbenchBrowserProfileId) {
        let action = WorkbenchAction::BrowserProfileDeleteComplete {
            profile_id: profile_id.clone(),
        };
        self.command(action, Purpose::Complete(profile_id));
    }

    /// Sends the Workbench `action`, which only the page host may, once every request before it has
    /// been answered.
    pub(super) fn command(&mut self, action: WorkbenchAction, purpose: Purpose) {
        let Ok(request_id) = query::request_id() else {
            eprintln!("desktop-pages: dropped a request without an identity");
            return;
        };
        self.queue.push_back(Queued {
            request: WorkbenchRequest::Command(WorkbenchCommand {
                protocol_version: ProtocolVersion,
                request_id: request_id.clone(),
                session_id: self.session_id.clone(),
                expected_revision: self.revision,
                action,
            }),
            request_id,
            purpose,
        });
    }

    /// What the Server sent since the last poll, and the answers to Main's requests.
    pub(super) fn poll(&mut self, now: Instant) -> Vec<Event> {
        let mut events = Vec::new();
        self.poll_attachment(now, &mut events);
        self.poll_requests(now, &mut events);
        events
    }

    /// Ends what the connection still carried: a Peek page Main asked for gets no name.
    pub(super) fn abandon(mut self) -> Vec<Event> {
        let mut events = Vec::new();
        if let Some(attachment) = &mut self.attachment {
            attachment.leave(&mut events);
        }
        let sending = self.sending.take().map(|sending| sending.purpose);
        for purpose in sending
            .into_iter()
            .chain(self.queue.drain(..).map(|queued| queued.purpose))
        {
            if let Purpose::Peek(request) = purpose {
                events.push(Event::Peek {
                    request,
                    named: None,
                });
            }
        }
        events
    }

    fn poll_attachment(&mut self, now: Instant, events: &mut Vec<Event>) {
        let Some(attachment) = &mut self.attachment else {
            return;
        };
        loop {
            match attachment.stream.poll() {
                Ok(Some(StreamEvent::Record(bytes))) => {
                    match attach_outcome(&bytes, &attachment.request_id, &self.session_id) {
                        Some(PageHostOutcome::Attached { inbox }) if inbox.validate().is_ok() => {
                            attachment.again = None;
                            if !attachment.hosting {
                                attachment.hosting = true;
                                events.push(Event::Hosting(true));
                            }
                            attachment.hand_over(inbox, events);
                        }
                        Some(PageHostOutcome::Failed { reason }) => {
                            eprintln!(
                                "desktop-pages: the Session refused the page host: {reason:?}"
                            );
                            attachment.leave(events);
                            if !self.departed {
                                attachment.again.get_or_insert(now + REATTACH);
                            }
                        }
                        _ => eprintln!("desktop-pages: dropped an inbox of another shape"),
                    }
                }
                // A record went missing; the next one holds the whole inbox.
                Ok(Some(StreamEvent::Gap)) => {}
                // The carrier went; the connection attaches the stream again once it is back,
                // and the Server hands over a new inbox.
                Ok(Some(StreamEvent::Disconnected)) => attachment.leave(events),
                Ok(None) => break,
                Err(_) => {
                    attachment.leave(events);
                    self.attachment = None;
                    self.lost = true;
                    return;
                }
            }
        }
        if attachment.again.is_some_and(|again| now >= again) {
            attachment.stream.cancel();
            self.attachment = None;
            self.attach();
        }
    }

    fn poll_requests(&mut self, now: Instant, events: &mut Vec<Event>) {
        loop {
            let Some(sending) = &self.sending else {
                let Some(queued) = self.queue.pop_front() else {
                    return;
                };
                match self.origin.subscribe(&queued.request, StreamMode::Request) {
                    Ok(stream) => {
                        let wakeup = self.wakeup.clone();
                        stream.on_ready(move || wakeup.signal());
                        self.sending = Some(Sending {
                            stream,
                            request_id: queued.request_id,
                            purpose: queued.purpose,
                            until: now + REQUEST,
                        });
                    }
                    Err(_) => settle(queued.purpose, None, events),
                }
                continue;
            };
            let answer = match sending.stream.poll() {
                Ok(Some(StreamEvent::Record(bytes))) => {
                    read_workbench_response(&mut Cursor::new(bytes)).ok()
                }
                Ok(Some(StreamEvent::Gap | StreamEvent::Disconnected)) | Err(_) => None,
                Ok(None) if now >= sending.until => {
                    sending.stream.cancel();
                    None
                }
                Ok(None) => return,
            };
            if let Some(sending) = self.sending.take() {
                let answer = answer.filter(|answer| answers(answer, &sending.request_id));
                if let Purpose::Complete(profile_id) = &sending.purpose
                    && let Some(revision) = moved_past(answer.as_ref())
                    && revision > self.revision
                {
                    self.revision = revision;
                    self.complete(profile_id.clone());
                    continue;
                }
                if let Purpose::Complete(profile_id) = &sending.purpose
                    && !deleted(answer.as_ref())
                    && let Some(attachment) = &mut self.attachment
                {
                    attachment.clears.remove(profile_id);
                }
                settle(sending.purpose, answer, events);
            }
        }
    }
}

/// The outcome of the attach request `request_id` that `bytes` carries.
fn attach_outcome(
    bytes: &[u8],
    request_id: &WorkbenchRequestId,
    session_id: &SessionId,
) -> Option<PageHostOutcome> {
    match read_workbench_response(&mut Cursor::new(bytes)).ok()? {
        WorkbenchResponse::PageHost(result)
            if &result.request_id == request_id && &result.session_id == session_id =>
        {
            Some(result.outcome)
        }
        _ => None,
    }
}

/// Whether `answer` answers the request `request_id`.
fn answers(answer: &WorkbenchResponse, request_id: &WorkbenchRequestId) -> bool {
    match answer {
        WorkbenchResponse::PageHost(result) => &result.request_id == request_id,
        WorkbenchResponse::Command(result) => &result.request_id == request_id,
        _ => false,
    }
}

/// The Session's revision, when `answer` refuses a command because the layout changed since the
/// revision it named. Nothing was committed, so the command may go again at this one.
fn moved_past(answer: Option<&WorkbenchResponse>) -> Option<WorkbenchRevision> {
    let Some(WorkbenchResponse::Command(result)) = answer else {
        return None;
    };
    match result.outcome {
        WorkbenchCommandOutcome::Rejected {
            revision,
            reason: WorkbenchRejectionReason::RevisionMismatch,
        } => Some(revision),
        _ => None,
    }
}

/// Whether `answer` says that the profile left the catalog, now or before.
fn deleted(answer: Option<&WorkbenchResponse>) -> bool {
    let Some(WorkbenchResponse::Command(result)) = answer else {
        return false;
    };
    matches!(
        result.outcome,
        WorkbenchCommandOutcome::BrowserProfileDeleted { .. }
            | WorkbenchCommandOutcome::Rejected {
                reason: WorkbenchRejectionReason::ProfileUnavailable,
                ..
            }
    )
}

/// Tells Main what became of its request; a refusal of one Main waits for nothing is only a
/// diagnostic, which names its reason and never a page's content.
fn settle(purpose: Purpose, answer: Option<WorkbenchResponse>, events: &mut Vec<Event>) {
    match (purpose, answer) {
        (Purpose::Peek(request), answer) => {
            let named = match answer {
                Some(WorkbenchResponse::PageHost(result)) => match result.outcome {
                    PageHostOutcome::PeekRegistered {
                        content_id,
                        profile,
                    } => Some((content_id, profile)),
                    _ => None,
                },
                _ => None,
            };
            events.push(Event::Peek { request, named });
        }
        (_, Some(WorkbenchResponse::PageHost(result))) => {
            if let PageHostOutcome::Failed { reason } = result.outcome {
                eprintln!("desktop-pages: the Session refused a page host request: {reason:?}");
            }
        }
        (_, Some(WorkbenchResponse::Command(result))) => match result.outcome {
            WorkbenchCommandOutcome::Rejected { reason, .. } => {
                eprintln!("desktop-pages: the Session rejected a page host command: {reason:?}");
            }
            WorkbenchCommandOutcome::Denied {} => {
                eprintln!("desktop-pages: the Session denied a page host command");
            }
            WorkbenchCommandOutcome::Unavailable { reason } => {
                eprintln!(
                    "desktop-pages: the Session could not take a page host command: {reason:?}"
                );
            }
            _ => {}
        },
        (_, _) => eprintln!("desktop-pages: a request went unanswered"),
    }
}
