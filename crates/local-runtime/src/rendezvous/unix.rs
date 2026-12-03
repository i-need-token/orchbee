//! Admits descriptor-relative private Session runtime paths and the environment's socket folder,
//! and owns exact activation or lifetime locks, marker publication, and read-only endpoint
//! observations. Locks and markers live in the runtime directory; sockets live in
//! `/tmp/<stem>-<uid>` (`/private/tmp` on macOS), named `<id>-<role>.sock`. It never repairs
//! another owner's path or infers authenticated peer identity from a socket name.

use crate::HostSlot;
#[cfg(not(target_os = "macos"))]
use crate::rendezvous_types::LINUX_SOCKET_PARENT as SOCKET_PARENT;
#[cfg(target_os = "macos")]
use crate::rendezvous_types::MACOS_SOCKET_PARENT as SOCKET_PARENT;
pub use crate::rendezvous_types::{
    EntryKind, EntryObservation, LockKind, RendezvousError, SessionLifetimeObservation,
    SessionScope,
};
use crate::rendezvous_types::{
    HOST_SCOPE_NAME, SessionHolderObservation, SocketRole, endpoint_id, slot_endpoint_id,
    socket_leaf, socket_root,
};
use crate::{AdmissionRefusal, HeldLock, RefusalReason};
use std::{
    ffi::OsStr,
    fs::{File, TryLockError},
    os::{fd::OwnedFd, unix::ffi::OsStrExt},
    path::{Path, PathBuf},
};

use nix::{
    errno::Errno,
    fcntl::{AtFlags, OFlag, open, openat},
    sys::stat::{FchmodatFlags, FileStat, Mode, SFlag, fchmod, fchmodat, fstat, fstatat, mkdirat},
    unistd::{UnlinkatFlags, geteuid, unlinkat},
};

const ACTIVATION_LOCK_NAME: &str = "activation.lock";
const ACTIVATION_MARKER_NAME: &str = "activation.started";
const SESSION_LIFETIME_LOCK_NAME: &str = "session-lifetime.lock";
const RUNTIME_DIRECTORY_MODE: u32 = 0o700;
const LOCK_FILE_MODE: u32 = 0o600;

const DIRECTORY_OPEN_FLAGS: OFlag = OFlag::O_RDONLY
    .union(OFlag::O_DIRECTORY)
    .union(OFlag::O_CLOEXEC)
    .union(OFlag::O_NOFOLLOW);
/// Read-write, because Linux NFS refuses an exclusive lock on a read-only descriptor.
const LOCK_OPEN_FLAGS: OFlag = OFlag::O_RDWR
    .union(OFlag::O_CLOEXEC)
    .union(OFlag::O_NOFOLLOW)
    .union(OFlag::O_NONBLOCK);
const MARKER_OPEN_FLAGS: OFlag = OFlag::O_RDONLY
    .union(OFlag::O_CLOEXEC)
    .union(OFlag::O_NOFOLLOW)
    .union(OFlag::O_NONBLOCK);
/// The activation record is written in place, as on Windows, so its writers open it read-write.
const MARKER_WRITE_FLAGS: OFlag = OFlag::O_RDWR
    .union(OFlag::O_CLOEXEC)
    .union(OFlag::O_NOFOLLOW)
    .union(OFlag::O_NONBLOCK);

#[derive(Debug)]
pub enum LockAttempt {
    Acquired(ModeCheckedSessionLock),
    Contended,
}

#[derive(Debug)]
pub struct ModeCheckedSessionLock {
    _file: HeldLock,
    runtime: PathBuf,
    /// The runtime lock this is, or `None` for the shared hold on the socket folder.
    kind: Option<LockKind>,
}

#[derive(Debug)]
pub struct ModeCheckedLocalSessionRendezvous {
    paths: LocalSessionPaths,
    directory: OwnedFd,
    /// The admitted socket folder; a validation finds none when nothing has created it.
    sockets: Option<OwnedFd>,
    expected_uid: u32,
}

impl ModeCheckedLocalSessionRendezvous {
    pub fn prepare_mode_checked(
        runtime_base: &Path,
        scope: SessionScope,
    ) -> Result<Self, RendezvousError> {
        Self::open(
            runtime_base,
            scope,
            OpenPolicy::CreateIfMissing,
            effective_uid(),
        )
    }

    pub fn validate_mode_checked(
        runtime_base: &Path,
        scope: SessionScope,
    ) -> Result<Self, RendezvousError> {
        Self::open(
            runtime_base,
            scope,
            OpenPolicy::ExistingOnly,
            effective_uid(),
        )
    }

    pub fn runtime_directory(&self) -> &Path {
        &self.paths.runtime_directory
    }

    pub fn client_socket_path(&self) -> &Path {
        &self.paths.client_socket
    }

    pub fn worker_socket_path(&self) -> &Path {
        &self.paths.worker_socket
    }

    /// The Worker endpoint of a restart's successor Server, named by the restart's ticket: the
    /// Server it replaces still serves the Session's own Worker endpoint, which the successor keeps
    /// beside it for its whole life. Four bytes of the ticket keep the path inside a socket address;
    /// one restart of a Session runs at a time.
    pub fn successor_worker_socket_path(&self, ticket: [u8; 16]) -> PathBuf {
        Self::socket_root_path().join(successor_worker_leaf(&self.paths.endpoint_id, ticket))
    }

    /// Removes the Worker endpoint the successor of the restart `ticket` names bound, as a stop
    /// removes the Session's own endpoints.
    pub fn remove_successor_worker_endpoint(
        &self,
        lifetime: &ModeCheckedSessionLock,
        ticket: [u8; 16],
    ) -> std::io::Result<()> {
        self.require_lock(lifetime, LockKind::SessionLifetime)?;
        match &self.sockets {
            Some(sockets) => self.remove_leaf(
                sockets,
                &successor_worker_leaf(&self.paths.endpoint_id, ticket),
            ),
            None => Ok(()),
        }
    }

    /// This environment's socket folder for the effective user, `/tmp/<stem>-<uid>` on Linux and
    /// `/private/tmp/<stem>-<uid>` on macOS. Pure path math; the Host binds its endpoint here.
    pub fn socket_root_path() -> PathBuf {
        PathBuf::from(socket_root(
            SOCKET_PARENT,
            crate::environment_stem(),
            effective_uid(),
        ))
    }

    /// The name every socket of this runtime directory starts with, which the Host also receives
    /// as its endpoint identity. Pure path math.
    pub fn host_endpoint_id(runtime_directory: &Path) -> String {
        runtime_endpoint_id(runtime_directory)
    }

    /// The Session scope that names the runtime folder of the Host in `slot`, which holds its lock:
    /// `host` for the first slot, `host-<n>` for the others.
    pub fn slot_scope_name(slot: HostSlot) -> String {
        crate::rendezvous_types::slot_scope_name(slot)
    }

    /// The endpoint identity the Host in `slot` receives, which names its socket and its lock: the
    /// first slot's is [`Self::host_endpoint_id`]. Pure path math.
    pub fn slot_endpoint_id(runtime_directory: &Path, slot: HostSlot) -> String {
        slot_endpoint_id(&runtime_endpoint_id(runtime_directory), slot)
    }

