//! The records of `machine-link` generation 1, the connection from the hub to the remote helper:
//! the helper's `facts` event, the channel kinds `session`, `route`, and `ensure-session` with
//! their outcomes and reasons, the `node` and `relay` channels of capability `node`, the `capacity`
//! request of
//! capability `capacity`, the `install` channel and `facts` member `install` of capability
//! `install`, and the `tcp`, `listen` and `inbound` channels of capability `tcp`. Without its
//! capability the open of such a channel is an unknown kind and the gated member an unknown member.

use orchbee_connection_handshake::ProductVersion;
use serde::{Deserialize, Serialize};
use serde_json::Map;

use crate::{
    ConnectionId, Count, Name, Node, PathText, Relay, ResetReason, SessionName, Token,
    protocol::{Gates, KindRules, Members, Protocol, Refused, sealed::Codec},
    record::{
        capacity::Capacity,
        closed, members_of,
        node::{WireNode, WireRelay},
        tcp::{TcpDestination, WireInbound, WireTcpDestination},
    },
    value::{SHARED_RESET_REASONS, name_enum},
};

/// The most files one install lists.
pub const MAXIMUM_INSTALL_FILES: u64 = 4_096;
/// The largest file one install carries.
pub const MAXIMUM_INSTALL_FILE_BYTES: u64 = 536_870_912;
/// The most content bytes of the files one install lists.
pub const MAXIMUM_INSTALL_BYTES: u64 = 2_147_483_648;
/// The longest path of one install record.
pub const MAXIMUM_INSTALL_PATH_BYTES: u16 = 1_024;
/// The largest `release.json` an install carries, the updater's own manifest bound.
pub const MAXIMUM_INSTALL_MANIFEST_BYTES: u64 = 1_048_576;
/// The largest `release.json.sig` an install carries, the updater's own signature bound.
pub const MAXIMUM_INSTALL_SIGNATURE_BYTES: u64 = 4_096;
/// The bytes one install record adds to its content: the path length, the longest path, and the
/// size.
const INSTALL_RECORD_OVERHEAD: u64 = 2 + MAXIMUM_INSTALL_PATH_BYTES as u64 + 8;
/// The opener's bound on an `install` channel: every record of the largest install.
pub const MAXIMUM_INSTALL_STREAM_BYTES: u64 = MAXIMUM_INSTALL_BYTES
    + MAXIMUM_INSTALL_MANIFEST_BYTES
    + MAXIMUM_INSTALL_SIGNATURE_BYTES
    + (MAXIMUM_INSTALL_FILES + 2) * INSTALL_RECORD_OVERHEAD;

/// The `machine-link` connection: initiated by the hub, accepted by `orchbee --machine-link`
/// on the remote machine.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Link {}

impl Protocol for Link {}

name_enum!(
    /// A link channel kind; the hub opens every one.
    pub enum ChannelKind {
        /// Bytes relayed unread to and from a Session's Client endpoint.
        Session = "session",
        /// One `machine-route` request packet and its reply packet.
        Route = "route",
        /// Starts a Session's Server when it is not running and waits for it to report ready.
        EnsureSession = "ensure-session",
        /// Bytes relayed unread to and from the Worker of one remote node; capability `node`.
        Node = "node",
        /// Bytes relayed unread between the Session and one command a terminal of a remote node
        /// runs, accepted once that command connects; capability `node`.
        Relay = "relay",
        /// Bytes relayed unread between the Session's File Bar and the `orchbee-files` of one
        /// remote node, which dials an endpoint the helper binds for it; capability `node`.
        Files = "files",
        /// Installs the release its data carries into the helper's store; capability `install`.
        Install = "install",
        /// Bytes relayed unread to and from one TCP connection the helper makes to a host it
        /// resolves itself; capability `tcp`.
        Tcp = "tcp",
        /// Holds a port of the helper's machine's 127.0.0.1 and names each connection a program
        /// there makes to it; capability `tcp`.
        Listen = "listen",
        /// Bytes relayed unread to and from one connection a `listen` channel named; capability
        /// `tcp`.
        Inbound = "inbound",
    }
);

