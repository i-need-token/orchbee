//! The records of `machine-hub` generation 1, the connection from a TUI, a CLI command, or
//! Desktop's bundled Client to the hub: the requests and their replies, the state events, the
//! login episode and its questions, the channel kinds `session` and `route`, the `node` and `relay`
//! channels of capability `node`, the `tcp`, `listen` and `inbound` channels of capability `tcp`,
//! the `capacity` request of capability `capacity`, the parts of capability
//! `install`: the `connect` and `connect-result` member `install`, the `connect-result` member
//! `tried`, the `machine` members `offer` and `transfer`, and the state `installing`, and the parts
//! of capability `follow`: the `follow` request, its `follow-result`, and the `machine` member
//! `follow`. Without a capability its members are unknown members, its states an unknown state,
//! its request an unknown request, and its channel an unknown kind.
//!
//! A member whose presence depends on a growable value — a state, outcome, or question kind — is
//! checked against a known value and admitted, then dropped, with a value this build does not
//! know, since the receiver reads that value as its fallback and knows nothing of what it implies.

use orchbee_connection_handshake::ProductVersion;
use serde::{Deserialize, Serialize};

use crate::{
    AnswerToken, ConnectionId, Count, HostKey, Id, InvalidValue, MachineId, Name, Node, PathText,
    Prompt, Relay, ResetReason, SessionName, Target, Time, Token,
    protocol::{Gates, KindRules, Members, Protocol, Refused, sealed::Codec},
    record::{
        capacity::{Capacity, WireCapacity},
        closed, members_of,
        node::{WireNode, WireRelay},
        tcp::{TcpDestination, WireInbound, WireTcpDestination},
    },
    value::{SHARED_RESET_REASONS, True, name_enum},
};

/// The `machine-hub` connection: initiated by a client, accepted by the hub of the client's user
/// and environment.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Hub {}

impl Protocol for Hub {}

/// The most machine ids one `catalog` event lists; a longer catalog travels in parts.
pub const MAXIMUM_CATALOG_MACHINES: usize = 64;

name_enum!(
    /// A hub channel kind; clients open every one, for a Machine that is `online`.
    pub enum ChannelKind {
        /// Relayed to a link `session` channel for the Machine's Session.
        Session = "session",
        /// Relayed to a link `route` channel.
        Route = "route",
        /// Relayed to a link `node` channel; capability `node`.
        Node = "node",
        /// Relayed to a link `relay` channel; capability `node`.
        Relay = "relay",
        /// Relayed to a link `files` channel; capability `node`.
        Files = "files",
        /// Relayed to a link `tcp` channel; capability `tcp`.
        Tcp = "tcp",
        /// Relayed to a link `listen` channel; capability `tcp`.
        Listen = "listen",
        /// Relayed to a link `inbound` channel; capability `tcp`.
        Inbound = "inbound",
    }
);

/// A hub channel kind with its `open` members.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum Channel {
    /// The Machine's Session, through the link.
    Session {
        /// The Machine.
        machine: MachineId,
    },
    /// One routed command on the Machine.
    Route {
        /// The Machine.
        machine: MachineId,
    },
    /// The Worker of one remote node on the Machine, through the link.
    Node {
        /// The Machine.
        machine: MachineId,
        /// The node, and the release it must run.
        node: Node,
    },
    /// The next command a terminal of one remote node on the Machine runs that connects to it,
    /// through the link.
    Relay {
        /// The Machine.
        machine: MachineId,
        /// The node.
        relay: Relay,
    },
    /// The File Bar process of one remote node on the Machine, through the link.
    Files {
        /// The Machine.
        machine: MachineId,
        /// The node.
        relay: Relay,
    },
    /// One TCP connection the Machine's helper makes, through the link.
    Tcp {
        /// The Machine.
        machine: MachineId,
        /// The destination, as the Machine resolves it.
        destination: TcpDestination,
    },
    /// A port of the Machine's 127.0.0.1 while the channel is open, through the link.
    Listen {
        /// The Machine.
        machine: MachineId,
    },
    /// One connection a `listen` channel of the Machine named, through the link.
    Inbound {
        /// The Machine.
        machine: MachineId,
        /// The connection.
        connection: ConnectionId,
    },
}

impl Channel {
    /// The channel's kind.
    #[must_use]
    pub const fn kind(&self) -> ChannelKind {
        match self {
            Self::Session { .. } => ChannelKind::Session,
            Self::Route { .. } => ChannelKind::Route,
            Self::Node { .. } => ChannelKind::Node,
            Self::Relay { .. } => ChannelKind::Relay,
            Self::Files { .. } => ChannelKind::Files,
            Self::Tcp { .. } => ChannelKind::Tcp,
            Self::Listen { .. } => ChannelKind::Listen,
            Self::Inbound { .. } => ChannelKind::Inbound,
        }
    }

    /// The Machine the channel reaches.
    #[must_use]
    pub const fn machine(&self) -> &MachineId {
        match self {
            Self::Session { machine }
            | Self::Route { machine }
            | Self::Node { machine, .. }
            | Self::Relay { machine, .. }
            | Self::Files { machine, .. }
            | Self::Tcp { machine, .. }
            | Self::Listen { machine }
            | Self::Inbound { machine, .. } => machine,
        }
    }
}

name_enum!(
    /// A hub channel's `close` outcome; it grows with fallback `unknown`. `session`, `node`,
    /// `relay`, `files`, `tcp` and `inbound` list `ended`, `failed`, and `lost`; `listen` lists
    /// `failed` and `lost`; `route` lists `replied` and `lost`.
    pub enum Outcome {
        /// The link channel ended.
        Ended = "ended",
        /// The link channel failed.
        Failed = "failed",
        /// The link was lost after the channel could have caused an effect.
        Lost = "lost",
        /// The reply packet was relayed.
        Replied = "replied",
        /// An outcome this build does not know.
        Unknown = "unknown",
    }
);

/// What a client is to the hub; each `attach` replaces the last, and a client that never sends one
/// has all three false.
#[derive(Clone, Debug, Default, Eq, Hash, PartialEq)]
pub struct Attach {
    /// The connection holds the hub's lifetime until it closes.
    pub presence: bool,
    /// The client shows command-triggered login notices and may claim them.
    pub asks: bool,
    /// The client receives `hub`, `catalog`, and `machine` events.
    pub watch: bool,
    /// The local Session the client belongs to, sent only on a connection that negotiated
    /// `sessions`. The connection's first `attach` fixes its Session for good: the one named
    /// here, or `default` when none is.
    pub session: Option<SessionName>,
}

/// Who asked for a connection and whether it can answer questions itself.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Origin {
    /// A person asked; the requester shows questions and delivers answers itself.
    User,
    /// A command asked.
    Command {
        /// The requester itself can show questions and deliver answers.
        answers: bool,
    },
}

/// A Machine not yet in the catalog, connected under the id it will be saved with.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct Draft {
    /// The `ssh` connection target.
    pub target: Target,
    /// The arguments `ssh` takes before the target; capability `ssh-options` when any.
    pub options: Vec<String>,
    /// The Session the Machine will use.
    pub session: SessionName,
}

/// Asks for a Machine to be `online`; replies when it is or when the attempt ends.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct Connect {
    /// The Machine.
    pub machine: MachineId,
    /// Who asked.
    pub origin: Origin,
    /// The draft Machine, for one not yet in the catalog.
    pub draft: Option<Draft>,
    /// Consent in advance to install this computer's release on the Machine when it has no
    /// Orchbee of this environment or an older one; capability `install`.
    pub install: bool,
}

/// A request a client sends to the hub.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum Request {
    /// States what the client is to the hub.
    Attach(Attach),
    /// Asks the hub to reread the catalog now.
    Reload,
    /// Asks for a Machine to be `online`.
    Connect(Connect),
    /// Ends a Machine's login and link.
    Disconnect {
        /// The Machine.
        machine: MachineId,
    },
    /// Claims a login episode.
    Claim {
        /// The episode.
        login: Id,
    },
    /// Dismisses a login episode.
    Dismiss {
        /// The episode.
        login: Id,
    },
    /// Stops a Machine's remote Session and every terminal in it, which only a hub of an earlier
    /// release starts; a hub of this build answers `unsupported`.
    StopSession {
        /// The Machine.
        machine: MachineId,
    },
    /// Asks what a Machine has free, or this computer when `machine` is absent; capability
    /// `capacity`.
    Capacity {
        /// The Machine.
        machine: Option<MachineId>,
    },
    /// States the product version this connection's Session follows, or that it follows none:
    /// the hub installs the newest version its live follows name on every managed, enabled
    /// Machine; capability `follow`.
    Follow {
        /// The version, or none to stop following.
        version: Option<ProductVersion>,
    },
}

/// The hub's lifetime state.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum HubState {
    /// A holder exists.
    Held,
    /// No holder exists; every login ends at `expires_at`.
    Expiring {
        /// When the hub starts closing.
        expires_at: Time,
    },
    /// The hub is closing and never returns to another state.
    Closing,
}

/// The `attach-result` outcome.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum AttachOutcome {
    /// Attached; the hub's lifetime state at the reply.
    Attached {
        /// The members of the `hub` event.
        hub: HubState,
    },
    /// The hub is closing.
    Stopping,
    /// An outcome this build does not know.
    Unknown,
}

/// The `reload-result` outcome; after a failure the hub keeps the catalog it had.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum ReloadOutcome {
    /// The catalog was reread.
    Reloaded {
        /// The `revision` of `machines.json` now in use.
        revision: Count,
    },
    /// The catalog file is invalid.
    InvalidCatalog,
    /// The catalog could not be read.
    Storage,
    /// The hub is closing.
    Stopping,
    /// An outcome this build does not know.
    Unknown,
}

