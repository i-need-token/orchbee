//! The Session's pages as the Workbench service serves them: the page host's requests and reports,
//! the page registry's publication, and page operations, which wait in the registry until the page
//! host answers them or their time runs out. The registry's lock comes last, after the Session
//! gate or the Client view lock, and nothing waits under it.

use super::{WorkbenchClientConnection, WorkbenchExecution, WorkbenchService};
use crate::page_registry::{
    At, DesktopProcess, HostStream, PageUpdate, Registry, Submission, Ticket, UpdateTurn,
};
use crate::session_coordinator::WebPagesGate;
use orchbee_workbench_protocol::{
    PageHostAction, PageHostFailure, PageHostOutcome, PageHostRequest, PageHostResult,
    PageOperationFailure, PageOperationOutcome, PageOperationRequest, PageOperationResult,
    PageOperator, PagesOutcome, PagesRequest, PagesResult, ProtocolVersion,
    WorkbenchCommandOutcome, WorkbenchCommandUnavailableReason, WorkbenchContentId,
    WorkbenchRejectionReason, WorkbenchRequestId, WorkbenchResponse,
};
use std::{
    collections::BTreeMap,
    sync::{Arc, Mutex, PoisonError},
    time::{Duration, Instant},
};

/// The page registry, and what tells it the Session committed, after which it reads the live
/// pages again.
pub(super) struct Pages {
    registry: Mutex<Registry>,
    commits: Arc<orchbee_server::SessionChangeSignal>,
}

impl Pages {
    pub(super) fn new() -> Self {
        // Each Server names its operations apart, so an answer a page host meant for an earlier
        // Server never ends a later one's operation.
        let mut prefix = [0; 8];
        if getrandom::fill(&mut prefix).is_err() {
            prefix = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |since| since.as_nanos() as u64)
                .to_be_bytes();
        }
        Self {
            registry: Mutex::new(Registry::new(u64::from_be_bytes(prefix))),
            commits: Arc::default(),
        }
    }

    /// The signal the Session's commits reach.
    pub(super) const fn commits(&self) -> &Arc<orchbee_server::SessionChangeSignal> {
        &self.commits
    }
}

/// The page operations a connection waits for, by their requests.
pub(super) type PageOperations = Mutex<BTreeMap<WorkbenchRequestId, Ticket>>;

impl WorkbenchService {
    /// The moment of a page event. The setting is read before the Session gate, which the
    /// configuration's lock precedes.
    pub(super) fn page_moment(&self) -> At {
        At {
            now: Instant::now(),
            agent_pages: self.terminals.agent_web_pages_allowed(),
        }
    }

    /// Runs `change` over the registry, then tells the streams that follow pages when it changed.
    pub(super) fn with_pages<R>(&self, change: impl FnOnce(&mut Registry) -> R) -> R {
        let mut registry = self
            .pages
            .registry
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let result = change(&mut registry);
        let changed = registry.take_changed();
        drop(registry);
        if changed {
            self.changes.notify_pages();
        }
        result
    }

    /// Reads the live pages again under `gate` when the Session committed since the registry last
    /// read them, or with `force` after a Peek page changed, which commits nothing.
    pub(super) fn read_live(&self, gate: &WebPagesGate<'_>, at: At, force: bool) {
        let seen = self.pages.commits.commit_revision();
        if !force && self.with_pages(|registry| registry.live_seen()) == Some(seen) {
            return;
        }
        let live = gate.live();
        let clears = gate.profile_clears();
        self.with_pages(|registry| {
            registry.profile_clears(clears);
            registry.live(live, Some(seen), at);
        });
    }

    /// Whether a Desktop window shows the Session, from the Client view registry, whose lock the
    /// caller holds.
    pub(super) fn desktop_views(&self, views: &crate::client_view_registry::ClientViewRegistry) {
        let shown = views.shows_desktop();
        self.with_pages(|registry| registry.desktop_views(shown));
    }

