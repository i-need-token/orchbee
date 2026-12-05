//! The Client connection port: the command mailbox's worker side, which carries the UI's commands
//! to the Session's Server and deposits what comes back, and the operation evidence it returns
//! when it ends. It owns no canonical UI state and does not discard known commits or pending
//! closes merely because the connection ended.

// module-layer: workflow

use crate::workbench_state::{PendingCloseResult, PendingCreateCommit, PendingPanelCommit};
use std::{io, time::Instant};
pub(super) mod native;

/// The mailbox's worker side. The composition starts it beside the UI, which reaches it only
/// through the mailbox.
pub(super) trait ClientConnection {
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
}

pub(super) struct ClientConnectionExit {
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
    pub(super) fn take_takeover_result(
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
    pub(super) fn take_workspace_close_result(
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
    pub(super) fn take_setup_result(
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
    pub(super) fn take_unavailable_poll(
        &mut self,
    ) -> Option<crate::workbench_state::retired_membership::UnavailablePoll> {
        self.unavailable_poll.take()
    }

    const fn new(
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

    pub(super) fn into_pending_results(self) -> PendingWorkerResults {
        PendingWorkerResults {
            create: self.pending_create,
            panel: self.pending_panel,
            close: self.pending_close,
            renamed: self.pending_rename,
        }
    }
}

pub(super) struct PendingWorkerResults {
    pub(super) create: Option<PendingCreateCommit>,
    pub(super) panel: Option<PendingPanelCommit>,
    pub(super) close: Option<PendingCloseResult>,
    pub(super) renamed: Option<crate::workbench_state::tab_rename::RenameWorkerEvidence>,
}
