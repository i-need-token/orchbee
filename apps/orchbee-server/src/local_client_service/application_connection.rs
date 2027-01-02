//! Dispatches admitted application records to typed terminal, Agent, and Workbench service
//! handlers and encodes their correlated outcomes. It owns protocol-family dispatch without
//! authenticating the connection or deciding domain authorization itself.

use std::{
    fmt,
    io::{self, Cursor, Read, Write},
};

use orchbee_agent_observation_protocol::{
    AGENT_MAGIC, AgentRequest, AgentResult, AgentWireError, read_agent_request, write_agent_result,
};
use orchbee_client_server_protocol::{
    ClientMessage, FILE_RECORD_MAGIC, FRAME_MAGIC, PASTE_RECORD_MAGIC, ReadMessageError,
    SEND_RECORD_MAGIC, ServerMessage, TerminalFileRequest, WriteMessageError, read_client_message,
    write_server_message,
};
use orchbee_workbench_protocol::{
    MultiplexLaneId, WORKBENCH_MAGIC, WorkbenchRequest, WorkbenchResponse, WorkbenchWireError,
    read_workbench_request, write_workbench_response,
};

use crate::agent_service::AgentReadFault;
use crate::workbench_service::{LateResponse, WorkbenchExecution};

mod effect;
pub(super) use effect::Effect;

/// Takes the one answer to a file's chunk, from whichever thread learns it.
pub(super) type FileAnswer = Box<dyn FnOnce(ServerMessage) + Send>;

/// Why the lifecycle owner admitted no record.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum Refusal {
    /// A `drain` refuses intents; the connection keeps serving reads.
    Draining,
    /// A Session stop or `exit` ends the connection.
    Stopping,
}

fn admitted<Permit>(
    admission: Result<Permit, Refusal>,
) -> Result<Permit, ApplicationConnectionError> {
    admission.map_err(|refusal| match refusal {
        Refusal::Draining => ApplicationConnectionError::Draining,
        Refusal::Stopping => ApplicationConnectionError::Stopping,
    })
}