name_enum!(
    /// Every `connect` outcome except `online`; it grows with fallback `unknown`.
    pub enum ConnectFailure {
        /// The record is disabled.
        DisabledMachine = "disabled-machine",
        /// The host could not be reached, resolved, or connected in time.
        HostUnreachable = "host-unreachable",
        /// No usable `ssh` client.
        SshUnavailable = "ssh-unavailable",
        /// `ssh` failed for a reason no diagnostic matched.
        SshFailed = "ssh-failed",
        /// The remote end broke the link protocol.
        RemoteProtocol = "remote-protocol",
        /// The remote end answered but did not get ready in time.
        RemoteNotReady = "remote-not-ready",
        /// A person must answer a question.
        AuthRequired = "auth-required",
        /// `ssh` gave up after refused answers or a refused key.
        AuthFailed = "auth-failed",
        /// The host key is not in `known_hosts`.
        HostUntrusted = "host-untrusted",
        /// The host key differs from `known_hosts`.
        HostKeyChanged = "host-key-changed",
        /// The remote has no Orchbee of this environment.
        RemoteNotInstalled = "remote-not-installed",
        /// The remote system is not supported.
        RemoteUnsupported = "remote-unsupported",
        /// The record's connection kind is not supported.
        UnsupportedMachine = "unsupported-machine",
        /// One side is too old for the other.
        VersionIncompatible = "version-incompatible",
        /// The remote Orchbee belongs to another environment.
        RemoteOtherEnvironment = "remote-other-environment",
        /// The catalog holds no such Machine.
        NotFound = "not-found",
        /// The draft is invalid.
        InvalidDraft = "invalid-draft",
        /// A `disconnect` ended the attempt.
        Cancelled = "cancelled",
        /// The attempt timed out.
        Timeout = "timeout",
        /// Installing Orchbee on the remote failed.
        RemoteInstallFailed = "remote-install-failed",
        /// The hub failed internally.
        Internal = "internal",
        /// The hub is closing.
        Stopping = "stopping",
        /// An outcome this build does not know.
        Unknown = "unknown",
    }
);

/// The `connect-result` outcome.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum ConnectOutcome {
    /// The Machine is `online`.
    Online {
        /// The remote product version.
        remote_version: ProductVersion,
    },
    /// The attempt ended without the Machine `online`.
    NotOnline(ConnectFailure),
}

/// The reply to `connect`.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct ConnectResult {
    /// The outcome.
    pub outcome: ConnectOutcome,
    /// The Machine's state name at the reply, whenever the hub knows the Machine.
    pub state: Option<MachineStateName>,
    /// Why installing failed, exactly with outcome `remote-install-failed`: the failure of the last
    /// way the hub tried; capability `install`.
    pub install: Option<InstallFailure>,
    /// Each way the hub tried to install, in order, with why it did not install; only with outcome
    /// `remote-install-failed`, at most [`MAXIMUM_TRIED`], and empty when the hub names no way;
    /// capability `install`.
    pub tried: Vec<Tried>,
}

impl ConnectResult {
    /// The reply as a client without capability `install` reads it: `installing` reported as
    /// `connecting`, and no `install` or `tried` member.
    #[must_use]
    pub fn without_install(self) -> Self {
        Self {
            state: self.state.map(|state| match state {
                MachineStateName::Installing => MachineStateName::Connecting,
                state => state,
            }),
            install: None,
            tried: Vec::new(),
            ..self
        }
    }
}

/// The most ways one `connect-result` lists under `tried`.
pub const MAXIMUM_TRIED: usize = 8;

name_enum!(
    /// A way the hub installs Orchbee on a Machine; it grows with fallback `unknown`.
    pub enum InstallMethod {
        /// The remote downloads the release and installs it itself, with the official installer.
        Remote = "remote",
        /// This computer downloads the remote's release and copies it there.
        Download = "download",
        /// This computer copies a release it holds.
        Copy = "copy",
        /// A way this build does not know.
        Unknown = "unknown",
    }
);

/// One way the hub tried to install, and why it did not install.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub struct Tried {
    /// The way.
    pub method: InstallMethod,
    /// Why it did not install.
    pub failure: InstallFailure,
}

name_enum!(
    /// Why installing Orchbee on a Machine failed: the remote helper's `install` outcome, or the
    /// hub's own reading of an install that ended without one. It grows with fallback `unknown`.
    pub enum InstallFailure {
        /// The copied release did not match its signed manifest, or the signature did not verify.
        VerificationFailed = "verification-failed",
        /// The release is for another platform than the remote's.
        PlatformMismatch = "platform-mismatch",
        /// The remote's store holds a release for another architecture.
        ForeignArchitecture = "foreign-architecture",
        /// The remote's store could not be written, or the remote resolves none.
        StoreUnwritable = "store-unwritable",
        /// The remote's disk is full.
        DiskFull = "disk-full",
        /// Another build of the same development or test version is in use on the remote.
        InUse = "in-use",
        /// The install failed for a reason no other name gives.
        Failed = "failed",
        /// The release could not be downloaded: no connection, a timeout, an HTTP error, or a
        /// download that ended early or did not match what was signed; nothing was installed.
        Offline = "offline",
        /// No release of this version for the remote's system: none held to copy, or none
        /// published to download.
        NoRelease = "no-release",
        /// The remote's store already holds a higher active version.
        Downgrade = "downgrade",
        /// Another install holds the remote store's lock.
        Busy = "busy",
        /// The release may or may not be active on the remote, or a reason this build does not
        /// know.
        Unknown = "unknown",
    }
);

impl InstallFailure {
    /// Whether the hub tries the same version again by itself when the Machine is next online:
    /// only after an install that found no connection, ended unsettled, or met another install,
    /// and only once for that version.
    #[must_use]
    pub const fn retried(self) -> bool {
        matches!(self, Self::Offline | Self::Unknown | Self::Busy)
    }
}

name_enum!(
    /// The `follow-result` outcome; it grows with fallback `unknown`.
    pub enum FollowOutcome {
        /// The follow is in force; the hub installs on the Machines it can reach a release for.
        Following = "following",
        /// The hub is closing.
        Stopping = "stopping",
        /// The follow is in force, but no release of that version is reachable for some managed
        /// Machine's system.
        Unavailable = "unavailable",
        /// An outcome this build does not know.
        Unknown = "unknown",
    }
);

/// Where a managed Machine stands in following a version; capability `follow`.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum FollowPhase {
    /// The hub will install it now or as soon as the attempt under way reaches the Machine.
    Queued,
    /// An install of the version runs.
    Installing,
    /// The version is installed there and active.
    Installed,
    /// The install failed so.
    Failed(InstallFailure),
    /// The hub cannot reach the Machine to install it now.
    Unreachable,
    /// A phase this build does not know.
    Unknown,
}

/// The version a managed Machine follows while it does not yet run it; capability `follow`.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct MachineFollow {
    /// The version the hub follows.
    pub version: ProductVersion,
    /// Where the Machine stands.
    pub phase: FollowPhase,
}

name_enum!(
    /// The `disconnect-result` outcome; it grows with fallback `unknown`.
    pub enum DisconnectOutcome {
        /// The login and link ended.
        Disconnected = "disconnected",
        /// The catalog holds no such Machine.
        NotFound = "not-found",
        /// The hub is closing.
        Stopping = "stopping",
        /// An outcome this build does not know.
        Unknown = "unknown",
    }
);

name_enum!(
    /// The `claim-result` outcome; it grows with fallback `unknown`.
    pub enum ClaimOutcome {
        /// The episode is now the requester's.
        Claimed = "claimed",
        /// Another client claimed it first.
        Taken = "taken",
        /// The episode ended, or the hub does not know it.
        Ended = "ended",
        /// The hub is closing.
        Stopping = "stopping",
        /// An outcome this build does not know.
        Unknown = "unknown",
    }
);

name_enum!(
    /// The `dismiss-result` outcome; it grows with fallback `unknown`.
    pub enum DismissOutcome {
        /// The episode ended dismissed.
        Dismissed = "dismissed",
        /// Another client claimed the episode.
        NotClaimant = "not-claimant",
        /// The episode ended, or the hub does not know it.
        Ended = "ended",
        /// The hub is closing.
        Stopping = "stopping",
        /// An outcome this build does not know.
        Unknown = "unknown",
    }
);

name_enum!(
    /// The `stop-session-result` outcome of a hub of an earlier release; it grows with fallback
    /// `unknown`.
    pub enum StopSessionOutcome {
        /// The remote Session stopped.
        Stopped = "stopped",
        /// The remote Session was not running.
        NotRunning = "not-running",
        /// The Machine is not `online`.
        NotOnline = "not-online",
        /// The catalog holds no such Machine.
        NotFound = "not-found",
        /// The stop failed.
        Failed = "failed",
        /// The link was lost after submission, or an outcome this build does not know.
        Unknown = "unknown",
        /// The hub is closing.
        Stopping = "stopping",
    }
);

/// The `capacity-result` outcome; it grows with fallback `unknown`.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum CapacityOutcome {
    /// What the machine had free when the hub last heard, at `sampled_at` on the hub's clock.
    Sampled {
        /// Each fact the machine could read.
        capacity: Capacity,
        /// When the hub received it.
        sampled_at: Time,
    },
    /// The Machine is not `online`.
    NotOnline,
    /// The catalog holds no such Machine.
    NotFound,
    /// The hub is closing.
    Stopping,
    /// The machine did not answer in time or serves no `capacity`, or an outcome this build does
    /// not know.
    Unknown,
}

/// A reply the hub sends to a request.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum Reply {
    /// `attach-result`.
    Attach(AttachOutcome),
    /// `reload-result`.
    Reload(ReloadOutcome),
    /// `connect-result`.
    Connect(ConnectResult),
    /// `disconnect-result`.
    Disconnect(DisconnectOutcome),
    /// `claim-result`.
    Claim(ClaimOutcome),
    /// `dismiss-result`.
    Dismiss(DismissOutcome),
    /// `stop-session-result`.
    StopSession(StopSessionOutcome),
    /// `capacity-result`.
    Capacity(CapacityOutcome),
    /// `follow-result`.
    Follow(FollowOutcome),
}

/// The catalog the hub serves: its machine ids in catalog order, as many as `machines.json` holds.
/// A Machine absent from the newest catalog is gone. One `catalog` event lists at most 64 ids: a
/// longer catalog travels as consecutive parts, each but the last marked `more`, which
/// [`CatalogParts`] joins.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct Catalog {
    revision: Count,
    machines: Vec<MachineId>,
    more: bool,
}