/// A link channel kind with its `open` members.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum Channel {
    /// Relay to the Client endpoint of `session` of the helper's user and environment.
    Session {
        /// The Session.
        session: SessionName,
    },
    /// Run one routed command.
    Route,
    /// Make sure `session`'s Server runs.
    EnsureSession {
        /// The Session.
        session: SessionName,
    },
    /// Relay to the Worker of the node, which runs the release the open names.
    Node(Node),
    /// Relay the next command a terminal of the node runs that connects to it.
    Relay(Relay),
    /// Relay the File Bar process of the node, which dials the endpoint the helper answers.
    Files(Relay),
    /// Install the release the data carries; capability `install`.
    Install(InstallOpen),
    /// Connect to the destination as the helper's user and relay that connection; capability
    /// `tcp`.
    Tcp(TcpDestination),
    /// Listen on a free port of the machine's 127.0.0.1 while the channel is open; capability
    /// `tcp`.
    Listen,
    /// Relay this connection, which a `listen` channel of the link named; capability `tcp`.
    Inbound(ConnectionId),
}

impl Channel {
    /// The channel's kind.
    #[must_use]
    pub const fn kind(&self) -> ChannelKind {
        match self {
            Self::Session { .. } => ChannelKind::Session,
            Self::Route => ChannelKind::Route,
            Self::EnsureSession { .. } => ChannelKind::EnsureSession,
            Self::Node(_) => ChannelKind::Node,
            Self::Relay(_) => ChannelKind::Relay,
            Self::Files(_) => ChannelKind::Files,
            Self::Install(_) => ChannelKind::Install,
            Self::Tcp(_) => ChannelKind::Tcp,
            Self::Listen => ChannelKind::Listen,
            Self::Inbound(_) => ChannelKind::Inbound,
        }
    }
}

/// What an `install` channel declares at `open`. The counts follow the count grammar; the helper
/// resets an open beyond [`MAXIMUM_INSTALL_FILES`] or [`MAXIMUM_INSTALL_BYTES`] with `too-large`.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct InstallOpen {
    /// The product version of the release.
    pub version: ProductVersion,
    /// The release platform it is built for, such as `linux-x86_64`: at most 32 bytes.
    pub platform: Token,
    /// The count of files its manifest lists, at least 1.
    pub files: Count,
    /// The content bytes of those files together.
    pub bytes: Count,
}

impl InstallOpen {
    /// Whether the declared counts stay within the install bounds.
    #[must_use]
    pub const fn fits(&self) -> bool {
        self.files.get() <= MAXIMUM_INSTALL_FILES && self.bytes.get() <= MAXIMUM_INSTALL_BYTES
    }
}

/// The longest release platform token an `install` channel names.
const MAXIMUM_PLATFORM_BYTES: usize = 32;

/// A link channel's `close` outcome. Each kind lists its own and reads any other as `Unknown`.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Outcome {
    /// `session`, `node`, `relay`, `files`, `tcp` and `inbound`: the endpoint closed and every byte
    /// it sent was relayed.
    Ended,
    /// `session`, `node`, `relay`, `files`, `tcp` and `inbound`: an endpoint I/O error; `listen`:
    /// the port takes no more connections; `ensure-session`: the Server did not start;
    /// `install`: the install failed for a reason no other outcome names.
    Failed,
    /// `route`: the reply packet was sent.
    Replied,
    /// `ensure-session`: the Server reported ready.
    Ready {
        /// Whether this channel started it.
        started: bool,
    },
    /// `install`: the release is the store's active version now.
    Installed,
    /// `install`: the release was already the active version and was left untouched.
    Present,
    /// `install`: the store's active version is higher and stays active; the release is stored
    /// beside it for the sending hub's nodes alone.
    Beside,
    /// `install`: a record was malformed, exceeded what `open` declared, or disagreed with the
    /// signed manifest, or the signature did not verify.
    VerificationFailed,
    /// `install`: the release is for another platform than the helper's.
    PlatformMismatch,
    /// `install`: the store holds a release for another architecture.
    ForeignArchitecture,
    /// `install`: the store's active version became higher while the release was published.
    Downgrade,
    /// `install`: the store could not be written.
    StoreUnwritable,
    /// `install`: the disk is full.
    DiskFull,
    /// `install`: another build of the same development or test version is in use there, so it
    /// cannot be replaced.
    InUse,
    /// `install`: another install holds the store's lock; nothing was installed.
    Busy,
    /// `ensure-session`: a start was attempted and readiness was not confirmed; `install`: the
    /// release may or may not be active; for every kind, an outcome this build does not know.
    Unknown,
}

const OUTCOME_NAMES: [&str; 16] = [
    "ended",
    "failed",
    "replied",
    "ready",
    "installed",
    "present",
    "beside",
    "verification-failed",
    "platform-mismatch",
    "foreign-architecture",
    "downgrade",
    "store-unwritable",
    "disk-full",
    "in-use",
    "busy",
    "unknown",
];

