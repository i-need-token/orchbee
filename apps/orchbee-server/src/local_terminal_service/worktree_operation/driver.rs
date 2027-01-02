//! Drives one retained Worktree operation across Git effects, Workspace association, close,
//! and restoration phases with explicit partial outcomes. Each phase can be taken again, after a
//! failure or on the Worker that takes the place of one that ended: the Worker's jobs find what an
//! earlier attempt did and finish it. The canonical ledger has another owner.

use super::LocalTerminalService;
use crate::worker_obcn_carrier::WorkerRequestHandle;
use orchbee_capability_node_protocol::{
    AbsoluteCwd, GitReference, WorktreeCheckoutSelector, WorktreeMutation,
};
use orchbee_server::WorktreeOperationPlan;
use orchbee_workbench_protocol::{
    WorkbenchDirectoryPath, WorkbenchRequestId, WorktreeCheckoutFacts,
    WorktreeGitError as GitError, WorktreeIntent, WorktreeOperationFailure as Failure,
    WorktreeOperationPhase as Phase, WorktreeOperationStatus as Status, WorktreeSelector,
    WorktreeWorkspaceDisposition,
};
use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};
mod creation;
mod git;
mod removal;
mod restoration;
mod setup;
mod workspace;

/// How long the steps between the Git jobs may take, such as closing the Workspace.
const STEPS_BUDGET: Duration = Duration::from_secs(120);
/// How long the Server may take to start a Worker again before the operation fails.
const WORKER_REPLACEMENT_BUDGET: Duration = Duration::from_secs(30);
/// How often one attempt goes on with another Worker.
const MAXIMUM_WORKER_REPLACEMENTS: u32 = 3;

