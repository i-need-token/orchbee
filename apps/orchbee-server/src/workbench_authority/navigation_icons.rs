//! The icon a person chose for each Project and each Workspace of the Session: a color, and
//! letters, a symbol, a drawn shape or the person's own picture. A choice belongs to the identity
//! of its Project or Workspace, so it stays with a Workspace that moves between Projects and goes
//! when its Project or Workspace does.
//!
//! The choices are no part of the Workbench document and never move its revision. They carry a
//! revision of their own, which starts at 1 with each Server process, and the Session's store
//! keeps them in a record of their own beside the checkpoint. Two Clients that choose for the same
//! Project or Workspace are served one after the other under the Session's gate, and the later
//! choice stands.

use super::WorkbenchAuthority;
use orchbee_workbench_protocol::{
    MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES, NavigationIconChoice, NavigationIconTarget,
    NavigationIconsFailure, ProjectNavigationIcon, Snapshot, WorkbenchNavigationIcons,
    WorkbenchProjectId, WorkbenchRevision, WorkbenchWorkspaceId, WorkspaceNavigationIcon,
};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug)]
pub(super) struct NavigationIcons {
    projects: BTreeMap<WorkbenchProjectId, NavigationIconChoice>,
    workspaces: BTreeMap<WorkbenchWorkspaceId, NavigationIconChoice>,
    /// Advances on any change of the choices.
    revision: u64,
    /// The Workbench revision whose Projects and Workspaces the choices were last held against.
    settled: Option<u64>,
}

impl Default for NavigationIcons {
    fn default() -> Self {
        Self {
            projects: BTreeMap::new(),
            workspaces: BTreeMap::new(),
            revision: 1,
            settled: None,
        }
    }
}

impl NavigationIcons {
    /// Drops the choices of Projects and Workspaces `snapshot` no longer holds, once for each
    /// Workbench revision. Says whether a choice went, which advances the revision.
    fn settle(&mut self, snapshot: &Snapshot) -> bool {
        let revision = snapshot.revision.value();
        if self.settled == Some(revision) {
            return false;
        }
        self.settled = Some(revision);
        let before = self.projects.len() + self.workspaces.len();
        if before == 0 {
            return false;
        }
        let projects: BTreeSet<&WorkbenchProjectId> = snapshot
            .navigation
            .projects
            .iter()
            .map(|project| &project.project_id)
            .collect();
        let workspaces: BTreeSet<&WorkbenchWorkspaceId> = snapshot
            .navigation
            .workspaces
            .iter()
            .map(|workspace| &workspace.workspace_id)
            .collect();
        self.projects
            .retain(|project, _| projects.contains(project));
        self.workspaces
            .retain(|workspace, _| workspaces.contains(workspace));
        let dropped = self.projects.len() + self.workspaces.len() != before;
        if dropped {
            self.advance();
        }
        dropped
    }

    fn advance(&mut self) {
        self.revision = self.revision.saturating_add(1);
    }

    fn document(&self) -> WorkbenchNavigationIcons {
        WorkbenchNavigationIcons {
            revision: WorkbenchRevision::new(self.revision),
            projects: self
                .projects
                .iter()
                .map(|(project, choice)| ProjectNavigationIcon {
                    project_id: project.clone(),
                    choice: choice.clone(),
                })
                .collect(),
            workspaces: self
                .workspaces
                .iter()
                .map(|(workspace, choice)| WorkspaceNavigationIcon {
                    workspace_id: workspace.clone(),
                    choice: choice.clone(),
                })
                .collect(),
        }
    }

    /// The bytes every kept picture decodes to together.
    fn image_bytes(&self) -> usize {
        self.projects
            .values()
            .chain(self.workspaces.values())
            .map(NavigationIconChoice::image_bytes)
            .sum()
    }

