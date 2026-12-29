//! Owns explicit local Worker endpoint startup and same-user, cohort-checked Worker admission
//! before transferring each accepted wire to its registered owner. It does not execute
//! terminal requests or infer peer identity from an endpoint pathname.

use orchbee_local_ipc::{LocalListener as UnixListener, LocalStream as UnixStream};
#[cfg(unix)]
use std::fs;
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;
use std::{
    ffi::OsString,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};

use orchbee_capability_node_protocol::WorkerId as CapabilityWorkerId;
use orchbee_connection_handshake::HandoverTicket;
use orchbee_local_peer_credentials::require_same_effective_user;
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
use orchbee_local_runtime::{LogLevel, LogValue, log_event};
use orchbee_local_worker_protocol::{
    LocalWorkerMessage, ProtocolError, ReadMessageError, RejectionReason, WorkerHello,
    read_message, write_message,
};
use orchbee_workbench_protocol::PresentationLaunchProgram;

use crate::{
    agent_service::AgentService,
    local_client_service,
    local_terminal_service::LocalTerminalService,
    worker_obcn_carrier::{create_node_worker_carrier, create_worker_carrier},
    worker_registry::{WorkerAdmission, WorkerRegistry},
};

#[cfg(any(target_os = "linux", target_os = "macos", windows))]
mod managed;

/// The managed Session-owned private observation endpoint for RICH hook
/// envelopes — bound and started by the managed bootstrap before the
/// Worker exists. `unix` because the transport is an AF_UNIX socket over
/// `nix::poll`.
#[cfg(any(unix, windows))]
mod agent_observation_endpoint;

mod connection_end;
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
mod startup_configuration;

const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(2);
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
const VERSION: LogValue = LogValue::Token(env!("CARGO_PKG_VERSION"));

/// Reads the managed start's configuration at `location` with this process's environment, for the
/// Session whose runtime folder is `runtime`: the folder is named after the Session.
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
fn read_configuration(
    location: startup_configuration::Location,
    runtime: &Path,
) -> Result<orchbee_local_runtime::UserSettingsLoad, orchbee_local_runtime::SettingsError> {
    use orchbee_local_runtime::{SessionName, SettingsLocation, read_startup_settings_at};
    let env = |name: &str| std::env::var_os(name);
    let session = runtime
        .file_name()
        .and_then(std::ffi::OsStr::to_str)
        .and_then(|leaf| SessionName::parse(leaf).ok());
    let location = location.resolve(
        || orchbee_local_runtime::settings_location(env, session.as_ref()),
        |path, explicit| {
            SettingsLocation::with_session(
                path.map(Path::to_owned),
                explicit,
                session.as_ref(),
                env,
            )
        },
    )?;
    read_startup_settings_at(&location, env)
}

/// The refusal a restart's successor ended with before the Server it replaces prepared, which its
/// exit code names to the `orchbee` that requested the restart.
pub(crate) fn restart_refusal(error: &io::Error) -> Option<orchbee_local_runtime::RestartRefusal> {
    error
        .get_ref()
        .and_then(|error| error.downcast_ref::<managed::Refused>())
        .map(|refused| refused.0)
}

/// Records how the managed Server ended; a failure carries only its error kind.
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
fn log_exit(failure: Option<io::ErrorKind>) {
    match failure {
        None => log_event(
            LogLevel::Info,
            "exited",
            &[("outcome", LogValue::Token("ok"))],
        ),
        Some(kind) => log_event(
            LogLevel::Error,
            "exited",
            &[
                ("outcome", LogValue::Token("failed")),
                ("error", kind.into()),
            ],
        ),
    }
}