    /// The socket the Host in `slot` binds in the socket folder; the first slot's is
    /// [`Self::host_endpoint_path`]. Pure path math.
    pub fn slot_endpoint_path(runtime_directory: &Path, slot: HostSlot) -> PathBuf {
        Self::socket_root_path().join(socket_leaf(
            &Self::slot_endpoint_id(runtime_directory, slot),
            SocketRole::Host,
        ))
    }

    /// The endpoint identity a Keeper slot receives, which names its socket and its lock. Pure path
    /// math.
    pub fn keeper_endpoint_id(runtime_directory: &Path, slot: crate::KeeperSlot) -> String {
        crate::rendezvous_types::keeper_endpoint_id(&runtime_endpoint_id(runtime_directory), slot)
    }

    /// The socket a Keeper slot binds in the socket folder, the Host's endpoint folder, where each
    /// Host derives it from the Keeper's endpoint identity. Pure path math.
    pub fn keeper_endpoint_path(runtime_directory: &Path, slot: crate::KeeperSlot) -> PathBuf {
        Self::socket_root_path().join(socket_leaf(
            &Self::keeper_endpoint_id(runtime_directory, slot),
            SocketRole::Host,
        ))
    }

    /// The pending client socket path a runtime directory derives — the socket the Server binds
    /// before atomically renaming it onto the client socket. Pure path math, like
    /// [`socket_paths`](Self::socket_paths).
    pub fn client_pending_socket_path(runtime_directory: &Path) -> PathBuf {
        socket_path(runtime_directory, SocketRole::Pending)
    }

    /// The Host runtime directory a Session runtime directory derives. It holds the Host's lock;
    /// the Host binds its endpoint in the socket folder.
    pub fn host_runtime_directory(runtime_directory: &Path) -> PathBuf {
        runtime_directory.join(HOST_SCOPE_NAME)
    }

    /// The Host endpoint path a Session runtime directory derives — the absolute
    /// address the Worker connects to. Pure path math.
    pub fn host_endpoint_path(runtime_directory: &Path) -> PathBuf {
        socket_path(runtime_directory, SocketRole::Host)
    }

    /// The managed Agent observation endpoint a Session runtime directory derives. Pure path
    /// math.
    pub fn observation_endpoint_path(runtime_directory: &Path) -> PathBuf {
        socket_path(runtime_directory, SocketRole::Agent)
    }

    /// The one-shot endpoint a Server binds for one `orchbee-files` start, named by `nonce`, so a
    /// restart's successor never meets the endpoint of a start its predecessor still runs. Pure
    /// path math.
    pub fn files_endpoint_path(runtime_directory: &Path, nonce: [u8; 4]) -> PathBuf {
        Self::socket_root_path().join(files_leaf(&runtime_endpoint_id(runtime_directory), nonce))
    }

    /// The `[client, worker]` socket paths a runtime directory derives. Pure
    /// path math — it answers even when the runtime directory cannot be
    /// validated or is absent.
    pub fn socket_paths(runtime_directory: &Path) -> [PathBuf; 2] {
        [
            socket_path(runtime_directory, SocketRole::Client),
            socket_path(runtime_directory, SocketRole::Worker),
        ]
    }

    /// Every socket path a runtime directory derives, in stable
    /// `[client, worker, client-pending, host]` order — the two-address
    /// contract above plus the pending and Host helpers. Pure path math that
    /// answers even when the runtime directory cannot be validated or is
    /// absent, which is exactly when address-budget inspection still owes a
    /// verdict.
    pub fn socket_budget_paths(runtime_directory: &Path) -> [PathBuf; 4] {
        let [client, worker] = Self::socket_paths(runtime_directory);
        [
            client,
            worker,
            Self::client_pending_socket_path(runtime_directory),
            Self::host_endpoint_path(runtime_directory),
        ]
    }

    pub fn try_acquire_activation_lock(&self) -> Result<LockAttempt, RendezvousError> {
        self.try_acquire(LockKind::Activation)
    }

    pub fn try_acquire_session_lifetime_lock(&self) -> Result<LockAttempt, RendezvousError> {
        self.try_acquire(LockKind::SessionLifetime)
    }

    fn open(
        runtime_base: &Path,
        scope: SessionScope,
        policy: OpenPolicy,
        expected_uid: u32,
    ) -> Result<Self, RendezvousError> {
        let paths = LocalSessionPaths::new(runtime_base, &scope)?;
        let runtime_base_descriptor = open_runtime_base(runtime_base)?;

        let created_status = match policy {
            OpenPolicy::CreateIfMissing => match mkdirat(
                &runtime_base_descriptor,
                scope.as_str(),
                exact_mode(RUNTIME_DIRECTORY_MODE),
            ) {
                Ok(()) => Some(initialize_created_directory(
                    &runtime_base_descriptor,
                    OsStr::new(scope.as_str()),
                    &paths.runtime_directory,
                    expected_uid,
                )?),
                Err(Errno::EEXIST) => None,
                Err(error) => {
                    return Err(system_error(
                        "create runtime directory",
                        &paths.runtime_directory,
                        error,
                    ));
                }
            },
            OpenPolicy::ExistingOnly => None,
        };

        let directory = openat(
            &runtime_base_descriptor,
            scope.as_str(),
            DIRECTORY_OPEN_FLAGS,
            Mode::empty(),
        )
        .map_err(|error| {
            directory_open_error(
                &runtime_base_descriptor,
                OsStr::new(scope.as_str()),
                &paths.runtime_directory,
                DirectoryRole::Runtime,
                error,
            )
        })?;
        validate_directory(
            &directory,
            &paths.runtime_directory,
            expected_uid,
            created_status.as_ref(),
        )?;

        let sockets = match policy {
            OpenPolicy::CreateIfMissing => {
                Some(prepare_socket_root(&paths.socket_root, expected_uid)?)
            }
            OpenPolicy::ExistingOnly => open_socket_root(&paths.socket_root, expected_uid)?,
        };

        // A prior lifetime lock is incompatible evidence, never an unlocked current owner.
        match fstatat(
            &directory,
            "site-lifetime.lock",
            AtFlags::AT_SYMLINK_NOFOLLOW,
        ) {
            Ok(_) => {
                return Err(RendezvousError::System {
                    operation: "admit runtime identity",
                    path: paths.runtime_directory.join("site-lifetime.lock"),
                    source: std::io::ErrorKind::InvalidData.into(),
                });
            }
            Err(Errno::ENOENT) => {}
            Err(error) => {
                return Err(system_error(
                    "admit runtime identity",
                    &paths.runtime_directory,
                    error,
                ));
            }
        }

        Ok(Self {
            paths,
            directory,
            sockets,
            expected_uid,
        })
    }

    /// Holds a shared lock on the socket folder for as long as the returned lock lives, so a
    /// temporary-file cleaner that honours locks leaves this Session's sockets alone. Shared
    /// holders never contend; a cleaner holds its exclusive lock only while it scans.
    pub fn hold_socket_root(&self) -> std::io::Result<ModeCheckedSessionLock> {
        let sockets = self.sockets.as_ref().ok_or(std::io::ErrorKind::NotFound)?;
        // A descriptor of its own, so dropping the lock releases it.
        let file = File::from(openat(sockets, ".", DIRECTORY_OPEN_FLAGS, Mode::empty())?);
        Ok(ModeCheckedSessionLock {
            _file: HeldLock::shared(file)?,
            runtime: self.paths.runtime_directory.clone(),
            kind: None,
        })
    }

