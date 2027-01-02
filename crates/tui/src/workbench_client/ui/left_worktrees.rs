//! What the Workspace that the person closed last left on disk. Close ends at once; where worktrees
//! stay behind, the status line then offers for a while to open them again or to delete them. The
//! window Client offers the same, by the same rules, in its `useWorkbenchLeftWorktrees`.

use super::held_intent::{HeldIntent, Reopened};
use super::{
    ClientActionDisposition, OperationDeadlines, WorkbenchClientNotice, WorkbenchClientUi,
};
use crate::client_actions::ProjectFolder;
use crate::localization::LeftWorktreesAnswer;
use crate::tui_capabilities::Capability;
use crate::workbench_state::workspace_setup::quick::{QuickPlace, QuickWorkspaceRequest};
use crate::workbench_state::worktree_launch::Removal;
use crate::workbench_state::worktree_launch::addressed::AddressedWorktreeSource;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    Snapshot, SurveyedRepository, WorkbenchDirectoryPath, WorkbenchRequestId, WorkbenchWorkspaceId,
    same_directory_spelling,
};
use std::time::Duration;

/// Time to notice the offer and decide.
const STANDS: Duration = Duration::from_secs(12);

#[derive(Default)]
pub(super) struct LeftWorktrees {
    /// The completed close that was looked at last.
    seen: Option<WorkbenchRequestId>,
    closed: Option<Closed>,
    /// Whether the last frame showed the offer.
    shown: bool,
}

/// The Workspace that the person closed last, as long as what it left may be offered.
struct Closed {
    addressed: AddressedWorktreeSource,
    again: Reopened,
    stage: Stage,
}

enum Stage {
    /// Its folder is to be read.
    Looking,
    Offered {
        files: Removal,
        /// Since when the person has the offer in front of them.
        since: Option<Instant>,
    },
    /// The question about its files, or their deletion, has the worktree surface.
    Deleting,
}

impl LeftWorktrees {
    /// When the offer leaves by itself.
    pub(super) fn wake(&self) -> Option<Instant> {
        match self.closed.as_ref()?.stage {
            Stage::Offered { since, .. } => Some(since? + STANDS),
            Stage::Looking | Stage::Deleting => None,
        }
    }

    /// Takes the offer away; false where none stands.
    pub(super) fn end(&mut self) -> bool {
        self.offered().is_some() && self.closed.take().is_some()
    }

    fn stage(&mut self, stage: Stage) {
        if let Some(closed) = &mut self.closed {
            closed.stage = stage;
        }
    }

    fn offered(&self) -> Option<(&Closed, &Removal)> {
        let closed = self.closed.as_ref()?;
        match &closed.stage {
            Stage::Offered { files, .. } => Some((closed, files)),
            Stage::Looking | Stage::Deleting => None,
        }
    }

    /// Its time counts only while the offer is `in_front` of the person, and starts anew once they
    /// have it back.
    fn count(&mut self, in_front: bool, now: Instant) {
        if let Some(Closed {
            stage: Stage::Offered { since, .. },
            ..
        }) = &mut self.closed
        {
            *since = in_front.then(|| since.unwrap_or(now));
        }
    }
}

impl Closed {
    /// The Workspace `id` as `snapshot` held it when its close was asked for; none where it had no
    /// folder on this computer, which alone is read.
    fn of(snapshot: &Snapshot, id: &WorkbenchWorkspaceId) -> Option<Self> {
        let workspace = snapshot.navigation.workspace(id)?;
        let directory = snapshot
            .navigation
            .workspace_directory(id)
            .filter(|directory| directory.machine.is_none())?;
        Some(Self {
            addressed: AddressedWorktreeSource::capture(snapshot, id)?,
            again: Reopened {
                folder: directory.path.clone(),
                project: workspace.project_id.clone(),
                name: (!workspace.automatic_label).then(|| workspace.label.clone()),
            },
            stage: Stage::Looking,
        })
    }

