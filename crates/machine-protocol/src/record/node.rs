//! The remote node a `node` channel reaches, the `open` members both connections give that channel
//! kind of capability `node`: the node's name on the Session's computer, its Worker's ID and the
//! release it must run; and the node a `relay` channel serves, named alone.

use orchbee_connection_handshake::{ProductVersion, SourceCommit};
use serde::{Deserialize, Serialize};

use crate::{InstallationId, SessionId, WorkerId};

/// A remote node: the Worker and Terminal Host one Session of another computer runs on the
/// helper's machine, named by that computer, with the release the node must run.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct Node {
    /// The installation of the Session's computer.
    pub installation: InstallationId,
    /// The Session, as that computer names it.
    pub session: SessionId,
    /// The ID the node's Worker connects with, which the Session's Server chose.
    pub worker: WorkerId,
    /// The product version the node must run: the opener's own.
    pub version: ProductVersion,
    /// The source commit the opener's build names, when it names one.
    pub commit: Option<SourceCommit>,
}

/// The node members of an `open`, without any other.
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct WireNode {
    installation: InstallationId,
    session: SessionId,
    worker: WorkerId,
    version: ProductVersion,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    commit: Option<SourceCommit>,
}

impl From<WireNode> for Node {
    fn from(wire: WireNode) -> Self {
        Self {
            installation: wire.installation,
            session: wire.session,
            worker: wire.worker,
            version: wire.version,
            commit: wire.commit,
        }
    }
}

impl From<&Node> for WireNode {
    fn from(node: &Node) -> Self {
        Self {
            installation: node.installation.clone(),
            session: node.session.clone(),
            worker: node.worker.clone(),
            version: node.version.clone(),
            commit: node.commit,
        }
    }
}

/// The remote node whose terminals' commands a `relay` channel carries to the Session: the node's
/// name on the Session's computer, without its Worker or release.
#[derive(Clone, Debug, Eq, Hash, PartialEq)]
pub struct Relay {
    /// The installation of the Session's computer.
    pub installation: InstallationId,
    /// The Session, as that computer names it.
    pub session: SessionId,
}

/// The relay members of an `open`, without any other.
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct WireRelay {
    installation: InstallationId,
    session: SessionId,
}

impl From<WireRelay> for Relay {
    fn from(wire: WireRelay) -> Self {
        Self {
            installation: wire.installation,
            session: wire.session,
        }
    }
}

impl From<&Relay> for WireRelay {
    fn from(relay: &Relay) -> Self {
        Self {
            installation: relay.installation.clone(),
            session: relay.session.clone(),
        }
    }
}