    /// Validates an existing managed runtime without creating directories.
    pub fn from_runtime_directory(path: &Path) -> Result<Self, RendezvousError> {
        let base = path.parent().ok_or(RendezvousError::InvalidSessionScope)?;
        let scope = path
            .file_name()
            .and_then(OsStr::to_str)
            .ok_or(RendezvousError::InvalidSessionScope)?;
        Self::validate_mode_checked(base, SessionScope::parse(scope)?)
    }

    /// The Session this runtime folder belongs to, spelled as the folder is.
    pub fn session_name(&self) -> std::io::Result<crate::SessionName> {
        self.paths
            .runtime_directory
            .file_name()
            .and_then(OsStr::to_str)
            .ok_or_else(|| std::io::Error::from(std::io::ErrorKind::InvalidData))
            .and_then(crate::SessionName::parse)
    }

    pub fn activation_started(&self) -> std::io::Result<bool> {
        self.activation_state()
            .map(|state| state == crate::ActivationState::Active)
    }

    /// Reads the bounded existing activation record without creating or repairing it. Invalid or
    /// partial records return InvalidData; absence remains a distinct state.
    pub fn activation_state(&self) -> std::io::Result<crate::ActivationState> {
        match self.open_marker(MARKER_OPEN_FLAGS) {
            Ok(mut file) => crate::activation_record::read(&mut file),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                Ok(crate::ActivationState::Absent)
            }
            Err(error) => Err(error),
        }
    }

    /// Retains a validated active record for the lifetime owner's later completion publication.
    /// Missing, unsafe or non-active records fail admission and are never replaced.
    pub fn retain_active_record(&self) -> std::io::Result<crate::RetainedActivationRecord> {
        crate::RetainedActivationRecord::new(self.open_marker(MARKER_WRITE_FLAGS)?)
    }

    /// Commits one attempt as an empty active record. An existing active or unreadable record is
    /// never overwritten or removed; a completed Stopped or Crashed receipt is cleared in place.
    pub fn commit_activation(&self) -> std::io::Result<()> {
        match self.create_marker() {
            Ok(_) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
                // An entry that cannot be admitted as the marker, a link among them, stays as
                // it is and answers that something already exists there.
                let Ok(mut file) = self.open_marker(MARKER_WRITE_FLAGS) else {
                    return Err(error);
                };
                if !matches!(
                    crate::activation_record::read(&mut file)?,
                    crate::ActivationState::Stopped { .. } | crate::ActivationState::Crashed { .. }
                ) {
                    return Err(error);
                }
                file.set_len(0)?;
                file.sync_data()
            }
            Err(error) => Err(error),
        }
    }

    pub(crate) fn reconcile_crashed(
        &self,
        activation: &ModeCheckedSessionLock,
        lifetime: &ModeCheckedSessionLock,
        activation_id: [u8; 16],
        retry: bool,
        allow_previous_receipt: bool,
    ) -> std::io::Result<()> {
        self.require_lock(activation, LockKind::Activation)?;
        self.require_lock(lifetime, LockKind::SessionLifetime)?;
        let mut file = match self.create_marker() {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => {
                self.open_marker(MARKER_WRITE_FLAGS)?
            }
            Err(error) => return Err(error),
        };
        crate::activation_record::publish_crashed(
            &mut file,
            activation_id,
            retry,
            allow_previous_receipt,
        )
    }

    pub(crate) fn require_lock(
        &self,
        lock: &ModeCheckedSessionLock,
        kind: LockKind,
    ) -> std::io::Result<()> {
        if lock.runtime != self.paths.runtime_directory || lock.kind != Some(kind) {
            Err(std::io::ErrorKind::PermissionDenied.into())
        } else {
            Ok(())
        }
    }

    /// Inspects the existing activation lock without creating or acquiring it.
    pub fn activation_lock_exists(&self) -> std::io::Result<bool> {
        match openat(
            &self.directory,
            ACTIVATION_LOCK_NAME,
            LOCK_OPEN_FLAGS,
            Mode::empty(),
        ) {
            Ok(descriptor) => {
                validate_lock_file(
                    &descriptor,
                    LockKind::Activation,
                    &self.paths.activation_lock,
                    self.expected_uid,
                    false,
                )
                .map_err(|error| {
                    std::io::Error::new(std::io::ErrorKind::PermissionDenied, error)
                })?;
                Ok(true)
            }
            Err(Errno::ENOENT) => Ok(false),
            Err(error) => Err(error.into()),
        }
    }

    /// Creates the empty active record exclusively, as a private 0600 file.
    fn create_marker(&self) -> std::io::Result<File> {
        let fd = openat(
            &self.directory,
            ACTIVATION_MARKER_NAME,
            MARKER_WRITE_FLAGS | OFlag::O_CREAT | OFlag::O_EXCL,
            exact_mode(LOCK_FILE_MODE),
        )?;
        fchmod(&fd, exact_mode(LOCK_FILE_MODE))?;
        self.validate_marker(&fd)?;
        Ok(File::from(fd))
    }

    /// Opens the existing record and admits it before anything reads it.
    fn open_marker(&self, flags: OFlag) -> std::io::Result<File> {
        let fd = openat(
            &self.directory,
            ACTIVATION_MARKER_NAME,
            flags,
            Mode::empty(),
        )?;
        self.validate_marker(&fd)?;
        Ok(File::from(fd))
    }

    fn validate_marker(&self, fd: &OwnedFd) -> std::io::Result<()> {
        #[cfg(target_os = "macos")]
        crate::private_filesystem::macos::require_private(
            fd,
            &self.paths.runtime_directory.join(ACTIVATION_MARKER_NAME),
        )?;
        let status = fstat(fd)?;
        if SFlag::from_bits_truncate(status.st_mode) != SFlag::S_IFREG
            || status.st_uid != self.expected_uid
            || permission_bits(status.st_mode) != LOCK_FILE_MODE
            || status.st_nlink != 1
        {
            return Err(std::io::Error::new(
                std::io::ErrorKind::PermissionDenied,
                "invalid local Session activation marker",
            ));
        }
        Ok(())
    }

    pub fn client_socket_exists(&self) -> std::io::Result<bool> {
        self.socket_exists(SocketRole::Client)
    }

    pub fn worker_socket_exists(&self) -> std::io::Result<bool> {
        self.socket_exists(SocketRole::Worker)
    }

    /// Whether the Worker endpoint the successor of the restart `ticket` names is bound.
    pub fn successor_worker_socket_exists(&self, ticket: [u8; 16]) -> std::io::Result<bool> {
        self.leaf_exists(&successor_worker_leaf(&self.paths.endpoint_id, ticket))
    }

    fn socket_exists(&self, role: SocketRole) -> std::io::Result<bool> {
        self.leaf_exists(&socket_leaf(&self.paths.endpoint_id, role))
    }

    /// Whether `leaf` in the socket folder is a socket only this user can open.
    fn leaf_exists(&self, leaf: &str) -> std::io::Result<bool> {
        let Some(sockets) = &self.sockets else {
            return Ok(false);
        };
        match fstatat(sockets, leaf, AtFlags::AT_SYMLINK_NOFOLLOW) {
            Ok(status)
                if SFlag::from_bits_truncate(status.st_mode) == SFlag::S_IFSOCK
                    && status.st_uid == self.expected_uid
                    && status.st_mode & 0o7777 == 0o600 =>
            {
                Ok(true)
            }
            Ok(_) => Err(std::io::Error::new(
                std::io::ErrorKind::PermissionDenied,
                "invalid local Session socket",
            )),
            Err(Errno::ENOENT) => Ok(false),
            Err(error) => Err(error.into()),
        }
    }

    /// Removes the sockets a Session that ended without its stop left behind: the Client, pending,
    /// Worker and Agent observation sockets, the Worker endpoints of restarts' successors, the
    /// endpoints of `orchbee-files` starts, and each Host slot's while no Terminal Host holds that
    /// slot's lock.
    /// Only the Session lifetime owner removes them, before it binds and once more as it stops, so
    /// a socket a live Server or Host still serves is never touched. An entry goes only when it is
    /// a socket of this user; anything else stays and makes the bind fail.
    pub fn remove_endpoints(&self, lifetime: &ModeCheckedSessionLock) -> std::io::Result<()> {
        self.remove_endpoints_keeping(lifetime, None)
    }

    /// [`Self::remove_endpoints`] for the successor Server of the restart `ticket` names, which
    /// keeps the Worker endpoint of that ticket, where its own Worker connects.
    #[cfg(unix)]
    pub fn remove_endpoints_beside(
        &self,
        lifetime: &ModeCheckedSessionLock,
        ticket: [u8; 16],
    ) -> std::io::Result<()> {
        self.remove_endpoints_keeping(lifetime, Some(ticket))
    }

    fn remove_endpoints_keeping(
        &self,
        lifetime: &ModeCheckedSessionLock,
        kept: Option<[u8; 16]>,
    ) -> std::io::Result<()> {
        self.require_lock(lifetime, LockKind::SessionLifetime)?;
        let Some(sockets) = &self.sockets else {
            return Ok(());
        };
        for role in [
            SocketRole::Client,
            SocketRole::Pending,
            SocketRole::Worker,
            SocketRole::Agent,
        ] {
            self.remove_socket(sockets, role)?;
        }
        self.remove_successor_worker_sockets(sockets, kept)?;
        self.remove_files_sockets(sockets)?;
        self.remove_free_host_socket(sockets)
    }

    /// Removes the endpoints `orchbee-files` starts bound, which a Server killed during a start
    /// leaves: each socket of this user named `<id>-files-<nonce>.sock`.
    fn remove_files_sockets(&self, sockets: &OwnedFd) -> std::io::Result<()> {
        let prefix = format!("{}-files-", self.paths.endpoint_id);
        for entry in std::fs::read_dir(Self::socket_root_path())? {
            let leaf = entry?.file_name();
            let Some(leaf) = leaf.to_str() else {
                continue;
            };
            let nonce = leaf
                .strip_prefix(prefix.as_str())
                .and_then(|rest| rest.strip_suffix(".sock"));
            if nonce.is_some_and(|nonce| {
                nonce.len() == 8 && nonce.bytes().all(|byte| byte.is_ascii_hexdigit())
            }) {
                self.remove_leaf(sockets, leaf)?;
            }
        }
        Ok(())
    }

    /// Removes the Worker endpoints earlier restarts' successors bound, which a Server a restart
    /// started serves for its whole life and leaves when it is killed: each socket of this user
    /// named `<id>-worker-<ticket>.sock` but the one of the restart `kept` names.
    fn remove_successor_worker_sockets(
        &self,
        sockets: &OwnedFd,
        kept: Option<[u8; 16]>,
    ) -> std::io::Result<()> {
        let kept = kept.map(|ticket| successor_worker_leaf(&self.paths.endpoint_id, ticket));
        let prefix = format!("{}-worker-", self.paths.endpoint_id);
        for entry in std::fs::read_dir(Self::socket_root_path())? {
            let leaf = entry?.file_name();
            let Some(leaf) = leaf.to_str() else {
                continue;
            };
            let ticket = leaf
                .strip_prefix(prefix.as_str())
                .and_then(|rest| rest.strip_suffix(".sock"));
            if ticket.is_some_and(|ticket| {
                ticket.len() == 8 && ticket.bytes().all(|byte| byte.is_ascii_hexdigit())
            }) && kept.as_deref() != Some(leaf)
            {
                self.remove_leaf(sockets, leaf)?;
            }
        }
        Ok(())
    }

    /// Removes the socket of the Host in `slot` while no Terminal Host holds that slot's lock, for
    /// the Session lifetime owner that freed the registered slot of a Host that ended: a Host
    /// killed before its stop leaves its socket, which the next Host start in that slot would meet.
    pub fn remove_host_endpoint(
        &self,
        lifetime: &ModeCheckedSessionLock,
        slot: HostSlot,
    ) -> std::io::Result<()> {
        self.require_lock(lifetime, LockKind::SessionLifetime)?;
        match &self.sockets {
            Some(sockets) => self.remove_free_slot_socket(sockets, slot),
            None => Ok(()),
        }
    }

    /// Removes the socket of each Host slot no Terminal Host holds, for a remote node, which has no
    /// Session lifetime owner: the process that begins a generation removes them after the earlier
    /// generation's Worker ended and before its own starts, so a Host the reclaim or a crash ended
    /// leaves nothing the next Host start in its slot would meet.
    pub(crate) fn remove_free_host_endpoints(&self) -> std::io::Result<()> {
        match &self.sockets {
            Some(sockets) => self.remove_free_host_socket(sockets),
            None => Ok(()),
        }
    }

    fn remove_free_host_socket(&self, sockets: &OwnedFd) -> std::io::Result<()> {
        HostSlot::ALL
            .into_iter()
            .try_for_each(|slot| self.remove_free_slot_socket(sockets, slot))
    }

    /// A starting Host removes a stale endpoint itself while it holds its slot's Host lock, so
    /// whoever holds the lock owns that name; the socket goes only while the lock is free.
    fn remove_free_slot_socket(&self, sockets: &OwnedFd, slot: HostSlot) -> std::io::Result<()> {
        let host = host_lock(&self.paths.runtime_directory, slot, self.expected_uid)?;
        if matches!(host, HostLock::Free { .. }) {
            let id = slot_endpoint_id(&self.paths.endpoint_id, slot);
            self.remove_leaf(sockets, &socket_leaf(&id, SocketRole::Host))?;
        }
        drop(host);
        Ok(())
    }

    fn remove_socket(&self, sockets: &OwnedFd, role: SocketRole) -> std::io::Result<()> {
        self.remove_leaf(sockets, &socket_leaf(&self.paths.endpoint_id, role))
    }

    /// Removes the socket `leaf` names in the socket folder when it is this user's socket.
    fn remove_leaf(&self, sockets: &OwnedFd, leaf: &str) -> std::io::Result<()> {
        match fstatat(sockets, leaf, AtFlags::AT_SYMLINK_NOFOLLOW) {
            Ok(status)
                if SFlag::from_bits_truncate(status.st_mode) == SFlag::S_IFSOCK
                    && status.st_uid == self.expected_uid =>
            {
                match unlinkat(sockets, leaf, UnlinkatFlags::NoRemoveDir) {
                    Ok(()) | Err(Errno::ENOENT) => Ok(()),
                    Err(error) => Err(error.into()),
                }
            }
            Ok(_) | Err(Errno::ENOENT) => Ok(()),
            Err(error) => Err(error.into()),
        }
    }

    fn try_acquire(&self, kind: LockKind) -> Result<LockAttempt, RendezvousError> {
        self.try_acquire_for_user(kind, self.expected_uid)
    }

    fn try_acquire_for_user(
        &self,
        kind: LockKind,
        expected_uid: u32,
    ) -> Result<LockAttempt, RendezvousError> {
        let lock_path = self.paths.lock_path(kind);
        let (descriptor, created) = match openat(
            &self.directory,
            kind.name(),
            LOCK_OPEN_FLAGS.union(OFlag::O_CREAT).union(OFlag::O_EXCL),
            exact_mode(LOCK_FILE_MODE),
        ) {
            Ok(descriptor) => (descriptor, true),
            Err(Errno::EEXIST) => (
                openat(&self.directory, kind.name(), LOCK_OPEN_FLAGS, Mode::empty())
                    .map_err(|error| lock_open_error(kind, &lock_path, error))?,
                false,
            ),
            Err(error) => return Err(lock_open_error(kind, &lock_path, error)),
        };
        validate_lock_file(&descriptor, kind, &lock_path, expected_uid, created)?;

        match HeldLock::try_exclusive(File::from(descriptor)) {
            Ok(file) => Ok(LockAttempt::Acquired(ModeCheckedSessionLock {
                _file: file,
                runtime: self.paths.runtime_directory.clone(),
                kind: Some(kind),
            })),
            Err(TryLockError::WouldBlock) => Ok(LockAttempt::Contended),
            Err(TryLockError::Error(source)) => Err(RendezvousError::System {
                operation: "acquire nonblocking lock",
                source: if locks_unsupported(&source) {
                    AdmissionRefusal::io(
                        RefusalReason::LocksUnsupported,
                        &self.paths.runtime_directory,
                    )
                } else {
                    source
                },
                path: lock_path,
            }),
        }
    }

    #[cfg(test)]
    fn prepare_mode_checked_for_user(
        runtime_base: &Path,
        scope: SessionScope,
        expected_uid: u32,
    ) -> Result<Self, RendezvousError> {
        Self::open(
            runtime_base,
            scope,
            OpenPolicy::CreateIfMissing,
            expected_uid,
        )
    }

    /// `doctor` runtime folder observations: finite named facts through the same
    /// validated directory descriptor and owner policy the rendezvous
    /// enforces everywhere else. Nothing here creates, writes, connects,
    /// or follows an unadmitted object; every answer is a pathname or
    /// descriptor fact at its own instant, never a process claim.
    fn inspect(&self, name: &str) -> std::io::Result<EntryObservation> {
        self.inspect_at(&self.directory, name)
    }

    /// A socket of this runtime, observed in the socket folder; a missing folder holds none.
    fn inspect_socket(&self, role: SocketRole) -> std::io::Result<EntryObservation> {
        match &self.sockets {
            Some(sockets) => self.inspect_at(sockets, &socket_leaf(&self.paths.endpoint_id, role)),
            None => Ok(EntryObservation::Absent),
        }
    }

    fn inspect_at(&self, directory: &OwnedFd, name: &str) -> std::io::Result<EntryObservation> {
        match fstatat(directory, name, AtFlags::AT_SYMLINK_NOFOLLOW) {
            Ok(status) => Ok(EntryObservation::Present {
                kind: EntryKind::of(status.st_mode),
                owner_matches: status.st_uid == self.expected_uid,
                mode: permission_bits(status.st_mode),
                size: status.st_size.max(0) as u64,
                link_count: normalized_link_count(status.st_nlink),
            }),
            Err(Errno::ENOENT) => Ok(EntryObservation::Absent),
            Err(error) => Err(error.into()),
        }
    }

    pub fn observe_activation_marker(&self) -> std::io::Result<EntryObservation> {
        self.inspect(ACTIVATION_MARKER_NAME)
    }

    /// The activation lock is metadata only for diagnostics: presence,
    /// kind, owner, and mode — it is never acquired by an observation.
    pub fn observe_activation_lock(&self) -> std::io::Result<EntryObservation> {
        self.inspect(ACTIVATION_LOCK_NAME)
    }

    pub fn observe_client_socket(&self) -> std::io::Result<EntryObservation> {
        self.inspect_socket(SocketRole::Client)
    }

    pub fn observe_worker_socket(&self) -> std::io::Result<EntryObservation> {
        self.inspect_socket(SocketRole::Worker)
    }

    pub fn observe_client_pending_socket(&self) -> std::io::Result<EntryObservation> {
        self.inspect_socket(SocketRole::Pending)
    }

    pub fn observe_agent_observation_socket(&self) -> std::io::Result<EntryObservation> {
        self.inspect_socket(SocketRole::Agent)
    }

    pub fn observe_host_directory(&self) -> std::io::Result<EntryObservation> {
        self.inspect(HOST_SCOPE_NAME)
    }

    /// The Host endpoint, observed in the socket folder.
    pub fn observe_host_endpoint(&self) -> std::io::Result<EntryObservation> {
        self.inspect_socket(SocketRole::Host)
    }

    /// Observes the Session lifetime lock without creating it: a name that
    /// does not stat as a same-owner regular file is `Unsafe` without ever
    /// being opened; a validated lock is opened, probed with `try_lock`,
    /// and released on the same descriptor. A contended lock is `Held` —
    /// some owner held it at that instant, which is never proof that the
    /// owner is a Session or that any process is alive.
    pub fn observe_session_lifetime_lock(&self) -> std::io::Result<SessionLifetimeObservation> {
        match self.inspect(LockKind::SessionLifetime.name())? {
            EntryObservation::Absent => return Ok(SessionLifetimeObservation::Absent),
            EntryObservation::Present {
                kind: EntryKind::RegularFile,
                owner_matches: true,
                mode: LOCK_FILE_MODE,
                link_count: 1,
                ..
            } => {}
            EntryObservation::Present { .. } => return Ok(SessionLifetimeObservation::Unsafe),
        }
        let descriptor = match openat(
            &self.directory,
            LockKind::SessionLifetime.name(),
            LOCK_OPEN_FLAGS,
            Mode::empty(),
        ) {
            Ok(descriptor) => descriptor,
            Err(Errno::ENOENT) => return Ok(SessionLifetimeObservation::Absent),
            Err(error) => return Err(error.into()),
        };
        if validate_lock_file(
            &descriptor,
            LockKind::SessionLifetime,
            &self.paths.session_lifetime_lock,
            self.expected_uid,
            false,
        )
        .is_err()
        {
            return Ok(SessionLifetimeObservation::Unsafe);
        }
        // A free lock is taken for the probe and released at once.
        match HeldLock::try_exclusive(File::from(descriptor)).map(drop) {
            Ok(()) => Ok(SessionLifetimeObservation::Free),
            Err(TryLockError::WouldBlock) => Ok(SessionLifetimeObservation::Held),
            Err(TryLockError::Error(source)) => Err(source),
        }
    }

    /// Reads the lifetime lock under the existing activation lock, as the Windows read does: it
    /// never creates the activation lock, and it releases it before returning, so it never takes
    /// a free lifetime lock at the instant a Server takes it. An activation lock that fails its
    /// owner, mode or type rule is an error.
    pub fn observe_session_holder(&self) -> std::io::Result<SessionHolderObservation> {
        let descriptor = match openat(
            &self.directory,
            LockKind::Activation.name(),
            LOCK_OPEN_FLAGS,
            Mode::empty(),
        ) {
            Ok(descriptor) => descriptor,
            Err(Errno::ENOENT) => return Ok(SessionHolderObservation::NoActivation),
            Err(error) => return Err(error.into()),
        };
        validate_lock_file(
            &descriptor,
            LockKind::Activation,
            &self.paths.activation_lock,
            self.expected_uid,
            false,
        )
        .map_err(std::io::Error::other)?;
        match HeldLock::try_exclusive(File::from(descriptor)) {
            Ok(activation) => {
                let observation = self
                    .observe_session_lifetime_lock()
                    .map(SessionHolderObservation::Lifetime);
                drop(activation);
                observation
            }
            Err(TryLockError::WouldBlock) => Ok(SessionHolderObservation::ActivationHeld),
            Err(TryLockError::Error(source)) => Err(source),
        }
    }

    /// Creates this environment's socket folder for the effective user when it is missing, admits
    /// it, and holds it shared for as long as the returned lock lives, as a Session's
    /// [`Self::hold_socket_root`] does: for an owner of sockets there that is not a Session, such
    /// as the machine hub.
    pub fn hold_prepared_socket_root() -> Result<ModeCheckedSessionLock, RendezvousError> {
        let path = Self::socket_root_path();
        let sockets = prepare_socket_root(&path, effective_uid())?;
        let file = File::from(
            openat(&sockets, ".", DIRECTORY_OPEN_FLAGS, Mode::empty())
                .map_err(|error| system_error("open socket folder", &path, error))?,
        );
        let file = HeldLock::shared(file).map_err(|source| RendezvousError::System {
            operation: "hold socket folder",
            path: path.clone(),
            source,
        })?;
        Ok(ModeCheckedSessionLock {
            _file: file,
            runtime: path,
            kind: None,
        })
    }
}