#[derive(Clone)]
pub(super) struct ApplicationRequest {
    kind: ApplicationRequestKind,
    encoded_length: usize,
    /// Asked again for an answer that waits on another party, as a page operation's or that of a
    /// command waiting for its pages' leave checks does.
    awaited: bool,
}
#[derive(Clone)]
enum ApplicationRequestKind {
    Terminal(ClientMessage),
    Workbench(WorkbenchRequest),
    Agent(AgentRequest),
}
impl ApplicationRequest {
    pub(super) fn effect(&self) -> Effect {
        match &self.kind {
            ApplicationRequestKind::Terminal(request) => effect::terminal(request),
            ApplicationRequestKind::Workbench(request) => effect::workbench(request),
            ApplicationRequestKind::Agent(request) => effect::agent(request),
        }
    }
    /// The effect the Server's course admits, for a request asked again for its answer as the
    /// answer it waits for settles.
    fn admission(&self) -> Effect {
        match &self.kind {
            ApplicationRequestKind::Workbench(request) if self.awaited => {
                effect::awaited_workbench(request)
            }
            _ => self.effect(),
        }
    }
    /// The same request, asked again for the answer it waits for.
    pub(super) fn awaited(self) -> Self {
        Self {
            awaited: true,
            ..self
        }
    }
    pub(super) fn workbench(&self) -> Option<&WorkbenchRequest> {
        match &self.kind {
            ApplicationRequestKind::Workbench(request) => Some(request),
            _ => None,
        }
    }
    pub(super) fn same_subscription_owner(&self, other: &Self) -> bool {
        matches!(
            (self.workbench(), other.workbench()),
            (
                Some(WorkbenchRequest::WindowTitle(_)),
                Some(WorkbenchRequest::WindowTitle(_))
            ) | (
                Some(WorkbenchRequest::Notification(_)),
                Some(WorkbenchRequest::Notification(_))
            )
        )
    }
    /// Whether both are the same page operation, or the same command waiting for its pages'
    /// leave checks, which one stream at a time awaits.
    pub(super) fn same_awaited(&self, other: &Self) -> bool {
        match (self.workbench(), other.workbench()) {
            (
                Some(WorkbenchRequest::PageOperation(left)),
                Some(WorkbenchRequest::PageOperation(right)),
            ) => left.request_id == right.request_id,
            (Some(left), Some(right)) => crate::workbench_service::leave_checked(left)
                .is_some_and(|left| crate::workbench_service::leave_checked(right) == Some(left)),
            _ => false,
        }
    }
    pub(super) fn shares_event_cursor(&self, other: &Self) -> bool {
        matches!((self.workbench(), other.workbench()),
            (Some(WorkbenchRequest::Events(left)), Some(WorkbenchRequest::Events(right)))
                if left.action.subscription_id() == right.action.subscription_id())
    }
    pub(super) fn decode(bytes: &[u8]) -> Result<Self, ApplicationConnectionError> {
        let prefix = bytes
            .get(..4)
            .ok_or(ApplicationConnectionError::UnknownProtocol)?;
        let mut reader = Cursor::new(bytes);
        let kind = if prefix == FRAME_MAGIC
            || prefix == PASTE_RECORD_MAGIC
            || prefix == SEND_RECORD_MAGIC
            || prefix == FILE_RECORD_MAGIC
        {
            ApplicationRequestKind::Terminal(
                read_client_message(&mut reader).map_err(ApplicationConnectionError::Read)?,
            )
        } else if prefix == WORKBENCH_MAGIC {
            ApplicationRequestKind::Workbench(
                read_workbench_request(&mut reader)
                    .map_err(ApplicationConnectionError::Workbench)?,
            )
        } else if prefix == AGENT_MAGIC {
            ApplicationRequestKind::Agent(
                read_agent_request(&mut reader).map_err(ApplicationConnectionError::Agent)?,
            )
        } else {
            return Err(ApplicationConnectionError::UnknownProtocol);
        };
        if reader.position() != bytes.len() as u64 {
            return Err(ApplicationConnectionError::UnknownProtocol);
        }
        Ok(Self {
            kind,
            encoded_length: bytes.len(),
            awaited: false,
        })
    }
    /// Waiting belongs to a subscription, never the sole connection dispatcher.
    pub(super) fn multiplex_safe(&self) -> bool {
        !matches!(self.workbench(), Some(WorkbenchRequest::Events(request)) if matches!(request.action, orchbee_workbench_protocol::SemanticEventsAction::Wait { .. }))
    }
    /// A request that is handed on and answered later: a chunk of a file, which takes as long as the
    /// link to its terminal's machine does, or what a machine's Agents used and what one of them
    /// offers, which takes as long as that machine and that Agent do.
    pub(super) fn is_handed_on(&self) -> bool {
        matches!(
            self.kind,
            ApplicationRequestKind::Terminal(ClientMessage::TerminalFile(_))
                | ApplicationRequestKind::Workbench(
                    WorkbenchRequest::Usage(_) | WorkbenchRequest::AgentLookup(_)
                )
        )
    }
    /// A read that waits on a Worker job or a terminal sample, whose duration belongs to an external
    /// process.
    pub(super) fn waits_for_worker_job(&self) -> bool {
        match self.workbench() {
            Some(
                WorkbenchRequest::WorkspaceGit(_)
                | WorkbenchRequest::CurrentDirectory(_)
                | WorkbenchRequest::WorktreeQuery(_)
                | WorkbenchRequest::WorktreeListRead(_)
                | WorkbenchRequest::WorktreeRemovalFacts(_)
                | WorkbenchRequest::Repositories(_)
                // It reads each terminal of a Workspace, on whichever machine it runs.
                | WorkbenchRequest::WorkspaceIdle(_),
            ) => true,
            // Each waits for a reading of a machine; a stream answers from the last one.
            Some(WorkbenchRequest::Processes(request)) => !matches!(
                request.action,
                orchbee_workbench_protocol::ProcessesAction::Watch { .. }
            ),
            // Keys typed for a person wait for each screen they are decided on, and an Agent's last
            // answer for the machine that holds its record.
            Some(WorkbenchRequest::PanelAgent(request)) => matches!(
                request.action,
                orchbee_workbench_protocol::PanelAgentAction::InterfaceAct { .. }
                    | orchbee_workbench_protocol::PanelAgentAction::LastAnswer { .. }
            ),
            _ => false,
        }
    }
    /// A terminal's start on another machine, which reaches that machine, reads the terminal and
    /// asks for a folder there, so it takes as long as both machines do.
    pub(super) fn moves_terminal(&self) -> bool {
        matches!(
            self.workbench(),
            Some(WorkbenchRequest::Command(command)) if matches!(
                command.action,
                orchbee_workbench_protocol::WorkbenchAction::PanelSetMachine { .. }
                    | orchbee_workbench_protocol::WorkbenchAction::PanelSetMachineIfIdle { .. }
            )
        )
    }
    pub(super) fn continuation(&self) -> Self {
        let mut next = self.clone();
        if let ApplicationRequestKind::Workbench(WorkbenchRequest::Events(request)) = &mut next.kind
            && let orchbee_workbench_protocol::SemanticEventsAction::Subscribe {
                subscription_id,
                ..
            } = &request.action
        {
            request.action = orchbee_workbench_protocol::SemanticEventsAction::Read {
                subscription_id: subscription_id.clone(),
                limit: orchbee_workbench_protocol::MAXIMUM_EVENT_PAGE as u16,
            };
        }
        next
    }
    pub(super) fn fresh_snapshot(&self) -> Self {
        let mut next = self.clone();
        if let ApplicationRequestKind::Workbench(WorkbenchRequest::Events(request)) = &mut next.kind
            && let orchbee_workbench_protocol::SemanticEventsAction::Subscribe { after, .. } =
                &mut request.action
        {
            *after = None;
        }
        next
    }
    pub(super) fn has_event(record: &[u8]) -> bool {
        use orchbee_workbench_protocol::{
            NotificationOutcome, SemanticEventsOutcome, WorkbenchResponse, read_workbench_response,
        };
        match read_workbench_response(&mut Cursor::new(record)) {
            Ok(WorkbenchResponse::Notification(reply)) => matches!(
                reply.outcome,
                NotificationOutcome::Listening {
                    notification: Some(_),
                    ..
                }
            ),
            Ok(WorkbenchResponse::Events(reply)) => {
                matches!(reply.outcome, SemanticEventsOutcome::Events { events, .. } if !events.is_empty())
            }
            _ => false,
        }
    }
    pub(super) fn event_page(record: &[u8]) -> (bool, bool) {
        use orchbee_workbench_protocol::{
            SemanticEventsOutcome, WorkbenchResponse, read_workbench_response,
        };
        match read_workbench_response(&mut Cursor::new(record)) {
            Ok(WorkbenchResponse::Events(reply)) => match reply.outcome {
                SemanticEventsOutcome::Opened { .. } => (true, false),
                SemanticEventsOutcome::Events { more, gap, .. } => (more, gap.is_some()),
                SemanticEventsOutcome::Gap { .. } => (false, true),
                _ => (false, false),
            },
            _ => (false, false),
        }
    }
    pub(super) fn encoded_length(&self) -> usize {
        self.encoded_length
    }
    pub(super) fn subscribable(&self) -> bool {
        match &self.kind {
            // Synchronize may transfer a Queued control to Delivered even without a completion.
            // It stays a one-shot request; consumers subscribe to side-effect-free invalidations.
            ApplicationRequestKind::Workbench(WorkbenchRequest::ClientView(request))
                if matches!(
                    request.action,
                    orchbee_workbench_protocol::ClientViewAction::Synchronize { .. }
                ) =>
            {
                false
            }
            ApplicationRequestKind::Workbench(WorkbenchRequest::Events(request)) => matches!(
                request.action,
                orchbee_workbench_protocol::SemanticEventsAction::Subscribe { .. }
            ),
            ApplicationRequestKind::Workbench(WorkbenchRequest::PaneGraphics(request))
                if matches!(
                    request.action,
                    orchbee_workbench_protocol::PaneGraphicsAction::Observe { .. }
                ) =>
            {
                false
            }
            // Each evaluation would read every terminal of the Workspace again; it stays one-shot.
            ApplicationRequestKind::Workbench(WorkbenchRequest::WorkspaceIdle(_)) => false,
            // Each evaluation would run Git again; they stay one-shot.
            ApplicationRequestKind::Workbench(
                WorkbenchRequest::WorktreeRemovalFacts(_) | WorkbenchRequest::Repositories(_),
            ) => false,
            // Each evaluation would ask the Agent again; it stays one-shot.
            ApplicationRequestKind::Workbench(WorkbenchRequest::AgentLookup(_)) => false,
            // Each evaluation would ask the machine again; it stays one-shot.
            ApplicationRequestKind::Workbench(WorkbenchRequest::Usage(_)) => false,
            // Each evaluation would wait for a reading or act again; only a watch is a stream.
            ApplicationRequestKind::Workbench(WorkbenchRequest::Processes(request))
                if !matches!(
                    request.action,
                    orchbee_workbench_protocol::ProcessesAction::Watch { .. }
                ) =>
            {
                false
            }
            // Each evaluation would choose again; a stream reads `current`.
            ApplicationRequestKind::Workbench(WorkbenchRequest::NavigationIcons(request))
                if !matches!(
                    request.action,
                    orchbee_workbench_protocol::NavigationIconsAction::Current {}
                ) =>
            {
                false
            }
            // Each evaluation would run the operation on the page again; it stays one-shot.
            ApplicationRequestKind::Workbench(WorkbenchRequest::PageOperation(_)) => false,
            // Each evaluation would report, answer or register again; only the attachment is a
            // stream.
            ApplicationRequestKind::Workbench(WorkbenchRequest::PageHost(request))
                if !matches!(
                    request.action,
                    orchbee_workbench_protocol::PageHostAction::Attach { .. }
                ) =>
            {
                false
            }
            // Each evaluation would commit the report again.
            ApplicationRequestKind::Workbench(WorkbenchRequest::Command(_)) => false,
            // Each evaluation of a refresh would ask for another lookup; a stream reads `current`.
            ApplicationRequestKind::Workbench(WorkbenchRequest::AgentCatalog(request))
                if matches!(
                    request.action,
                    orchbee_workbench_protocol::AgentCatalogAction::Refresh {}
                ) =>
            {
                false
            }
            ApplicationRequestKind::Workbench(request) => {
                crate::workbench_service::subscription_request(request)
            }
            ApplicationRequestKind::Agent(request) => {
                matches!(request, AgentRequest::Read(_))
            }
            ApplicationRequestKind::Terminal(ClientMessage::TerminalViewer(request)) => matches!(
                request.action(),
                orchbee_client_server_protocol::TerminalViewerAction::Poll { .. }
                    | orchbee_client_server_protocol::TerminalViewerAction::ReadProcessInfo { .. }
            ),
            ApplicationRequestKind::Terminal(_) => false,
        }
    }
    /// A published-title read, whose value changes with titles the Server ingests as well as with
    /// commits.
    pub(super) fn follows_titles(&self) -> bool {
        matches!(
            self.workbench(),
            Some(WorkbenchRequest::PanelAgent(request)) if matches!(
                request.action,
                orchbee_workbench_protocol::PanelAgentAction::PresentationTitles { .. }
            )
        )
    }
    /// A read of confirmations or quota resumes, whose value changes with what the Server decides
    /// about an Agent as well as with commits, which move bindings and save settings.
    pub(super) fn follows_agent_confirmations(&self) -> bool {
        matches!(
            self.workbench(),
            Some(WorkbenchRequest::PanelAgent(request)) if matches!(
                request.action,
                orchbee_workbench_protocol::PanelAgentAction::Confirmations { .. }
                    | orchbee_workbench_protocol::PanelAgentAction::QuotaResumes { .. }
            )
        )
    }
    /// An Agent catalog read, whose value changes only with the catalog's own revisions.
    pub(super) fn follows_agent_catalog(&self) -> bool {
        matches!(self.workbench(), Some(WorkbenchRequest::AgentCatalog(_)))
    }
    /// A read of the icons chosen for Projects and Workspaces, whose value changes only with the
    /// choices' own revisions.
    pub(super) fn follows_navigation_icons(&self) -> bool {
        matches!(self.workbench(), Some(WorkbenchRequest::NavigationIcons(_)))
    }
    /// A terminal-runtime read, whose value changes only with that state's own revisions.
    pub(super) fn follows_terminal_runtime(&self) -> bool {
        matches!(self.workbench(), Some(WorkbenchRequest::TerminalRuntime(_)))
    }
    /// A watch of what runs in the Session's terminals, whose value changes only with the
    /// readings' own revisions.
    pub(super) fn follows_processes(&self) -> bool {
        matches!(self.workbench(), Some(WorkbenchRequest::Processes(_)))
    }
    /// A page registry read or the page host's attachment, whose value changes only with the
    /// registry's and the inbox's own revisions.
    pub(super) fn follows_pages(&self) -> bool {
        matches!(
            self.workbench(),
            Some(WorkbenchRequest::Pages(_) | WorkbenchRequest::PageHost(_))
        )
    }
    /// A request answered only while its stream stays open, which a one-shot request may not
    /// make: a conversation's record, which a stream's lease admits on the File Bar, an Agent's
    /// interface and what runs in the Session's terminals, which the Server reads only while a
    /// stream shows them, and the page host's attachment, which ends with its stream.
    pub(super) fn stream_only(&self) -> bool {
        self.workbench().is_some_and(stream_only)
    }
    pub(super) fn requires_sampling(&self) -> bool {
        // Host output and external filesystem/process state currently expose snapshot reads,
        // not change notifications. Commit-backed state, settings included, uses notifications.
        // An Agent's conversation record and its interface are such state.
        if self
            .workbench()
            .is_some_and(|request| conversation(request) || interface(request))
        {
            return true;
        }
        if let Some(WorkbenchRequest::Events(request)) = self.workbench()
            && let orchbee_workbench_protocol::SemanticEventsAction::Subscribe { filters, .. } =
                &request.action
        {
            use orchbee_workbench_protocol::{
                SemanticEventFilter as Filter, SemanticEventKind as Kind,
            };
            return filters.iter().any(|filter| !matches!(filter, Filter::Event { event, .. } if !matches!(event, Kind::PaneOutputChanged | Kind::PaneExited | Kind::PaneAgentDetected | Kind::PaneAgentStatusChanged)));
        }
        matches!(
            &self.kind,
            ApplicationRequestKind::Terminal(_)
                | ApplicationRequestKind::Workbench(
                    WorkbenchRequest::WorkspaceGit(_)
                        | WorkbenchRequest::WorktreeQuery(_)
                        | WorkbenchRequest::WorktreeListRead(_)
                        | WorkbenchRequest::Plugin(_)
                )
        )
    }
}

