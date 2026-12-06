//! The Client connection port: the command mailbox's worker side, which carries the UI's commands
//! to the Session's Server and deposits what comes back, and the operation evidence it returns
//! when it ends. It owns no canonical UI state and does not discard known commits or pending
//! closes merely because the connection ended.

// module-layer: workflow

use crate::workbench_state::{PendingCloseResult, PendingCreateCommit, PendingPanelCommit};
use orchbee_client_exchange::time::Instant;
use orchbee_client_exchange::{Exchange, Exchanges};
use std::io;
pub mod polled;
pub mod worker;

/// The mailbox's worker side. The composition starts it beside the UI, which reaches it only
/// through the mailbox.
pub trait ClientConnection {
    /// Asks the connection to end; never waits.
    fn request_stop(&mut self);
    /// Waits until the connection ends and takes the evidence it kept; none when its worker was
    /// lost before returning any.
    fn join(&mut self) -> Option<ClientConnectionExit>;
    /// Waits until the connection ends or `deadline` passes.
    ///
    /// # Errors
    /// TimedOut when the connection is still running at the deadline.
    fn join_before(&mut self, deadline: Instant) -> io::Result<()>;
    /// Runs the connection's work on the caller until it waits again; the Client calls it each
    /// time it ticks, before the UI reads what came back. A connection on its own thread runs by
    /// itself and does nothing here.
    fn turn(&mut self) {}
}

/// The Session connection that the worker runs its exchanges over: the send-once [`Exchange`], with
/// the clock, request timeout and ceiling that bound each exchange, and beside it the ceiling's
/// setting, the Session's handshake capabilities and its Workbench publication hints. The worker runs
/// one exchange at a time and never replays one whose outcome is unknown.
pub trait SessionCarrier: Exchange {
    /// Bounds every later exchange by `ceiling`, or lifts the bound with `None`.
    fn set_submission_ceiling(&mut self, ceiling: Option<Instant>);

    /// Whether the Session's handshake answer on the current connection listed `capability`. A
    /// request that needs a capability the Session did not list is refused, never sent in a weaker
    /// form; without a connection the answer is no.
    fn server_serves(&self, capability: &str) -> bool;

    /// Whether the Session announced a committed Workbench publication since the last poll; never
    /// waits. A gap, a disconnected stream and a carrier without a publication stream read as none,
    /// since the ordinary refresh still reads the Workbench.
    ///
    /// # Errors
    /// The carrier's failure, when the stream stopped with its carrier or the Server refused it.
    fn poll_publication(&mut self) -> io::Result<bool>;

    /// The typed exchanges over this carrier, for one exchange at a time.
    fn exchanges(&mut self) -> Exchanges<&mut Self> {
        Exchanges::new(self)
    }
}

pub struct ClientConnectionExit {
    unavailable_poll: Option<crate::workbench_state::retired_membership::UnavailablePoll>,
    pending_create: Option<PendingCreateCommit>,
    pending_panel: Option<PendingPanelCommit>,
    pending_close: Option<PendingCloseResult>,
    pending_rename: Option<crate::workbench_state::tab_rename::RenameWorkerEvidence>,
    pending_setup: Option<crate::workbench_state::workspace_setup::SetupWorkerEvidence>,
    pending_workspace_close:
        Option<crate::workbench_state::workspace_close::WorkspaceCloseEvidence>,
    pending_takeover: Option<crate::workbench_state::control_takeover::TakeoverEvidence>,
}

impl ClientConnectionExit {
    fn with_takeover(
        mut self,
        evidence: Option<crate::workbench_state::control_takeover::TakeoverEvidence>,
    ) -> Self {
        self.pending_takeover = evidence;
        self
    }
    pub fn take_takeover_result(
        &mut self,
    ) -> Option<crate::workbench_state::control_takeover::TakeoverEvidence> {
        self.pending_takeover.take()
    }
    fn with_workspace_close(
        mut self,
        evidence: Option<crate::workbench_state::workspace_close::WorkspaceCloseEvidence>,
    ) -> Self {
        self.pending_workspace_close = evidence;
        self
    }
    pub fn take_workspace_close_result(
        &mut self,
    ) -> Option<crate::workbench_state::workspace_close::WorkspaceCloseEvidence> {
        self.pending_workspace_close.take()
    }
    fn with_setup(
        mut self,
        evidence: Option<crate::workbench_state::workspace_setup::SetupWorkerEvidence>,
    ) -> Self {
        self.pending_setup = evidence;
        self
    }
    pub fn take_setup_result(
        &mut self,
    ) -> Option<crate::workbench_state::workspace_setup::SetupWorkerEvidence> {
        self.pending_setup.take()
    }
    fn with_unavailable_poll(
        mut self,
        evidence: Option<crate::workbench_state::retired_membership::UnavailablePoll>,
    ) -> Self {
        self.unavailable_poll = evidence;
        self
    }
    pub fn take_unavailable_poll(
        &mut self,
    ) -> Option<crate::workbench_state::retired_membership::UnavailablePoll> {
        self.unavailable_poll.take()
    }

    pub const fn new(
        pending_create: Option<PendingCreateCommit>,
        pending_panel: Option<PendingPanelCommit>,
        pending_close: Option<PendingCloseResult>,
        pending_rename: Option<crate::workbench_state::tab_rename::RenameWorkerEvidence>,
    ) -> Self {
        Self {
            unavailable_poll: None,
            pending_create,
            pending_panel,
            pending_close,
            pending_rename,
            pending_setup: None,
            pending_workspace_close: None,
            pending_takeover: None,
        }
    }

    #[cfg(test)]
    pub(super) fn into_pending_create(self) -> Option<PendingCreateCommit> {
        self.pending_create
    }

    #[cfg(test)]
    pub(super) fn into_pending_close(self) -> Option<PendingCloseResult> {
        self.pending_close
    }

    pub fn into_pending_results(self) -> PendingWorkerResults {
        PendingWorkerResults {
            create: self.pending_create,
            panel: self.pending_panel,
            close: self.pending_close,
            renamed: self.pending_rename,
        }
    }
}

pub struct PendingWorkerResults {
    pub create: Option<PendingCreateCommit>,
    pub panel: Option<PendingPanelCommit>,
    pub close: Option<PendingCloseResult>,
    pub renamed: Option<crate::workbench_state::tab_rename::RenameWorkerEvidence>,
}