    /// Whether another Workspace has its folder, or a worktree that it left there.
    fn opened(&self, snapshot: &Snapshot) -> bool {
        let navigation = &snapshot.navigation;
        let worktrees = match &self.stage {
            Stage::Offered { files, .. } => files.worktrees.as_slice(),
            Stage::Looking | Stage::Deleting => &[],
        };
        navigation
            .workspaces
            .iter()
            .filter(|workspace| workspace.workspace_id != *self.addressed.workspace_id())
            .filter_map(|workspace| navigation.workspace_directory(&workspace.workspace_id))
            .filter(|directory| directory.machine.is_none())
            .any(|directory| {
                worktrees
                    .iter()
                    .map(|worktree| &worktree.path)
                    .chain([&self.again.folder])
                    .any(|path| same_directory_spelling(path.as_str(), directory.path.as_str()))
            })
    }
}

impl WorkbenchClientUi {
    /// The name of the closed Workspace, while the status line offers what it left.
    pub(super) fn left_worktrees_line(&self) -> Option<&str> {
        if self.retirement.is_some() {
            return None;
        }
        let (closed, _) = self.left_worktrees.offered()?;
        Some(closed.addressed.label())
    }

    /// The folder that is to be read for the offer, and the closed Workspace that had it.
    pub(super) fn left_folder_wanted(
        &self,
    ) -> Option<(&AddressedWorktreeSource, &WorkbenchDirectoryPath)> {
        let closed = self.left_worktrees.closed.as_ref()?;
        // A Workspace that is being made may be the one that opens the folder again.
        let made = self.reopening_held()
            || self
                .state
                .as_ref()
                .is_some_and(|state| state.setup_blocks_structure());
        (matches!(closed.stage, Stage::Looking) && !made)
            .then_some((&closed.addressed, &closed.again.folder))
    }

    /// What the Server `found` in `folder`; `None` when it did not say.
    pub(super) fn settle_left_folder(
        &mut self,
        folder: &WorkbenchDirectoryPath,
        found: Option<&[SurveyedRepository]>,
    ) -> bool {
        if self
            .left_folder_wanted()
            .is_none_or(|(_, wanted)| wanted != folder)
        {
            return false;
        }
        let Some(closed) = &mut self.left_worktrees.closed else {
            return false;
        };
        let Some(files) = found.and_then(|found| Removal::left(&closed.addressed, found)) else {
            self.left_worktrees.closed = None;
            return false;
        };
        closed.stage = Stage::Offered { files, since: None };
        // The offer says too that the Workspace is closed.
        if let Some(state) = &mut self.state {
            state.retire_closed_workspace_close_notice();
        }
        true
    }

    /// Records whether the frame just painted `shown` the offer.
    pub(super) fn after_left_worktrees_draw(&mut self, shown: bool) {
        self.left_worktrees.shown = shown;
        self.count_left_worktrees();
    }

    fn count_left_worktrees(&mut self) {
        let in_front = self.left_worktrees.shown && self.host_focus() != Some(false);
        self.left_worktrees.count(in_front, self.clock.now());
    }

    /// Looks at a close of the person's own that completed, and takes the offer away once nothing is
    /// to be offered any more. Reports whether the status line changes.
    pub(super) fn drive_left_worktrees(&mut self) -> bool {
        let before = self.left_worktrees_line().is_some();
        self.count_left_worktrees();
        let Some(state) = &self.state else {
            return false;
        };
        if let Some((request, workspace, asked_on)) = state.completed_close()
            && self.left_worktrees.seen.as_ref() != Some(request)
        {
            let offers =
                self.capabilities.supports(Capability::Worktrees) && self.worktrees.serves_sets();
            self.left_worktrees.closed = workspace
                .filter(|_| offers)
                .and_then(|workspace| Closed::of(asked_on.canonical_snapshot(), workspace));
            self.left_worktrees.seen = Some(request.clone());
        }
        if let Some(closed) = &mut self.left_worktrees.closed {
            let snapshot = state.cache().canonical_snapshot();
            let ended = match &closed.stage {
                Stage::Looking => false,
                Stage::Offered { since, .. } => {
                    since.is_some_and(|since| self.clock.now() >= since + STANDS)
                }
                Stage::Deleting => match self.worktrees.launcher.deletion_ended() {
                    Some(true) => true,
                    // What is left is offered again.
                    Some(false) => {
                        closed.stage = Stage::Looking;
                        false
                    }
                    None => false,
                },
            };
            if ended
                || snapshot.session_id != *closed.addressed.cache.session_id()
                || closed.opened(snapshot)
            {
                self.left_worktrees.closed = None;
            }
        }
        before != self.left_worktrees_line().is_some()
    }