impl Catalog {
    /// The whole catalog of `revision` listing `machines`.
    #[must_use]
    pub const fn new(revision: Count, machines: Vec<MachineId>) -> Self {
        Self {
            revision,
            machines,
            more: false,
        }
    }

    /// The `catalog` events that carry this catalog: parts of at most 64 ids in catalog order, each
    /// but the last marked `more`. A catalog of at most 64 ids, an empty one included, is one part.
    #[must_use]
    pub fn parts(&self) -> Vec<Self> {
        if self.whole_in_one_event() {
            return vec![Self::new(self.revision, self.machines.clone())];
        }
        let chunks: Vec<&[MachineId]> = self.machines.chunks(MAXIMUM_CATALOG_MACHINES).collect();
        let last = chunks.len() - 1;
        chunks
            .into_iter()
            .enumerate()
            .map(|(at, chunk)| Self {
                revision: self.revision,
                machines: chunk.to_vec(),
                more: at < last,
            })
            .collect()
    }

    /// Whether one `catalog` event carries this catalog whole, as a client without
    /// `catalog-parts` must receive it.
    #[must_use]
    pub fn whole_in_one_event(&self) -> bool {
        self.machines.len() <= MAXIMUM_CATALOG_MACHINES
    }

    /// Whether this is a part that further parts of the same catalog follow.
    #[must_use]
    pub const fn more(&self) -> bool {
        self.more
    }

    /// The `revision` of `machines.json`.
    #[must_use]
    pub const fn revision(&self) -> Count {
        self.revision
    }

    /// The machine ids in catalog order.
    #[must_use]
    pub fn machines(&self) -> &[MachineId] {
        &self.machines
    }
}

/// Joins the parts of a catalog as its `catalog` events arrive on one connection.
#[derive(Debug, Default)]
pub struct CatalogParts {
    pending: Option<Catalog>,
}

impl CatalogParts {
    /// Takes one `catalog` event: the whole catalog once its last part arrives, `None` while parts
    /// are still to come. A part of another revision than the parts before it starts over.
    pub fn join(&mut self, part: Catalog) -> Option<Catalog> {
        let joined = match self.pending.take() {
            Some(mut pending) if pending.revision == part.revision => {
                pending.machines.extend(part.machines);
                pending.more = part.more;
                pending
            }
            _ => part,
        };
        if joined.more {
            self.pending = Some(joined);
            None
        } else {
            Some(joined)
        }
    }
}

name_enum!(
    /// The name of a Machine state; it grows with fallback `unknown`.
    pub enum MachineStateName {
        /// The record is disabled.
        Disabled = "disabled",
        /// A first attempt is running.
        Connecting = "connecting",
        /// The link is up and every check passed.
        Online = "online",
        /// The hub retries by itself.
        Reconnecting = "reconnecting",
        /// No link and no attempt in progress.
        Offline = "offline",
        /// A `ping` went unanswered for 15 seconds.
        Unresponsive = "unresponsive",
        /// A person must answer a question.
        NeedsLogin = "needs-login",
        /// `ssh` gave up after refused answers or a refused key.
        LoginFailed = "login-failed",
        /// The host key is not in `known_hosts`.
        Untrusted = "untrusted",
        /// The host key differs from `known_hosts`.
        KeyChanged = "key-changed",
        /// The remote has no Orchbee of this environment.
        NotInstalled = "not-installed",
        /// A release is being copied to the remote or started there; capability `install`.
        Installing = "installing",
        /// The remote system or the record's connection kind is not supported.
        Unsupported = "unsupported",
        /// The remote Orchbee or its Session is too old.
        NeedsUpdate = "needs-update",
        /// This computer's Orchbee is too old for the remote.
        LocalNeedsUpdate = "local-needs-update",
        /// The remote Orchbee belongs to another environment.
        Incompatible = "incompatible",
        /// A state this build does not know.
        Unknown = "unknown",
    }
);

name_enum!(
    /// Why a Machine is `offline`; it grows and an unknown cause reads as absent.
    pub enum OfflineCause {
        /// The host is unreachable.
        HostUnreachable = "host-unreachable",
        /// The host did not answer in time.
        HostTimeout = "host-timeout",
        /// The host refused the connection.
        HostRefused = "host-refused",
        /// The host name did not resolve.
        HostUnresolved = "host-unresolved",
        /// No usable `ssh` client.
        SshUnavailable = "ssh-unavailable",
        /// `ssh` failed for a reason no diagnostic matched.
        SshFailed = "ssh-failed",
        /// The remote end broke the link protocol.
        RemoteProtocol = "remote-protocol",
        /// The remote end answered but did not get ready in time.
        RemoteNotReady = "remote-not-ready",
    }
);

name_enum!(
    /// Why a Machine is `reconnecting`: an `offline` cause or `link-lost`; it grows and an unknown
    /// cause reads as absent.
    pub enum ReconnectCause {
        /// The host is unreachable.
        HostUnreachable = "host-unreachable",
        /// The host did not answer in time.
        HostTimeout = "host-timeout",
        /// The host refused the connection.
        HostRefused = "host-refused",
        /// The host name did not resolve.
        HostUnresolved = "host-unresolved",
        /// No usable `ssh` client.
        SshUnavailable = "ssh-unavailable",
        /// `ssh` failed for a reason no diagnostic matched.
        SshFailed = "ssh-failed",
        /// The remote end broke the link protocol.
        RemoteProtocol = "remote-protocol",
        /// The remote end answered but did not get ready in time.
        RemoteNotReady = "remote-not-ready",
        /// The link was lost.
        LinkLost = "link-lost",
    }
);

name_enum!(
    /// Why a Machine `needs-login`; it grows and an unknown cause reads as absent.
    pub enum NeedsLoginCause {
        /// `ssh` asked a question.
        AuthRequired = "auth-required",
        /// A remembered answer was refused.
        RememberedRejected = "remembered-rejected",
        /// A command episode was dismissed and the Machine is muted.
        LoginDismissed = "login-dismissed",
        /// A `disconnect` ended the login.
        Disconnected = "disconnected",
    }
);

name_enum!(
    /// Why a Machine's login failed; it grows and an unknown cause reads as absent.
    pub enum LoginFailedCause {
        /// `ssh` refused the answers.
        PasswordRejected = "password-rejected",
        /// The server refused the key.
        KeyRejected = "key-rejected",
    }
);

name_enum!(
    /// Why a Machine is `unsupported`; it grows and an unknown cause reads as absent.
    pub enum UnsupportedCause {
        /// The remote system is not supported.
        RemotePlatform = "remote-platform",
        /// The record's connection kind is not supported.
        ConnectionKind = "connection-kind",
    }
);

name_enum!(
    /// Why a Machine `needs-update`; it grows and an unknown cause reads as absent.
    pub enum NeedsUpdateCause {
        /// The remote Orchbee is too old.
        RemoteTooOld = "remote-too-old",
        /// The remote Session is too old.
        SessionTooOld = "session-too-old",
    }
);

name_enum!(
    /// The step of a running attempt; it grows and an unknown stage reads as absent.
    pub enum Stage {
        /// Reaching the host.
        Probing = "probing",
        /// Logging in.
        Authenticating = "authenticating",
        /// The remote helper answered and its last checks run.
        Starting = "starting",
        /// Copying files.
        Copying = "copying",
        /// The remote downloads the release and installs it itself.
        RemoteDownload = "remote-download",
        /// This computer downloads the remote's release, to copy it there.
        LocalDownload = "local-download",
    }
);

/// A Machine's state with the members the state admits.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum MachineState {
    /// The record is disabled.
    Disabled,
    /// A first attempt is running.
    Connecting {
        /// The attempt's step.
        stage: Option<Stage>,
    },
    /// The link is up and every check passed.
    Online,
    /// The link was lost or an attempt failed, and the hub retries by itself.
    Reconnecting {
        /// Why.
        cause: Option<ReconnectCause>,
        /// The running attempt's step.
        stage: Option<Stage>,
        /// When the next automatic attempt starts.
        next_attempt: Option<Time>,
    },
    /// No link and no attempt in progress.
    Offline {
        /// Why.
        cause: Option<OfflineCause>,
        /// When the next automatic attempt starts.
        next_attempt: Option<Time>,
    },
    /// The link exists and a `ping` went unanswered for 15 seconds.
    Unresponsive,
    /// A person must answer a question; not an error.
    NeedsLogin {
        /// Why.
        cause: Option<NeedsLoginCause>,
    },
    /// `ssh` gave up after refused answers or a refused key.
    LoginFailed {
        /// Why.
        cause: Option<LoginFailedCause>,
    },
    /// The host key is not in `known_hosts`.
    Untrusted {
        /// The offered key.
        host_key: HostKey,
    },
    /// The host key differs from `known_hosts`; no question is offered.
    KeyChanged {
        /// The offered key, when known.
        host_key: Option<HostKey>,
    },
    /// The remote has no Orchbee of this environment.
    NotInstalled,
    /// A release is being installed on the remote or started there; capability `install`.
    Installing {
        /// The install's step: `authenticating`, `remote-download`, `local-download`, `copying`,
        /// or `starting`.
        stage: Option<Stage>,
        /// How much of the release is downloaded here, in `local-download`, or copied.
        transfer: Option<Transfer>,
    },
    /// The remote system, or the record's connection kind, is not supported.
    Unsupported {
        /// Why.
        cause: Option<UnsupportedCause>,
    },
    /// The remote Orchbee or its Session is too old to work with this one.
    NeedsUpdate {
        /// Why.
        cause: Option<NeedsUpdateCause>,
    },
    /// This computer's Orchbee is too old for the remote.
    LocalNeedsUpdate,
    /// The remote Orchbee belongs to another environment.
    Incompatible,
    /// A state this build does not know.
    Unknown,
}

