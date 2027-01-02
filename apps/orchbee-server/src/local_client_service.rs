//! Owns bounded local Client connection admission: the same-user check, the `OBHS` handshake and
//! its control requests, connection registration, and transfer into application service dispatch.
//! It does not own canonical Workbench transitions or infer product Session identity from a Client
//! connection generation.

use orchbee_local_ipc::{LocalListener as UnixListener, LocalStream as UnixStream};
#[cfg(unix)]
use std::fs;
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
#[cfg(target_os = "macos")]
use std::os::unix::fs::{FileTypeExt, MetadataExt};
use std::{
    io,
    num::NonZeroU32,
    path::Path,
    sync::{Arc, Mutex},
    thread,
};

use orchbee_connection_handshake::{
    AGENT_COMMAND_LIST, AGENT_CONVERSATION_MACHINES, AGENT_CONVERSATION_RECORD,
    AGENT_CONVERSATION_TITLE, AGENT_DRAFTS, AGENT_EARLIER_CONVERSATIONS, AGENT_EXIT_HINT,
    AGENT_INTERFACE, AGENT_NEW_CONVERSATION, AGENT_PROVIDER_DOUBAO, AGENT_SCREEN_ROWS,
    AGENT_START_CHOICES, AGENT_START_MESSAGE, AGENT_STATE_SINCE, AcceptorLoad, AcceptorMessage,
    AcceptorProfile, Build, CANDIDATE_DEADLINE, CLIENT_KIND, CONFIGURED_COMMAND_SOURCE_EXITED,
    CapabilityName, CohortIdentity, ConnectionKind, Decision, DrainResult, ENDED_BEFORE_RESTART,
    ExitResult, Extensions, FILES, FILES_EDIT, FILES_GRAPH, FILES_HISTORY, FILES_LINE_COUNTS,
    FILES_SEARCH, FILES_TERMINAL, LAUNCH_FAILURE_CAUSE, MACHINE_DISCONNECTED, MANAGED_FISH,
    ProductVersion, RECONNECT, ReadError, RequestKind, RequestName, STREAM_OUTCOME_UNKNOWN,
    TERMINAL_FOCUS, TERMINAL_LIMIT_REACHED, TERMINAL_RUNTIME_HUB_ELEVATED,
    TERMINAL_RUNTIME_MACHINE_UPDATES, TERMINAL_RUNTIME_MACHINES, TERMINAL_RUNTIME_STOPS,
    UNBOUNDED_CHILD_TERMINALS, Unsupported, WORKBENCH_AREAS, WORKBENCH_LOCAL_PAGES,
    WORKBENCH_PROCESSES, WORKBENCH_USAGE, WORKBENCH_WEB_PAGES, WORKSPACE_GIT_CHANGES,
    WORKTREE_BRANCH_REMOVAL, WORKTREE_PROGRESS, WORKTREE_REPOSITORIES, WORKTREE_SETS,
    WORKTREES_PATH, encode_acceptor_frame, read_initiator_message,
};
use orchbee_local_client_protocol::{
    LocalClientMessage, ReadMessageError, RejectionReason, read_message, write_message,
};
use orchbee_local_peer_credentials::require_same_effective_user;

use self::application_connection::ApplicationConnectionError;
use self::diagnostic::Diagnostic;
use crate::agent_service::{AgentPolicy, AgentService};
use crate::client_connection_registry::{ClientConnectionAdmission, ClientConnectionRegistry};
use crate::fault_records::ListenerRecovery;
use crate::viewer_ready::ConnectionViewerReady;

use crate::local_terminal_service::LocalTerminalService;
use crate::workbench_service::{WorkbenchPolicy, WorkbenchService};

mod application_connection;
mod diagnostic;
mod managed;
mod multiplex;
mod query;
mod record_stream;
mod stop_control;
pub(crate) use managed::{ManagedClients, Owner as ManagedOwner, start as start_managed};

const MAXIMUM_CLIENT_CONNECTIONS: usize = 48;

/// How long an `exit` requester waits for the lifecycle owner to end the process; the owner's own
/// budget is shorter, so a reply arrives unless the owner stalls.
const EXIT_REPLY_WINDOW: std::time::Duration = std::time::Duration::from_secs(40);

/// How long a `handover` requester waits for the lifecycle owner's answer; a `prepare` settles
/// in-flight work, captures the Session and releases the Worker within a shorter budget.
const HANDOVER_REPLY_WINDOW: std::time::Duration = std::time::Duration::from_secs(40);

