//! The native Client connection: runs the connection worker on its own thread over the Client
//! Connection and lends it this process's ports. The thread polls the worker and parks while the
//! worker's mailbox waits are suspended, until the mailbox wakes it or the earliest of their
//! timeouts passes; the carrier's exchanges block it as they always have. The native carrier
//! lends the Client Connection, the Workbench publication stream subscribed on its origin, and the
//! viewer-ready watch; the process host lends the connection's operation clock, this computer's
//! monotonic clock for deferrals, this process's diagnostic log and its launch directory.
//! Retained-close status recovery opens its own lane before the worker runs over it.

use super::worker::{self, WorkerExit, WorkerHost};
use super::{ClientConnection, ClientConnectionExit, SessionCarrier};
use crate::background_thread::BackgroundThread;
use crate::local_client::{
    LocalClient, LocalClientOrigin, LocalClientShutdown, LocalOperationClock,
};
use crate::startup_directory::ClientStartupTarget;
use crate::workbench_client::diagnostic_events;
use orchbee_client_exchange::{Exchange, ExchangeAttempt, Response, SubmissionDeadline};
use orchbee_client_server_protocol::Geometry;
use orchbee_tui::workbench_client::mailbox::{CommandMailbox, block_on_with};
use orchbee_workbench_protocol::{
    ProtocolVersion, SnapshotReadIntent, WorkbenchDirectoryPath, WorkbenchRequestId,
};
use std::{
    io,
    num::NonZeroU64,
    sync::Arc,
    task::{Wake, Waker},
    thread::{self, Thread},
    time::{Duration, Instant},
};

mod status_recovery;
use status_recovery::{RecoveryShutdown, run_status_recovery};

/// A native connection: the thread that runs it, and the handle that ends its transport.
pub(in crate::workbench_client) struct Run {
    task: BackgroundThread<ClientConnectionExit>,
    transport: Transport,
}

enum Transport {
    Client(LocalClientShutdown),
    Recovery(RecoveryShutdown),
}

impl Run {
    /// Starts the Client's connection over `client`.
    pub(in crate::workbench_client) fn spawn(
        client: LocalClient,
        initial_geometry: Geometry,
        mailbox: Arc<CommandMailbox>,
        context: Option<ClientStartupTarget>,
    ) -> io::Result<Self> {
        let shutdown = client.connection_shutdown_handle()?;
        let task = BackgroundThread::spawn("orchbee-workbench-client", move || {
            run_at(client, initial_geometry, mailbox, context)
        })?;
        Ok(Self {
            task,
            transport: Transport::Client(shutdown),
        })
    }

    /// Starts a connection over a new lane from `origin` that observes the retained close status,
    /// or recovers a retired membership when `membership`, until `deadline`.
    pub(in crate::workbench_client) fn recover(
        origin: LocalClientOrigin,
        clock: LocalOperationClock,
        mailbox: Arc<CommandMailbox>,
        deadline: Instant,
        membership: bool,
    ) -> io::Result<Self> {
        let shutdown = RecoveryShutdown::new();
        let worker_shutdown = shutdown.clone();
        match BackgroundThread::spawn("orchbee-close-status-recovery", move || {
            run_status_recovery(
                origin,
                clock,
                mailbox,
                worker_shutdown,
                deadline,
                membership,
            )
        }) {
            Ok(task) => Ok(Self {
                task,
                transport: Transport::Recovery(shutdown),
            }),
            Err(error) => {
                shutdown.close();
                Err(error)
            }
        }
    }

    /// Adopts a connection thread that a test fixture started over the transport `shutdown` ends.
    #[cfg(test)]
    pub(in crate::workbench_client) const fn adopt(
        task: std::thread::JoinHandle<ClientConnectionExit>,
        shutdown: LocalClientShutdown,
    ) -> Self {
        Self {
            task: BackgroundThread::adopt(task),
            transport: Transport::Client(shutdown),
        }
    }
}

impl ClientConnection for Run {
    fn request_stop(&mut self) {
        match &self.transport {
            Transport::Client(shutdown) => {
                let _closed = shutdown.close();
            }
            Transport::Recovery(shutdown) => shutdown.close(),
        }
    }

    fn join(&mut self) -> Option<ClientConnectionExit> {
        self.task.join().and_then(std::thread::Result::ok)
    }

    fn join_before(&mut self, deadline: Instant) -> io::Result<()> {
        self.task.join_before(deadline)
    }
}

#[cfg(test)]
pub(in crate::workbench_client) fn run(
    client: LocalClient,
    initial_geometry: Geometry,
    mailbox: Arc<CommandMailbox>,
) -> ClientConnectionExit {
    run_at(client, initial_geometry, mailbox, None)
}

fn run_at(
    client: LocalClient,
    initial_geometry: Geometry,
    mailbox: Arc<CommandMailbox>,
    context: Option<ClientStartupTarget>,
) -> ClientConnectionExit {
    let host = process_host(&client);
    let carrier = NativeCarrier::new(client, &mailbox);
    block_on(worker::run_over(
        carrier,
        host,
        initial_geometry,
        mailbox,
        context,
    ))
}