#[expect(
    clippy::too_many_arguments,
    reason = "each callback is a distinct Server authority the connection loop must not own"
)]
pub(super) fn run_network<Permit>(
    stream: &orchbee_local_ipc::LocalStream,
    intent_unknown: super::multiplex::IntentUnknown,
    files: Option<crate::file_bar::Relay>,
    mut execute: impl FnMut(MultiplexLaneId, ClientMessage) -> ServerMessage,
    mut store_file_chunk: impl FnMut(MultiplexLaneId, TerminalFileRequest, FileAnswer),
    mut answer_later: impl FnMut(WorkbenchRequest, LateResponse),
    mut execute_workbench: impl FnMut(MultiplexLaneId, WorkbenchRequest) -> WorkbenchExecution,
    execute_job_read: impl Fn(WorkbenchRequest) -> WorkbenchExecution + Sync,
    mut execute_agent: impl FnMut(AgentRequest) -> Result<AgentResult, AgentReadFault>,
    admit: impl Fn(Effect) -> Result<Permit, Refusal> + Sync,
    watch: impl FnOnce(&std::sync::Arc<orchbee_server::SessionChangeSignal>),
    viewer_ready: impl FnMut() -> Vec<orchbee_workbench_protocol::MultiplexViewerId>,
    mut cancel: impl FnMut(&WorkbenchRequest),
    close_lane: impl FnMut(MultiplexLaneId),
    maintenance: impl FnMut() -> io::Result<Option<std::time::Instant>>,
) -> Result<(), ApplicationConnectionError> {
    let mut records = super::record_stream::ClientRecordStream::new(stream)
        .map_err(ApplicationConnectionError::Prefix)?;
    let mut header = [0; 12];
    records
        .read_exact(&mut header)
        .map_err(ApplicationConnectionError::Prefix)?;
    let mut prefixed = super::multiplex::PrefixedStream {
        prefix: Cursor::new(header.to_vec()),
        stream: &mut records,
    };
    if header[..4] != WORKBENCH_MAGIC
        || !matches!(
            u16::from_be_bytes([header[6], header[7]]),
            orchbee_workbench_protocol::MULTIPLEX_OPEN_KIND | 70
        )
    {
        let signal = std::sync::Arc::new(orchbee_server::SessionChangeSignal::default());
        watch(&signal);
        let mut maintenance = maintenance;
        let mut seen = signal.pages_revision();
        return run_guarded(
            &mut prefixed,
            |request| execute(MultiplexLaneId::ROOT, request),
            |request| {
                // Each record is answered before the next, so nothing here outlives its answer.
                if stream_only(&request) {
                    WorkbenchExecution::Response(crate::workbench_service::unavailable_or_denied(
                        request, false,
                    ))
                } else {
                    execute_workbench(MultiplexLaneId::ROOT, request)
                }
            },
            execute_agent,
            &admit,
            // An answer that waits on the page host is asked for again once the page registry
            // changed. Meanwhile this connection keeps the registry's deadlines, as a multiplexed
            // one does, so the operation's own timeout ends it, and looks whether its Client
            // closed it, which withdraws the operation.
            || loop {
                let wake = signal.wake_revision();
                let pages = signal.pages_revision();
                if pages != seen {
                    seen = pages;
                    return Ok(());
                }
                if departed(stream) {
                    return Err(ApplicationConnectionError::Awaiting(
                        io::ErrorKind::UnexpectedEof.into(),
                    ));
                }
                let due = maintenance().map_err(ApplicationConnectionError::Awaiting)?;
                let now = std::time::Instant::now();
                let until = due.map_or(now + DEPARTURE_CHECK, |due| due.min(now + DEPARTURE_CHECK));
                if signal.pages_revision() == seen {
                    signal.wait(wake, Some(until.saturating_duration_since(now)));
                }
            },
        );
    }
    let capabilities = orchbee_workbench_protocol::MultiplexCapabilities {
        files: files.is_some(),
        ..orchbee_workbench_protocol::MultiplexCapabilities::default()
    };
    let first =
        orchbee_workbench_protocol::read_multiplex_message_admitting(&mut prefixed, capabilities)
            .map_err(ApplicationConnectionError::Multiplex)?;
    let signal = std::sync::Arc::new(orchbee_server::SessionChangeSignal::default());
    watch(&signal);
    super::multiplex::run(
        stream,
        first,
        intent_unknown,
        signal,
        |lane, request| {
            let _permit = admitted(admit(request.admission()))?;
            let mut bytes = Vec::new();
            match &request.kind {
                ApplicationRequestKind::Terminal(request) => {
                    write_server_message(&mut bytes, &execute(lane, request.clone()))
                        .map_err(ApplicationConnectionError::Write)?
                }
                ApplicationRequestKind::Workbench(request) => {
                    let response = match execute_workbench(lane, request.clone()) {
                        WorkbenchExecution::Response(response) => response,
                        WorkbenchExecution::Pending => {
                            return Err(ApplicationConnectionError::Pending);
                        }
                        WorkbenchExecution::OutcomeUnknown => {
                            return Err(ApplicationConnectionError::WorkbenchOutcomeUnknown);
                        }
                    };
                    write_workbench_response(&mut bytes, &response)
                        .map_err(ApplicationConnectionError::Workbench)?;
                }
                ApplicationRequestKind::Agent(request) => {
                    let response = execute_agent(request.clone())
                        .map_err(ApplicationConnectionError::AgentFault)?;
                    write_agent_result(&mut bytes, &response)
                        .map_err(ApplicationConnectionError::Agent)?;
                }
            }
            Ok(bytes)
        },
        viewer_ready,
        |request| {
            let _permit = admitted(admit(request.effect()))?;
            let request = request
                .workbench()
                .ok_or(ApplicationConnectionError::UnknownProtocol)?;
            let WorkbenchExecution::Response(response) = execute_job_read(request.clone()) else {
                return Err(ApplicationConnectionError::WorkbenchOutcomeUnknown);
            };
            let mut bytes = Vec::new();
            write_workbench_response(&mut bytes, &response)
                .map_err(ApplicationConnectionError::Workbench)?;
            Ok(bytes)
        },
        |lane, request, answer| {
            let permit = match admitted(admit(request.admission())) {
                Ok(permit) => permit,
                Err(error) => {
                    answer.give(Err(error));
                    return None;
                }
            };
            match request.kind {
                ApplicationRequestKind::Terminal(ClientMessage::TerminalFile(chunk)) => {
                    let write = move |message: ServerMessage| {
                        let mut bytes = Vec::new();
                        answer.give(
                            write_server_message(&mut bytes, &message)
                                .map(|()| bytes)
                                .map_err(ApplicationConnectionError::Write),
                        );
                    };
                    store_file_chunk(lane, chunk, Box::new(write));
                }
                ApplicationRequestKind::Workbench(
                    request @ (WorkbenchRequest::Usage(_) | WorkbenchRequest::AgentLookup(_)),
                ) => {
                    let write = move |response: WorkbenchResponse| {
                        let mut bytes = Vec::new();
                        answer.give(
                            write_workbench_response(&mut bytes, &response)
                                .map(|()| bytes)
                                .map_err(ApplicationConnectionError::Workbench),
                        );
                    };
                    answer_later(request, Box::new(write));
                }
                _ => answer.give(Err(ApplicationConnectionError::UnknownProtocol)),
            }
            Some(permit)
        },
        close_lane,
        |request| {
            if let Some(request) = request.workbench() {
                cancel(request);
            }
        },
        maintenance,
        files,
    )
    .map_err(ApplicationConnectionError::Multiplex)
}