#[derive(Debug)]
struct LocalSessionPaths {
    runtime_directory: PathBuf,
    activation_lock: PathBuf,
    session_lifetime_lock: PathBuf,
    socket_root: PathBuf,
    endpoint_id: String,
    client_socket: PathBuf,
    worker_socket: PathBuf,
}

impl LocalSessionPaths {
    fn new(runtime_base: &Path, scope: &SessionScope) -> Result<Self, RendezvousError> {
        validate_runtime_base_path(runtime_base)?;
        let runtime_directory = runtime_base.join(scope.as_str());
        let [client_socket, worker_socket] =
            ModeCheckedLocalSessionRendezvous::socket_paths(&runtime_directory);
        Ok(Self {
            activation_lock: runtime_directory.join(ACTIVATION_LOCK_NAME),
            session_lifetime_lock: runtime_directory.join(SESSION_LIFETIME_LOCK_NAME),
            socket_root: ModeCheckedLocalSessionRendezvous::socket_root_path(),
            endpoint_id: runtime_endpoint_id(&runtime_directory),
            client_socket,
            worker_socket,
            runtime_directory,
        })
    }

    fn lock_path(&self, kind: LockKind) -> PathBuf {
        match kind {
            LockKind::Activation => self.activation_lock.clone(),
            LockKind::SessionLifetime => self.session_lifetime_lock.clone(),
        }
    }
}

