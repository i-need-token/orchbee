//! The Session's entry points to the icons chosen for its Projects and Workspaces: the
//! `workbench.navigation-icons` read and choice answer here, and the store's writer reads and
//! restores the choices through here.
//!
//! A State stream of the read follows the choices' own change count, never commits or terminal
//! output: each change wakes every watching Client connection, whose dispatcher then reads the
//! choices once. A choice goes with its Project or Workspace when the next read, choice or look of
//! the store's writer settles the choices against the Workbench, which costs one comparison while
//! the Workbench revision stands. Nothing here logs or reports a choice.
use super::LocalTerminalService;
use orchbee_server::{SessionChangeSignal, WorkbenchAuthority};
use orchbee_workbench_protocol::{
    NavigationIconsAction as Action, NavigationIconsFailure as Failure,
    NavigationIconsOutcome as Outcome, NavigationIconsRequest, NavigationIconsResult,
    ProjectNavigationIcon, ProtocolVersion, WorkbenchNavigationIcons, WorkspaceNavigationIcon,
};
use std::{io, sync::Arc};

impl LocalTerminalService {
    /// Wakes `signal` after every change of the icon choices.
    pub(crate) fn watch_navigation_icons(&self, signal: &Arc<SessionChangeSignal>) {
        self.navigation_icon_watchers.watch(signal);
    }

    pub(crate) fn execute_navigation_icons(
        &self,
        request: NavigationIconsRequest,
    ) -> NavigationIconsResult {
        let NavigationIconsRequest {
            request_id,
            session_id,
            action,
            ..
        } = request;
        let outcome = match self.workbench_session_matches(&session_id) {
            Some(true) => self
                .with_settled_navigation_icons(|authority| match action {
                    Action::Current {} => Outcome::Current {
                        icons: authority.navigation_icons(),
                    },
                    Action::Choose { target, choice } => {
                        match authority.choose_navigation_icon(&target, choice) {
                            Ok(revision) => Outcome::Chosen { revision },
                            Err(reason) => Outcome::Failed { reason },
                        }
                    }
                })
                .unwrap_or(Outcome::Failed {
                    reason: Failure::Unavailable,
                }),
            Some(false) => Outcome::Failed {
                reason: Failure::Denied,
            },
            None => Outcome::Failed {
                reason: Failure::Unavailable,
            },
        };
        NavigationIconsResult {
            protocol_version: ProtocolVersion,
            request_id,
            session_id,
            outcome,
        }
    }

    /// The revision of the icon choices, for the store's writer to compare between looks.
    pub(crate) fn navigation_icons_revision(&self) -> io::Result<u64> {
        self.with_settled_navigation_icons(|authority| authority.navigation_icons_revision())
    }

    /// Every icon choice as the store's record keeps it.
    pub(crate) fn navigation_icons_capture(&self) -> io::Result<WorkbenchNavigationIcons> {
        self.with_settled_navigation_icons(|authority| authority.navigation_icons())
    }

    /// Takes the choices the store's record kept, before any Client is served. Says whether every
    /// row was taken.
    pub(crate) fn restore_navigation_icons(
        &self,
        projects: Vec<ProjectNavigationIcon>,
        workspaces: Vec<WorkspaceNavigationIcon>,
    ) -> io::Result<bool> {
        self.with_settled_navigation_icons(|authority| {
            authority.restore_navigation_icons(projects, workspaces)
        })
    }

    /// Runs `read` on the Workbench authority once its icon choices are settled against the
    /// Workbench, under one acquisition of the Session gate, and wakes the choices' followers after
    /// releasing it when anything changed them. Fails while the Session has no Workbench.
    fn with_settled_navigation_icons<T>(
        &self,
        read: impl FnOnce(&mut WorkbenchAuthority) -> T,
    ) -> io::Result<T> {
        let (value, changed) = {
            let mut coordinator = self
                .coordinator
                .lock()
                .map_err(|_| io::Error::other("coordinator failed"))?;
            let authority = coordinator
                .worktree_authority()
                .ok_or_else(|| io::Error::other("the Session has no Workbench"))?;
            let before = authority.navigation_icons_revision();
            authority.settle_navigation_icons();
            let value = read(authority);
            (value, authority.navigation_icons_revision() != before)
        };
        if changed {
            self.navigation_icon_watchers.notify_navigation_icons();
        }
        Ok(value)
    }
}
