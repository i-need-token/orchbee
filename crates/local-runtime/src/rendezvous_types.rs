//! Defines validated Session scope names, the macOS and Linux socket names, and typed lock, path,
//! and lifetime observations shared by runtime admission adapters. These values perform no
//! filesystem effects and do not establish service liveness on their own.

use crate::{AdmissionRefusal, RefusalReason};
#[cfg(unix)]
use nix::sys::stat::SFlag;
use std::{error::Error, fmt, path::PathBuf};
const ACTIVATION_LOCK_NAME: &str = "activation.lock";

/// The most Terminal Hosts one Session runs at once: its Worker's own Host, and older ones the
/// Worker still serves until they hold nothing.
pub const MAXIMUM_HOSTS: usize = 4;

/// One of a Session's Host slots. Each slot has its own registration, endpoint and runtime folder;
/// the first keeps the names a Session's one Host had before several could run, so a Host
/// released earlier runs in it. A Worker that adopted older Hosts, the Session's own or a remote
/// node's, starts its own Host in the lowest free slot, on every platform.
#[derive(Clone, Copy, Debug, Default, Eq, Hash, Ord, PartialEq, PartialOrd)]
pub struct HostSlot(u8);

impl HostSlot {
    /// The slot of a Session's only Host before several could run.
    pub const FIRST: Self = Self(0);
    /// Every slot, in order.
    pub const ALL: [Self; MAXIMUM_HOSTS] = [Self(0), Self(1), Self(2), Self(3)];

    /// The slot numbered `index`, when there is one.
    #[must_use]
    pub fn new(index: u8) -> Option<Self> {
        (usize::from(index) < MAXIMUM_HOSTS).then_some(Self(index))
    }

    /// The slot's number, from 0.
    #[must_use]
    pub const fn index(self) -> u8 {
        self.0
    }
}

/// One of a Session's two Keeper slots, each with its own registration and endpoint. The current
/// Keeper runs in one; a Keeper update starts the Keeper that replaces it in the other, so the
/// current Keeper's slot alternates.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum KeeperSlot {
    /// The slot a Session's one Keeper ran in before an update could start a second.
    #[default]
    First,
    Second,
}

impl KeeperSlot {
    /// Both slots, in order.
    pub const ALL: [Self; 2] = [Self::First, Self::Second];

    /// The other slot.
    #[must_use]
    pub const fn other(self) -> Self {
        match self {
            Self::First => Self::Second,
            Self::Second => Self::First,
        }
    }

    pub(crate) const fn index(self) -> usize {
        match self {
            Self::First => 0,
            Self::Second => 1,
        }
    }

    pub(crate) fn is_first(&self) -> bool {
        *self == Self::First
    }
}
const SESSION_LIFETIME_LOCK_NAME: &str = "session-lifetime.lock";
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SessionScope(String);

impl SessionScope {
    /// A scope is the runtime folder of one Session, named by the Session, so it takes the
    /// Session name grammar.
    pub fn parse(value: &str) -> Result<Self, RendezvousError> {
        if !crate::session_name::valid(value) {
            return Err(RendezvousError::InvalidSessionScope);
        }
        Ok(Self(value.to_owned()))
    }

    pub(crate) fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum LockKind {
    Activation,
    SessionLifetime,
}

impl LockKind {
    pub(crate) fn name(self) -> &'static str {
        match self {
            Self::Activation => ACTIVATION_LOCK_NAME,
            Self::SessionLifetime => SESSION_LIFETIME_LOCK_NAME,
        }
    }
}

/// One observed rendezvous entry: raw pathname facts for the caller's
/// own verdict — never a judgment about what the entry means.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum EntryObservation {
    Absent,
    Present {
        kind: EntryKind,
        owner_matches: bool,
        mode: u32,
        size: u64,
        link_count: u64,
    },
}

/// The observed kind of one pathname entry.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum EntryKind {
    Socket,
    RegularFile,
    Directory,
    Symlink,
    Other,
}

#[cfg(unix)]
impl EntryKind {
    pub(crate) fn of(mode: nix::libc::mode_t) -> Self {
        match SFlag::from_bits_truncate(mode) & SFlag::S_IFMT {
            SFlag::S_IFSOCK => Self::Socket,
            SFlag::S_IFREG => Self::RegularFile,
            SFlag::S_IFDIR => Self::Directory,
            SFlag::S_IFLNK => Self::Symlink,
            _ => Self::Other,
        }
    }
}

/// The observation result of the Session lifetime lock.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SessionLifetimeObservation {
    Absent,
    Free,
    Held,
    Unsafe,
}

