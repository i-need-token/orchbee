//! The Sessions of this computer as `session list` and the Session switchers of the desktop window
//! and the TUI read them, and the changes those make to one Session: create, rename, stop and
//! delete. The commands and the clients render the results; nothing here prints a result.

// module-layer: workflow

mod stop;
pub(crate) mod switcher;

pub(crate) use stop::{
    Answer, Observation, SessionEnd, StopWatch, Unwatched, observe_session, stop_session,
};

use crate::cli_outcome::SessionState;
use orchbee_connection_handshake::ProcessState;
use orchbee_local_client_protocol::ConnectClientError;
use orchbee_local_ipc::LocalIo;
use orchbee_local_runtime::{
    ActivationState, DataRoot, ModeCheckedLocalSessionRendezvous as Rendezvous,
    NamedSessionDeleteFailure, NamedSessionDeleteOutcome, NamedSessionEntry, RendezvousError,
    SessionCatalog as Catalog, SessionChangeFailure, SessionLifetimeObservation, SessionName,
};
use std::{io, time::Instant};

/// Whether this build offers the Session switcher, which the desktop window reaches through
/// `--desktop-sessions` and the TUI through `Ctrl+b s`: development and test builds only, until the
/// owner opens it in a release.
pub(crate) fn switcher_offered() -> bool {
    !orchbee_local_runtime::is_release()
}

/// A step that could not run, with the stage a command's failure details name.
#[derive(Debug)]
pub(crate) struct Failed {
    pub(crate) error: io::Error,
    pub(crate) stage: &'static str,
}

impl Failed {
    fn at(stage: &'static str) -> impl FnOnce(io::Error) -> Self {
        move |error| Self { error, stage }
    }
}

/// The data root this invocation's environment names.
pub(crate) fn data_root() -> Result<DataRoot, Failed> {
    DataRoot::resolve(|name| std::env::var_os(name)).map_err(|_| Failed {
        error: io::ErrorKind::NotFound.into(),
        stage: "runtime-directory",
    })
}

/// Every Session of the data root, `default` first and the rest in the order they were made; none
/// on a computer where no Session ran yet.
pub(crate) fn entries(deadline: Instant) -> Result<Vec<NamedSessionEntry>, Failed> {
    let (base, _) =
        crate::local_activation::runtime_location().map_err(Failed::at("runtime-base"))?;
    let unstarted =
        crate::local_activation::runtime_base_unstarted().map_err(Failed::at("runtime-base"))?;
    let root = data_root()?;
    if unstarted {
        return Ok(Vec::new());
    }
    Catalog::list(&base, &root, deadline).map_err(Failed::at("runtime-base"))
}

/// What one reading of a Session found.
pub(crate) struct Observed {
    pub(crate) state: SessionState,
    /// The process of the Server that answered.
    pub(crate) pid: Option<u32>,
    /// The terminals that Server runs.
    pub(crate) terminals: Option<u32>,
}

impl Observed {
    const fn at_rest(state: SessionState) -> Self {
        Self {
            state,
            pid: None,
            terminals: None,
        }
    }
}