impl MachineState {
    /// The state's name.
    #[must_use]
    pub const fn name(&self) -> MachineStateName {
        match self {
            Self::Disabled => MachineStateName::Disabled,
            Self::Connecting { .. } => MachineStateName::Connecting,
            Self::Online => MachineStateName::Online,
            Self::Reconnecting { .. } => MachineStateName::Reconnecting,
            Self::Offline { .. } => MachineStateName::Offline,
            Self::Unresponsive => MachineStateName::Unresponsive,
            Self::NeedsLogin { .. } => MachineStateName::NeedsLogin,
            Self::LoginFailed { .. } => MachineStateName::LoginFailed,
            Self::Untrusted { .. } => MachineStateName::Untrusted,
            Self::KeyChanged { .. } => MachineStateName::KeyChanged,
            Self::NotInstalled => MachineStateName::NotInstalled,
            Self::Installing { .. } => MachineStateName::Installing,
            Self::Unsupported { .. } => MachineStateName::Unsupported,
            Self::NeedsUpdate { .. } => MachineStateName::NeedsUpdate,
            Self::LocalNeedsUpdate => MachineStateName::LocalNeedsUpdate,
            Self::Incompatible => MachineStateName::Incompatible,
            Self::Unknown => MachineStateName::Unknown,
        }
    }
}

/// What the hub knows of the remote Orchbee: at least one member.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct Remote {
    product_version: Option<ProductVersion>,
    platform: Option<Token>,
    architecture: Option<Token>,
}

impl Remote {
    /// The remote facts, at least one of them known.
    ///
    /// # Errors
    ///
    /// Returns [`InvalidValue`] when all three are absent.
    pub fn new(
        product_version: Option<ProductVersion>,
        platform: Option<Token>,
        architecture: Option<Token>,
    ) -> Result<Self, InvalidValue> {
        if product_version.is_none() && platform.is_none() && architecture.is_none() {
            return Err(InvalidValue);
        }
        Ok(Self {
            product_version,
            platform,
            architecture,
        })
    }

    /// The remote product version.
    #[must_use]
    pub const fn product_version(&self) -> Option<&ProductVersion> {
        self.product_version.as_ref()
    }

    /// The remote platform token.
    #[must_use]
    pub const fn platform(&self) -> Option<&Token> {
        self.platform.as_ref()
    }

    /// The remote architecture token.
    #[must_use]
    pub const fn architecture(&self) -> Option<&Token> {
        self.architecture.as_ref()
    }
}

/// How much of a release an install has copied: `done_bytes` never exceeds `total_bytes`.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub struct Transfer {
    done_bytes: Count,
    total_bytes: Count,
}

impl Transfer {
    /// The progress of `done_bytes` out of `total_bytes`.
    ///
    /// # Errors
    ///
    /// Returns [`InvalidValue`] when `done_bytes` exceeds `total_bytes`.
    pub fn new(done_bytes: Count, total_bytes: Count) -> Result<Self, InvalidValue> {
        if done_bytes > total_bytes {
            return Err(InvalidValue);
        }
        Ok(Self {
            done_bytes,
            total_bytes,
        })
    }

    /// The bytes copied.
    #[must_use]
    pub const fn done_bytes(&self) -> Count {
        self.done_bytes
    }

    /// The bytes the install copies.
    #[must_use]
    pub const fn total_bytes(&self) -> Count {
        self.total_bytes
    }
}

/// What the hub would install on a Machine that has no Orchbee of this environment or an older
/// one: this computer's release, for the Machine's platform; capability `install`.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct InstallOffer {
    /// The release's product version.
    pub version: ProductVersion,
    /// The bytes a copy of the release this computer holds for the Machine's platform sends; none
    /// when this computer holds none and would download it.
    pub bytes: Option<Count>,
}

/// Everything known about one Machine; each event replaces the last.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct MachineEvent {
    /// The Machine.
    pub machine: MachineId,
    /// Its state.
    pub state: MachineState,
    /// When the last connection attempt ended.
    pub last_attempt: Option<Time>,
    /// The remote facts, when known.
    pub remote: Option<Remote>,
    /// Whether this is a draft Machine, sent to its owner only.
    pub draft: bool,
    /// What a `connect` with `install` would install, in `not-installed` and `needs-update` only;
    /// capability `install`.
    pub offer: Option<InstallOffer>,
    /// The version the hub follows, while the Machine is managed and enabled and does not yet run
    /// it; capability `follow`. Boxed, since most events carry none.
    pub follow: Option<Box<MachineFollow>>,
}

impl MachineEvent {
    /// The event as a client without capability `install` reads it: `installing` reported as
    /// `connecting` with its stage, and no `offer` or `transfer`.
    #[must_use]
    pub fn without_install(self) -> Self {
        Self {
            state: match self.state {
                MachineState::Installing { stage, .. } => MachineState::Connecting { stage },
                state => state,
            },
            offer: None,
            ..self
        }
    }

    /// The event as a client without capability `follow` reads it: no `follow` member.
    #[must_use]
    pub fn without_follow(self) -> Self {
        Self {
            follow: None,
            ..self
        }
    }
}

name_enum!(
    /// Why a `connect` waits for a person; it grows and an unknown reason reads as `login`.
    pub enum WaitReason {
        /// A login episode.
        Login = "login",
    }
);

/// A `connect` request started waiting for a person.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub struct ConnectWaiting {
    /// The waiting request's id.
    pub request: Id,
    /// Why it waits.
    pub reason: WaitReason,
}

name_enum!(
    /// What started a login episode; it grows with fallback `command`.
    pub enum Trigger {
        /// A person's `connect`.
        User = "user",
        /// A command's `connect`.
        Command = "command",
    }
);

name_enum!(
    /// Which client holds a claimed episode, from the receiver's view.
    pub enum Claimant {
        /// The receiver.
        You = "you",
        /// Another client.
        Other = "other",
    }
);

name_enum!(
    /// How an episode ended; it grows with fallback `unknown`.
    pub enum LoginEnd {
        /// The link authenticated.
        Succeeded = "succeeded",
        /// `ssh` gave up on the answers.
        Failed = "failed",
        /// A client dismissed it.
        Dismissed = "dismissed",
        /// Nobody remained to answer.
        Abandoned = "abandoned",
        /// The attempt ended for a reason the Machine's state names.
        Unavailable = "unavailable",
        /// An end this build does not know.
        Unknown = "unknown",
    }
);

/// An episode's phase with the members it admits.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum LoginPhase {
    /// Offered to every client that asks.
    Offered,
    /// Claimed by one client.
    Claimed {
        /// Which one.
        claim: Claimant,
    },
    /// Ended.
    Ended {
        /// How.
        end: LoginEnd,
    },
}

/// Everything known about one login episode; each event replaces the last.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct LoginEvent {
    /// The episode, unique in the hub's process life and ascending in creation order.
    pub login: Id,
    /// The Machine.
    pub machine: MachineId,
    /// What started it.
    pub trigger: Trigger,
    /// Its phase.
    pub phase: LoginPhase,
    /// The `command` requests waiting on it.
    pub waiters: Count,
}

/// The hub's reading of a question's prompt.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum QuestionKind {
    /// A password.
    Password,
    /// A key passphrase.
    KeyPassphrase,
    /// Whether to trust a host key, answered with `yes` or dismissed.
    HostKey {
        /// The offered key.
        host_key: HostKey,
    },
    /// A one-time code or anything unrecognized: shown verbatim, entered masked, never remembered.
    Other,
}

/// Where the claimant delivers the answer: a one-shot endpoint and its token.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct AnswerEndpoint {
    /// The endpoint's path.
    pub endpoint: PathText,
    /// The token that admits one delivery.
    pub token: AnswerToken,
}

/// A question to the claimant of an episode. No member holds an answer.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct Question {
    /// The episode.
    pub login: Id,
    /// The question, ascending within the episode.
    pub question: Id,
    /// The hub's reading of the prompt.
    pub kind: QuestionKind,
    /// The question as `ssh` worded it.
    pub prompt: Prompt,
    /// `ssh` refused the previous answer of this kind in this episode.
    pub repeated: bool,
    /// A remembered answer was tried for this question and refused.
    pub remembered_rejected: bool,
    /// Where the answer goes.
    pub answer: AnswerEndpoint,
}

/// An event the hub sends to a client, other than `bye`.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum Event {
    /// The hub's lifetime state.
    Hub(HubState),
    /// The catalog.
    Catalog(Catalog),
    /// One Machine.
    Machine(MachineEvent),
    /// A `connect` started waiting for a person.
    ConnectWaiting(ConnectWaiting),
    /// One login episode.
    Login(LoginEvent),
    /// A question to the claimant.
    Question(Question),
}

const SESSION_REASONS: [ResetReason; 10] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::NotFound,
    ResetReason::NotOnline,
    ResetReason::LinkLost,
    ResetReason::SessionNotRunning,
    ResetReason::InvalidSession,
];
const ROUTE_REASONS: [ResetReason; 9] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::NotFound,
    ResetReason::NotOnline,
    ResetReason::LinkLost,
    ResetReason::TooLarge,
];
const NODE_REASONS: [ResetReason; 10] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::NotFound,
    ResetReason::NotOnline,
    ResetReason::LinkLost,
    ResetReason::VersionMismatch,
    ResetReason::Reclaimed,
];
const RELAY_REASONS: [ResetReason; 8] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::NotFound,
    ResetReason::NotOnline,
    ResetReason::LinkLost,
];
const FILES_REASONS: [ResetReason; 8] = RELAY_REASONS;
const LISTEN_REASONS: [ResetReason; 8] = RELAY_REASONS;
const INBOUND_REASONS: [ResetReason; 8] = RELAY_REASONS;
const TCP_REASONS: [ResetReason; 12] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::NotFound,
    ResetReason::NotOnline,
    ResetReason::LinkLost,
    ResetReason::Unresolved,
    ResetReason::Refused,
    ResetReason::Unreachable,
    ResetReason::Timeout,
];
/// The reasons of every hub channel kind, which a `reset` is read against before its channel's
/// kind narrows them.
const ALL_REASONS: [ResetReason; 17] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::NotFound,
    ResetReason::NotOnline,
    ResetReason::LinkLost,
    ResetReason::SessionNotRunning,
    ResetReason::InvalidSession,
    ResetReason::TooLarge,
    ResetReason::VersionMismatch,
    ResetReason::Reclaimed,
    ResetReason::Unresolved,
    ResetReason::Refused,
    ResetReason::Unreachable,
    ResetReason::Timeout,
];