    /// Brings the registry up to date: the live pages after a commit, what is due by now, the
    /// page updates whose turn came, and whether a Desktop that left for another Session still
    /// runs. Answers when something is due next.
    pub(super) fn maintain_pages(&self) -> Option<Instant> {
        let at = self.page_moment();
        if self.with_pages(|registry| registry.live_seen())
            != Some(self.pages.commits.commit_revision())
            && let Some(gate) = self.terminals.web_pages()
        {
            self.read_live(&gate, at, false);
        }
        if let Some(desktop) = self.with_pages(|registry| registry.departed_due(at.now)) {
            let running = orchbee_local_runtime::live_process(desktop.pid)
                == Some((desktop.pid, desktop.started));
            self.with_pages(|registry| registry.departed_checked(desktop, running, at));
        }
        let due = self.with_pages(|registry| registry.due_updates(at.now));
        if !due.is_empty()
            && let Some(mut gate) = self.terminals.web_pages()
        {
            for (content_id, update) in due {
                let _ = gate.update_web_content(&content_id, update);
            }
        }
        self.with_pages(|registry| registry.maintain(at))
    }

    /// The page registry as `request` reads it.
    pub(super) fn read_pages(&self, request: &PagesRequest) -> PagesResult {
        let at = self.page_moment();
        let outcome = match self.terminals.web_pages() {
            Some(gate) if gate.session_matches(&request.session_id) => {
                self.read_live(&gate, at, false);
                drop(gate);
                PagesOutcome::Current {
                    registry: self.with_pages(|registry| registry.publish(at.now)),
                }
            }
            _ => PagesOutcome::Failed {
                reason: orchbee_workbench_protocol::PagesFailure::Unavailable,
            },
        };
        PagesResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome,
        }
    }
}