/// How often a connection without multiplexing looks whether its Client closed it while an answer
/// waits.
const DEPARTURE_CHECK: std::time::Duration = std::time::Duration::from_millis(250);

/// Whether the Client of a connection without multiplexing closed it. Such a Client sends nothing
/// before its answer, so closing is how it withdraws what it asked.
fn departed(stream: &orchbee_local_ipc::LocalStream) -> bool {
    use orchbee_local_ipc::{AsLocalIo, PollFd, PollFlags, PollTimeout, poll};
    let mut sources = [PollFd::new(stream.as_local_io(), PollFlags::POLLIN)];
    poll(&mut sources, PollTimeout::ZERO).is_ok_and(|_| {
        sources[0]
            .revents()
            .is_some_and(|events| events.intersects(PollFlags::POLLHUP | PollFlags::POLLERR))
    })
}

/// Whether `request` is answered only while its stream stays open.
fn stream_only(request: &WorkbenchRequest) -> bool {
    conversation(request)
        || interface(request)
        || matches!(request, WorkbenchRequest::PageHost(request) if matches!(
            request.action,
            orchbee_workbench_protocol::PageHostAction::Attach { .. }
        ))
        || matches!(request, WorkbenchRequest::Processes(request) if matches!(
            request.action,
            orchbee_workbench_protocol::ProcessesAction::Watch { .. }
        ))
}