/// The member that names a channel's Machine.
const MACHINE_MEMBER: &str = "machine";
const ATTACH: &str = "attach";
const RELOAD: &str = "reload";
const CONNECT: &str = "connect";
const DISCONNECT: &str = "disconnect";
const CLAIM: &str = "claim";
const DISMISS: &str = "dismiss";
const STOP_SESSION: &str = "stop-session";
const CAPACITY: &str = "capacity";
const FOLLOW: &str = "follow";
/// The `follow` member phases this build knows, each admitting `failure` only as `failed`.
const FOLLOW_PHASES: [&str; 5] = ["queued", "installing", "installed", "failed", "unreachable"];

const HUB: &str = "hub";
const CATALOG: &str = "catalog";
const MACHINE: &str = "machine";
const CONNECT_WAITING: &str = "connect-waiting";
const LOGIN: &str = "login";
const QUESTION: &str = "question";

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireMachineMember {
    machine: MachineId,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireOptionalMachine {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    machine: Option<MachineId>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireCapacityResult {
    outcome: Name,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    capacity: Option<WireCapacity>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    sampled_at: Option<Time>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireLoginMember {
    login: Id,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireEmpty {}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireAttach {
    presence: bool,
    asks: bool,
    watch: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    session: Option<SessionName>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireConnection {
    kind: Name,
    target: Target,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    options: Option<Vec<String>>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireDraft {
    connection: WireConnection,
    session: SessionName,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireConnect {
    machine: MachineId,
    origin: Name,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    answers: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    draft: Option<WireDraft>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    install: Option<bool>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireHubState {
    state: Name,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    expires_at: Option<Time>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireOutcome {
    outcome: Name,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireAttachResult {
    outcome: Name,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    hub: Option<WireHubState>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireReloadResult {
    outcome: Name,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    revision: Option<Count>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireConnectResult {
    outcome: Name,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    state: Option<Name>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    remote_version: Option<ProductVersion>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    install: Option<Name>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    tried: Option<Vec<WireTried>>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireTried {
    method: Name,
    failure: Name,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireCatalog {
    revision: Count,
    machines: Vec<MachineId>,
    /// With capability `catalog-parts`: `true` on every part but the last, absent otherwise.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    more: Option<bool>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireRemote {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    product_version: Option<ProductVersion>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    platform: Option<Token>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    architecture: Option<Token>,
}

#[derive(Default, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireMachine {
    machine: Option<MachineId>,
    state: Option<Name>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cause: Option<Name>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    stage: Option<Name>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    last_attempt: Option<Time>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    next_attempt: Option<Time>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    remote: Option<WireRemote>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    host_key: Option<HostKey>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    draft: Option<True>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    offer: Option<WireOffer>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    transfer: Option<WireTransfer>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    follow: Option<WireFollowMember>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireFollowMember {
    version: ProductVersion,
    phase: Name,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    failure: Option<Name>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireFollow {
    /// Absent to follow no version: no machine record holds `null`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    version: Option<ProductVersion>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireOffer {
    version: ProductVersion,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    bytes: Option<Count>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireTransfer {
    done_bytes: Count,
    total_bytes: Count,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireConnectWaiting {
    request: Id,
    reason: Name,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireLogin {
    login: Id,
    machine: MachineId,
    trigger: Name,
    phase: Name,
    waiters: Count,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    claim: Option<Name>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    end: Option<Name>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireAnswer {
    endpoint: PathText,
    token: AnswerToken,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireQuestion {
    login: Id,
    question: Id,
    kind: Name,
    prompt: Prompt,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    host_key: Option<HostKey>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    repeated: Option<True>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    remembered: Option<Name>,
    answer: WireAnswer,
}

const SSH: &str = "ssh";
const USER: &str = "user";
const COMMAND: &str = "command";
const REJECTED: &str = "rejected";

/// A draft's `options`: none when absent, otherwise 1 to 32 arguments of at most 2,048 bytes.
fn options(wire: Option<Vec<String>>) -> Result<Vec<String>, Refused> {
    match wire {
        None => Ok(Vec::new()),
        Some(options)
            if (1..=32).contains(&options.len())
                && options.iter().all(|word| word.len() <= 2_048) =>
        {
            Ok(options)
        }
        Some(_) => Err(Refused),
    }
}

/// A member of a capability: unknown, so refused, without it.
fn gated<Value>(admitted: bool, member: Option<Value>) -> Result<Option<Value>, Refused> {
    match member {
        Some(_) if !admitted => Err(Refused),
        member => Ok(member),
    }
}

/// A member that exactly one known value of a growable name admits: required with `required`,
/// refused with another known value, and admitted then dropped with an unknown one.
fn member_of<Value>(
    known: bool,
    admitted: bool,
    required: bool,
    member: Option<Value>,
) -> Result<Option<Value>, Refused> {
    match (known, admitted, member) {
        (false, _, _) => Ok(None),
        (true, true, None) if required => Err(Refused),
        (true, true, member) => Ok(member),
        (true, false, Some(_)) => Err(Refused),
        (true, false, None) => Ok(None),
    }
}

impl HubState {
    fn decode(wire: WireHubState) -> Result<Self, Refused> {
        match (wire.state.as_str(), wire.expires_at) {
            ("held", None) => Ok(Self::Held),
            ("expiring", Some(expires_at)) => Ok(Self::Expiring { expires_at }),
            ("closing", None) => Ok(Self::Closing),
            _ => Err(Refused),
        }
    }

    fn encode(self) -> WireHubState {
        let (state, expires_at) = match self {
            Self::Held => ("held", None),
            Self::Expiring { expires_at } => ("expiring", Some(expires_at)),
            Self::Closing => ("closing", None),
        };
        WireHubState {
            state: Name::literal(state),
            expires_at,
        }
    }
}

fn decode_connect(wire: WireConnect, gates: Gates) -> Result<Connect, Refused> {
    let install = gated(gates.install, wire.install)?.unwrap_or(false);
    let origin = match (wire.origin.as_str(), wire.answers) {
        (USER, Some(true)) => Origin::User,
        (COMMAND, answers) => Origin::Command {
            answers: answers.unwrap_or(false),
        },
        _ => return Err(Refused),
    };
    let draft = match wire.draft {
        Some(draft) if draft.connection.kind.as_str() == SSH => Some(Draft {
            target: draft.connection.target,
            options: options(gated(gates.ssh_options, draft.connection.options)?)?,
            session: draft.session,
        }),
        Some(_) => return Err(Refused),
        None => None,
    };
    Ok(Connect {
        machine: wire.machine,
        origin,
        draft,
        install,
    })
}

fn encode_connect(connect: &Connect) -> WireConnect {
    let (origin, answers) = match connect.origin {
        Origin::User => (USER, Some(true)),
        Origin::Command { answers } => (COMMAND, answers.then_some(true)),
    };
    WireConnect {
        machine: connect.machine.clone(),
        origin: Name::literal(origin),
        answers,
        draft: connect.draft.as_ref().map(|draft| WireDraft {
            connection: WireConnection {
                kind: Name::literal(SSH),
                target: draft.target.clone(),
                options: (!draft.options.is_empty()).then(|| draft.options.clone()),
            },
            session: draft.session.clone(),
        }),
        install: connect.install.then_some(true),
    }
}

fn decode_attach_result(wire: WireAttachResult) -> Result<AttachOutcome, Refused> {
    let name = wire.outcome.as_str();
    let known = matches!(name, "attached" | "stopping");
    let hub = member_of(known, name == "attached", true, wire.hub)?;
    Ok(match (name, hub) {
        ("attached", Some(hub)) => AttachOutcome::Attached {
            hub: HubState::decode(hub)?,
        },
        ("stopping", _) => AttachOutcome::Stopping,
        _ => AttachOutcome::Unknown,
    })
}

fn decode_reload_result(wire: WireReloadResult) -> Result<ReloadOutcome, Refused> {
    let name = wire.outcome.as_str();
    let known = matches!(
        name,
        "reloaded" | "invalid-catalog" | "storage" | "stopping"
    );
    let revision = member_of(known, name == "reloaded", true, wire.revision)?;
    Ok(match (name, revision) {
        ("reloaded", Some(revision)) => ReloadOutcome::Reloaded { revision },
        ("invalid-catalog", _) => ReloadOutcome::InvalidCatalog,
        ("storage", _) => ReloadOutcome::Storage,
        ("stopping", _) => ReloadOutcome::Stopping,
        _ => ReloadOutcome::Unknown,
    })
}

fn decode_capacity_result(wire: WireCapacityResult) -> Result<CapacityOutcome, Refused> {
    let name = wire.outcome.as_str();
    let known = matches!(name, "sampled" | "not-online" | "not-found" | "stopping");
    let sampled = name == "sampled";
    let capacity = member_of(known, sampled, true, wire.capacity)?;
    let sampled_at = member_of(known, sampled, true, wire.sampled_at)?;
    Ok(match (name, capacity, sampled_at) {
        ("sampled", Some(capacity), Some(sampled_at)) => CapacityOutcome::Sampled {
            capacity: Capacity::decode(capacity)?,
            sampled_at,
        },
        ("not-online", _, _) => CapacityOutcome::NotOnline,
        ("not-found", _, _) => CapacityOutcome::NotFound,
        ("stopping", _, _) => CapacityOutcome::Stopping,
        _ => CapacityOutcome::Unknown,
    })
}

fn encode_capacity_result(outcome: &CapacityOutcome) -> WireCapacityResult {
    let (name, capacity, sampled_at) = match outcome {
        CapacityOutcome::Sampled {
            capacity,
            sampled_at,
        } => ("sampled", Some(capacity.encode()), Some(*sampled_at)),
        CapacityOutcome::NotOnline => ("not-online", None, None),
        CapacityOutcome::NotFound => ("not-found", None, None),
        CapacityOutcome::Stopping => ("stopping", None, None),
        CapacityOutcome::Unknown => ("unknown", None, None),
    };
    WireCapacityResult {
        outcome: Name::literal(name),
        capacity,
        sampled_at,
    }
}

/// The state name `name` spells as a connection of `gates` reads it.
fn state_name(name: &str, gates: Gates) -> MachineStateName {
    match MachineStateName::from_name(name) {
        Some(MachineStateName::Installing) if !gates.install => MachineStateName::Unknown,
        Some(name) => name,
        None => MachineStateName::Unknown,
    }
}

fn decode_connect_result(wire: WireConnectResult, gates: Gates) -> Result<ConnectResult, Refused> {
    let name = wire.outcome.as_str();
    let failure = ConnectFailure::from_name(name);
    let known = name == "online" || failure.is_some();
    let remote_version = member_of(known, name == "online", true, wire.remote_version)?;
    // Required with the capability; a client without it reads the outcome alone.
    let install = member_of(
        known,
        failure == Some(ConnectFailure::RemoteInstallFailed),
        gates.install,
        gated(gates.install, wire.install)?,
    )?;
    let tried = member_of(
        known,
        failure == Some(ConnectFailure::RemoteInstallFailed),
        false,
        gated(gates.install, wire.tried)?,
    )?
    .map_or(Ok(Vec::new()), |tried| {
        if (1..=MAXIMUM_TRIED).contains(&tried.len()) {
            Ok(tried)
        } else {
            Err(Refused)
        }
    })?;
    let outcome = match remote_version {
        Some(remote_version) => ConnectOutcome::Online { remote_version },
        None => ConnectOutcome::NotOnline(failure.unwrap_or(ConnectFailure::Unknown)),
    };
    Ok(ConnectResult {
        outcome,
        state: wire.state.map(|state| state_name(state.as_str(), gates)),
        install: install.map(|install| install_failure(&install)),
        tried: tried
            .into_iter()
            .map(|tried| Tried {
                method: InstallMethod::from_name(tried.method.as_str())
                    .unwrap_or(InstallMethod::Unknown),
                failure: install_failure(&tried.failure),
            })
            .collect(),
    })
}

/// An install failure name, read as `unknown` when this build does not know it.
fn install_failure(name: &Name) -> InstallFailure {
    InstallFailure::from_name(name.as_str()).unwrap_or(InstallFailure::Unknown)
}

/// The `machine` member `follow`: `failure` is required with `failed` and refused with any other
/// phase this build knows; an unknown phase reads as `unknown` and drops it.
fn decode_follow(wire: WireFollowMember) -> Result<MachineFollow, Refused> {
    let name = wire.phase.as_str();
    let phase = match (name, wire.failure) {
        ("failed", Some(failure)) => FollowPhase::Failed(install_failure(&failure)),
        ("failed", None) => return Err(Refused),
        (_, Some(_)) if FOLLOW_PHASES.contains(&name) => return Err(Refused),
        ("queued", _) => FollowPhase::Queued,
        ("installing", _) => FollowPhase::Installing,
        ("installed", _) => FollowPhase::Installed,
        ("unreachable", _) => FollowPhase::Unreachable,
        _ => FollowPhase::Unknown,
    };
    Ok(MachineFollow {
        version: wire.version,
        phase,
    })
}

fn encode_follow(follow: &MachineFollow) -> WireFollowMember {
    let (phase, failure) = match follow.phase {
        FollowPhase::Queued => ("queued", None),
        FollowPhase::Installing => ("installing", None),
        FollowPhase::Installed => ("installed", None),
        FollowPhase::Failed(failure) => ("failed", Some(Name::literal(failure.as_str()))),
        FollowPhase::Unreachable => ("unreachable", None),
        FollowPhase::Unknown => ("unknown", None),
    };
    WireFollowMember {
        version: follow.version.clone(),
        phase: Name::literal(phase),
        failure,
    }
}

fn encode_connect_result(result: &ConnectResult) -> WireConnectResult {
    let (outcome, remote_version) = match &result.outcome {
        ConnectOutcome::Online { remote_version } => ("online", Some(remote_version.clone())),
        ConnectOutcome::NotOnline(failure) => (failure.as_str(), None),
    };
    let failed = result.outcome == ConnectOutcome::NotOnline(ConnectFailure::RemoteInstallFailed);
    WireConnectResult {
        outcome: Name::literal(outcome),
        state: result.state.map(|state| Name::literal(state.as_str())),
        remote_version,
        install: result
            .install
            .filter(|_| failed)
            .map(|install| Name::literal(install.as_str())),
        tried: (failed && !result.tried.is_empty()).then(|| {
            result
                .tried
                .iter()
                .take(MAXIMUM_TRIED)
                .map(|tried| WireTried {
                    method: Name::literal(tried.method.as_str()),
                    failure: Name::literal(tried.failure.as_str()),
                })
                .collect()
        }),
    }
}

/// The cause of a state that lists causes: a name the state does not list reads as absent.
fn cause<Cause>(name: Option<Name>, read: fn(&str) -> Option<Cause>) -> Option<Cause> {
    name.and_then(|name| read(name.as_str()))
}

fn stage(name: Option<Name>) -> Option<Stage> {
    name.and_then(|name| Stage::from_name(name.as_str()))
}

fn decode_machine(wire: WireMachine, gates: Gates) -> Result<MachineEvent, Refused> {
    let (Some(machine), Some(state)) = (wire.machine, wire.state) else {
        return Err(Refused);
    };
    let name = state_name(state.as_str(), gates);
    let admits_cause = matches!(
        name,
        MachineStateName::Reconnecting
            | MachineStateName::Offline
            | MachineStateName::NeedsLogin
            | MachineStateName::LoginFailed
            | MachineStateName::Unsupported
            | MachineStateName::NeedsUpdate
    );
    let admits_stage = matches!(
        name,
        MachineStateName::Connecting
            | MachineStateName::Reconnecting
            | MachineStateName::Installing
    );
    let admits_next = matches!(
        name,
        MachineStateName::Reconnecting | MachineStateName::Offline
    );
    let admits_key = matches!(
        name,
        MachineStateName::Untrusted | MachineStateName::KeyChanged
    );
    let known = name != MachineStateName::Unknown;
    let cause_name = member_of(known, admits_cause, false, wire.cause)?;
    let stage_name = member_of(known, admits_stage, false, wire.stage)?;
    let next_attempt = member_of(known, admits_next, false, wire.next_attempt)?;
    let host_key = member_of(
        known,
        admits_key,
        name == MachineStateName::Untrusted,
        wire.host_key,
    )?;
    let offer = member_of(
        known,
        matches!(
            name,
            MachineStateName::NotInstalled | MachineStateName::NeedsUpdate
        ),
        false,
        gated(gates.install, wire.offer)?,
    )?;
    let transfer = member_of(
        known,
        name == MachineStateName::Installing,
        false,
        gated(gates.install, wire.transfer)?,
    )?
    .map(|transfer| Transfer::new(transfer.done_bytes, transfer.total_bytes))
    .transpose()
    .map_err(|_| Refused)?;
    let state = match name {
        MachineStateName::Disabled => MachineState::Disabled,
        MachineStateName::Connecting => MachineState::Connecting {
            stage: stage(stage_name),
        },
        MachineStateName::Online => MachineState::Online,
        MachineStateName::Reconnecting => MachineState::Reconnecting {
            cause: cause(cause_name, ReconnectCause::from_name),
            stage: stage(stage_name),
            next_attempt,
        },
        MachineStateName::Offline => MachineState::Offline {
            cause: cause(cause_name, OfflineCause::from_name),
            next_attempt,
        },
        MachineStateName::Unresponsive => MachineState::Unresponsive,
        MachineStateName::NeedsLogin => MachineState::NeedsLogin {
            cause: cause(cause_name, NeedsLoginCause::from_name),
        },
        MachineStateName::LoginFailed => MachineState::LoginFailed {
            cause: cause(cause_name, LoginFailedCause::from_name),
        },
        MachineStateName::Untrusted => MachineState::Untrusted {
            host_key: host_key.ok_or(Refused)?,
        },
        MachineStateName::KeyChanged => MachineState::KeyChanged { host_key },
        MachineStateName::NotInstalled => MachineState::NotInstalled,
        MachineStateName::Installing => MachineState::Installing {
            stage: stage(stage_name),
            transfer,
        },
        MachineStateName::Unsupported => MachineState::Unsupported {
            cause: cause(cause_name, UnsupportedCause::from_name),
        },
        MachineStateName::NeedsUpdate => MachineState::NeedsUpdate {
            cause: cause(cause_name, NeedsUpdateCause::from_name),
        },
        MachineStateName::LocalNeedsUpdate => MachineState::LocalNeedsUpdate,
        MachineStateName::Incompatible => MachineState::Incompatible,
        MachineStateName::Unknown => MachineState::Unknown,
    };
    let remote = wire
        .remote
        .map(|remote| Remote::new(remote.product_version, remote.platform, remote.architecture))
        .transpose()
        .map_err(|_| Refused)?;
    Ok(MachineEvent {
        machine,
        state,
        last_attempt: wire.last_attempt,
        remote,
        draft: wire.draft.is_some(),
        offer: offer.map(|offer| InstallOffer {
            version: offer.version,
            bytes: offer.bytes,
        }),
        follow: gated(gates.follow, wire.follow)?
            .map(|follow| decode_follow(follow).map(Box::new))
            .transpose()?,
    })
}

fn encode_machine(event: &MachineEvent) -> WireMachine {
    fn name(text: &'static str) -> Option<Name> {
        Some(Name::literal(text))
    }
    let mut wire = WireMachine {
        machine: Some(event.machine.clone()),
        state: name(event.state.name().as_str()),
        last_attempt: event.last_attempt,
        remote: event.remote.as_ref().map(|remote| WireRemote {
            product_version: remote.product_version.clone(),
            platform: remote.platform.clone(),
            architecture: remote.architecture.clone(),
        }),
        draft: True::when(event.draft),
        follow: event.follow.as_deref().map(encode_follow),
        ..WireMachine::default()
    };
    match &event.state {
        MachineState::Connecting { stage } => wire.stage = stage.and_then(|s| name(s.as_str())),
        MachineState::Installing { stage, transfer } => {
            wire.stage = stage.and_then(|s| name(s.as_str()));
            wire.transfer = transfer.map(|transfer| WireTransfer {
                done_bytes: transfer.done_bytes,
                total_bytes: transfer.total_bytes,
            });
        }
        MachineState::Reconnecting {
            cause,
            stage,
            next_attempt,
        } => {
            wire.cause = cause.and_then(|c| name(c.as_str()));
            wire.stage = stage.and_then(|s| name(s.as_str()));
            wire.next_attempt = *next_attempt;
        }
        MachineState::Offline {
            cause,
            next_attempt,
        } => {
            wire.cause = cause.and_then(|c| name(c.as_str()));
            wire.next_attempt = *next_attempt;
        }
        MachineState::NeedsLogin { cause } => wire.cause = cause.and_then(|c| name(c.as_str())),
        MachineState::LoginFailed { cause } => wire.cause = cause.and_then(|c| name(c.as_str())),
        MachineState::Untrusted { host_key } => wire.host_key = Some(host_key.clone()),
        MachineState::KeyChanged { host_key } => wire.host_key.clone_from(host_key),
        MachineState::Unsupported { cause } => wire.cause = cause.and_then(|c| name(c.as_str())),
        MachineState::NeedsUpdate { cause } => wire.cause = cause.and_then(|c| name(c.as_str())),
        MachineState::Disabled
        | MachineState::Online
        | MachineState::Unresponsive
        | MachineState::NotInstalled
        | MachineState::LocalNeedsUpdate
        | MachineState::Incompatible
        | MachineState::Unknown => {}
    }
    if matches!(
        event.state,
        MachineState::NotInstalled | MachineState::NeedsUpdate { .. }
    ) {
        wire.offer = event.offer.as_ref().map(|offer| WireOffer {
            version: offer.version.clone(),
            bytes: offer.bytes,
        });
    }
    wire
}

fn decode_login(wire: WireLogin) -> Result<LoginEvent, Refused> {
    let phase = match (wire.phase.as_str(), wire.claim, wire.end) {
        ("offered", None, None) => LoginPhase::Offered,
        ("claimed", Some(claim), None) => LoginPhase::Claimed {
            claim: Claimant::from_name(claim.as_str()).ok_or(Refused)?,
        },
        ("ended", None, Some(end)) => LoginPhase::Ended {
            end: LoginEnd::from_name(end.as_str()).unwrap_or(LoginEnd::Unknown),
        },
        _ => return Err(Refused),
    };
    Ok(LoginEvent {
        login: wire.login,
        machine: wire.machine,
        trigger: Trigger::from_name(wire.trigger.as_str()).unwrap_or(Trigger::Command),
        phase,
        waiters: wire.waiters,
    })
}

fn encode_login(event: &LoginEvent) -> WireLogin {
    let (phase, claim, end) = match event.phase {
        LoginPhase::Offered => ("offered", None, None),
        LoginPhase::Claimed { claim } => ("claimed", Some(Name::literal(claim.as_str())), None),
        LoginPhase::Ended { end } => ("ended", None, Some(Name::literal(end.as_str()))),
    };
    WireLogin {
        login: event.login,
        machine: event.machine.clone(),
        trigger: Name::literal(event.trigger.as_str()),
        phase: Name::literal(phase),
        waiters: event.waiters,
        claim,
        end,
    }
}

fn decode_question(wire: WireQuestion) -> Result<Question, Refused> {
    let name = wire.kind.as_str();
    let known = matches!(name, "password" | "key-passphrase" | "host-key" | "other");
    let host_key = member_of(known, name == "host-key", true, wire.host_key)?;
    let kind = match (name, host_key) {
        ("password", _) => QuestionKind::Password,
        ("key-passphrase", _) => QuestionKind::KeyPassphrase,
        ("host-key", Some(host_key)) => QuestionKind::HostKey { host_key },
        _ => QuestionKind::Other,
    };
    let remembered_rejected = match wire.remembered {
        Some(remembered) if remembered.as_str() == REJECTED => true,
        Some(_) => return Err(Refused),
        None => false,
    };
    Ok(Question {
        login: wire.login,
        question: wire.question,
        kind,
        prompt: wire.prompt,
        repeated: wire.repeated.is_some(),
        remembered_rejected,
        answer: AnswerEndpoint {
            endpoint: wire.answer.endpoint,
            token: wire.answer.token,
        },
    })
}

fn encode_question(question: &Question) -> WireQuestion {
    let (kind, host_key) = match &question.kind {
        QuestionKind::Password => ("password", None),
        QuestionKind::KeyPassphrase => ("key-passphrase", None),
        QuestionKind::HostKey { host_key } => ("host-key", Some(host_key.clone())),
        QuestionKind::Other => ("other", None),
    };
    WireQuestion {
        login: question.login,
        question: question.question,
        kind: Name::literal(kind),
        prompt: question.prompt.clone(),
        host_key,
        repeated: True::when(question.repeated),
        remembered: question
            .remembered_rejected
            .then(|| Name::literal(REJECTED)),
        answer: WireAnswer {
            endpoint: question.answer.endpoint.clone(),
            token: question.answer.token,
        },
    }
}

impl Codec for Hub {
    const FACTS_FIRST: bool = false;
    const RESET_REASONS: &'static [ResetReason] = &ALL_REASONS;

    type Channel = Channel;
    type ChannelKind = ChannelKind;
    type Outcome = Outcome;
    type Request = Request;
    type Reply = Reply;
    type Event = Event;

    fn decode_open(kind: &str, members: Members, gates: Gates) -> Result<Option<Channel>, Refused> {
        Ok(Some(match ChannelKind::from_name(kind) {
            None => return Ok(None),
            Some(ChannelKind::Session) => Channel::Session {
                machine: closed::<WireMachineMember>(members)?.machine,
            },
            Some(ChannelKind::Route) => Channel::Route {
                machine: closed::<WireMachineMember>(members)?.machine,
            },
            // The rest are the link's node members, so one grammar reads them on both connections.
            Some(ChannelKind::Node) => {
                let mut members = members;
                let machine = members.remove(MACHINE_MEMBER).ok_or(Refused)?;
                Channel::Node {
                    machine: serde_json::from_value(machine).map_err(|_| Refused)?,
                    node: closed::<WireNode>(members)?.into(),
                }
            }
            Some(ChannelKind::Relay) => {
                let mut members = members;
                let machine = members.remove(MACHINE_MEMBER).ok_or(Refused)?;
                Channel::Relay {
                    machine: serde_json::from_value(machine).map_err(|_| Refused)?,
                    relay: closed::<WireRelay>(members)?.into(),
                }
            }
            Some(ChannelKind::Files) => {
                let mut members = members;
                let machine = members.remove(MACHINE_MEMBER).ok_or(Refused)?;
                Channel::Files {
                    machine: serde_json::from_value(machine).map_err(|_| Refused)?,
                    relay: closed::<WireRelay>(members)?.into(),
                }
            }
            Some(ChannelKind::Tcp | ChannelKind::Listen | ChannelKind::Inbound) if !gates.tcp => {
                return Ok(None);
            }
            Some(ChannelKind::Tcp) => {
                let mut members = members;
                let machine = members.remove(MACHINE_MEMBER).ok_or(Refused)?;
                Channel::Tcp {
                    machine: serde_json::from_value(machine).map_err(|_| Refused)?,
                    destination: closed::<WireTcpDestination>(members)?.into(),
                }
            }
            Some(ChannelKind::Listen) => Channel::Listen {
                machine: closed::<WireMachineMember>(members)?.machine,
            },
            Some(ChannelKind::Inbound) => {
                let mut members = members;
                let machine = members.remove(MACHINE_MEMBER).ok_or(Refused)?;
                Channel::Inbound {
                    machine: serde_json::from_value(machine).map_err(|_| Refused)?,
                    connection: closed::<WireInbound>(members)?.connection,
                }
            }
        }))
    }

    fn encode_open(channel: &Channel) -> (&'static str, Members) {
        let mut members = match channel {
            Channel::Session { .. } | Channel::Route { .. } | Channel::Listen { .. } => {
                Members::new()
            }
            Channel::Node { node, .. } => members_of(&WireNode::from(node)),
            Channel::Relay { relay, .. } | Channel::Files { relay, .. } => {
                members_of(&WireRelay::from(relay))
            }
            Channel::Tcp { destination, .. } => members_of(&WireTcpDestination::from(destination)),
            Channel::Inbound { connection, .. } => members_of(&WireInbound {
                connection: connection.clone(),
            }),
        };
        members.extend(members_of(&WireMachineMember {
            machine: channel.machine().clone(),
        }));
        (channel.kind().as_str(), members)
    }

    fn channel_kind(channel: &Channel) -> ChannelKind {
        channel.kind()
    }

    fn rules(kind: ChannelKind) -> KindRules {
        match kind {
            ChannelKind::Session
            | ChannelKind::Node
            | ChannelKind::Relay
            | ChannelKind::Files
            | ChannelKind::Tcp
            | ChannelKind::Inbound => KindRules::STREAM,
            ChannelKind::Route => KindRules::ROUTE,
            ChannelKind::Listen => KindRules::ANNOUNCE,
        }
    }

    fn reset_reasons(kind: ChannelKind) -> &'static [ResetReason] {
        match kind {
            ChannelKind::Session => &SESSION_REASONS,
            ChannelKind::Route => &ROUTE_REASONS,
            ChannelKind::Node => &NODE_REASONS,
            ChannelKind::Relay => &RELAY_REASONS,
            ChannelKind::Files => &FILES_REASONS,
            ChannelKind::Tcp => &TCP_REASONS,
            ChannelKind::Listen => &LISTEN_REASONS,
            ChannelKind::Inbound => &INBOUND_REASONS,
        }
    }

    fn decode_outcome(members: Members) -> Result<Outcome, Refused> {
        let name = closed::<WireOutcome>(members)?.outcome;
        Ok(Outcome::from_name(name.as_str()).unwrap_or(Outcome::Unknown))
    }

    fn encode_outcome(outcome: &Outcome) -> Members {
        members_of(&WireOutcome {
            outcome: Name::literal(outcome.as_str()),
        })
    }

    fn outcome_for(outcome: Outcome, kind: ChannelKind) -> Outcome {
        if Self::kind_lists(&outcome, kind) {
            outcome
        } else {
            Outcome::Unknown
        }
    }

    fn kind_lists(outcome: &Outcome, kind: ChannelKind) -> bool {
        matches!(
            (kind, outcome),
            (
                ChannelKind::Session
                    | ChannelKind::Node
                    | ChannelKind::Relay
                    | ChannelKind::Files
                    | ChannelKind::Tcp
                    | ChannelKind::Inbound,
                Outcome::Ended | Outcome::Failed | Outcome::Lost
            ) | (ChannelKind::Listen, Outcome::Failed | Outcome::Lost)
                | (ChannelKind::Route, Outcome::Replied | Outcome::Lost)
        )
    }

    fn decode_request(
        name: &str,
        members: Members,
        gates: Gates,
    ) -> Result<Option<Request>, Refused> {
        Ok(Some(match name {
            ATTACH => {
                let wire = closed::<WireAttach>(members)?;
                Request::Attach(Attach {
                    presence: wire.presence,
                    asks: wire.asks,
                    watch: wire.watch,
                    session: wire.session,
                })
            }
            RELOAD => {
                closed::<WireEmpty>(members)?;
                Request::Reload
            }
            CONNECT => Request::Connect(decode_connect(closed(members)?, gates)?),
            DISCONNECT => Request::Disconnect {
                machine: closed::<WireMachineMember>(members)?.machine,
            },
            CLAIM => Request::Claim {
                login: closed::<WireLoginMember>(members)?.login,
            },
            DISMISS => Request::Dismiss {
                login: closed::<WireLoginMember>(members)?.login,
            },
            STOP_SESSION => Request::StopSession {
                machine: closed::<WireMachineMember>(members)?.machine,
            },
            CAPACITY => Request::Capacity {
                machine: closed::<WireOptionalMachine>(members)?.machine,
            },
            FOLLOW if gates.follow => Request::Follow {
                version: closed::<WireFollow>(members)?.version,
            },
            _ => return Ok(None),
        }))
    }

    fn request_name(request: &Request) -> &'static str {
        match request {
            Request::Attach(_) => ATTACH,
            Request::Reload => RELOAD,
            Request::Connect(_) => CONNECT,
            Request::Disconnect { .. } => DISCONNECT,
            Request::Claim { .. } => CLAIM,
            Request::Dismiss { .. } => DISMISS,
            Request::StopSession { .. } => STOP_SESSION,
            Request::Capacity { .. } => CAPACITY,
            Request::Follow { .. } => FOLLOW,
        }
    }

    fn encode_request(request: &Request) -> Members {
        match request {
            Request::Attach(attach) => members_of(&WireAttach {
                presence: attach.presence,
                asks: attach.asks,
                watch: attach.watch,
                session: attach.session.clone(),
            }),
            Request::Reload => members_of(&WireEmpty {}),
            Request::Connect(connect) => members_of(&encode_connect(connect)),
            Request::Disconnect { machine } | Request::StopSession { machine } => {
                members_of(&WireMachineMember {
                    machine: machine.clone(),
                })
            }
            Request::Claim { login } | Request::Dismiss { login } => {
                members_of(&WireLoginMember { login: *login })
            }
            Request::Capacity { machine } => members_of(&WireOptionalMachine {
                machine: machine.clone(),
            }),
            Request::Follow { version } => members_of(&WireFollow {
                version: version.clone(),
            }),
        }
    }

    fn decode_reply(
        request: &str,
        members: Members,
        gates: Gates,
    ) -> Result<Option<Reply>, Refused> {
        let simple =
            |members| -> Result<Name, Refused> { Ok(closed::<WireOutcome>(members)?.outcome) };
        Ok(Some(match request {
            ATTACH => Reply::Attach(decode_attach_result(closed(members)?)?),
            RELOAD => Reply::Reload(decode_reload_result(closed(members)?)?),
            CONNECT => Reply::Connect(decode_connect_result(closed(members)?, gates)?),
            DISCONNECT => Reply::Disconnect(
                DisconnectOutcome::from_name(simple(members)?.as_str())
                    .unwrap_or(DisconnectOutcome::Unknown),
            ),
            CLAIM => Reply::Claim(
                ClaimOutcome::from_name(simple(members)?.as_str()).unwrap_or(ClaimOutcome::Unknown),
            ),
            DISMISS => Reply::Dismiss(
                DismissOutcome::from_name(simple(members)?.as_str())
                    .unwrap_or(DismissOutcome::Unknown),
            ),
            STOP_SESSION => Reply::StopSession(
                StopSessionOutcome::from_name(simple(members)?.as_str())
                    .unwrap_or(StopSessionOutcome::Unknown),
            ),
            CAPACITY => Reply::Capacity(decode_capacity_result(closed(members)?)?),
            FOLLOW if gates.follow => Reply::Follow(
                FollowOutcome::from_name(simple(members)?.as_str())
                    .unwrap_or(FollowOutcome::Unknown),
            ),
            _ => return Ok(None),
        }))
    }

    fn reply_request(reply: &Reply) -> &'static str {
        match reply {
            Reply::Attach(_) => ATTACH,
            Reply::Reload(_) => RELOAD,
            Reply::Connect(_) => CONNECT,
            Reply::Disconnect(_) => DISCONNECT,
            Reply::Claim(_) => CLAIM,
            Reply::Dismiss(_) => DISMISS,
            Reply::StopSession(_) => STOP_SESSION,
            Reply::Capacity(_) => CAPACITY,
            Reply::Follow(_) => FOLLOW,
        }
    }

    fn encode_reply(reply: &Reply) -> Members {
        let simple = |name: &'static str| {
            members_of(&WireOutcome {
                outcome: Name::literal(name),
            })
        };
        match reply {
            Reply::Attach(outcome) => {
                let (name, hub) = match outcome {
                    AttachOutcome::Attached { hub } => ("attached", Some(hub.encode())),
                    AttachOutcome::Stopping => ("stopping", None),
                    AttachOutcome::Unknown => ("unknown", None),
                };
                members_of(&WireAttachResult {
                    outcome: Name::literal(name),
                    hub,
                })
            }
            Reply::Reload(outcome) => {
                let (name, revision) = match outcome {
                    ReloadOutcome::Reloaded { revision } => ("reloaded", Some(*revision)),
                    ReloadOutcome::InvalidCatalog => ("invalid-catalog", None),
                    ReloadOutcome::Storage => ("storage", None),
                    ReloadOutcome::Stopping => ("stopping", None),
                    ReloadOutcome::Unknown => ("unknown", None),
                };
                members_of(&WireReloadResult {
                    outcome: Name::literal(name),
                    revision,
                })
            }
            Reply::Connect(result) => members_of(&encode_connect_result(result)),
            Reply::Disconnect(outcome) => simple(outcome.as_str()),
            Reply::Claim(outcome) => simple(outcome.as_str()),
            Reply::Dismiss(outcome) => simple(outcome.as_str()),
            Reply::StopSession(outcome) => simple(outcome.as_str()),
            Reply::Capacity(outcome) => members_of(&encode_capacity_result(outcome)),
            Reply::Follow(outcome) => simple(outcome.as_str()),
        }
    }

    fn decode_event(name: &str, members: Members, gates: Gates) -> Result<Option<Event>, Refused> {
        Ok(Some(match name {
            HUB => Event::Hub(HubState::decode(closed(members)?)?),
            CATALOG => {
                let wire = closed::<WireCatalog>(members)?;
                if wire.machines.len() > MAXIMUM_CATALOG_MACHINES || wire.more == Some(false) {
                    return Err(Refused);
                }
                Event::Catalog(Catalog {
                    revision: wire.revision,
                    machines: wire.machines,
                    more: wire.more.is_some(),
                })
            }
            MACHINE => Event::Machine(decode_machine(closed(members)?, gates)?),
            CONNECT_WAITING => {
                let wire = closed::<WireConnectWaiting>(members)?;
                Event::ConnectWaiting(ConnectWaiting {
                    request: wire.request,
                    reason: WaitReason::from_name(wire.reason.as_str())
                        .unwrap_or(WaitReason::Login),
                })
            }
            LOGIN => Event::Login(decode_login(closed(members)?)?),
            QUESTION => Event::Question(decode_question(closed(members)?)?),
            _ => return Ok(None),
        }))
    }

    fn event_name(event: &Event) -> &'static str {
        match event {
            Event::Hub(_) => HUB,
            Event::Catalog(_) => CATALOG,
            Event::Machine(_) => MACHINE,
            Event::ConnectWaiting(_) => CONNECT_WAITING,
            Event::Login(_) => LOGIN,
            Event::Question(_) => QUESTION,
        }
    }

    fn encode_event(event: &Event) -> Members {
        match event {
            Event::Hub(state) => members_of(&state.encode()),
            Event::Catalog(catalog) => members_of(&WireCatalog {
                revision: catalog.revision,
                machines: catalog.machines.clone(),
                more: catalog.more.then_some(true),
            }),
            Event::Machine(machine) => members_of(&encode_machine(machine)),
            Event::ConnectWaiting(waiting) => members_of(&WireConnectWaiting {
                request: waiting.request,
                reason: Name::literal(waiting.reason.as_str()),
            }),
            Event::Login(login) => members_of(&encode_login(login)),
            Event::Question(question) => members_of(&encode_question(question)),
        }
    }

    fn event_subject(event: &Event) -> Option<String> {
        match event {
            Event::Hub(_) => Some(HUB.to_owned()),
            Event::Machine(machine) => Some(format!("{MACHINE}:{}", machine.machine)),
            Event::Login(login) => Some(format!("{LOGIN}:{}", login.login.get())),
            // Every catalog arrives, so the parts of one are never mixed with another's.
            Event::Catalog(_) | Event::ConnectWaiting(_) | Event::Question(_) => None,
        }
    }

    fn is_facts(_event: &Event) -> bool {
        false
    }
}