#[derive(Clone, Copy)]
enum OpenPolicy {
    CreateIfMissing,
    ExistingOnly,
}

#[derive(Clone, Copy)]
enum DirectoryRole {
    Base,
    Runtime,
}

fn effective_uid() -> u32 {
    geteuid().as_raw()
}

/// The Terminal Host lock of a runtime directory: free, and then held by the caller for as long
/// as the file lives (none when no Host ever created it), or held by a Host.
enum HostLock {
    Free { _held: Option<HeldLock> },
    Held,
}

/// Probes `<runtime>/<slot folder>/<slot id>.l`, the `flock` the Terminal Host in `slot` holds for
/// its whole life and takes before it binds or removes its endpoint. A free lock is taken for the
/// caller, so a Host that starts meanwhile fails to take it; callers therefore probe only while no
/// Worker of this Session can start a Host in that slot: under the Session lifetime lock, after the
/// Session's Worker exited, or as the Worker that alone starts this Session's Hosts.
fn host_lock(
    runtime_directory: &Path,
    slot: HostSlot,
    expected_uid: u32,
) -> std::io::Result<HostLock> {
    let absent = || Ok(HostLock::Free { _held: None });
    let runtime = match open(runtime_directory, DIRECTORY_OPEN_FLAGS, Mode::empty()) {
        Ok(descriptor) => descriptor,
        Err(Errno::ENOENT) => return absent(),
        Err(error) => return Err(error.into()),
    };
    let host = match openat(
        &runtime,
        crate::rendezvous_types::slot_scope_name(slot).as_str(),
        DIRECTORY_OPEN_FLAGS,
        Mode::empty(),
    ) {
        Ok(descriptor) => descriptor,
        Err(Errno::ENOENT) => return absent(),
        Err(error) => return Err(error.into()),
    };
    let name = format!(
        "{}.l",
        slot_endpoint_id(&runtime_endpoint_id(runtime_directory), slot)
    );
    let descriptor = match openat(&host, name.as_str(), LOCK_OPEN_FLAGS, Mode::empty()) {
        Ok(descriptor) => descriptor,
        Err(Errno::ENOENT) => return absent(),
        Err(error) => return Err(error.into()),
    };
    let status = fstat(&descriptor)?;
    if SFlag::from_bits_truncate(status.st_mode) != SFlag::S_IFREG || status.st_uid != expected_uid
    {
        return Err(std::io::Error::new(
            std::io::ErrorKind::PermissionDenied,
            "invalid Terminal Host lock",
        ));
    }
    match HeldLock::try_exclusive(File::from(descriptor)) {
        Ok(held) => Ok(HostLock::Free { _held: Some(held) }),
        Err(TryLockError::WouldBlock) => Ok(HostLock::Held),
        Err(TryLockError::Error(source)) => Err(source),
    }
}