pub(super) fn run(
    service: &LocalTerminalService,
    plan: &mut WorktreeOperationPlan,
    stop: &AtomicBool,
) {
    let mut driver = Driver {
        service,
        plan,
        stop,
        creation: None,
        began_close: false,
        deadline: Instant::now() + STEPS_BUDGET,
    };
    let status = match driver.execute() {
        Ok(status) => status,
        Err(reason) => {
            let resumable = driver
                .plan
                .progress
                .restoration
                .as_ref()
                .is_none_or(|receipt| receipt.unknown == 0
                    && !matches!(receipt.failure, Some(Failure::LaunchRequestTooLarge {})))
                && !matches!(
                    reason,
                    Failure::LaunchRequestTooLarge {}
                        | Failure::PhysicalUnknown {}
                        | Failure::SessionStopping {}
                        | Failure::Internal {}
                        | Failure::SourceChanged {}
                )
                // The Worker already settles whatever a removal can leave, so a checkout it still
                // cannot find would fail every later attempt the same way.
                && !(driver.plan.intent.removal().is_some()
                    && matches!(reason, Failure::Git {
                        error: GitError::CheckoutNotFound,
                        ..
                    }));
            Status::Failed {
                reason,
                progress: driver.plan.progress.clone(),
                resumable,
            }
        }
    };
    // A reused Workspace has the terminals it had, and its checkout was set up before, unless this
    // create added it to the others of that Workspace's folder.
    let set_up = match &status {
        Status::Opened { reused, .. } => !reused || driver.is_together(),
        Status::Pending { .. }
        | Status::Removed { .. }
        | Status::Deleted { .. }
        | Status::Failed { .. } => false,
    };
    let published = service
        .coordinator
        .lock()
        .ok()
        .is_some_and(|mut coordinator| {
            coordinator
                .worktree_authority()
                .is_some_and(|authority| authority.publish_worktree_operation(driver.plan, status))
        });
    // Publish the final receipt first. Setup owns a separate Tab and never changes the Git
    // outcome, even if the Worker disappears or a command fails.
    if published && set_up {
        driver.start_setup();
    }
}
struct Driver<'a> {
    service: &'a LocalTerminalService,
    plan: &'a mut WorktreeOperationPlan,
    stop: &'a AtomicBool,
    /// What a create makes, from its first phase on.
    creation: Option<creation::Creation>,
    /// Whether this attempt began the Workspace's Close itself.
    began_close: bool,
    /// The end of `STEPS_BUDGET`, which a Git job and the wait for a Worker put off.
    deadline: Instant,
}
impl Driver<'_> {
    fn matches_worker(&self, handle: &WorkerRequestHandle) -> bool {
        crate::local_terminal_service::worker_identity(Some(handle)).is_some_and(
            |(id, generation)| {
                generation == self.plan.worker_generation && id == self.plan.source.worker_id
            },
        )
    }

    fn execute(&mut self) -> Result<Status, Failure> {
        let mut replacements = 0;
        loop {
            match self.phases() {
                // A Worker takes its jobs with it when it ends, so the phase begins again.
                Err(Failure::WorkerUnavailable {})
                    if replacements < MAXIMUM_WORKER_REPLACEMENTS =>
                {
                    self.next_worker()?;
                    // The Close may have stopped with the Worker that ended its terminals.
                    self.began_close = false;
                    replacements += 1;
                }
                result => return result,
            }
        }
    }

    fn phases(&mut self) -> Result<Status, Failure> {
        loop {
            self.check()?;
            match self.plan.phase {
                Phase::ObservingSource => {
                    if matches!(self.plan.intent, WorktreeIntent::Create { .. }) {
                        self.plan_creation()?;
                        self.advance(Phase::Creating)?;
                    } else {
                        let source = self.checkout_job(WorktreeMutation::InspectSource)?;
                        self.associate_source(source)?;
                        self.advance(Phase::Opening)?;
                    }
                }
                Phase::Creating => {
                    self.create()?;
                    self.advance(Phase::Attaching)?;
                }
                Phase::Opening => {
                    self.recheck_source()?;
                    let selector = match &self.plan.intent {
                        WorktreeIntent::Open { selector, .. } => match selector {
                            WorktreeSelector::Path { path } => {
                                WorktreeCheckoutSelector::Path(absolute(path)?)
                            }
                            WorktreeSelector::Branch { branch } => {
                                WorktreeCheckoutSelector::Branch(reference(branch.as_str())?)
                            }
                        },
                        WorktreeIntent::Create { .. }
                        | WorktreeIntent::Remove { .. }
                        | WorktreeIntent::Delete { .. } => {
                            return Err(Failure::Internal {});
                        }
                    };
                    let checkout = self.checkout_job(WorktreeMutation::Open(selector))?;
                    if let Some(previous) = &self.plan.progress.checkout
                        && previous.common_directory != checkout.common_directory
                    {
                        return Err(Failure::SourceChanged {});
                    }
                    self.observed(checkout);
                    self.advance(Phase::Attaching)?;
                }
                Phase::Attaching => return self.attach(),
                Phase::InspectingRemove => {
                    self.inspect_removals()?;
                    match self.plan.progress.workspace {
                        // None has to close, or it did.
                        WorktreeWorkspaceDisposition::Unassociated {}
                        | WorktreeWorkspaceDisposition::Closed { .. } => {
                            self.advance(Phase::Removing)?;
                        }
                        WorktreeWorkspaceDisposition::Closing { .. } => {
                            self.advance(Phase::Closing)?;
                        }
                        WorktreeWorkspaceDisposition::Open { .. } => {
                            self.begin_close()?;
                            self.advance(Phase::Closing)?;
                        }
                    }
                }
                Phase::Closing => {
                    self.wait_close(true)?;
                    self.advance(Phase::Removing)?;
                }
                Phase::Removing => return self.remove(),
            }
        }
    }
    fn check(&self) -> Result<(), Failure> {
        if self.stop.load(Ordering::Acquire) {
            return Err(Failure::SessionStopping {});
        }
        if Instant::now() >= self.deadline {
            return Err(Failure::CloseIncomplete {});
        }
        Ok(())
    }
    fn observed(&mut self, checkout: WorktreeCheckoutFacts) {
        self.plan.progress.path = Some(checkout.path.clone());
        self.plan.progress.checkout = Some(checkout);
    }
    /// Whether the operation is a create of several repositories' worktrees in one folder.
    fn is_together(&self) -> bool {
        self.creation
            .as_ref()
            .is_some_and(|creation| creation.folder.is_some())
    }
    fn advance(&mut self, phase: Phase) -> Result<(), Failure> {
        self.plan.phase = phase;
        let status = Status::Pending {
            phase,
            progress: self.plan.progress.clone(),
        };
        let mut coordinator = self
            .service
            .coordinator
            .lock()
            .map_err(|_| Failure::Internal {})?;
        if !coordinator
            .worktree_authority()
            .ok_or(Failure::Internal {})?
            .publish_worktree_operation(self.plan, status)
        {
            return Err(Failure::Internal {});
        }
        Ok(())
    }
}
fn absolute(path: &WorkbenchDirectoryPath) -> Result<AbsoluteCwd, Failure> {
    AbsoluteCwd::new(path.as_str()).map_err(|_| Failure::Internal {})
}
fn reference(value: &str) -> Result<GitReference, Failure> {
    GitReference::new(value).map_err(|_| Failure::Internal {})
}
fn identity() -> Result<WorkbenchRequestId, Failure> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).map_err(|_| Failure::Internal {})?;
    WorkbenchRequestId::parse(&format!("{:032x}", u128::from_be_bytes(bytes)))
        .map_err(|_| Failure::Internal {})
}