/// What the Client endpoint states about this Server in the handshake, and the Worker it lists in
/// a `query` reply.
#[derive(Clone, Debug)]
pub(crate) struct ServerIdentity {
    profile: AcceptorProfile,
    worker: ServingWorker,
}

/// The process identifier of the Worker that serves this Server now, shared with the owner that
/// replaces a lost Worker: none while no Worker serves, so `query` lists none.
#[derive(Clone, Debug, Default)]
pub(crate) struct ServingWorker(Arc<std::sync::atomic::AtomicU32>);

impl ServingWorker {
    fn new(worker: Option<u32>) -> Self {
        Self(Arc::new(std::sync::atomic::AtomicU32::new(
            worker.unwrap_or(0),
        )))
    }

    /// Records the Worker that serves now, or none.
    pub(crate) fn set(&self, worker: Option<u32>) {
        self.0
            .store(worker.unwrap_or(0), std::sync::atomic::Ordering::Release);
    }

    pub(crate) fn get(&self) -> Option<NonZeroU32> {
        NonZeroU32::new(self.0.load(std::sync::atomic::Ordering::Acquire))
    }
}

impl ServerIdentity {
    /// This build's `client-server` acceptor. `cohort` is the verified cohort identity the Server
    /// runs from, if any, and `worker` the process identifier of the Worker it started.
    pub(crate) fn local(cohort: Option<&str>, worker: Option<u32>) -> Self {
        let product_version = ProductVersion::new(env!("CARGO_PKG_VERSION"))
            .expect("the package version is printable ASCII");
        let build = Build {
            commit: None,
            cohort: cohort.and_then(|identity| CohortIdentity::parse(identity).ok()),
        };
        let mut profile = AcceptorProfile::local(
            ConnectionKind::ClientServer,
            product_version,
            build,
            orchbee_local_runtime::environment_name(),
        );
        // The registry declares `workbench-web-pages` without offering it: release builds accept it
        // only once their switch says so.
        if orchbee_local_runtime::web_pages_live() {
            profile.capabilities = profile
                .capabilities
                .with(CapabilityName::new(WORKBENCH_WEB_PAGES).expect("a registered name"))
                .expect("one more name stays within the capability bound");
        }
        Self {
            profile,
            worker: ServingWorker::new(worker),
        }
    }

    /// The shared record of the Worker this identity lists.
    pub(crate) fn serving_worker(&self) -> ServingWorker {
        self.worker.clone()
    }

    /// This identity for a Server that runs no File Bar, which therefore lists none of `files`,
    /// `files-edit`, `files-graph`, `files-history`, `files-line-counts`, `files-search`,
    /// `files-terminal` and `agent-conversation-record`.
    pub(crate) fn without_file_bar(mut self) -> Self {
        self.profile.capabilities = self
            .profile
            .capabilities
            .without(FILES)
            .without(FILES_EDIT)
            .without(FILES_GRAPH)
            .without(FILES_HISTORY)
            .without(FILES_LINE_COUNTS)
            .without(FILES_SEARCH)
            .without(FILES_TERMINAL)
            .without(AGENT_CONVERSATION_RECORD);
        self
    }
}

pub(crate) fn start(
    endpoint: &Path,
    identity: ServerIdentity,
    terminals: Arc<LocalTerminalService>,
) -> io::Result<thread::JoinHandle<io::Result<()>>> {
    // An administrator shell of this user, such as a Win32-OpenSSH session, is a Client too.
    #[cfg(windows)]
    let listener = UnixListener::bind_admitting_elevated(endpoint)?;
    #[cfg(unix)]
    let listener = UnixListener::bind(endpoint)?;
    #[cfg(unix)]
    fs::set_permissions(endpoint, fs::Permissions::from_mode(0o600))?;
    let agents = Arc::new(AgentService::open(AgentPolicy {
        read: true,
        manage: true,
    })?);
    start_listener(listener, identity, terminals, agents)
}

/// Where the managed Client listener binds: its endpoint, and on POSIX also the pending path,
/// beside the endpoint, that Linux binds first.
#[cfg(unix)]
pub(crate) type ManagedEndpoint<'a> = (&'a Path, &'a Path);
#[cfg(windows)]
pub(crate) type ManagedEndpoint<'a> = &'a Path;