/// Runs the worker's `future` to completion on this thread, parking the thread while the worker
/// waits on its mailbox.
fn block_on<F: Future>(future: F) -> F::Output {
    let waker = Waker::from(Arc::new(Unpark(thread::current())));
    block_on_with(future, &waker, |within| match within {
        Some(within) => thread::park_timeout(within),
        None => thread::park(),
    })
}

/// Wakes the worker by unparking the thread that runs it.
struct Unpark(Thread);

impl Wake for Unpark {
    fn wake(self: Arc<Self>) {
        self.0.unpark();
    }

    fn wake_by_ref(self: &Arc<Self>) {
        self.0.unpark();
    }
}

/// The directory this Client was launched from, as a quick Workspace takes it.
#[cfg(windows)]
fn launch_directory() -> io::Result<Option<WorkbenchDirectoryPath>> {
    // The Client never changes its process directory, so it remains the launch directory.
    Ok(orchbee_local_runtime::normalize_user_path(
        ".",
        |name| std::env::var_os(name),
        std::env::current_dir,
    )
    .ok()
    .and_then(|path| WorkbenchDirectoryPath::parse(&path).ok()))
}

/// The operating system's spelling of the launch directory, as directory startup takes it: on
/// macOS a folder reached through `/tmp` reads `/private/tmp`, as a shell started there reports it.
#[cfg(not(windows))]
fn launch_directory() -> io::Result<Option<WorkbenchDirectoryPath>> {
    crate::host_capabilities::admission::require(
        crate::host_capabilities::Capability::DirectoryInput,
    )?;
    // The Client never changes its process directory, so it remains the launch directory.
    Ok(std::env::current_dir()
        .ok()
        .and_then(|path| WorkbenchDirectoryPath::parse(path.to_str()?).ok()))
}

/// The native carrier: the Client Connection, the Workbench publication stream subscribed on its
/// origin, and the watch that hints the mailbox when a Viewer has a frame ready.
struct NativeCarrier {
    client: LocalClient,
    publications: Option<crate::local_client::multiplex::Subscription>,
    _viewer_ready: Option<crate::local_client::multiplex::ViewerReadyWatch>,
}

impl NativeCarrier {
    /// The carrier over `client`. Its viewer-ready hints reach `mailbox` while the mailbox lives.
    fn new(client: LocalClient, mailbox: &Arc<CommandMailbox>) -> Self {
        let publications = client
            .origin()
            .subscribe(
                &orchbee_workbench_protocol::WorkbenchRequest::SnapshotRead(SnapshotReadIntent {
                    protocol_version: ProtocolVersion,
                    request_id: WorkbenchRequestId::parse("fffffffffffffffffffffffffffffffe")
                        .expect("nonzero subscription identity"),
                }),
                orchbee_workbench_protocol::StreamMode::State,
            )
            .ok();
        let hinted = Arc::downgrade(mailbox);
        let viewer_ready = client.origin().watch_viewer_ready(move |viewer| {
            if let Some(mailbox) = hinted.upgrade() {
                mailbox.note_viewer_ready(viewer.value());
            }
        });
        Self {
            client,
            publications,
            _viewer_ready: viewer_ready,
        }
    }
}

impl Exchange for NativeCarrier {
    fn now(&self) -> Instant {
        self.client.now()
    }

    fn request_timeout(&self) -> Duration {
        self.client.request_timeout()
    }

    fn submission_ceiling(&self) -> Option<Instant> {
        self.client.submission_ceiling()
    }

    fn is_connected(&self) -> bool {
        self.client.is_connected()
    }

    fn reply_generation(&self) -> Option<NonZeroU64> {
        self.client.reply_generation()
    }

    fn exchange_once<ResultType, ReadError>(
        &mut self,
        deadline: SubmissionDeadline,
        frame: &[u8],
        read: impl FnOnce(&mut Response<'_>) -> std::result::Result<ResultType, ReadError>,
    ) -> ExchangeAttempt<ResultType, ReadError> {
        self.client.exchange_once(deadline, frame, read)
    }

    fn keeps_connection_after(&self, write_error: &io::Error) -> bool {
        self.client.keeps_connection_after(write_error)
    }

    fn retire(&mut self) {
        self.client.retire();
    }
}

impl SessionCarrier for NativeCarrier {
    fn set_submission_ceiling(&mut self, ceiling: Option<Instant>) {
        self.client.set_submission_deadline(ceiling);
    }

    fn server_serves(&self, capability: &str) -> bool {
        self.client.server_serves(capability)
    }

    fn poll_publication(&mut self) -> io::Result<bool> {
        let Some(subscription) = &self.publications else {
            return Ok(false);
        };
        Ok(matches!(
            subscription.poll()?,
            Some(crate::local_client::multiplex::StreamEvent::Record(_))
        ))
    }
}

/// This process's host for a worker over `client`: the client's operation clock, this computer's
/// monotonic clock for the deferrals, and this process's diagnostic log and launch directory.
fn process_host(client: &LocalClient) -> WorkerHost {
    WorkerHost {
        clock: crate::local_client::tui_clock(&client.operation_clock()),
        deferral_clock: Box::new(Instant::now),
        diagnostics: Box::new(diagnostic_events::Log),
        launch_directory,
    }
}