/// Whether `request` reads an Agent's conversation record.
fn conversation(request: &WorkbenchRequest) -> bool {
    matches!(request, WorkbenchRequest::PanelAgent(request) if matches!(
        request.action,
        orchbee_workbench_protocol::PanelAgentAction::Conversation { .. }
    ))
}

/// Whether `request` reads the interface an Agent shows.
fn interface(request: &WorkbenchRequest) -> bool {
    matches!(request, WorkbenchRequest::PanelAgent(request) if matches!(
        request.action,
        orchbee_workbench_protocol::PanelAgentAction::Interface { .. }
    ))
}

#[cfg(test)]
pub(super) fn run<Stream>(
    stream: &mut Stream,
    execute: impl FnMut(ClientMessage) -> ServerMessage,
    execute_workbench: impl FnMut(WorkbenchRequest) -> WorkbenchExecution,
    execute_agent: impl FnMut(AgentRequest) -> Result<AgentResult, AgentReadFault>,
) -> Result<(), ApplicationConnectionError>
where
    Stream: Read + Write,
{
    run_guarded(
        stream,
        execute,
        execute_workbench,
        execute_agent,
        |_| Ok(()),
        || Ok(()),
    )
}

pub(super) fn run_guarded<Stream, Permit>(
    stream: &mut Stream,
    mut execute: impl FnMut(ClientMessage) -> ServerMessage,
    mut execute_workbench: impl FnMut(WorkbenchRequest) -> WorkbenchExecution,
    mut execute_agent: impl FnMut(AgentRequest) -> Result<AgentResult, AgentReadFault>,
    mut admit: impl FnMut(Effect) -> Result<Permit, Refusal>,
    mut await_answer: impl FnMut() -> Result<(), ApplicationConnectionError>,
) -> Result<(), ApplicationConnectionError>
where
    Stream: Read + Write,
{
    loop {
        let mut prefix = [0; 4];
        stream
            .read_exact(&mut prefix)
            .map_err(ApplicationConnectionError::Prefix)?;
        match prefix {
            FRAME_MAGIC | PASTE_RECORD_MAGIC | SEND_RECORD_MAGIC | FILE_RECORD_MAGIC => {
                let request = read_client_message(&mut Cursor::new(prefix).chain(&mut *stream))
                    .map_err(ApplicationConnectionError::Read)?;
                let _permit = admitted(admit(effect::terminal(&request)))?;
                let result = execute(request);
                write_server_message(stream, &result).map_err(ApplicationConnectionError::Write)?;
            }
            WORKBENCH_MAGIC => {
                let request = read_workbench_request(&mut Cursor::new(prefix).chain(&mut *stream))
                    .map_err(ApplicationConnectionError::Workbench)?;
                let mut permit = admitted(admit(effect::workbench(&request)))?;
                // A page operation's answer waits on the page host, as does that of a command
                // waiting for its pages' leave checks.
                let asked = (matches!(request, WorkbenchRequest::PageOperation(_))
                    || crate::workbench_service::leave_checked(&request).is_some())
                .then(|| request.clone());
                let mut execution = execute_workbench(request);
                // While it waits it holds no lease, and each later ask is admitted as what it
                // does then.
                while let (WorkbenchExecution::Pending, Some(request)) = (&execution, &asked) {
                    drop(permit);
                    await_answer()?;
                    permit = admitted(admit(effect::awaited_workbench(request)))?;
                    execution = execute_workbench(request.clone());
                }
                let WorkbenchExecution::Response(result) = execution else {
                    return Err(ApplicationConnectionError::WorkbenchOutcomeUnknown);
                };
                write_workbench_response(stream, &result)
                    .map_err(ApplicationConnectionError::Workbench)?;
                drop(permit);
            }
            AGENT_MAGIC => {
                let request = read_agent_request(&mut Cursor::new(prefix).chain(&mut *stream))
                    .map_err(ApplicationConnectionError::Agent)?;
                let _permit = admitted(admit(effect::agent(&request)))?;
                let result =
                    execute_agent(request).map_err(ApplicationConnectionError::AgentFault)?;
                write_agent_result(stream, &result).map_err(ApplicationConnectionError::Agent)?;
            }
            _ => return Err(ApplicationConnectionError::UnknownProtocol),
        }
    }
}