pub(crate) fn run(
    arguments: impl Iterator<Item = OsString>,
    expected_cohort: &str,
) -> io::Result<()> {
    let mut arguments = arguments.peekable();
    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    if arguments
        .peek()
        .is_some_and(|argument| argument == "--runtime-directory")
    {
        arguments.next();
        let runtime = arguments.next().map(PathBuf::from).ok_or_else(|| {
            io::Error::new(io::ErrorKind::InvalidInput, "missing Session runtime")
        })?;
        // The successor Server of a restart names the restart's ticket before its configuration,
        // and then the store's active version the restart began from, when its requester read one.
        let ticket = if arguments
            .peek()
            .is_some_and(|argument| argument == "--handover")
        {
            arguments.next();
            let ticket = arguments
                .next()
                .and_then(|ticket| ticket.into_string().ok())
                .and_then(|ticket| HandoverTicket::parse(&ticket).ok())
                .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "invalid ticket"))?;
            let began = if arguments
                .peek()
                .is_some_and(|argument| argument == "--active-at-start")
            {
                arguments.next();
                let version = arguments
                    .next()
                    .and_then(|version| version.into_string().ok())
                    .filter(|version| {
                        (1..=64).contains(&version.len())
                            && version.bytes().all(|byte| (0x21..=0x7e).contains(&byte))
                    })
                    .ok_or_else(|| {
                        io::Error::new(io::ErrorKind::InvalidInput, "invalid active version")
                    })?;
                Some(version)
            } else {
                None
            };
            Some((ticket, began))
        } else {
            None
        };
        // A file the start cannot read never stops the Session; only an inadmissible location does.
        let configuration = startup_configuration::parse(arguments)?;
        // POSIX reads it once the managed start catches stop signals.
        #[cfg(windows)]
        let configuration = read_configuration(configuration, &runtime)
            .map_err(|error| io::Error::new(io::ErrorKind::InvalidInput, error))?;
        log_event(LogLevel::Info, "started", &[("version", VERSION)]);
        let outcome = match ticket {
            Some((ticket, began)) => managed::run_successor(&runtime, ticket, began, configuration),
            None => managed::run(&runtime, configuration),
        };
        log_exit(outcome.as_ref().err().map(io::Error::kind));
        return outcome;
    }
    let endpoints = parse_endpoints(arguments)?;
    let listener = UnixListener::bind(&endpoints.worker)?;
    #[cfg(unix)]
    fs::set_permissions(&endpoints.worker, fs::Permissions::from_mode(0o600))?;
    let registry = Arc::new(Mutex::new(WorkerRegistry::new()));
    let terminals = Arc::new(LocalTerminalService::new(Arc::clone(&registry)));
    // Only a location that cannot be admitted stops the Session; any file starts it.
    let configuration = orchbee_local_runtime::read_startup_settings(|name| std::env::var_os(name))
        .map_err(io::Error::other)?;
    terminals.start_close_maintenance()?;
    terminals.start_title_reads()?;
    terminals.start_agent_catalogs()?;
    terminals.start_agent_start_delivery()?;
    terminals.start_process_observer_with_configuration(configuration, false)?;
    let _client_service = endpoints
        .client
        .as_deref()
        .map(|endpoint| {
            local_client_service::start(
                endpoint,
                local_client_service::ServerIdentity::local(None, None).without_file_bar(),
                Arc::clone(&terminals),
            )
        })
        .transpose()?;
    write_ready_marker()?;

    loop {
        match listener.accept() {
            Ok((stream, _address)) => {
                handle_candidate(stream, &registry, expected_cohort, None, None);
            }
            Err(error) if error.kind() == io::ErrorKind::Interrupted => {}
            Err(error) => return Err(error),
        }
    }
}

struct LocalEndpoints {
    client: Option<PathBuf>,
    worker: PathBuf,
}

fn parse_endpoints(mut arguments: impl Iterator<Item = OsString>) -> io::Result<LocalEndpoints> {
    if arguments.next().as_deref() != Some(std::ffi::OsStr::new("--local-endpoint")) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "invalid private Server invocation",
        ));
    }
    let worker = arguments
        .next()
        .map(PathBuf::from)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "missing endpoint path"))?;
    validate_endpoint(&worker)?;

    let client = match arguments.next() {
        None => None,
        Some(flag) if flag == "--client-endpoint" => {
            let endpoint = arguments.next().map(PathBuf::from).ok_or_else(|| {
                io::Error::new(io::ErrorKind::InvalidInput, "missing Client endpoint path")
            })?;
            validate_endpoint(&endpoint)?;
            if endpoint == worker {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "Worker and Client endpoints must differ",
                ));
            }
            Some(endpoint)
        }
        Some(_) => {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "invalid private Server invocation",
            ));
        }
    };
    if arguments.next().is_some() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "invalid private Server invocation",
        ));
    }
    Ok(LocalEndpoints { client, worker })
}

fn validate_endpoint(endpoint: &Path) -> io::Result<()> {
    if endpoint.is_absolute() && endpoint.file_name().is_some() {
        return Ok(());
    }
    Err(io::Error::new(
        io::ErrorKind::InvalidInput,
        "invalid endpoint path",
    ))
}