/// The helper's first frame after the answer: its own build and executable. The hub may open
/// channels before it arrives.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct Facts {
    /// The helper's platform token, such as `windows`, `macos`, or `linux`. It grows without a
    /// named fallback: the hub treats a platform it does not know as unsupported.
    pub platform: Token,
    /// The helper's architecture token, such as `x86_64` or `aarch64`, under the same rule.
    pub architecture: Token,
    /// The running helper's path.
    pub executable: PathText,
    /// The store root this helper resolves, when it resolves one.
    pub store_root: Option<PathText>,
    /// Whether it serves an `install` channel; present exactly with capability `install`.
    pub install: Option<InstallFact>,
}

/// Whether a helper serves an `install` channel.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum InstallFact {
    /// It does.
    Available,
    /// It does not, and why.
    Unavailable(InstallUnavailable),
}

name_enum!(
    /// Why a helper serves no `install` channel; it grows with fallback `unknown`.
    pub enum InstallUnavailable {
        /// The store holds a release for another architecture.
        ForeignArchitecture = "foreign-architecture",
        /// The helper resolves no store root it can write.
        StoreUnavailable = "store-unavailable",
        /// A reason this build does not know.
        Unknown = "unknown",
    }
);

/// A link event other than `bye`.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum Event {
    /// The helper's facts.
    Facts(Facts),
}

/// A request the hub sends to the helper.
#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
pub enum Request {
    /// Asks what the helper's machine has free; capability `capacity`.
    Capacity,
}

/// The helper's reply to a request.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub enum Reply {
    /// What the machine has free, each fact present when the helper could read it.
    Capacity(Capacity),
}

const FACTS: &str = "facts";
const CAPACITY: &str = "capacity";

