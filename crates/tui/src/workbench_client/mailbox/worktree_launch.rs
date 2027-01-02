//! Worktree source preparation shares the existing refresh fence and UI settlement.
use super::MailboxClock;
use super::{AdmissionError, CommandMailbox, RefreshPurpose};
use crate::workbench_state::worktree_launch::{Launcher, Survey, WorktreeNotice, WorktreeToken};
use crate::workbench_state::{OperationDeadlines, WorkbenchClientState};
impl CommandMailbox {
    /// Opens the form of a new branch and reads where the focused Panel stands. `survey` is what a
    /// menu found around its Workspace; `agent` starts in the new Workspace's first shell.
    pub(in crate::workbench_client) fn try_enqueue_worktree_preparation_for(
        &self,
        canonical: &mut WorkbenchClientState,
        launcher: &mut Launcher,
        survey: Option<Box<Survey>>,
        agent: Option<&'static str>,
        deadlines: OperationDeadlines,
        clock: &dyn MailboxClock,
    ) -> bool {
        let Some((state, _)) = self.lock_before(deadlines.forward_cutoff(), clock) else {
            return false;
        };
        if clock.now() >= deadlines.forward_cutoff() {
            return false;
        }
        let mut owners = (canonical, launcher);
        self.try_enqueue_refresh_intent_for(
            state,
            &mut owners,
            deadlines.total(),
            Some(deadlines),
            |(canonical, launcher), generation| {
                let preparation = canonical
                    .worktree_preparation(generation, WorktreeToken(0), deadlines)
                    .ok_or(())?
                    .starting(agent);
                if !launcher.open(preparation, survey) {
                    return Err(());
                }
                let preparation = launcher.preparation().cloned().ok_or(())?;
                if !canonical.start_pending_refresh(generation) {
                    launcher.fail(WorktreeNotice::Busy);
                    return Err(());
                }
                Ok(RefreshPurpose::Worktree(Box::new(preparation)))
            },
            |(_, launcher), result: &Result<u64, AdmissionError<()>>| {
                if result.is_err() {
                    launcher.fail(WorktreeNotice::Busy);
                }
            },
        )
        .is_ok()
    }
}