#[derive(Debug)]
pub(super) enum ApplicationConnectionError {
    Stopping,
    /// A drained Server refused an intent. A multiplexed connection closes only that stream; a
    /// direct connection has no per-record refusal and ends.
    Draining,
    Prefix(io::Error),
    Multiplex(io::Error),
    UnknownProtocol,
    WorkbenchOutcomeUnknown,
    /// The answer waits on another party; the same request asks again for it.
    Pending,
    /// An answer stopped waiting: the Client closed the connection, or the owners' deadlines
    /// could not be kept.
    Awaiting(io::Error),
    Workbench(WorkbenchWireError),
    Agent(AgentWireError),
    AgentFault(AgentReadFault),
    Read(ReadMessageError),
    Write(WriteMessageError),
}

impl ApplicationConnectionError {
    /// The failure that ended the Connection. A multiplexed handler failure crosses the lane
    /// runner inside an `io::Error`; recovering it keeps the handler's own stage.
    pub(super) fn innermost(&self) -> &Self {
        if let Self::Multiplex(error) = self
            && let Some(inner) = error
                .get_ref()
                .and_then(|inner| inner.downcast_ref::<Self>())
        {
            return inner.innermost();
        }
        self
    }

    /// The Connection stage that failed, as a static diagnostic identifier.
    pub(super) const fn stage(&self) -> &'static str {
        match self {
            Self::Stopping | Self::Draining => "admission",
            Self::Prefix(_) => "record-prefix",
            Self::Multiplex(_) => "multiplex",
            Self::UnknownProtocol => "protocol-select",
            Self::WorkbenchOutcomeUnknown => "workbench-outcome",
            Self::Pending => "workbench-pending",
            Self::Awaiting(_) => "workbench-await",
            Self::Workbench(_) => "workbench-wire",
            Self::Agent(_) => "agent-wire",
            Self::AgentFault(_) => "agent-read",
            Self::Read(_) => "terminal-read",
            Self::Write(_) => "terminal-write",
        }
    }
}

