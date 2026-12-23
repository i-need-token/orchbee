//! The one client-side owner of the machine hub: attach or start, re-attachment after the hub goes
//! away, requests and their replies, events, ending a hub on purpose, and delivering an answer to a
//! question's own endpoint, which never passes the hub; and the local endpoints of saved machines
//! that the hub, its askpass helpers and the Session carriers bind. The CLI and the TUI reach the
//! hub only through it. `apps/orchbee/docs/machines.md#client-owner`
//! owns the rules, and the contract in `schemas/machine` owns every byte. It builds wherever the
//! hub does; whether this host runs saved machines at all is the `SavedMachines` capability's
//! decision.

mod answer;
mod attach;
mod carry;
mod connection;
mod control;
mod endpoint;
mod front;
mod holders;
mod machine_port;
mod owner;
mod page_proxy;
mod port_forward;
mod sessions;
mod tcp;

pub use answer::{DeliveryFailure, deliver};
pub use carry::carry;
pub use control::{EndFailure, HubWatch, end, present, running};
pub use endpoint::{
    FolderHold, LocalListener, LocalStream, Readiness, bind, bind_locked, endpoint_exists,
    endpoint_prefix, hold_folder, names_private_endpoint, pair, private_endpoint,
};
pub use machine_port::{MachinePort, MachinePortState};
pub use owner::{
    ChannelDelivery, ChannelFailure, ChannelHandle, HubClient, Notice, OpenCancel, Opening,
    RequestFailure,
};
pub use page_proxy::PageProxy;
pub use port_forward::PortForward;
pub use sessions::{Holding, read_holding_sessions, runtime_base};

use orchbee_local_runtime::{DataRoot, SessionName};
use orchbee_machine_protocol::hub::HubState;
use std::path::PathBuf;

/// The hub process's hidden entry, an internal pairing between this program and its own start
/// path; a release may rename it.
pub const HUB_ENTRY: &str = "--machine-hub";

/// The member of the hub's `query-result` `extensions` that says, as `true`, that a sign-in
/// question `ssh` asked waits for its answer; a hub that does not list it has none open.
pub const LOGIN_QUESTION: &str = "login-question";

/// The member of the hub's `query-result` `extensions` that lists each local Session whose Server
/// carries remote nodes through the hub, with the version those nodes run; a hub that does not list
/// it cannot say.
pub const NODE_SESSIONS: &str = "node-sessions";

/// The hub a client attaches to: the one serving `root`, for the local Session `session`, whose
/// catalog alone it shows the client. `program` serves [`HUB_ENTRY`] and starts a hub when none
/// runs.
#[derive(Clone, Debug)]
pub struct Target {
    pub root: DataRoot,
    pub session: SessionName,
    pub program: PathBuf,
}

/// What a client is to the hub, as `attach` states it.
#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub struct Attachment {
    /// The client holds the hub.
    pub presence: bool,
    /// The client can answer a login question.
    pub asks: bool,
    /// The client receives `hub`, `catalog` and `machine` events.
    pub watch: bool,
    /// The client is its Session's Server: that Session, which it has just become, never keeps an
    /// older hub from it. The hub is not told.
    pub session_server: bool,
}

/// A connection the hub answered with `attached`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct Attached {
    /// The hub's state in its reply.
    pub hub: HubState,
    /// The hubs this attachment started, of at most eight.
    pub starts: u8,
}

/// Why no attachment was reached, or why the owner ended.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum AttachFailure {
    /// The data root or its `internal/machines/` folder is unavailable.
    DataRoot,
    /// The hub kept answering `capacity` for a second, no hub could start, or a hub dropped five
    /// connections within a minute.
    Unavailable,
    /// The endpoint refused this process, or its server runs as another user.
    Denied,
    /// A hub started as administrator serves the data root and refused this standard process;
    /// on Windows only. Nothing here can attach until it ends.
    Elevated,
    /// The hub was still closing at the deadline; for the owner, also a hub that was asked to stop
    /// when no other took its place; for an open or owner that reaches only the hub present, also
    /// no hub at all.
    Closing,
    /// A hub this client cannot use serves the data root.
    Incompatible(Incompatible),
    /// The hub or this client broke the protocol; no re-attachment follows.
    Lost,
    /// The deadline passed otherwise.
    Timeout,
}

/// The hub that refused this client.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Incompatible {
    /// A build of another environment serves this data root; it refuses control requests too.
    Environment {
        /// That build's environment name.
        environment: String,
    },
    /// Another version of this environment's hub runs and was not replaced: one that is not older
    /// than this client, which a Session or a client of its version may hold, or which an opening
    /// that may not start a hub leaves alone; for the owner whose hub was asked to stop, somebody
    /// else started it. A hub older than this client is reported so only to an opening that
    /// reaches the hub present alone.
    Held {
        /// The running hub's product version.
        version: String,
    },
    /// A hub of this environment older than this client runs, and a sign-in question waits for its
    /// answer there, so it was not replaced yet.
    Asking {
        /// The running hub's product version.
        version: String,
    },
    /// A hub of this environment older than this client runs and carries the remote nodes of
    /// another local Session of an older version, or, where it cannot say, another local Session
    /// lives; that Session's update replaces it.
    Carrying {
        /// The version that Session's Server runs, where the check names the Session; otherwise
        /// the running hub's product version.
        version: String,
        /// That Session's name: the first Session of an older version the check finds, or `None`
        /// where it names none, as when a Session read cannot finish.
        session: Option<String>,
    },
    /// The hub refused the offer for another reason or answered outside the handshake.
    Protocol,
}

/// The data root of this process's environment.
///
/// # Errors
///
/// [`AttachFailure::DataRoot`] when it cannot be resolved.
pub fn data_root() -> Result<DataRoot, AttachFailure> {
    DataRoot::resolve(|name| std::env::var_os(name)).map_err(|_| AttachFailure::DataRoot)
}