fn write_ready_marker() -> io::Result<()> {
    let mut stdout = io::stdout().lock();
    stdout.write_all(b"ready\n")?;
    stdout.flush()
}

fn handle_candidate(
    stream: UnixStream,
    registry: &Arc<Mutex<WorkerRegistry>>,
    expected_cohort: &str,
    agents: Option<&Arc<AgentService>>,
    worker: Option<u32>,
) {
    let _owner = admit_candidate(
        stream,
        registry,
        expected_cohort,
        agents,
        worker,
        None,
        None,
    );
}

/// `worker` is the process identifier of the Worker this Server started, while the Server still
/// holds that process's handle; the admitted wire then records the Worker's exit with its own end.
/// `ended` runs on the wire's thread once that end is recorded.
fn admit_candidate(
    mut stream: UnixStream,
    registry: &Arc<Mutex<WorkerRegistry>>,
    expected_cohort: &str,
    agents: Option<&Arc<AgentService>>,
    worker: Option<u32>,
    replacing: Option<orchbee_local_worker_protocol::WorkerId>,
    ended: Option<Box<dyn FnOnce() + Send>>,
) -> Option<thread::JoinHandle<()>> {
    let hello = read_hello(&mut stream, Some(expected_cohort))?;
    // A replacement keeps the Session's Worker id, so no other Worker takes the lost one's place.
    if replacing.is_some_and(|expected| expected != hello.worker_id()) {
        send_rejection(&mut stream, RejectionReason::DuplicateWorker);
        return None;
    }

    // OBLW bounds a reported name exactly as the published launched program is bounded.
    let system_shell = hello
        .system_shell()
        .and_then(|name| PresentationLaunchProgram::parse(name.as_str()).ok());
    let admission = match registry.lock() {
        Ok(mut registry) => registry.admit(hello.worker_id(), system_shell),
        Err(_poisoned) => return None,
    };
    let generation = match admission {
        WorkerAdmission::Accepted { generation } => generation,
        WorkerAdmission::Duplicate { .. } => {
            send_rejection(&mut stream, RejectionReason::DuplicateWorker);
            return None;
        }
        WorkerAdmission::GenerationExhausted => return None,
    };
    if write_message(
        &mut stream,
        &LocalWorkerMessage::WorkerAccepted { generation },
    )
    .is_err()
    {
        cancel_pending_admission(registry, generation);
        return None;
    }

    let carrier = create_worker_carrier(hello.worker_id(), generation);
    // A managed Session admits the canonical Agent leaf inside the registry
    // guard before the Live record installs; the non-managed listener has
    // no AgentService, so it keeps the plain registration unchanged.
    let Some(registered_owner) = (match (agents, replacing) {
        (Some(agents), Some(_)) => {
            WorkerRegistry::register_replacement_with_agents(registry, generation, carrier, agents)
        }
        (Some(agents), None) => {
            WorkerRegistry::register_carrier_with_agents(registry, generation, carrier, agents)
        }
        (None, _) => WorkerRegistry::register_carrier(registry, generation, carrier),
    }) else {
        cancel_pending_admission(registry, generation);
        return None;
    };
    let process = connection_end::WorkerProcess::open(worker);
    match thread::Builder::new()
        .name("orchbee-local-worker".to_owned())
        .spawn(move || {
            connection_end::serve(registered_owner, stream, process);
            if let Some(ended) = ended {
                ended();
            }
        }) {
        Ok(wire) => Some(wire),
        Err(error) => {
            // The unstarted closure dropped the wire owner, which retired this generation.
            connection_end::not_started(error.kind(), &connection_end::WorkerProcess::open(worker));
            None
        }
    }
}