/// The lifecycle state of the Session `entry` names, with its Server's process and terminals while
/// one answers; the read starts nothing. `wake` ends a wait for the Server early.
pub(crate) fn observe(
    entry: &NamedSessionEntry,
    deadline: Instant,
    wake: Option<LocalIo<'_>>,
) -> Result<Observed, Failed> {
    let local = Failed::at("runtime-directory");
    if entry.deleting {
        return Ok(Observed::at_rest(SessionState::Deleting));
    }
    if entry.unreadable {
        return Ok(Observed::at_rest(SessionState::Unreadable));
    }
    // Activation and deletion refuse this name while two folders spell it.
    if entry.conflicted {
        return Ok(Observed::at_rest(SessionState::RecoveryRequired));
    }
    if entry
        .cold_recoverable()
        .map_err(Failed::at("runtime-directory"))?
    {
        return Ok(Observed::at_rest(SessionState::Recoverable));
    }
    let session = match Rendezvous::from_runtime_directory(&entry.runtime) {
        Ok(session) => session,
        Err(RendezvousError::System { source, .. }) if source.kind() == io::ErrorKind::NotFound => {
            let state = match entry.absent_runtime_state().map_err(local)? {
                // A Session `session create` made, or one that keeps only its settings or
                // saved machines, has never run.
                None if entry.has_folder => SessionState::Stopped,
                None => SessionState::Absent,
                Some(ActivationState::Stopped { .. }) => SessionState::Stopped,
                _ => SessionState::RecoveryRequired,
            };
            return Ok(Observed::at_rest(state));
        }
        Err(_) => return Err(local(io::ErrorKind::InvalidData.into())),
    };
    let answer = orchbee_local_client_protocol::exchange_query_before(
        session.client_socket_path(),
        orchbee_local_runtime::environment_name(),
        deadline,
        wake,
    );
    match answer {
        // The answering Server comes first.
        Ok(result) => Ok(match result.processes().first() {
            Some(server) => Observed {
                state: if server.state == ProcessState::Stopping {
                    SessionState::Stopping
                } else {
                    SessionState::Running
                },
                pid: Some(server.pid.get()),
                terminals: Some(server.terminals),
            },
            None => Observed::at_rest(SessionState::Running),
        }),
        Err(ConnectClientError::ConnectFailed(error))
            if matches!(
                error.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::ConnectionRefused
            ) =>
        {
            let marker = session
                .activation_state()
                .map_err(Failed::at("runtime-directory"))?;
            let lifetime = session
                .observe_session_lifetime_lock()
                .map_err(Failed::at("runtime-directory"))?;
            let state = if entry.accepts_runtime_state(marker) {
                inactive_state(marker, lifetime)
            } else {
                SessionState::RecoveryRequired
            };
            Ok(Observed::at_rest(state))
        }
        Err(ConnectClientError::ConnectFailed(error) | ConnectClientError::Io(error)) => {
            Err(local(error))
        }
        Err(_) => Err(Failed {
            error: io::ErrorKind::InvalidData.into(),
            stage: "socket",
        }),
    }
}

pub(crate) fn inactive_state(
    marker: ActivationState,
    lifetime: SessionLifetimeObservation,
) -> SessionState {
    match (marker, lifetime) {
        (
            ActivationState::Absent,
            SessionLifetimeObservation::Absent | SessionLifetimeObservation::Free,
        ) => SessionState::Absent,
        (ActivationState::Stopped { .. }, SessionLifetimeObservation::Free) => {
            SessionState::Stopped
        }
        (ActivationState::Active, SessionLifetimeObservation::Held) => SessionState::Starting,
        _ => SessionState::RecoveryRequired,
    }
}

/// Runs one create or rename under the Session namespace lock, which activation and deletion take
/// too; a lock held past a moment refuses at once with `in-use`.
pub(crate) fn change(
    effect: impl FnOnce(&Catalog) -> Result<bool, SessionChangeFailure>,
) -> Result<Result<bool, SessionChangeFailure>, Failed> {
    // A computer where no Session ran yet has no runtime base, which the catalog lock needs.
    let base =
        crate::local_activation::prepared_runtime_base().map_err(Failed::at("runtime-base"))?;
    let root = data_root()?;
    let catalog = match Catalog::try_lock(&base, &root) {
        Ok(catalog) => catalog,
        Err(error) if error.kind() == io::ErrorKind::WouldBlock => {
            return Ok(Err(SessionChangeFailure::InUse));
        }
        Err(error) => return Err(Failed::at("runtime-base")(error)),
    };
    Ok(effect(&catalog))
}

/// Deletes the stopped Session `name` with everything kept for it. `interrupted` is asked between
/// the deletion's steps; true ends it as interrupted.
pub(crate) fn delete(
    name: &SessionName,
    deadline: Instant,
    interrupted: impl FnMut() -> io::Result<bool>,
) -> Result<Result<NamedSessionDeleteOutcome, NamedSessionDeleteFailure>, Failed> {
    let (base, _) =
        crate::local_activation::runtime_location().map_err(Failed::at("runtime-base"))?;
    let root = data_root()?;
    let catalog = Catalog::try_lock(&base, &root).map_err(Failed::at("runtime-base"))?;
    Ok(catalog.delete(name, deadline, interrupted))
}

#[cfg(test)]
mod tests;