/// What a read of a Session's lifetime holder under its activation lock found.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SessionHolderObservation {
    /// The folder has no activation lock, so no Session was ever activated there.
    NoActivation,
    /// An activation, a stop, or a deletion holds the activation lock.
    ActivationHeld,
    /// The lifetime lock as read while holding the activation lock.
    Lifetime(SessionLifetimeObservation),
}

#[derive(Debug)]
pub enum RendezvousError {
    InvalidSessionScope,
    RuntimeBaseNotAbsolute {
        path: PathBuf,
    },
    RuntimeBaseNotNormalized {
        path: PathBuf,
    },
    DirectorySymlink {
        path: PathBuf,
    },
    NotDirectory {
        path: PathBuf,
    },
    NotRegularLockFile {
        kind: LockKind,
        path: PathBuf,
    },
    UnexpectedOwner {
        path: PathBuf,
        expected: u32,
        actual: u32,
    },
    UnexpectedMode {
        path: PathBuf,
        expected: u32,
        actual: u32,
    },
    UnexpectedLockLinkCount {
        kind: LockKind,
        path: PathBuf,
        actual: u64,
    },
    RuntimeDirectoryIdentityChanged {
        path: PathBuf,
    },
    LockFileSymlink {
        kind: LockKind,
        path: PathBuf,
    },
    System {
        operation: &'static str,
        path: PathBuf,
        source: std::io::Error,
    },
}

impl fmt::Display for RendezvousError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidSessionScope => formatter.write_str("invalid local Session scope"),
            Self::RuntimeBaseNotAbsolute { path } => {
                write!(
                    formatter,
                    "runtime base is not absolute: {}",
                    path.display()
                )
            }
            Self::RuntimeBaseNotNormalized { path } => write!(
                formatter,
                "runtime base is not an exact normalized path: {}",
                path.display()
            ),
            Self::DirectorySymlink { path } => {
                write!(formatter, "directory path is a symlink: {}", path.display())
            }
            Self::NotDirectory { path } => {
                write!(formatter, "path is not a directory: {}", path.display())
            }
            Self::NotRegularLockFile { kind, path } => write!(
                formatter,
                "{} lock path is not a regular file: {}",
                kind.name(),
                path.display()
            ),
            Self::UnexpectedOwner {
                path,
                expected,
                actual,
            } => write!(
                formatter,
                "path has owner {actual}, expected {expected}: {}",
                path.display()
            ),
            Self::UnexpectedMode {
                path,
                expected,
                actual,
            } => write!(
                formatter,
                "path has mode {actual:04o}, expected {expected:04o}: {}",
                path.display()
            ),
            Self::UnexpectedLockLinkCount { kind, path, actual } => write!(
                formatter,
                "{} lock path has {actual} hard links, expected 1: {}",
                kind.name(),
                path.display()
            ),
            Self::RuntimeDirectoryIdentityChanged { path } => write!(
                formatter,
                "runtime directory identity changed during initialization: {}",
                path.display()
            ),
            Self::LockFileSymlink { kind, path } => write!(
                formatter,
                "{} lock path is a symlink: {}",
                kind.name(),
                path.display()
            ),
            Self::System {
                operation,
                path,
                source,
            } => write!(
                formatter,
                "failed to {operation} at {}: {source}",
                path.display()
            ),
        }
    }
}

impl RendezvousError {
    /// The refusal this error states, for advice on fixing it: an owner, access, or link failure,
    /// or a refusal an admission step returned. Any other failure states none.
    pub fn refusal(&self) -> Option<AdmissionRefusal> {
        match self {
            Self::UnexpectedOwner { path, .. } => {
                Some(AdmissionRefusal::new(RefusalReason::OtherOwner, path))
            }
            Self::UnexpectedMode { path, actual, .. } if actual & 0o077 != 0 => {
                Some(AdmissionRefusal::new(RefusalReason::OthersCanRead, path))
            }
            Self::DirectorySymlink { path } | Self::LockFileSymlink { path, .. } => {
                Some(AdmissionRefusal::new(RefusalReason::SymbolicLink, path))
            }
            Self::System { source, .. } => AdmissionRefusal::of(source).cloned(),
            _ => None,
        }
    }
}

impl Error for RendezvousError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::System { source, .. } => Some(source),
            _ => None,
        }
    }
}

