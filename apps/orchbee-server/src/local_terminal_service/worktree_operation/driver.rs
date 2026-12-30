//! Drives one retained Worktree operation across Git effects, Workspace association, close,
//! and restoration phases with explicit partial outcomes. Each phase can be taken again, after a
//! failure or on the Worker that takes the place of one that ended: the Worker's jobs find what an
//! earlier attempt did and finish it. The canonical ledger has another owner.

use super::LocalTerminalService;
use crate::worker_obcn_carrier::WorkerRequestHandle;
use orchbee_capability_node_protocol::{
    AbsoluteCwd, GitObjectId, GitReference, WorktreeBranchDeletion,
    WorktreeBranchDeletionOutcome as Branch, WorktreeCheckoutSelector, WorktreeMutation,
};
use orchbee_server::WorktreeOperationPlan;
use orchbee_workbench_protocol::{
    WorkbenchDirectoryPath, WorkbenchRequestId, WorktreeBranchOutcome, WorktreeCheckoutFacts,
    WorktreeGitEffect, WorktreeGitError as GitError, WorktreeIntent,
    WorktreeOperationFailure as Failure, WorktreeOperationPhase as Phase,
    WorktreeOperationStatus as Status, WorktreePathPattern, WorktreeReference, WorktreeSelector,
    WorktreeWorkspaceDisposition,
};
use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};
mod git;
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
        repository: None,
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
                && !(matches!(driver.plan.intent, WorktreeIntent::Remove { .. })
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
    let fresh = matches!(&status, Status::Opened { reused: false, .. });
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
    if published && fresh {
        driver.start_setup();
    }
}
struct Driver<'a> {
    service: &'a LocalTerminalService,
    plan: &'a mut WorktreeOperationPlan,
    stop: &'a AtomicBool,
    /// Captured only for a Create; opening an existing checkout cannot authorize a setup launch.
    repository: Option<setup::Repository>,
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
                    let source = self.checkout_job(WorktreeMutation::InspectSource)?;
                    self.associate_source(source.clone())?;
                    if matches!(self.plan.intent, WorktreeIntent::Create { .. }) {
                        self.repository = setup::repository(self.service, &source);
                        let (branch, _, path) = self.create_operands(Some(&source))?;
                        let _checked_branch = branch;
                        self.plan.progress.path = Some(path);
                        // What an earlier attempt checked out is observed again.
                        self.plan.progress.checkout = None;
                        self.advance(Phase::Creating)?;
                    } else {
                        self.advance(Phase::Opening)?;
                    }
                }
                Phase::Creating => {
                    self.recheck_source()?;
                    let (branch, base, path) = self.create_operands(None)?;
                    let checkout = self.checkout_job(WorktreeMutation::Create {
                        path: absolute(&path)?,
                        branch,
                        base: base.reference,
                        base_optional: base.optional,
                        repeated: self.plan.progress.git_effect != WorktreeGitEffect::None,
                    })?;
                    self.plan.progress.git_effect = WorktreeGitEffect::Changed;
                    self.observed(checkout);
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
                        WorktreeIntent::Create { .. } | WorktreeIntent::Remove { .. } => {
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
                    match self.inspect_removal() {
                        Ok(checkout) => self.inspected_for_removal(checkout)?,
                        // Something else had Git forget the worktree since this operation saw it.
                        // Once the Close began, the Worker's Remove settles or refuses what is
                        // left of its folder.
                        Err(Failure::Git {
                            error: GitError::CheckoutNotFound,
                            ..
                        }) if self.plan.progress.checkout.is_some()
                            && matches!(
                                self.plan.progress.workspace,
                                WorktreeWorkspaceDisposition::Closing { .. }
                                    | WorktreeWorkspaceDisposition::Closed { .. }
                            ) => {}
                        Err(reason) => return Err(reason),
                    }
                    if matches!(
                        self.plan.progress.workspace,
                        WorktreeWorkspaceDisposition::Closed { .. }
                    ) {
                        self.advance(Phase::Removing)?;
                    } else if matches!(
                        self.plan.progress.workspace,
                        WorktreeWorkspaceDisposition::Closing { .. }
                    ) {
                        self.advance(Phase::Closing)?;
                    } else {
                        self.begin_close()?;
                        self.advance(Phase::Closing)?;
                    }
                }
                Phase::Closing => {
                    self.wait_close(true)?;
                    self.advance(Phase::Removing)?;
                }
                Phase::Removing => {
                    if self.plan.removal_complete {
                        self.wait_close(false)?;
                        let WorktreeIntent::Remove { workspace_id, .. } = &self.plan.intent else {
                            return Err(Failure::Internal {});
                        };
                        return Ok(Status::Removed {
                            path: self
                                .plan
                                .progress
                                .path
                                .clone()
                                .ok_or(Failure::Internal {})?,
                            workspace_id: workspace_id.clone(),
                            branch: self.plan.removed_branch.clone(),
                        });
                    }
                    self.require_exclusive_checkout()?;
                    let checkout = self
                        .plan
                        .progress
                        .checkout
                        .clone()
                        .ok_or(Failure::Internal {})?;
                    let WorktreeIntent::Remove {
                        force,
                        workspace_id,
                        delete_branch,
                        ..
                    } = &self.plan.intent
                    else {
                        return Err(Failure::Internal {});
                    };
                    let workspace_id = workspace_id.clone();
                    let delete_branch = delete_branch
                        .as_ref()
                        .map(|deletion| {
                            Ok::<_, Failure>(WorktreeBranchDeletion {
                                branch: reference(deletion.branch.as_str())?,
                                tip: GitObjectId::new(deletion.tip.as_str())
                                    .map_err(|_| Failure::Internal {})?,
                            })
                        })
                        .transpose()?;
                    let requested = delete_branch.is_some();
                    let mutation = WorktreeMutation::Remove {
                        path: absolute(&checkout.path)?,
                        expected_common_directory: absolute(&checkout.common_directory)?,
                        force: *force,
                        delete_branch,
                    };
                    let removed = match self.job(mutation) {
                        Ok(completion) => completion,
                        Err(reason) => {
                            if matches!(reason, Failure::Git { .. } | Failure::FileInUse { .. }) {
                                self.restore_failed_remove();
                            }
                            return Err(reason);
                        }
                    };
                    match removed {
                        orchbee_capability_node_protocol::WorktreeMutationCompletion::Removed {
                            path,
                            branch,
                        } => {
                            let path = WorkbenchDirectoryPath::parse(path.as_str())
                                .map_err(|_| Failure::Internal {})?;
                            if path != checkout.path {
                                self.plan.progress.git_effect = WorktreeGitEffect::MayHaveChanged;
                                return Err(Failure::PhysicalUnknown {});
                            }
                            self.plan.progress.git_effect = WorktreeGitEffect::Changed;
                            // The checkout is gone either way; a Worker that left out the
                            // requested branch's outcome proved nothing about it.
                            let branch = requested.then_some(match branch {
                                Some(Branch::Deleted) => WorktreeBranchOutcome::Deleted {},
                                Some(Branch::Moved) => WorktreeBranchOutcome::Moved {},
                                Some(Branch::Failed { diagnostics }) => {
                                    WorktreeBranchOutcome::Failed { diagnostics }
                                }
                                Some(Branch::Unknown) | None => WorktreeBranchOutcome::Unknown {},
                            });
                            if !self
                                .service
                                .coordinator
                                .lock()
                                .map_err(|_| Failure::Internal {})?
                                .worktree_authority()
                                .ok_or(Failure::Internal {})?
                                .complete_worktree_removal(self.plan, branch.clone())
                            {
                                return Err(Failure::Internal {});
                            }
                            self.service.close_maintenance.notify();
                            self.wait_close(false)?;
                            return Ok(Status::Removed {
                                path,
                                workspace_id,
                                branch,
                            });
                        }
                        orchbee_capability_node_protocol::WorktreeMutationCompletion::Checkout(
                            ..,
                        )
                        | orchbee_capability_node_protocol::WorktreeMutationCompletion::Failed(
                            ..,
                        ) => return Err(Failure::Internal {}),
                    }
                }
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
    /// Retains a registered checkout's facts and applies the dirty guard before any close.
    fn inspected_for_removal(&mut self, checkout: WorktreeCheckoutFacts) -> Result<(), Failure> {
        if let Some(previous) = &self.plan.progress.checkout
            && previous.common_directory != checkout.common_directory
        {
            return Err(Failure::SourceChanged {});
        }
        if matches!(
            self.plan.progress.workspace,
            WorktreeWorkspaceDisposition::Open { .. }
        ) {
            // The repository is still known then when a removal has taken the checkout's `.git`.
            self.associate_source(checkout.clone())?;
        }
        self.observed(checkout);
        let WorktreeIntent::Remove { force, .. } = self.plan.intent else {
            return Err(Failure::Internal {});
        };
        if !force
            && self
                .plan
                .progress
                .checkout
                .as_ref()
                .is_some_and(|checkout| checkout.dirty)
        {
            return Err(Failure::Git {
                stage: orchbee_workbench_protocol::WorktreeGitStage::DirtyCheck,
                error: GitError::Dirty,
                status: None,
                diagnostics: vec![],
            });
        }
        Ok(())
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
    fn create_operands(
        &self,
        source: Option<&WorktreeCheckoutFacts>,
    ) -> Result<(GitReference, Base, WorkbenchDirectoryPath), Failure> {
        let WorktreeIntent::Create {
            branch, base, path, ..
        } = &self.plan.intent
        else {
            return Err(Failure::Internal {});
        };
        let branch = branch.as_ref().map_or_else(
            || format!("worktree/{}", self.plan.operation_id.as_str()),
            |branch| branch.as_str().to_owned(),
        );
        // A create without a path of its own goes where its repository's own rule puts it, else
        // the Session's `worktrees.path`, resolved once from the source and kept in progress for
        // every later step.
        let path = path
            .clone()
            .or_else(|| self.plan.progress.path.clone())
            .or_else(|| {
                let own = self.repository.as_ref();
                let pattern = own
                    .and_then(|repository| repository.defaults.destination.clone())
                    .or_else(|| {
                        self.service
                            .configuration
                            .with_settings(|settings| settings.worktree_destination.clone())
                    })
                    .unwrap_or_else(WorktreePathPattern::default_pattern);
                pattern.resolve(&source?.repository_root, &branch).ok()
            })
            .ok_or(Failure::Internal {})?;
        Ok((reference(&branch)?, self.create_base(base.as_ref())?, path))
    }
    /// Where a new branch starts: the base the create names, else its repository's own, else
    /// `worktrees.base`, which a repository may lack.
    fn create_base(&self, named: Option<&WorktreeReference>) -> Result<Base, Failure> {
        let named = named.or_else(|| self.repository.as_ref()?.defaults.settings.base.as_ref());
        if let Some(named) = named {
            return Ok(Base {
                reference: reference(named.as_str())?,
                optional: false,
            });
        }
        let every = self
            .service
            .configuration
            .with_settings(|settings| settings.worktree_base.clone())
            .flatten();
        Ok(Base {
            reference: reference(every.as_ref().map_or("HEAD", WorktreeReference::as_str))?,
            optional: every.is_some(),
        })
    }
}
/// A create's base, and whether a repository without it starts at `HEAD`.
struct Base {
    reference: GitReference,
    optional: bool,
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