/// Whether the Terminal Host in `slot` of this runtime directory still holds its lock. On POSIX
/// this, not a socket path, is a Host's presence: a socket file outlives its listener. The probe
/// follows the rule of [`host_lock`].
pub fn host_lock_held(runtime_directory: &Path, slot: HostSlot) -> std::io::Result<bool> {
    Ok(matches!(
        host_lock(runtime_directory, slot, effective_uid())?,
        HostLock::Held
    ))
}

/// The socket name prefix of a runtime directory, from its canonical base and its Session name.
fn runtime_endpoint_id(runtime_directory: &Path) -> String {
    let base = runtime_directory
        .parent()
        .map_or(&[][..], |base| base.as_os_str().as_bytes());
    let session = runtime_directory
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    endpoint_id(base, &session)
}

/// The leaf of the Worker endpoint a restart's successor binds for `ticket`.
fn successor_worker_leaf(id: &str, ticket: [u8; 16]) -> String {
    let ticket: String = ticket[..4]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    format!("{id}-worker-{ticket}.sock")
}

/// The leaf of the endpoint one `orchbee-files` start binds.
fn files_leaf(id: &str, nonce: [u8; 4]) -> String {
    let nonce: String = nonce.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("{id}-files-{nonce}.sock")
}

fn socket_path(runtime_directory: &Path, role: SocketRole) -> PathBuf {
    ModeCheckedLocalSessionRendezvous::socket_root_path()
        .join(socket_leaf(&runtime_endpoint_id(runtime_directory), role))
}