/// Binds the managed Client endpoint. On Linux the socket is bound at `pending`, beside the
/// endpoint, and renamed onto it once private, so the endpoint appears ready in one step.
#[cfg(target_os = "linux")]
fn bind_managed((endpoint, pending): ManagedEndpoint<'_>) -> io::Result<UnixListener> {
    use nix::fcntl::{OFlag, open};
    use rustix::fs::{RenameFlags, renameat_with};
    let parent = endpoint.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let name = endpoint.file_name().ok_or(io::ErrorKind::InvalidInput)?;
    let pending_name = pending.file_name().ok_or(io::ErrorKind::InvalidInput)?;
    if pending.parent() != Some(parent) {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let directory = open(
        parent,
        OFlag::O_RDONLY | OFlag::O_DIRECTORY | OFlag::O_NOFOLLOW | OFlag::O_CLOEXEC,
        nix::sys::stat::Mode::empty(),
    )?;
    let listener = UnixListener::bind(pending)?;
    #[cfg(unix)]
    fs::set_permissions(pending, fs::Permissions::from_mode(0o600))?;
    renameat_with(
        &directory,
        pending_name,
        &directory,
        name,
        RenameFlags::NOREPLACE,
    )?;
    Ok(listener)
}

#[cfg(target_os = "macos")]
fn bind_managed((endpoint, _pending): ManagedEndpoint<'_>) -> io::Result<UnixListener> {
    let listener = UnixListener::bind(endpoint)?;
    use nix::unistd::geteuid;

    // The private socket folder is already mode-checked. macOS applies
    // Unix-socket permissions through chmod(path); fstat(socket_fd) does not
    // expose the pathname vnode identity, so validate the protected path.
    fs::set_permissions(endpoint, fs::Permissions::from_mode(0o600))?;
    let pathname = fs::symlink_metadata(endpoint)?;
    let invalid_reason = if !pathname.file_type().is_socket() {
        Some("managed Client path is not a socket")
    } else if pathname.uid() != geteuid().as_raw() {
        Some("managed Client socket has a different owner")
    } else if pathname.mode() & 0o777 != 0o600 {
        Some("managed Client socket permissions are not private")
    } else if pathname.nlink() != 1 {
        Some("managed Client socket has an unexpected link count")
    } else {
        None
    };
    if let Some(reason) = invalid_reason {
        return Err(io::Error::new(io::ErrorKind::InvalidData, reason));
    }
    Ok(listener)
}

fn start_listener(
    listener: UnixListener,
    identity: ServerIdentity,
    terminals: Arc<LocalTerminalService>,
    agents: Arc<AgentService>,
) -> io::Result<thread::JoinHandle<io::Result<()>>> {
    terminals.bind_agent_names(&agents)?;
    let registry = Arc::new(Mutex::new(ClientConnectionRegistry::new()));
    let connection_slots = Arc::new(ConnectionSlots::new());
    let identity = Arc::new(identity);
    let workbench = Arc::new(WorkbenchService::new(
        WorkbenchPolicy {
            read: true,
            manage_navigation: true,
            associate_directory: true,
            create_terminal: true,
            manage_terminal_lifecycle: true,
        },
        Arc::clone(&terminals),
    ));
    thread::Builder::new()
        .name("orchbee-local-client-listener".to_owned())
        .spawn(move || {
            serve(
                listener,
                registry,
                connection_slots,
                identity,
                terminals,
                workbench,
                agents,
            )
        })
}

fn serve(
    listener: UnixListener,
    registry: Arc<Mutex<ClientConnectionRegistry>>,
    connection_slots: Arc<ConnectionSlots>,
    identity: Arc<ServerIdentity>,
    terminals: Arc<LocalTerminalService>,
    workbench: Arc<WorkbenchService>,
    agents: Arc<AgentService>,
) -> io::Result<()> {
    // The listener owns the canonical Agent runtime: when this loop ends,
    // the guard disposes it so already-admitted connections observe genuine
    // `runtime-unavailable` rather than fabricated state.
    let _runtime_owner = AgentRuntimeOwner::new(Arc::clone(&agents));
    // One failed accept or handler start drops only that candidate; the loop records it, pauses,
    // and keeps listening, so it never ends on its own.
    let mut recovery = ListenerRecovery::new("client");
    loop {
        match listener.accept() {
            Ok((stream, _address)) => {
                let Some(connection_slot) = connection_slots.acquire() else {
                    continue;
                };
                let candidate_registry = Arc::clone(&registry);
                let candidate_identity = Arc::clone(&identity);
                let candidate_terminals = Arc::clone(&terminals);
                let candidate_workbench = Arc::clone(&workbench);
                let candidate_agents = Arc::clone(&agents);
                let candidate = thread::Builder::new()
                    .name("orchbee-local-client".to_owned())
                    .spawn(move || {
                        handle_candidate(
                            stream,
                            &candidate_registry,
                            &candidate_identity,
                            connection_slot,
                            &candidate_terminals,
                            &candidate_workbench,
                            &candidate_agents,
                        );
                    });
                // The unstarted closure drops the stream and slot, closing the candidate.
                if let Err(error) = candidate {
                    diagnostic::report(
                        &Diagnostic::new("accept", "spawn-handler").caused_by(&error),
                    );
                    thread::sleep(recovery.fault("spawn-handler", Some(error.kind())));
                }
            }
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(error) => {
                diagnostic::report(&Diagnostic::new("accept", "listener").caused_by(&error));
                thread::sleep(recovery.fault("accept", Some(error.kind())));
            }
        }
    }
}

fn handle_candidate(
    stream: UnixStream,
    registry: &Arc<Mutex<ClientConnectionRegistry>>,
    identity: &ServerIdentity,
    _connection_slot: ConnectionSlot,
    terminals: &LocalTerminalService,
    workbench: &WorkbenchService,
    agents: &AgentService,
) {
    handle_candidate_control(
        stream,
        registry,
        identity,
        _connection_slot,
        terminals,
        workbench,
        stop_control::StopControl::unmanaged(agents),
    );
}

fn handle_candidate_control(
    mut stream: UnixStream,
    registry: &Arc<Mutex<ClientConnectionRegistry>>,
    identity: &ServerIdentity,
    _connection_slot: ConnectionSlot,
    terminals: &LocalTerminalService,
    workbench: &WorkbenchService,
    control: stop_control::StopControl<'_>,
) {
    let accepted = std::time::Instant::now();
    let agents = control.agents;
    if let Err(error) = stream
        .set_read_timeout(Some(CANDIDATE_DEADLINE))
        .and_then(|()| stream.set_write_timeout(Some(CANDIDATE_DEADLINE)))
    {
        diagnostic::drop_candidate(
            &Diagnostic::new("handshake", "transport-setup").caused_by(&error),
        );
        return;
    }
    if require_same_effective_user(&stream).is_err() {
        diagnostic::drop_candidate(&Diagnostic::new("handshake", "peer-credentials"));
        return;
    }
    let profile = &identity.profile;
    let message = match read_initiator_message(&mut stream) {
        Ok(message) => message,
        Err(ReadError::Io(error))
            if matches!(
                error.kind(),
                io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
            ) =>
        {
            let rejection = profile.reject(orchbee_connection_handshake::RejectionReason::Timeout);
            let _delivered = send_handshake(&mut stream, &AcceptorMessage::Rejection(rejection));
            return;
        }
        // A pre-handshake peer, a malformed frame, or a candidate that left.
        Err(
            ReadError::Io(_)
            | ReadError::Closed
            | ReadError::ForeignProtocol
            | ReadError::Malformed(_),
        ) => {
            let rejection =
                profile.reject(orchbee_connection_handshake::RejectionReason::Malformed);
            let _delivered = send_handshake(&mut stream, &AcceptorMessage::Rejection(rejection));
            return;
        }
    };
    // What an admitted Client offered stays with its connection for the `query` reply.
    let offer = match &message {
        orchbee_connection_handshake::InitiatorMessage::Offer(offer) => {
            Some(crate::client_connection_registry::ClientOffer::of(offer))
        }
        _ => None,
    };
    let session_slot_free = match registry.lock() {
        Ok(registry) => registry.has_capacity(),
        Err(_poisoned) => {
            diagnostic::drop_candidate(&Diagnostic::new("admission", "registry-poisoned"));
            return;
        }
    };
    // A drained or exiting Server refuses offers with `stopping`. A recorded Session stop still
    // answers them, so its status and retry exchanges reach the stop owner; it refuses only the
    // Client phase below.
    let load = AcceptorLoad {
        session_slot_free,
        control_slot_free: true,
        state: control.offer_state(),
    };
    let (intent_unknown, names_source_exited, named_reasons, names_files) = match profile
        .decide(&message, load)
    {
        Decision::Accept(answer) => {
            let unknown = if answer.capabilities.contains(STREAM_OUTCOME_UNKNOWN) {
                multiplex::IntentUnknown::ClosesStream
            } else {
                multiplex::IntentUnknown::EndsConnection
            };
            let source_exited = answer
                .capabilities
                .contains(CONFIGURED_COMMAND_SOURCE_EXITED);
            let named = crate::workbench_service::Naming {
                terminal_limit: answer.capabilities.contains(TERMINAL_LIMIT_REACHED),
                machine_disconnected: answer.capabilities.contains(MACHINE_DISCONNECTED),
                runtime_machines: answer.capabilities.contains(TERMINAL_RUNTIME_MACHINES),
                runtime_machine_updates: answer
                    .capabilities
                    .contains(TERMINAL_RUNTIME_MACHINE_UPDATES),
                runtime_hub_elevated: answer.capabilities.contains(TERMINAL_RUNTIME_HUB_ELEVATED),
                runtime_stops: answer.capabilities.contains(TERMINAL_RUNTIME_STOPS),
                unbounded_children: answer.capabilities.contains(UNBOUNDED_CHILD_TERMINALS),
                terminal_focus: answer.capabilities.contains(TERMINAL_FOCUS),
                launch_failure_cause: answer.capabilities.contains(LAUNCH_FAILURE_CAUSE),
                ended_before_restart: answer.capabilities.contains(ENDED_BEFORE_RESTART),
                client_kind: answer.capabilities.contains(CLIENT_KIND),
                workspace_git_changes: answer.capabilities.contains(WORKSPACE_GIT_CHANGES),
                agent_provider_doubao: answer.capabilities.contains(AGENT_PROVIDER_DOUBAO),
                agent_screen_rows: answer.capabilities.contains(AGENT_SCREEN_ROWS),
                agent_exit_hint: answer.capabilities.contains(AGENT_EXIT_HINT),
                worktrees_path: answer.capabilities.contains(WORKTREES_PATH),
                worktree_branch_removal: answer.capabilities.contains(WORKTREE_BRANCH_REMOVAL),
                worktree_progress: answer.capabilities.contains(WORKTREE_PROGRESS),
                worktree_repositories: answer.capabilities.contains(WORKTREE_REPOSITORIES),
                worktree_sets: answer.capabilities.contains(WORKTREE_SETS),
                workbench_areas: answer.capabilities.contains(WORKBENCH_AREAS),
                workbench_web_pages: answer.capabilities.contains(WORKBENCH_WEB_PAGES),
                workbench_local_pages: answer.capabilities.contains(WORKBENCH_LOCAL_PAGES),
                workbench_processes: answer.capabilities.contains(WORKBENCH_PROCESSES),
                workbench_usage: answer.capabilities.contains(WORKBENCH_USAGE),
                agent_conversation_record: answer.capabilities.contains(AGENT_CONVERSATION_RECORD),
                agent_conversation_machines: answer
                    .capabilities
                    .contains(AGENT_CONVERSATION_MACHINES),
                agent_interface: answer.capabilities.contains(AGENT_INTERFACE),
                agent_start_choices: answer.capabilities.contains(AGENT_START_CHOICES),
                agent_start_message: answer.capabilities.contains(AGENT_START_MESSAGE),
                agent_command_list: answer.capabilities.contains(AGENT_COMMAND_LIST),
                agent_earlier_conversations: answer
                    .capabilities
                    .contains(AGENT_EARLIER_CONVERSATIONS),
                agent_drafts: answer.capabilities.contains(AGENT_DRAFTS),
                agent_new_conversation: answer.capabilities.contains(AGENT_NEW_CONVERSATION),
                agent_conversation_title: answer.capabilities.contains(AGENT_CONVERSATION_TITLE),
                managed_fish: answer.capabilities.contains(MANAGED_FISH),
                agent_state_since: answer.capabilities.contains(AGENT_STATE_SINCE),
            };
            // The answer's capabilities, which the File Bar relay checks, when it lists `files`.
            let files = answer
                .capabilities
                .contains(FILES)
                .then(|| answer.capabilities.clone());
            if !send_handshake(&mut stream, &AcceptorMessage::Answer(answer)) {
                return;
            }
            (unknown, source_exited, named, files)
        }
        Decision::Reject(rejection) => {
            let _delivered = send_handshake(&mut stream, &AcceptorMessage::Rejection(rejection));
            return;
        }
        Decision::Unsupported(reply) => {
            let _delivered = send_handshake(&mut stream, &AcceptorMessage::Unsupported(reply));
            return;
        }
        Decision::Serve(RequestKind::Query) => {
            let clients = registry
                .lock()
                .map(|registry| registry.offers())
                .unwrap_or_default();
            query::respond(
                &mut stream,
                identity,
                control.process_state(),
                terminals,
                accepted,
                &clients,
                &query::Served {
                    keeps_terminals: control.serves_handover(),
                    restarts: control.restarts(),
                },
            );
            return;
        }
        Decision::Serve(RequestKind::Drain) => {
            match control.drain() {
                Some(state) => {
                    let result = DrainResult {
                        state,
                        extensions: Extensions::new(),
                    };
                    let _delivered =
                        send_handshake(&mut stream, &AcceptorMessage::DrainResult(result));
                }
                None => send_unsupported(&mut stream, RequestKind::Drain),
            }
            return;
        }
        // The reply goes out once the lifecycle owner has settled in-flight work and ended the
        // Worker, and before this process ends.
        Decision::Serve(RequestKind::Exit) => {
            let deadline = std::time::Instant::now() + EXIT_REPLY_WINDOW;
            let served = control.exit_before(deadline, || {
                let result = ExitResult {
                    extensions: Extensions::new(),
                };
                let _delivered = send_handshake(&mut stream, &AcceptorMessage::ExitResult(result));
            });
            if !served {
                send_unsupported(&mut stream, RequestKind::Exit);
            }
            return;
        }
        // A managed Server runs a relayed restart as its helper at once, naming the request's
        // ticket in its `restarts` report; any other answers as an older one does.
        Decision::Serve(
            kind @ RequestKind::Handover {
                step: orchbee_connection_handshake::HandoverStep::Restart,
                ticket,
            },
        ) => {
            let client = match &message {
                orchbee_connection_handshake::InitiatorMessage::Request(request) => request
                    .extensions
                    .get(orchbee_connection_handshake::RESTART_CLIENT)
                    .and_then(serde_json::Value::as_str),
                _ => None,
            };
            match control.restart(ticket, client) {
                Some(outcome) => {
                    let result = orchbee_connection_handshake::HandoverResult {
                        outcome,
                        extensions: Extensions::new(),
                    };
                    let _delivered =
                        send_handshake(&mut stream, &AcceptorMessage::HandoverResult(result));
                }
                None => send_unsupported(&mut stream, kind),
            }
            return;
        }
        // A managed Server hands its Session to a successor; any other answers as an older one
        // does. An answer that does not come in time is not sent: the lease and the Session
        // record decide the restart.
        Decision::Serve(kind @ RequestKind::Handover { step, ticket }) => {
            let answered = control.handover(
                step,
                ticket,
                std::time::Instant::now() + HANDOVER_REPLY_WINDOW,
            );
            match answered {
                Some(Some(outcome)) => {
                    let result = orchbee_connection_handshake::HandoverResult {
                        outcome,
                        extensions: Extensions::new(),
                    };
                    let _delivered =
                        send_handshake(&mut stream, &AcceptorMessage::HandoverResult(result));
                }
                Some(None) => {}
                None => send_unsupported(&mut stream, kind),
            }
            return;
        }
    };

    let message = match read_message(&mut stream) {
        Ok(message) => message,
        Err(ReadMessageError::Io(error))
            if matches!(
                error.kind(),
                io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
            ) =>
        {
            send_rejection(&mut stream, RejectionReason::HandshakeTimeout);
            return;
        }
        Err(ReadMessageError::Io(_) | ReadMessageError::Protocol(_)) => {
            send_rejection(&mut stream, RejectionReason::MalformedFrame);
            return;
        }
    };
    if let LocalClientMessage::SessionStopRequest(request) = message {
        let result = control.request(&request);
        if let Err(error) =
            write_message(&mut stream, &LocalClientMessage::SessionStopResult(result))
        {
            diagnostic::report(
                &Diagnostic::new("session-stop", "deliver-result").caused_by(&error),
            );
        }
        return;
    }
    let LocalClientMessage::ClientHello = message else {
        send_rejection(&mut stream, RejectionReason::WrongMessage);
        return;
    };
    let reconnects = offer
        .as_ref()
        .is_some_and(|offer| offer.capabilities.contains(RECONNECT));
    let Some(admission_lease) = control.enter(reconnects) else {
        send_rejection(&mut stream, RejectionReason::Stopping);
        return;
    };

    let admission = match registry.lock() {
        Ok(mut registry) => {
            let admission = registry.admit();
            if let (ClientConnectionAdmission::Accepted { generation }, Some(offer)) =
                (admission, offer)
            {
                registry.note_offer(generation, offer);
            }
            admission
        }
        Err(_poisoned) => {
            diagnostic::drop_candidate(&Diagnostic::new("admission", "registry-poisoned"));
            return;
        }
    };
    let generation = match admission {
        ClientConnectionAdmission::Accepted { generation } => generation,
        ClientConnectionAdmission::CapacityExceeded => {
            send_rejection(&mut stream, RejectionReason::CapacityExceeded);
            return;
        }
        ClientConnectionAdmission::GenerationExhausted => {
            diagnostic::drop_candidate(&Diagnostic::new("admission", "generation-exhausted"));
            return;
        }
    };
    let _connection_registration =
        ClientConnectionRegistration::new(Arc::clone(registry), generation);
    let workbench_connection = workbench
        .client_connection(generation)
        .naming_source_exited(names_source_exited)
        .naming(named_reasons);
    if write_message(
        &mut stream,
        &LocalClientMessage::ClientAccepted { generation },
    )
    .is_err()
    {
        return;
    }
    if stream.set_read_timeout(None).is_err() || stream.set_write_timeout(None).is_err() {
        return;
    }
    drop(admission_lease);

    let viewer_ready = Arc::new(ConnectionViewerReady::default());
    // A lane holds its viewer slots in place; boxed, the lane map's nodes stay small.
    let terminal_connection = || {
        Box::new(
            terminals
                .client_connection()
                .with_viewer_ready(Arc::clone(&viewer_ready))
                .naming_managed_fish(named_reasons.managed_fish),
        )
    };
    let connections = std::cell::RefCell::new(std::collections::BTreeMap::new());
    // A connection whose answer lists `files` relays its File Bar streams to the Session's.
    let files = terminals
        .file_bar()
        .zip(names_files)
        .zip(orchbee_files_protocol::ConnectionId::new(generation.get()))
        .map(|((bar, capabilities), connection)| {
            bar.relay(connection, workbench.file_bar_grant(), capabilities)
                .admitting_follows(workbench_connection.agent_conversations())
        });
    let connection_result = application_connection::run_network(
        &stream,
        intent_unknown,
        files,
        |lane, request| {
            connections
                .borrow_mut()
                .entry(lane)
                .or_insert_with(terminal_connection)
                .execute(request)
        },
        |lane, request, answer| {
            connections
                .borrow_mut()
                .entry(lane)
                .or_insert_with(terminal_connection)
                .store_file_chunk(request, answer);
        },
        |request, answer| workbench_connection.answer_later(request, answer),
        |lane, request| match request {
            // The lifecycle owner, not the Workbench, records a Session stop.
            orchbee_workbench_protocol::WorkbenchRequest::SessionStop(request) => {
                crate::workbench_service::WorkbenchExecution::Response(
                    orchbee_workbench_protocol::WorkbenchResponse::SessionStop(
                        control.stop_session(
                            &request,
                            terminals.workbench_session_matches(&request.session_id),
                        ),
                    ),
                )
            }
            // The Session's remote nodes, not the Workbench, release a machine.
            orchbee_workbench_protocol::WorkbenchRequest::MachineRelease(request) => {
                crate::workbench_service::WorkbenchExecution::Response(
                    orchbee_workbench_protocol::WorkbenchResponse::MachineRelease(
                        terminals.release_machine(&request),
                    ),
                )
            }
            // The update job, not the Workbench, answers a check for updates.
            orchbee_workbench_protocol::WorkbenchRequest::UpdateCheck(request) => {
                crate::workbench_service::WorkbenchExecution::Response(
                    orchbee_workbench_protocol::WorkbenchResponse::UpdateCheck(
                        control.update_check(
                            &request,
                            terminals.workbench_session_matches(&request.session_id),
                        ),
                    ),
                )
            }
            request => workbench_connection.execute_scoped(request, lane),
        },
        |request| workbench_connection.execute(request),
        |request| match request {
            orchbee_agent_observation_protocol::AgentRequest::Changes(request) => agents
                .execute_changes_prepared(request, || terminals.prepare_agent_drain_read(agents))
                .map(orchbee_agent_observation_protocol::AgentResult::Changes),
            orchbee_agent_observation_protocol::AgentRequest::Read(request) => agents
                .execute_prepared(request, || terminals.prepare_agent_drain_read(agents))
                .map(orchbee_agent_observation_protocol::AgentResult::Read),
            orchbee_agent_observation_protocol::AgentRequest::Launch(request) => {
                Ok(orchbee_agent_observation_protocol::AgentResult::Launch(
                    agents.execute_launch_prepared(
                        request,
                        || terminals.prepare_agent_drain_read(agents),
                        || terminals.observed_commands(),
                    ),
                ))
            }
            orchbee_agent_observation_protocol::AgentRequest::Names(request) => {
                Ok(orchbee_agent_observation_protocol::AgentResult::Names(
                    terminals.execute_agent_names(agents, request),
                ))
            }
        },
        |effect| control.admit(effect),
        |signal| {
            workbench_connection.watch_changes(signal);
            agents.watch_changes(signal);
            viewer_ready.bind(signal);
        },
        || viewer_ready.take(),
        |request| workbench_connection.cancel_subscription(request),
        |lane| {
            connections.borrow_mut().remove(&lane);
            workbench_connection.close_lane(lane);
        },
        || workbench_connection.maintain_subscription_deadline(),
    );
    report_connection_end(connection_result, generation);
}

/// Reports a Connection that ended on a fault; Session stop, a drain refusing an intent, and a
/// departed peer are ordinary ends.
fn report_connection_end(
    result: Result<(), ApplicationConnectionError>,
    generation: std::num::NonZeroU64,
) {
    let Err(error) = result else {
        return;
    };
    let failure = error.innermost();
    let departed = diagnostic::io_kind(failure).is_some_and(|kind| {
        matches!(
            kind,
            io::ErrorKind::UnexpectedEof
                | io::ErrorKind::ConnectionReset
                | io::ErrorKind::ConnectionAborted
                | io::ErrorKind::BrokenPipe
        )
    });
    if departed
        || matches!(
            failure,
            ApplicationConnectionError::Stopping | ApplicationConnectionError::Draining
        )
    {
        return;
    }
    diagnostic::report(
        &Diagnostic::new("application-connection", failure.stage())
            .caused_by(failure)
            .connection(generation),
    );
}

/// Without a lifecycle owner, `drain` and `exit` are unsupported; no Server serves `handover`.
fn send_unsupported(stream: &mut UnixStream, kind: RequestKind) {
    if let Ok(request) = RequestName::new(kind.as_str()) {
        let reply = Unsupported {
            request,
            extensions: Extensions::new(),
        };
        let _delivered = send_handshake(stream, &AcceptorMessage::Unsupported(reply));
    }
}

fn send_rejection(stream: &mut UnixStream, reason: RejectionReason) {
    let _result = write_message(stream, &LocalClientMessage::Rejected { reason });
}

/// Writes one handshake reply and reports whether it was delivered; a refused candidate closes
/// either way.
fn send_handshake(stream: &mut UnixStream, message: &AcceptorMessage) -> bool {
    use std::io::Write;
    let Ok(frame) = encode_acceptor_frame(message) else {
        diagnostic::drop_candidate(&Diagnostic::new("handshake", "encode-reply"));
        return false;
    };
    stream
        .write_all(&frame)
        .and_then(|()| stream.flush())
        .is_ok()
}

/// Disposes the canonical Agent runtime when the owning listener loop
/// ends; runtime disposal is the single unavailability authority.
struct AgentRuntimeOwner {
    agents: Arc<AgentService>,
}

impl AgentRuntimeOwner {
    const fn new(agents: Arc<AgentService>) -> Self {
        Self { agents }
    }
}

impl Drop for AgentRuntimeOwner {
    fn drop(&mut self) {
        self.agents.shutdown();
    }
}

struct ClientConnectionRegistration {
    registry: Arc<Mutex<ClientConnectionRegistry>>,
    generation: std::num::NonZeroU64,
}

impl ClientConnectionRegistration {
    const fn new(
        registry: Arc<Mutex<ClientConnectionRegistry>>,
        generation: std::num::NonZeroU64,
    ) -> Self {
        Self {
            registry,
            generation,
        }
    }
}

impl Drop for ClientConnectionRegistration {
    fn drop(&mut self) {
        let mut registry = match self.registry.lock() {
            Ok(registry) => registry,
            Err(poisoned) => poisoned.into_inner(),
        };
        let _was_active = registry.disconnect(self.generation);
    }
}

struct ConnectionSlots {
    in_use: Mutex<usize>,
}

impl ConnectionSlots {
    const fn new() -> Self {
        Self {
            in_use: Mutex::new(0),
        }
    }

    fn acquire(self: &Arc<Self>) -> Option<ConnectionSlot> {
        let mut in_use = self.in_use.lock().ok()?;
        if *in_use >= MAXIMUM_CLIENT_CONNECTIONS {
            return None;
        }
        *in_use += 1;
        Some(ConnectionSlot(Arc::clone(self)))
    }

    fn release(&self) {
        let mut in_use = match self.in_use.lock() {
            Ok(in_use) => in_use,
            Err(poisoned) => poisoned.into_inner(),
        };
        *in_use = in_use.saturating_sub(1);
    }
}

struct ConnectionSlot(Arc<ConnectionSlots>);

impl Drop for ConnectionSlot {
    fn drop(&mut self) {
        self.0.release();
    }
}

#[cfg(test)]
pub(crate) mod tests;

#[cfg(windows)]
fn bind_managed(endpoint: ManagedEndpoint<'_>) -> io::Result<UnixListener> {
    // An administrator shell of this user, such as a Win32-OpenSSH session, is a Client too.
    UnixListener::bind_admitting_elevated(endpoint)
}