impl fmt::Display for ApplicationConnectionError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Stopping => formatter.write_str("Session is stopping"),
            Self::Draining => formatter.write_str("Session is draining and admits no new intent"),
            Self::Prefix(error) => {
                write!(formatter, "Application record prefix read failed: {error}")
            }
            Self::Multiplex(error) => {
                write!(
                    formatter,
                    "Multiplexed application connection failed: {error}"
                )
            }
            Self::UnknownProtocol => formatter.write_str("Unknown application protocol"),
            Self::WorkbenchOutcomeUnknown => {
                formatter.write_str("Workbench command outcome is unknown")
            }
            Self::Pending => formatter.write_str("Workbench answer is pending"),
            Self::Awaiting(error) => write!(formatter, "Workbench answer wait ended: {error}"),
            Self::Workbench(error) => error.fmt(formatter),
            Self::Agent(error) => write!(formatter, "OBAP record exchange failed: {error}"),
            Self::AgentFault(error) => {
                write!(formatter, "Agent read could not be answered: {error}")
            }
            Self::Read(error) => write!(formatter, "OBCS request read failed: {error}"),
            Self::Write(error) => write!(formatter, "OBCS result write failed: {error}"),
        }
    }
}

impl std::error::Error for ApplicationConnectionError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Stopping | Self::Draining => None,
            Self::Prefix(error) | Self::Multiplex(error) | Self::Awaiting(error) => Some(error),
            Self::UnknownProtocol | Self::WorkbenchOutcomeUnknown | Self::Pending => None,
            Self::Workbench(error) => Some(error),
            Self::Agent(error) => Some(error),
            Self::AgentFault(error) => Some(error),
            Self::Read(error) => Some(error),
            Self::Write(error) => Some(error),
        }
    }
}

#[cfg(test)]
mod tests;