    /// Runs what the person chose to do with what is offered.
    pub(super) fn answer_left_worktrees(
        &mut self,
        answer: LeftWorktreesAnswer,
    ) -> ClientActionDisposition {
        let Some((closed, files)) = self.left_worktrees.offered() else {
            return ClientActionDisposition::KeepNavigator;
        };
        match answer {
            LeftWorktreesAnswer::Keep => {
                self.left_worktrees.end();
                ClientActionDisposition::KeepNavigator
            }
            LeftWorktreesAnswer::Reopen => {
                let again = closed.again.clone();
                // Until the Workspace is there, what is left is offered again.
                self.left_worktrees.stage(Stage::Looking);
                self.reopen_workspace(again)
            }
            LeftWorktreesAnswer::Delete => {
                let (addressed, files) = (closed.addressed.clone(), files.clone());
                self.ask_left_deletion(addressed, files)
            }
        }
    }

    /// Opens the folder of a closed Workspace as a Workspace again. What only a background read or a
    /// landing switch keeps waiting goes out once that settled.
    pub(super) fn reopen_workspace(&mut self, again: Reopened) -> ClientActionDisposition {
        if self.settling_for_user_action() {
            self.hold_intent(HeldIntent::ReopenWorkspace(Box::new(again)));
            return ClientActionDisposition::DismissNavigator;
        }
        let request = self.reopening(again);
        if request.is_some() && self.request_quick_workspace_for(request) {
            return ClientActionDisposition::LayoutChanged;
        }
        self.note_left_worktrees_busy();
        ClientActionDisposition::KeepNavigator
    }

    fn reopening(&self, again: Reopened) -> Option<QuickWorkspaceRequest> {
        let state = self.state.as_ref()?;
        let deadlines = OperationDeadlines::from_sample(self.clock.now())?;
        let project = again.project.and_then(|id| {
            let mut projects = state.cache().projects().iter();
            projects.find(|project| project.project_id == id)
        });
        let place = QuickPlace::Folder(ProjectFolder {
            path: again.folder,
            machine: None,
        });
        QuickWorkspaceRequest::capture(state, project, Some(place), deadlines.total())
            .map(|request| request.named(again.name))
    }

    fn ask_left_deletion(
        &mut self,
        addressed: AddressedWorktreeSource,
        files: Removal,
    ) -> ClientActionDisposition {
        if let Some(held) = self.worktree_surface_held() {
            return held;
        }
        let now = self.clock.now();
        let asked = self.state.as_ref().is_some_and(|state| {
            let snapshot = state.cache().canonical_snapshot();
            self.worktrees.ask_deletion(snapshot, addressed, files, now)
        });
        if !asked {
            self.note_left_worktrees_busy();
            return ClientActionDisposition::KeepNavigator;
        }
        self.left_worktrees.stage(Stage::Deleting);
        ClientActionDisposition::DismissNavigator
    }

    fn note_left_worktrees_busy(&mut self) {
        if let Some(state) = &mut self.state {
            state.set_notice(WorkbenchClientNotice::LocalBusy);
        }
    }
}

#[cfg(test)]
mod tests;
