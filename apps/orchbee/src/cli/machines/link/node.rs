//! The remote node a `node` channel starts: the release check, the node's next generation in its
//! record, and its Worker, which connects to an endpoint only this channel names. The node's Client
//! endpoint, which its terminals' commands find, is the one its runtime folder names.
//! `docs/machines.md#link-helper` owns how the helper meets the contract; `schemas/machine` owns
//! the channel.

use super::super::shared_carrier::source_commit;
use crate::diagnostic_events::NodeStart;
use orchbee_local_runtime::{Borrower, Cohort, CohortArtifact, DataRoot, NodeGeneration, NodeName};
use orchbee_machine_hub_client::{LocalListener, LocalStream};
use orchbee_machine_protocol::{Node, ResetReason};
use std::{
    ffi::OsStr,
    io,
    path::PathBuf,
    thread,
    time::{Duration, Instant},
};

/// How often the wait for the Worker's connection looks again.
const POLL: Duration = Duration::from_millis(10);

/// Why a node's Worker did not connect.
enum NotConnected {
    /// This machine's person reclaimed the node, and the open does not say the Session recorded it.
    Reclaimed,
    /// The start failed at the named step.
    Failed(&'static str, io::Error),
}

impl From<(&'static str, io::Error)> for NotConnected {
    fn from((step, error): (&'static str, io::Error)) -> Self {
        Self::Failed(step, error)
    }
}

/// A node whose Worker connected.
pub(super) struct Started {
    /// The Worker's connection.
    pub(super) worker: LocalStream,
    /// The node's Client endpoint, which its terminals' commands find.
    pub(super) commands: PathBuf,
    /// The node's runtime folder.
    pub(super) runtime: PathBuf,
}

/// Starts `node` and answers its Worker's connection, made before `deadline` while `live` holds,
/// with the node's paths, or the reason to reset the channel with. A node that runs
/// another release is refused before anything changes, and a node this machine's person reclaimed
/// starts nothing until the Session recorded the reclaim. Every later failure leaves the node's
/// terminals as they were, and a Worker that started without connecting exits once this helper no
/// longer serves its endpoint.
pub(super) fn start(
    node: &Node,
    deadline: Instant,
    live: impl Fn() -> bool,
) -> Result<Started, ResetReason> {
    if !runs(node) {
        crate::diagnostic_events::node_started(NodeStart::VersionMismatch);
        return Err(ResetReason::VersionMismatch);
    }
    match connect(node, deadline, live) {
        Ok(stream) => {
            crate::diagnostic_events::node_started(NodeStart::Connected);
            Ok(stream)
        }
        Err(NotConnected::Reclaimed) => {
            crate::diagnostic_events::node_started(NodeStart::Reclaimed);
            Err(ResetReason::Reclaimed)
        }
        Err(NotConnected::Failed(step, error)) => {
            crate::diagnostic_events::node_started(NodeStart::Failed {
                step,
                reason: error.kind(),
            });
            Err(ResetReason::Unavailable)
        }
    }
}

/// Whether this build runs the release `node` names: its own product version and, outside the
/// release environment, the commit its own build names, or none when neither names one.
fn runs(node: &Node) -> bool {
    node.version.as_str() == env!("CARGO_PKG_VERSION")
        && (orchbee_local_runtime::environment_name().is_release()
            || node.commit == source_commit())
}

/// Begins the node's generation, which keeps what the Session's computer calls itself and the
/// Session, binds the endpoint its Worker connects to, starts that Worker as a restart's Server
/// starts its own, and waits for its connection. A failure names its step.
fn connect(
    node: &Node,
    deadline: Instant,
    live: impl Fn() -> bool,
) -> Result<Started, NotConnected> {
    let name = NodeName::parse(node.installation.as_str(), node.session.as_str())
        .ok_or_else(|| ("name", io::Error::from(io::ErrorKind::InvalidInput)))?;
    let executable = Cohort::current(deadline)
        .map_err(|error| ("cohort", error))?
        .executable(CohortArtifact::Worker);
    let root = DataRoot::resolve(|variable| std::env::var_os(variable))
        .map_err(|_| ("record", io::Error::from(io::ErrorKind::NotFound)))?;
    let borrower = Borrower {
        computer: node.computer.as_ref().map(|name| name.as_str().to_owned()),
        label: node.label.as_ref().map(|name| name.as_str().to_owned()),
    };
    let generation = fresh()
        .and_then(|activation| {
            NodeGeneration::begin(
                &root,
                &name,
                &borrower,
                node.reclaimed,
                activation,
                deadline,
            )
        })
        .map_err(|error| ("record", error))?
        .ok_or(NotConnected::Reclaimed)?;
    let session = generation.rendezvous();
    let commands = session.client_socket_path().to_owned();
    let ticket = fresh().map_err(|error| ("endpoint", error))?;
    let endpoint = session.successor_worker_socket_path(ticket);
    // The Unix listener removes its socket file once it closes.
    let listener = LocalListener::bind(&endpoint)
        .and_then(|listener| listener.set_nonblocking(true).map(|()| listener))
        .map_err(|error| ("endpoint", error))?;
    // A Worker admits only a socket of this user that no other user may open.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&endpoint, std::fs::Permissions::from_mode(0o600))
            .map_err(|error| ("endpoint", error))?;
    }
    let ticket = hex(ticket);
    let arguments = [
        OsStr::new("--runtime-directory"),
        session.runtime_directory().as_os_str(),
        OsStr::new("--worker-id"),
        OsStr::new(node.worker.as_str()),
        OsStr::new("--ticket"),
        OsStr::new(&ticket),
    ];
    #[cfg(windows)]
    let mut child = {
        let (child, placement) = generation
            .spawn_worker(&executable, &arguments, deadline)
            .map_err(|error| ("spawn", error))?;
        crate::diagnostic_events::node_job(placement);
        child
    };
    #[cfg(unix)]
    let mut child = generation
        .spawn_worker(&executable, &arguments, deadline)
        .map_err(|error| ("spawn", error))?;
    // The Worker keeps running once this child handle drops; it ends with its connection.
    loop {
        match listener.accept() {
            Ok((worker, ())) => {
                return Ok(Started {
                    worker,
                    commands,
                    runtime: session.runtime_directory().to_owned(),
                });
            }
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => {}
            Err(error) => return Err(("connect", error).into()),
        }
        let ended = if child
            .try_wait()
            .map_err(|error| ("connect", error))?
            .is_some()
        {
            Some(io::ErrorKind::UnexpectedEof)
        } else if !live() {
            Some(io::ErrorKind::Interrupted)
        } else if Instant::now() >= deadline {
            Some(io::ErrorKind::TimedOut)
        } else {
            None
        };
        if let Some(kind) = ended {
            return Err(("connect", kind.into()).into());
        }
        thread::sleep(POLL);
    }
}

/// Sixteen random bytes, never all zero: a generation or an endpoint's ticket.
fn fresh() -> io::Result<[u8; 16]> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).map_err(|_| io::Error::from(io::ErrorKind::Other))?;
    if bytes == [0; 16] {
        return Err(io::ErrorKind::Other.into());
    }
    Ok(bytes)
}

/// `bytes` as lowercase hexadecimal digits, as a Worker reads its ticket.
fn hex(bytes: [u8; 16]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}