const SESSION_REASONS: [ResetReason; 7] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::SessionNotRunning,
    ResetReason::InvalidSession,
];
const ROUTE_REASONS: [ResetReason; 6] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::TooLarge,
];
const ENSURE_SESSION_REASONS: [ResetReason; 6] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::InvalidSession,
];
const NODE_REASONS: [ResetReason; 7] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::VersionMismatch,
    ResetReason::Reclaimed,
];
const RELAY_REASONS: [ResetReason; 5] = SHARED_RESET_REASONS;
const FILES_REASONS: [ResetReason; 5] = SHARED_RESET_REASONS;
const LISTEN_REASONS: [ResetReason; 5] = SHARED_RESET_REASONS;
const INBOUND_REASONS: [ResetReason; 5] = SHARED_RESET_REASONS;
const TCP_REASONS: [ResetReason; 9] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
    ResetReason::Unresolved,
    ResetReason::Refused,
    ResetReason::Unreachable,
    ResetReason::Timeout,
];
const ALL_REASONS: [ResetReason; 14] = [
    SHARED_RESET_REASONS[0],
    SHARED_RESET_REASONS[1],
    SHARED_RESET_REASONS[2],
    SHARED_RESET_REASONS[3],
    SHARED_RESET_REASONS[4],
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

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireSession {
    session: SessionName,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireEmpty {}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireOutcome {
    outcome: Name,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    started: Option<bool>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct WireFacts {
    platform: Token,
    architecture: Token,
    executable: PathText,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    store_root: Option<PathText>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    install: Option<WireInstallFact>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireInstallFact {
    available: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    reason: Option<Name>,
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct WireInstallOpen {
    version: ProductVersion,
    platform: Token,
    files: Count,
    bytes: Count,
}

const INSTALL_REASONS: [ResetReason; 6] = ROUTE_REASONS;

fn decode_install_fact(wire: WireInstallFact) -> Result<InstallFact, Refused> {
    match (wire.available, wire.reason) {
        (true, None) => Ok(InstallFact::Available),
        (false, Some(reason)) => Ok(InstallFact::Unavailable(
            InstallUnavailable::from_name(reason.as_str()).unwrap_or(InstallUnavailable::Unknown),
        )),
        _ => Err(Refused),
    }
}

fn encode_install_fact(fact: InstallFact) -> WireInstallFact {
    match fact {
        InstallFact::Available => WireInstallFact {
            available: true,
            reason: None,
        },
        InstallFact::Unavailable(reason) => WireInstallFact {
            available: false,
            reason: Some(Name::literal(reason.as_str())),
        },
    }
}

impl Codec for Link {
    const FACTS_FIRST: bool = true;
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
            Some(ChannelKind::Install) if !gates.install => return Ok(None),
            Some(ChannelKind::Install) => {
                let wire = closed::<WireInstallOpen>(members)?;
                if wire.platform.as_str().len() > MAXIMUM_PLATFORM_BYTES || wire.files.get() == 0 {
                    return Err(Refused);
                }
                Channel::Install(InstallOpen {
                    version: wire.version,
                    platform: wire.platform,
                    files: wire.files,
                    bytes: wire.bytes,
                })
            }
            Some(ChannelKind::Session) => Channel::Session {
                session: closed::<WireSession>(members)?.session,
            },
            Some(ChannelKind::Route) => {
                closed::<WireEmpty>(members)?;
                Channel::Route
            }
            Some(ChannelKind::EnsureSession) => Channel::EnsureSession {
                session: closed::<WireSession>(members)?.session,
            },
            Some(ChannelKind::Node) => Channel::Node(closed::<WireNode>(members)?.into()),
            Some(ChannelKind::Relay) => Channel::Relay(closed::<WireRelay>(members)?.into()),
            Some(ChannelKind::Files) => Channel::Files(closed::<WireRelay>(members)?.into()),
            Some(ChannelKind::Tcp | ChannelKind::Listen | ChannelKind::Inbound) if !gates.tcp => {
                return Ok(None);
            }
            Some(ChannelKind::Tcp) => Channel::Tcp(closed::<WireTcpDestination>(members)?.into()),
            Some(ChannelKind::Listen) => {
                closed::<WireEmpty>(members)?;
                Channel::Listen
            }
            Some(ChannelKind::Inbound) => {
                Channel::Inbound(closed::<WireInbound>(members)?.connection)
            }
        }))
    }

    fn encode_open(channel: &Channel) -> (&'static str, Members) {
        let members = match channel {
            Channel::Session { session } | Channel::EnsureSession { session } => {
                members_of(&WireSession {
                    session: session.clone(),
                })
            }
            Channel::Route | Channel::Listen => Map::new(),
            Channel::Node(node) => members_of(&WireNode::from(node)),
            Channel::Relay(relay) | Channel::Files(relay) => members_of(&WireRelay::from(relay)),
            Channel::Install(open) => members_of(&WireInstallOpen {
                version: open.version.clone(),
                platform: open.platform.clone(),
                files: open.files,
                bytes: open.bytes,
            }),
            Channel::Tcp(destination) => members_of(&WireTcpDestination::from(destination)),
            Channel::Inbound(connection) => members_of(&WireInbound {
                connection: connection.clone(),
            }),
        };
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
            ChannelKind::EnsureSession => KindRules::NONE,
            ChannelKind::Install => KindRules {
                opener_data: Some(MAXIMUM_INSTALL_STREAM_BYTES),
                responder_data: None,
            },
        }
    }

    fn reset_reasons(kind: ChannelKind) -> &'static [ResetReason] {
        match kind {
            ChannelKind::Session => &SESSION_REASONS,
            ChannelKind::Route => &ROUTE_REASONS,
            ChannelKind::EnsureSession => &ENSURE_SESSION_REASONS,
            ChannelKind::Node => &NODE_REASONS,
            ChannelKind::Relay => &RELAY_REASONS,
            ChannelKind::Files => &FILES_REASONS,
            ChannelKind::Install => &INSTALL_REASONS,
            ChannelKind::Tcp => &TCP_REASONS,
            ChannelKind::Listen => &LISTEN_REASONS,
            ChannelKind::Inbound => &INBOUND_REASONS,
        }
    }

    fn decode_outcome(members: Members) -> Result<Outcome, Refused> {
        let wire = closed::<WireOutcome>(members)?;
        let name = wire.outcome.as_str();
        let known = OUTCOME_NAMES.contains(&name);
        match (name, wire.started) {
            ("ready", Some(started)) => Ok(Outcome::Ready { started }),
            ("ready", None) => Err(Refused),
            (_, Some(_)) if known => Err(Refused),
            ("ended", None) => Ok(Outcome::Ended),
            ("failed", None) => Ok(Outcome::Failed),
            ("replied", None) => Ok(Outcome::Replied),
            ("installed", None) => Ok(Outcome::Installed),
            ("present", None) => Ok(Outcome::Present),
            ("beside", None) => Ok(Outcome::Beside),
            ("verification-failed", None) => Ok(Outcome::VerificationFailed),
            ("platform-mismatch", None) => Ok(Outcome::PlatformMismatch),
            ("foreign-architecture", None) => Ok(Outcome::ForeignArchitecture),
            ("downgrade", None) => Ok(Outcome::Downgrade),
            ("store-unwritable", None) => Ok(Outcome::StoreUnwritable),
            ("disk-full", None) => Ok(Outcome::DiskFull),
            ("in-use", None) => Ok(Outcome::InUse),
            ("busy", None) => Ok(Outcome::Busy),
            _ => Ok(Outcome::Unknown),
        }
    }

    fn encode_outcome(outcome: &Outcome) -> Members {
        let (name, started) = match outcome {
            Outcome::Ended => ("ended", None),
            Outcome::Failed => ("failed", None),
            Outcome::Replied => ("replied", None),
            Outcome::Ready { started } => ("ready", Some(*started)),
            Outcome::Installed => ("installed", None),
            Outcome::Present => ("present", None),
            Outcome::Beside => ("beside", None),
            Outcome::VerificationFailed => ("verification-failed", None),
            Outcome::PlatformMismatch => ("platform-mismatch", None),
            Outcome::ForeignArchitecture => ("foreign-architecture", None),
            Outcome::Downgrade => ("downgrade", None),
            Outcome::StoreUnwritable => ("store-unwritable", None),
            Outcome::DiskFull => ("disk-full", None),
            Outcome::InUse => ("in-use", None),
            Outcome::Busy => ("busy", None),
            Outcome::Unknown => ("unknown", None),
        };
        members_of(&WireOutcome {
            outcome: Name::literal(name),
            started,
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
                Outcome::Ended | Outcome::Failed
            ) | (ChannelKind::Listen, Outcome::Failed)
                | (ChannelKind::Route, Outcome::Replied)
                | (
                    ChannelKind::EnsureSession,
                    Outcome::Ready { .. } | Outcome::Failed | Outcome::Unknown
                )
                | (
                    ChannelKind::Install,
                    Outcome::Installed
                        | Outcome::Present
                        | Outcome::Beside
                        | Outcome::VerificationFailed
                        | Outcome::PlatformMismatch
                        | Outcome::ForeignArchitecture
                        | Outcome::Downgrade
                        | Outcome::StoreUnwritable
                        | Outcome::DiskFull
                        | Outcome::InUse
                        | Outcome::Busy
                        | Outcome::Failed
                        | Outcome::Unknown
                )
        )
    }

    fn decode_request(
        name: &str,
        members: Members,
        _gates: Gates,
    ) -> Result<Option<Request>, Refused> {
        if name != CAPACITY {
            return Ok(None);
        }
        closed::<WireEmpty>(members)?;
        Ok(Some(Request::Capacity))
    }

    fn request_name(request: &Request) -> &'static str {
        match request {
            Request::Capacity => CAPACITY,
        }
    }

    fn encode_request(request: &Request) -> Members {
        match request {
            Request::Capacity => Map::new(),
        }
    }

    fn decode_reply(
        request: &str,
        members: Members,
        _gates: Gates,
    ) -> Result<Option<Reply>, Refused> {
        if request != CAPACITY {
            return Ok(None);
        }
        Ok(Some(Reply::Capacity(Capacity::decode(closed(members)?)?)))
    }

    fn reply_request(reply: &Reply) -> &'static str {
        match reply {
            Reply::Capacity(_) => CAPACITY,
        }
    }

    fn encode_reply(reply: &Reply) -> Members {
        match reply {
            Reply::Capacity(capacity) => members_of(&capacity.encode()),
        }
    }

    fn decode_event(name: &str, members: Members, gates: Gates) -> Result<Option<Event>, Refused> {
        if name != FACTS {
            return Ok(None);
        }
        let wire = closed::<WireFacts>(members)?;
        // The gated member is required with its capability and refused without it.
        let install = match (gates.install, wire.install) {
            (true, Some(install)) => Some(decode_install_fact(install)?),
            (false, None) => None,
            _ => return Err(Refused),
        };
        Ok(Some(Event::Facts(Facts {
            platform: wire.platform,
            architecture: wire.architecture,
            executable: wire.executable,
            store_root: wire.store_root,
            install,
        })))
    }

    fn event_name(event: &Event) -> &'static str {
        match event {
            Event::Facts(_) => FACTS,
        }
    }

    fn encode_event(event: &Event) -> Members {
        match event {
            Event::Facts(facts) => members_of(&WireFacts {
                platform: facts.platform.clone(),
                architecture: facts.architecture.clone(),
                executable: facts.executable.clone(),
                store_root: facts.store_root.clone(),
                install: facts.install.map(encode_install_fact),
            }),
        }
    }

    fn event_subject(_event: &Event) -> Option<String> {
        None
    }

    fn is_facts(event: &Event) -> bool {
        matches!(event, Event::Facts(_))
    }
}