/// Opens the folder that holds every socket folder, which must belong to root and carry the
/// sticky bit, so no other user can replace this user's socket folder.
fn open_socket_parent() -> Result<OwnedFd, RendezvousError> {
    let parent = Path::new(SOCKET_PARENT);
    let descriptor = open(parent, DIRECTORY_OPEN_FLAGS, Mode::empty())
        .map_err(|error| system_error("open socket folder parent", parent, error))?;
    let status = descriptor_status(&descriptor, "inspect socket folder parent", parent)?;
    if status.st_uid != 0 || status.st_mode & nix::libc::S_ISVTX == 0 {
        return Err(unsafe_socket_folder(parent));
    }
    Ok(descriptor)
}

/// Creates this environment's socket folder as 0700 when it is missing and admits it.
fn prepare_socket_root(path: &Path, expected_uid: u32) -> Result<OwnedFd, RendezvousError> {
    let parent = open_socket_parent()?;
    let name = path.file_name().unwrap_or_default();
    let created = match mkdirat(&parent, name, exact_mode(RUNTIME_DIRECTORY_MODE)) {
        Ok(()) => Some(
            initialize_created_directory(&parent, name, path, expected_uid)
                .map_err(|error| socket_folder_error(path, error))?,
        ),
        Err(Errno::EEXIST) => None,
        Err(error) => return Err(system_error("create socket folder", path, error)),
    };
    admit_socket_root(&parent, path, expected_uid, created.as_ref())
}

/// Admits an existing socket folder; none exists before an activation creates it.
fn open_socket_root(path: &Path, expected_uid: u32) -> Result<Option<OwnedFd>, RendezvousError> {
    let parent = open_socket_parent()?;
    match fstatat(
        &parent,
        path.file_name().unwrap_or_default(),
        AtFlags::AT_SYMLINK_NOFOLLOW,
    ) {
        Err(Errno::ENOENT) => Ok(None),
        Err(error) => Err(system_error("inspect socket folder", path, error)),
        Ok(_) => admit_socket_root(&parent, path, expected_uid, None).map(Some),
    }
}

fn admit_socket_root(
    parent: &OwnedFd,
    path: &Path,
    expected_uid: u32,
    created_status: Option<&FileStat>,
) -> Result<OwnedFd, RendezvousError> {
    let descriptor = openat(
        parent,
        path.file_name().unwrap_or_default(),
        DIRECTORY_OPEN_FLAGS,
        Mode::empty(),
    )
    .map_err(|error| match error {
        Errno::ELOOP | Errno::ENOTDIR => unsafe_socket_folder(path),
        _ => system_error("open socket folder", path, error),
    })?;
    validate_directory(&descriptor, path, expected_uid, created_status)
        .map_err(|error| socket_folder_error(path, error))?;
    Ok(descriptor)
}

/// A socket folder that fails its owner, type, or mode rule is refused as unsafe; a refusal or an
/// I/O failure keeps its own meaning.
fn socket_folder_error(path: &Path, error: RendezvousError) -> RendezvousError {
    match error {
        RendezvousError::System { .. } => error,
        _ => unsafe_socket_folder(path),
    }
}

fn unsafe_socket_folder(path: &Path) -> RendezvousError {
    RendezvousError::System {
        operation: "admit socket folder",
        path: path.to_path_buf(),
        source: AdmissionRefusal::io(RefusalReason::UnsafeSocketFolder, path),
    }
}

fn validate_runtime_base_path(path: &Path) -> Result<(), RendezvousError> {
    let bytes = path.as_os_str().as_bytes();
    let Some(relative_bytes) = bytes.strip_prefix(b"/") else {
        return Err(RendezvousError::RuntimeBaseNotAbsolute {
            path: path.to_path_buf(),
        });
    };
    if relative_bytes.is_empty() {
        return Ok(());
    }
    if relative_bytes.split(|byte| *byte == b'/').any(|component| {
        component.is_empty() || component == b"." || component == b".." || component.contains(&0)
    }) {
        return Err(RendezvousError::RuntimeBaseNotNormalized {
            path: path.to_path_buf(),
        });
    }
    Ok(())
}

pub(crate) fn open_runtime_base(path: &Path) -> Result<OwnedFd, RendezvousError> {
    validate_runtime_base_path(path)?;
    let mut descriptor = open(Path::new("/"), DIRECTORY_OPEN_FLAGS, Mode::empty())
        .map_err(|error| system_error("open trusted filesystem root", Path::new("/"), error))?;
    let Some(relative_bytes) = path.as_os_str().as_bytes().strip_prefix(b"/") else {
        return Err(RendezvousError::RuntimeBaseNotAbsolute {
            path: path.to_path_buf(),
        });
    };
    if relative_bytes.is_empty() {
        #[cfg(target_os = "macos")]
        require_macos_permissions(&descriptor, path)?;
        return Ok(descriptor);
    }

    let mut opened_path = PathBuf::from("/");
    for component in relative_bytes.split(|byte| *byte == b'/') {
        let component = OsStr::from_bytes(component);
        opened_path.push(component);
        descriptor = openat(&descriptor, component, DIRECTORY_OPEN_FLAGS, Mode::empty()).map_err(
            |error| {
                directory_open_error(
                    &descriptor,
                    component,
                    &opened_path,
                    DirectoryRole::Base,
                    error,
                )
            },
        )?;
    }
    #[cfg(target_os = "macos")]
    require_macos_permissions(&descriptor, path)?;
    Ok(descriptor)
}

fn initialize_created_directory(
    parent: &OwnedFd,
    component: &OsStr,
    path: &Path,
    expected_uid: u32,
) -> Result<FileStat, RendezvousError> {
    let status = fstatat(parent, component, AtFlags::AT_SYMLINK_NOFOLLOW)
        .map_err(|error| system_error("inspect new runtime directory", path, error))?;
    require_type(&status, SFlag::S_IFDIR, path, None)?;
    require_owner(&status, path, expected_uid)?;
    fchmodat(
        parent,
        component,
        exact_mode(RUNTIME_DIRECTORY_MODE),
        FchmodatFlags::NoFollowSymlink,
    )
    .map_err(|error| system_error("initialize runtime directory mode", path, error))?;
    Ok(status)
}

fn validate_directory(
    descriptor: &OwnedFd,
    path: &Path,
    expected_uid: u32,
    created_status: Option<&FileStat>,
) -> Result<(), RendezvousError> {
    let status = descriptor_status(descriptor, "validate runtime directory", path)?;
    require_type(&status, SFlag::S_IFDIR, path, None)?;
    require_owner(&status, path, expected_uid)?;
    if let Some(created_status) = created_status {
        require_same_directory_identity(created_status, &status, path)?;
        require_kept_mode(status.st_mode, path, RUNTIME_DIRECTORY_MODE)?;
    }
    require_mode(status.st_mode, path, RUNTIME_DIRECTORY_MODE)?;
    #[cfg(target_os = "macos")]
    require_macos_permissions(descriptor, path)?;
    Ok(())
}