    /// Keeps `choice` for `target` in place of the one it has, or removes that one for `None` and
    /// for a choice of nothing. Answers the revision of the choices that hold it; a refusal
    /// changes nothing.
    fn choose(
        &mut self,
        snapshot: &Snapshot,
        target: &NavigationIconTarget,
        choice: Option<NavigationIconChoice>,
    ) -> Result<u64, NavigationIconsFailure> {
        let choice = choice.filter(|choice| !choice.is_empty());
        if let Some(refusal) = choice.as_ref().and_then(NavigationIconChoice::refusal) {
            return Err(refusal);
        }
        let navigation = &snapshot.navigation;
        let current = match target {
            NavigationIconTarget::Project { project_id } => navigation
                .projects
                .iter()
                .any(|project| project.project_id == *project_id)
                .then(|| self.projects.get(project_id)),
            NavigationIconTarget::Workspace { workspace_id } => navigation
                .workspaces
                .iter()
                .any(|workspace| workspace.workspace_id == *workspace_id)
                .then(|| self.workspaces.get(workspace_id)),
        }
        .ok_or(NavigationIconsFailure::NotFound)?;
        if current == choice.as_ref() {
            return Ok(self.revision);
        }
        // Only a picture counts against the Session's bound, and the one it replaces does not.
        let added = choice.as_ref().map_or(0, NavigationIconChoice::image_bytes);
        let replaced = current.map_or(0, NavigationIconChoice::image_bytes);
        if added > 0 && self.image_bytes() - replaced + added > MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES
        {
            return Err(NavigationIconsFailure::Full);
        }
        match (target, choice) {
            (NavigationIconTarget::Project { project_id }, Some(choice)) => {
                self.projects.insert(project_id.clone(), choice);
            }
            (NavigationIconTarget::Project { project_id }, None) => {
                self.projects.remove(project_id);
            }
            (NavigationIconTarget::Workspace { workspace_id }, Some(choice)) => {
                self.workspaces.insert(workspace_id.clone(), choice);
            }
            (NavigationIconTarget::Workspace { workspace_id }, None) => {
                self.workspaces.remove(workspace_id);
            }
        }
        self.advance();
        Ok(self.revision)
    }

    /// Takes the choices a record kept in place of every choice held: those the Server keeps now,
    /// of Projects and Workspaces `snapshot` holds, with pictures up to the Session's bound. Says
    /// whether every row was taken, so a record that held more is written again.
    fn restore(
        &mut self,
        snapshot: &Snapshot,
        projects: Vec<ProjectNavigationIcon>,
        workspaces: Vec<WorkspaceNavigationIcon>,
    ) -> bool {
        let offered = projects.len() + workspaces.len();
        let mut images = 0_usize;
        let mut keeps = |choice: &NavigationIconChoice| {
            let total = images.saturating_add(choice.image_bytes());
            let kept = !choice.is_empty()
                && choice.refusal().is_none()
                && total <= MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES;
            if kept {
                images = total;
            }
            kept
        };
        self.projects = projects
            .into_iter()
            .filter(|row| keeps(&row.choice))
            .map(|row| (row.project_id, row.choice))
            .collect();
        self.workspaces = workspaces
            .into_iter()
            .filter(|row| keeps(&row.choice))
            .map(|row| (row.workspace_id, row.choice))
            .collect();
        self.advance();
        self.settled = None;
        self.settle(snapshot);
        self.projects.len() + self.workspaces.len() == offered
    }
}

impl WorkbenchAuthority {
    /// Drops the icon choices of Projects and Workspaces the Session no longer holds. Says whether
    /// a choice went, so the caller tells the choices' followers; it costs one comparison while
    /// the Workbench revision stands.
    pub fn settle_navigation_icons(&mut self) -> bool {
        self.navigation_icons.settle(self.projection.snapshot())
    }

    /// Every icon choice as it stands. A caller settles first.
    #[must_use]
    pub fn navigation_icons(&self) -> WorkbenchNavigationIcons {
        self.navigation_icons.document()
    }

    /// The revision of the icon choices, which advances on any change of them.
    #[must_use]
    pub fn navigation_icons_revision(&self) -> u64 {
        self.navigation_icons.revision
    }

    /// Keeps `choice` as the icon of `target` in place of the one it has, or removes that one for
    /// `None` and for a choice of nothing. Answers the revision of the choices that hold it. A
    /// refusal names why and changes nothing: a Project or Workspace the Session does not hold, a
    /// choice the Server does not keep, or a picture past its own bound or the Session's.
    pub fn choose_navigation_icon(
        &mut self,
        target: &NavigationIconTarget,
        choice: Option<NavigationIconChoice>,
    ) -> Result<WorkbenchRevision, NavigationIconsFailure> {
        let snapshot = self.projection.snapshot();
        self.navigation_icons.settle(snapshot);
        self.navigation_icons
            .choose(snapshot, target, choice)
            .map(WorkbenchRevision::new)
    }

    /// Takes the icon choices the Session's record kept, once the checkpoint restored the
    /// Workbench they belong to. Says whether every row was taken; a row is left out when the
    /// Server keeps no such choice now or the Session no longer holds its Project or Workspace.
    pub fn restore_navigation_icons(
        &mut self,
        projects: Vec<ProjectNavigationIcon>,
        workspaces: Vec<WorkspaceNavigationIcon>,
    ) -> bool {
        self.navigation_icons
            .restore(self.projection.snapshot(), projects, workspaces)
    }
}