/// The folder that holds every environment's Linux socket folder.
#[cfg(any(all(unix, not(target_os = "macos")), test))]
pub(crate) const LINUX_SOCKET_PARENT: &str = "/tmp";
/// The macOS spelling of the same folder; `/tmp` is a link there.
#[cfg(any(target_os = "macos", test))]
pub(crate) const MACOS_SOCKET_PARENT: &str = "/private/tmp";

/// The one folder an environment's macOS or Linux sockets live in for one user,
/// `<parent>/<stem>-<uid>`. The data root holds every other runtime file.
#[cfg(any(unix, test))]
pub(crate) fn socket_root(parent: &str, stem: &str, uid: u32) -> String {
    format!("{parent}/{stem}-{uid}")
}

/// The name every socket of one Session runtime starts with: the first 32 hex digits of the
/// SHA-256 of the runtime base's canonical path, `/`, and the lowercase Session name, so its
/// length never depends on the home folder or the Session name.
#[cfg(any(unix, test))]
pub(crate) fn endpoint_id(runtime_base: &[u8], session: &str) -> String {
    use sha2::{Digest, Sha256};
    let mut hash = Sha256::new();
    hash.update(b"orchbee-posix-runtime-v1\0");
    hash.update(runtime_base);
    hash.update(b"/");
    hash.update(session.to_ascii_lowercase().as_bytes());
    crate::digest_hex::lower_hex(&hash.finalize())[..32].to_owned()
}

/// The Session scope name of the first Host's runtime folder, which holds its fatal record and log,
/// and on POSIX its lifetime lock.
pub const HOST_SCOPE_NAME: &str = "host";

/// The Session scope that names the runtime folder of the Host in `slot`, which holds its fatal
/// record and log, and on POSIX its lifetime lock: `host` for the first slot, `host-<n>` for the
/// others.
pub(crate) fn slot_scope_name(slot: HostSlot) -> String {
    match slot.index() {
        0 => HOST_SCOPE_NAME.to_owned(),
        index => format!("{HOST_SCOPE_NAME}-{index}"),
    }
}

/// The slot whose Host runtime folder `name` is, as [`slot_scope_name`] names it.
pub(crate) fn slot_of_scope(name: &str) -> Option<HostSlot> {
    HostSlot::ALL
        .into_iter()
        .find(|slot| slot_scope_name(*slot) == name)
}

/// The endpoint id of the Host in `slot` of the POSIX runtime whose socket names start with
/// `runtime_id`: the first slot's is the runtime's own, the address every earlier Host served; the
/// others hash it under their own domain, so each keeps the same length.
#[cfg(unix)]
pub(crate) fn slot_endpoint_id(runtime_id: &str, slot: HostSlot) -> String {
    use sha2::{Digest, Sha256};
    match slot.index() {
        0 => runtime_id.to_owned(),
        index => {
            let mut hash = Sha256::new();
            hash.update(b"orchbee-posix-host-slot-v1\0");
            hash.update([index]);
            hash.update(runtime_id.as_bytes());
            crate::digest_hex::lower_hex(&hash.finalize())[..32].to_owned()
        }
    }
}

/// The endpoint id of a Keeper slot of the POSIX runtime whose socket names start with
/// `runtime_id`: that name hashed under the slot's own domain, so the Keeper's socket belongs to this
/// Session alone, keeps the Host's length, and a Worker that adopts the Keeper derives it again.
#[cfg(unix)]
pub(crate) fn keeper_endpoint_id(runtime_id: &str, slot: KeeperSlot) -> String {
    use sha2::{Digest, Sha256};
    let mut hash = Sha256::new();
    hash.update(match slot {
        KeeperSlot::First => b"orchbee-posix-keeper-v1\0".as_slice(),
        KeeperSlot::Second => b"orchbee-posix-keeper-second-v1\0".as_slice(),
    });
    hash.update(runtime_id.as_bytes());
    crate::digest_hex::lower_hex(&hash.finalize())[..32].to_owned()
}

/// What one Session socket is for.
#[cfg(any(unix, test))]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum SocketRole {
    Client,
    /// Bound before it is renamed onto the Client socket, so readiness is one atomic step.
    Pending,
    Worker,
    Host,
    /// Managed Agent observation.
    Agent,
}

/// The socket file name of one role, `<id>-<role>.sock`.
#[cfg(any(unix, test))]
pub(crate) fn socket_leaf(id: &str, role: SocketRole) -> String {
    let role = match role {
        SocketRole::Client => "client",
        SocketRole::Pending => "pending",
        SocketRole::Worker => "worker",
        SocketRole::Host => "host",
        SocketRole::Agent => "agent",
    };
    format!("{id}-{role}.sock")
}

#[cfg(test)]
mod tests;