impl WorkbenchClientConnection<'_> {
    /// Serves the page host's `request`. Its actions run under the Session gate, so a Peek page
    /// registers, and ends with its page host's departure, in one order.
    pub(super) fn page_host(&self, request: &PageHostRequest) -> PageHostResult {
        let service = self.service;
        let outcome = if !service.policy.read || !service.policy.manage_navigation {
            failed(PageHostFailure::Denied)
        } else {
            // The Desktop's process is found before the Session gate.
            let desktop = match &request.action {
                PageHostAction::Attach { desktop_process_id } => {
                    orchbee_local_runtime::live_process(desktop_process_id.get())
                        .map(|(pid, started)| DesktopProcess { pid, started })
                }
                _ => None,
            };
            let at = service.page_moment();
            match service.terminals.web_pages() {
                Some(mut gate) if gate.session_matches(&request.session_id) => {
                    service.read_live(&gate, at, false);
                    self.host_action(&mut gate, request, desktop, at)
                }
                _ => failed(PageHostFailure::Unavailable),
            }
        };
        PageHostResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome,
        }
    }

    fn host_action(
        &self,
        gate: &mut WebPagesGate<'_>,
        request: &PageHostRequest,
        desktop: Option<DesktopProcess>,
        at: At,
    ) -> PageHostOutcome {
        let service = self.service;
        let connection = self.generation;
        let accepted = |result: Result<(), PageHostFailure>| {
            result.map_or_else(failed, |()| PageHostOutcome::Accepted {})
        };
        let hosts = service.with_pages(|registry| registry.hosts(connection));
        match &request.action {
            PageHostAction::Attach { .. } => {
                let stream = HostStream {
                    connection,
                    request_id: request.request_id.clone(),
                };
                match service.with_pages(|registry| registry.attach(stream, desktop, at)) {
                    Ok(inbox) => PageHostOutcome::Attached { inbox },
                    Err(reason) => failed(reason),
                }
            }
            PageHostAction::Report {
                content_id,
                state,
                confirms_leaving,
                debug_connection,
            } => accepted(service.with_pages(|registry| {
                registry.report(
                    connection,
                    content_id,
                    state.clone(),
                    *confirms_leaving,
                    *debug_connection,
                )
            })),
            PageHostAction::Answer {
                operation_id,
                outcome,
                raised,
            } => accepted(service.with_pages(|registry| {
                registry.answer(
                    connection,
                    operation_id,
                    outcome.clone(),
                    raised.clone(),
                    at,
                )
            })),
            PageHostAction::Unloaded {
                unload_id,
                unloaded,
            } => accepted(
                service
                    .with_pages(|registry| registry.unloaded(connection, unload_id, *unloaded, at)),
            ),
            PageHostAction::Reloaded { reload_id } => {
                accepted(service.with_pages(|registry| registry.reloaded(connection, reload_id)))
            }
            _ if !hosts => failed(PageHostFailure::NotAttached),
            PageHostAction::RegisterPeek {
                client_id,
                url,
                machine,
                profile,
                opener,
            } => match gate.register_peek(
                client_id.clone(),
                url.clone(),
                machine.clone(),
                profile,
                opener.clone(),
            ) {
                Ok((content_id, profile)) => {
                    service.read_live(gate, at, true);
                    PageHostOutcome::PeekRegistered {
                        content_id,
                        profile,
                    }
                }
                Err(_) => failed(PageHostFailure::Unavailable),
            },
            PageHostAction::UpdatePeek {
                content_id,
                url,
                title,
            } => match gate.update_peek(content_id, url.clone(), title.clone()) {
                None => failed(PageHostFailure::ContentUnavailable),
                Some(changed) => {
                    if changed {
                        service.read_live(gate, at, true);
                    }
                    PageHostOutcome::Accepted {}
                }
            },
            PageHostAction::EndPeek { content_id } => {
                if gate.end_peek(content_id) {
                    service.read_live(gate, at, true);
                }
                PageHostOutcome::Accepted {}
            }
            PageHostAction::Detach { reason } => {
                service.with_pages(|registry| registry.detach(connection, Some(*reason), at));
                self.host_left(gate, at);
                PageHostOutcome::Accepted {}
            }
        }
    }

    /// The Peek pages end with the attachment of the page host that registered them.
    fn host_left(&self, gate: &mut WebPagesGate<'_>, at: At) {
        if gate.end_peeks() {
            self.service.read_live(gate, at, true);
        }
    }

    /// The page host's attach stream `request_id` closed: when it is the page host's, the page
    /// host left.
    pub(super) fn page_host_stream_ended(&self, request_id: &WorkbenchRequestId) {
        let service = self.service;
        let at = service.page_moment();
        // The gate is held across the departure, so no later page host's Peek pages end with it.
        let mut gate = service.terminals.web_pages();
        let stream = HostStream {
            connection: self.generation,
            request_id: request_id.clone(),
        };
        if service.with_pages(|registry| registry.stream_ended(&stream, at))
            && let Some(gate) = &mut gate
        {
            self.host_left(gate, at);
        }
    }

    /// Runs the page operation `request`, or asks how the one already running ended: pending until
    /// the registry ends it.
    pub(super) fn page_operation(&self, request: &PageOperationRequest) -> WorkbenchExecution {
        let service = self.service;
        let at = service.page_moment();
        let operations = || {
            self.page_operations
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
        };
        let held = operations().get(&request.request_id).copied();
        let ticket = match held {
            Some(ticket) => Ok(ticket),
            None => self.submit_page_operation(request, at),
        };
        let ended = match ticket {
            Ok(ticket) => {
                let Some(ended) = service.with_pages(|registry| registry.poll(ticket, at)) else {
                    operations().insert(request.request_id.clone(), ticket);
                    return WorkbenchExecution::Pending;
                };
                operations().remove(&request.request_id);
                ended
            }
            Err(reason) => (PageOperationOutcome::failed(reason), Vec::new()),
        };
        let (outcome, raised) = ended;
        WorkbenchExecution::Response(WorkbenchResponse::PageOperation(PageOperationResult {
            protocol_version: ProtocolVersion,
            request_id: request.request_id.clone(),
            session_id: request.session_id.clone(),
            outcome,
            raised,
        }))
    }

    fn submit_page_operation(
        &self,
        request: &PageOperationRequest,
        at: At,
    ) -> Result<Ticket, PageOperationFailure> {
        let service = self.service;
        let permitted = if request.operation.reads() {
            service.policy.read
        } else {
            service.policy.manage_navigation
        };
        if !permitted {
            return Err(PageOperationFailure::Denied);
        }
        let window = self.shows_window();
        if !window && !at.agent_pages {
            return Err(PageOperationFailure::AgentPagesDisabled);
        }
        let gate = service
            .terminals
            .web_pages()
            .filter(|gate| gate.session_matches(&request.session_id))
            .ok_or(PageOperationFailure::Unavailable)?;
        let operator = request
            .caller
            .as_ref()
            .and_then(|caller| {
                Some(PageOperator::Terminal {
                    name: gate.operator_name(&caller.presentation_id)?,
                    presentation_id: caller.presentation_id.clone(),
                })
            })
            .unwrap_or(PageOperator::External {});
        service.read_live(&gate, at, false);
        drop(gate);
        let submission = Submission {
            content_id: request.content_id.clone(),
            operator,
            operation: request.operation.clone(),
            agent: !window,
            deadline: at.now + Duration::from_millis(u64::from(request.timeout_ms)),
        };
        service.with_pages(|registry| registry.submit(submission, at))
    }

    /// Forgets the page operation `request_id`, whose stream closed.
    pub(super) fn abandon_page_operation(&self, request_id: &WorkbenchRequestId) {
        let ticket = self
            .page_operations
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(request_id);
        if let Some(ticket) = ticket {
            let at = self.service.page_moment();
            self.service
                .with_pages(|registry| registry.abandon(ticket, at));
        }
    }

    /// Commits what a page of the layout shows, as the page host of this connection alone reports
    /// it, at most once a second for each page; an update within a second of the page's last
    /// commit answers `unchanged`, and the latest commits when its second is over. A report
    /// describes the page, not what a window saw, so no expected revision makes it stale.
    pub(super) fn update_web_content(
        &self,
        session_id: &orchbee_workbench_protocol::SessionId,
        content_id: &WorkbenchContentId,
        update: PageUpdate,
    ) -> WorkbenchCommandOutcome {
        let service = self.service;
        let unavailable = WorkbenchCommandOutcome::Unavailable {
            reason: WorkbenchCommandUnavailableReason::ServiceUnavailable,
        };
        if !service.policy.manage_navigation {
            return WorkbenchCommandOutcome::Denied {};
        }
        let at = service.page_moment();
        let Some(mut gate) = service.terminals.web_pages() else {
            return unavailable;
        };
        if !service.with_pages(|registry| registry.hosts(self.generation)) {
            return WorkbenchCommandOutcome::Denied {};
        }
        let Some(current) = gate.revision() else {
            return unavailable;
        };
        if !gate.session_matches(session_id) {
            return WorkbenchCommandOutcome::Rejected {
                revision: current,
                reason: WorkbenchRejectionReason::SessionMismatch,
            };
        }
        service.read_live(&gate, at, false);
        match service.with_pages(|registry| registry.page_update(content_id, update, at.now)) {
            UpdateTurn::Now(update) => gate
                .update_web_content(content_id, update)
                .unwrap_or(unavailable),
            UpdateTurn::Held => WorkbenchCommandOutcome::Unchanged { revision: current },
            UpdateTurn::NoPage => WorkbenchCommandOutcome::Rejected {
                revision: current,
                reason: WorkbenchRejectionReason::ContentUnavailable,
            },
        }
    }

    /// Whether this connection is the page host's, which alone reports that a profile's logins
    /// are cleared.
    pub(super) fn hosts_pages(&self) -> bool {
        self.service
            .with_pages(|registry| registry.hosts(self.generation))
    }

    /// The connection ended: its page operations are forgotten, its commands' leave checks end
    /// with the pages they unloaded loading again, and the page host leaves when it was the page
    /// host's.
    pub(super) fn pages_disconnect(&self) {
        let service = self.service;
        let at = service.page_moment();
        let tickets = std::mem::take(
            &mut *self
                .page_operations
                .lock()
                .unwrap_or_else(PoisonError::into_inner),
        );
        let leaves = self.take_leave_checks();
        let mut gate = service.terminals.web_pages();
        let left = service.with_pages(|registry| {
            for ticket in tickets.into_values() {
                registry.abandon(ticket, at);
            }
            for ticket in leaves {
                registry.end_leave(ticket, false, at);
            }
            registry.detach(self.generation, None, at)
        });
        if left && let Some(gate) = &mut gate {
            self.host_left(gate, at);
        }
    }
}

const fn failed(reason: PageHostFailure) -> PageHostOutcome {
    PageHostOutcome::Failed { reason }
}