/// Admits the Worker of `machine`'s remote node on `stream`, which carries the machine hub's `node`
/// channel to it, as the Worker `worker` names: the Session chose that id, and the machine's link
/// helper admitted the node's release, so no cohort is compared. Its carrier serves no job until it
/// adopted the node's Hosts. Returns the Worker's generation.
#[cfg(any(target_os = "linux", target_os = "macos", windows))]
fn admit_node(
    mut stream: UnixStream,
    registry: &Arc<Mutex<WorkerRegistry>>,
    machine: orchbee_machine_protocol::MachineId,
    worker: orchbee_local_worker_protocol::WorkerId,
) -> Option<std::num::NonZeroU64> {
    let hello = read_hello(&mut stream, None)?;
    if hello.worker_id() != worker {
        send_rejection(&mut stream, RejectionReason::DuplicateWorker);
        return None;
    }
    let system_shell = hello
        .system_shell()
        .and_then(|name| PresentationLaunchProgram::parse(name.as_str()).ok());
    let admission = match registry.lock() {
        Ok(mut registry) => registry.admit_node(machine, hello.worker_id(), system_shell),
        Err(_poisoned) => return None,
    };
    let generation = match admission {
        WorkerAdmission::Accepted { generation } => generation,
        WorkerAdmission::Duplicate { .. } => {
            send_rejection(&mut stream, RejectionReason::DuplicateWorker);
            return None;
        }
        WorkerAdmission::GenerationExhausted => return None,
    };
    if write_message(
        &mut stream,
        &LocalWorkerMessage::WorkerAccepted { generation },
    )
    .is_err()
    {
        cancel_pending_admission(registry, generation);
        return None;
    }
    let carrier = create_node_worker_carrier(hello.worker_id(), generation);
    let Some(registered_owner) =
        WorkerRegistry::register_node_carrier(registry, generation, carrier, false)
    else {
        cancel_pending_admission(registry, generation);
        return None;
    };
    // The Worker runs on the machine, so no process of it is held here.
    let spawned = thread::Builder::new()
        .name("orchbee-node-worker".to_owned())
        .spawn(move || {
            connection_end::serve(
                registered_owner,
                stream,
                connection_end::WorkerProcess::open(None),
            );
        });
    match spawned {
        Ok(_wire) => Some(generation),
        Err(error) => {
            connection_end::not_started(error.kind(), &connection_end::WorkerProcess::open(None));
            None
        }
    }
}

/// Readies `stream` for the handshake, proves its peer is this user, and reads a Worker's hello,
/// answering one it refuses: a Worker of another cohort when `cohort` names this Server's.
fn read_hello(stream: &mut UnixStream, cohort: Option<&str>) -> Option<WorkerHello> {
    // The handshake waits through these timeouts, which only blocking mode honors. The managed
    // listener is nonblocking, and macOS hands that flag to every socket it accepts, so a hello
    // still in flight would otherwise read as a would-block handshake timeout.
    if stream.set_nonblocking(false).is_err()
        || stream.set_read_timeout(Some(HANDSHAKE_TIMEOUT)).is_err()
        || stream.set_write_timeout(Some(HANDSHAKE_TIMEOUT)).is_err()
        || require_same_effective_user(&*stream).is_err()
    {
        return None;
    }

    let message = match read_message(stream) {
        Ok(message) => message,
        Err(ReadMessageError::Protocol(ProtocolError::IncompatibleVersion { .. })) => {
            send_rejection(stream, RejectionReason::IncompatibleProtocol);
            return None;
        }
        Err(ReadMessageError::Io(error))
            if matches!(
                error.kind(),
                io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
            ) =>
        {
            send_rejection(stream, RejectionReason::HandshakeTimeout);
            return None;
        }
        Err(ReadMessageError::Io(_) | ReadMessageError::Protocol(_)) => {
            send_rejection(stream, RejectionReason::MalformedFrame);
            return None;
        }
    };
    let LocalWorkerMessage::WorkerHello(hello) = message else {
        send_rejection(stream, RejectionReason::WrongMessage);
        return None;
    };
    if cohort.is_some_and(|cohort| hello.cohort() != cohort) {
        send_rejection(stream, RejectionReason::IncompatibleCohort);
        return None;
    }
    if CapabilityWorkerId::from_bytes(hello.worker_id().as_bytes()).is_err() {
        send_rejection(stream, RejectionReason::MalformedFrame);
        return None;
    }
    Some(hello)
}

fn send_rejection(stream: &mut UnixStream, reason: RejectionReason) {
    let _result = write_message(stream, &LocalWorkerMessage::Rejected { reason });
}

fn cancel_pending_admission(
    registry: &Arc<Mutex<WorkerRegistry>>,
    generation: std::num::NonZeroU64,
) {
    if let Ok(mut registry) = registry.lock() {
        let _cancelled = registry.cancel_pending_admission(generation);
    }
}

#[cfg(test)]
mod tests;