fn require_same_directory_identity(
    expected: &FileStat,
    actual: &FileStat,
    path: &Path,
) -> Result<(), RendezvousError> {
    if expected.st_dev == actual.st_dev && expected.st_ino == actual.st_ino {
        return Ok(());
    }
    Err(RendezvousError::RuntimeDirectoryIdentityChanged {
        path: path.to_path_buf(),
    })
}

fn validate_lock_file(
    descriptor: &OwnedFd,
    kind: LockKind,
    path: &Path,
    expected_uid: u32,
    created: bool,
) -> Result<(), RendezvousError> {
    let initial = descriptor_status(descriptor, "inspect lock file", path)?;
    require_type(&initial, SFlag::S_IFREG, path, Some(kind))?;
    require_owner(&initial, path, expected_uid)?;
    require_single_link(initial.st_nlink, kind, path)?;
    if created {
        fchmod(descriptor, exact_mode(LOCK_FILE_MODE))
            .map_err(|error| system_error("set lock file mode", path, error))?;
    }
    let status = descriptor_status(descriptor, "validate lock file", path)?;
    require_type(&status, SFlag::S_IFREG, path, Some(kind))?;
    require_owner(&status, path, expected_uid)?;
    require_single_link(status.st_nlink, kind, path)?;
    if created {
        require_kept_mode(status.st_mode, path, LOCK_FILE_MODE)?;
    }
    require_mode(status.st_mode, path, LOCK_FILE_MODE)?;
    #[cfg(target_os = "macos")]
    require_macos_permissions(descriptor, path)?;
    Ok(())
}

fn descriptor_status(
    descriptor: &OwnedFd,
    operation: &'static str,
    path: &Path,
) -> Result<FileStat, RendezvousError> {
    fstat(descriptor).map_err(|error| system_error(operation, path, error))
}

fn require_type(
    status: &FileStat,
    expected: SFlag,
    path: &Path,
    lock_kind: Option<LockKind>,
) -> Result<(), RendezvousError> {
    let actual = SFlag::from_bits_truncate(status.st_mode) & SFlag::S_IFMT;
    if actual == expected {
        return Ok(());
    }
    match lock_kind {
        Some(kind) => Err(RendezvousError::NotRegularLockFile {
            kind,
            path: path.to_path_buf(),
        }),
        None => Err(RendezvousError::NotDirectory {
            path: path.to_path_buf(),
        }),
    }
}

fn require_owner(status: &FileStat, path: &Path, expected_uid: u32) -> Result<(), RendezvousError> {
    if status.st_uid == expected_uid {
        return Ok(());
    }
    Err(RendezvousError::UnexpectedOwner {
        path: path.to_path_buf(),
        expected: expected_uid,
        actual: status.st_uid,
    })
}

// Native stat field widths differ across Unix platforms; normalize losslessly.
fn permission_bits(mode: impl Into<u32>) -> u32 {
    mode.into() & 0o7777
}

fn normalized_link_count(link_count: impl Into<u64>) -> u64 {
    link_count.into()
}

fn require_mode(mode: impl Into<u32>, path: &Path, expected: u32) -> Result<(), RendezvousError> {
    let actual = permission_bits(mode);
    if actual == expected {
        return Ok(());
    }
    Err(RendezvousError::UnexpectedMode {
        path: path.to_path_buf(),
        expected,
        actual,
    })
}

/// A mode Orchbee has just set that does not read back means the file system does not keep
/// permissions.
fn require_kept_mode(
    mode: impl Into<u32>,
    path: &Path,
    expected: u32,
) -> Result<(), RendezvousError> {
    if permission_bits(mode) == expected {
        return Ok(());
    }
    Err(RendezvousError::System {
        operation: "keep permissions",
        path: path.to_path_buf(),
        source: AdmissionRefusal::io(RefusalReason::PermissionsNotKept, path),
    })
}

fn require_single_link(
    link_count: impl Into<u64>,
    kind: LockKind,
    path: &Path,
) -> Result<(), RendezvousError> {
    let actual = normalized_link_count(link_count);
    if actual == 1 {
        return Ok(());
    }
    Err(RendezvousError::UnexpectedLockLinkCount {
        kind,
        path: path.to_path_buf(),
        actual,
    })
}

fn directory_open_error(
    parent: &OwnedFd,
    component: &OsStr,
    path: &Path,
    role: DirectoryRole,
    error: Errno,
) -> RendezvousError {
    match error {
        Errno::ELOOP => RendezvousError::DirectorySymlink {
            path: path.to_path_buf(),
        },
        Errno::ENOTDIR if entry_is_symlink(parent, component) => {
            RendezvousError::DirectorySymlink {
                path: path.to_path_buf(),
            }
        }
        Errno::ENOTDIR => RendezvousError::NotDirectory {
            path: path.to_path_buf(),
        },
        _ => system_error(
            match role {
                DirectoryRole::Base => "open runtime-base component",
                DirectoryRole::Runtime => "open runtime directory",
            },
            path,
            error,
        ),
    }
}

fn entry_is_symlink(parent: &OwnedFd, component: &OsStr) -> bool {
    matches!(
        fstatat(parent, component, AtFlags::AT_SYMLINK_NOFOLLOW),
        Ok(status)
            if SFlag::from_bits_truncate(status.st_mode) & SFlag::S_IFMT == SFlag::S_IFLNK
    )
}

fn lock_open_error(kind: LockKind, path: &Path, error: Errno) -> RendezvousError {
    match error {
        Errno::ELOOP => RendezvousError::LockFileSymlink {
            kind,
            path: path.to_path_buf(),
        },
        Errno::EISDIR | Errno::ENODEV | Errno::ENXIO => RendezvousError::NotRegularLockFile {
            kind,
            path: path.to_path_buf(),
        },
        _ => system_error("open lock file", path, error),
    }
}

/// A file system without working file locks answers a lock with one of these.
fn locks_unsupported(error: &std::io::Error) -> bool {
    error.raw_os_error().is_some_and(|code| {
        [Errno::ENOLCK, Errno::ENOTSUP, Errno::EOPNOTSUPP]
            .iter()
            .any(|errno| *errno as i32 == code)
    })
}

fn system_error(operation: &'static str, path: &Path, error: Errno) -> RendezvousError {
    RendezvousError::System {
        operation,
        path: path.to_path_buf(),
        source: std::io::Error::from(error),
    }
}

fn exact_mode(bits: u32) -> Mode {
    Mode::from_bits_truncate(bits as nix::libc::mode_t)
}

#[cfg(test)]
pub(crate) mod tests;

#[cfg(target_os = "macos")]
fn require_macos_permissions(descriptor: &OwnedFd, path: &Path) -> Result<(), RendezvousError> {
    crate::private_filesystem::macos::require_private(descriptor, path).map_err(|source| {
        RendezvousError::System {
            operation: "validate private macOS permissions",
            path: path.to_path_buf(),
            source,
        }
    })
}
