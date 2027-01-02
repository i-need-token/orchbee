//! Admits, polls, and settles retained generation-fenced Worker Git mutations while preserving
//! physical effect and failure distinctions. A job runs as long as its Worker answers for it; the
//! Worker ends a Git that stands still. It performs no Git command locally.

use super::{Driver, WORKER_REPLACEMENT_BUDGET, absolute};
use crate::worker_obcn_carrier::{
    WorkerOperationRequest, WorkerOperationResult, WorkerRequestError, WorkerRequestHandle,
};
use orchbee_capability_node_protocol::{
    OperationId, WorkerGeneration, WorkerId, WorktreeCheckout, WorktreeMutation,
    WorktreeMutationCompletion as Completion, WorktreeMutationEffect, WorktreeMutationFiles,
    WorktreeMutationIntent, WorktreeMutationJobAction as Action,
    WorktreeMutationOutcome as Outcome, WorktreeMutationPollOutcome as Poll,
    WorktreeMutationRequest, WorktreeMutationStartOutcome as Start,
};
use orchbee_workbench_protocol::{
    WorkbenchDirectoryPath, WorktreeCheckoutFacts, WorktreeFileCount, WorktreeGitEffect,
    WorktreeGitError, WorktreeGitStage, WorktreeOperationFailure as Failure, WorktreeReference,
};
use std::{
    sync::atomic::Ordering,
    thread,
    time::{Duration, Instant},
};

/// How long a Worker that is still in service may leave a job without any answer. One exchange
/// alone may wait half a minute on a computer that is short of memory.
const UNANSWERED_BUDGET: Duration = Duration::from_secs(120);
/// How long a job is polled often, for the many that end at once.
const QUICK_JOB: Duration = Duration::from_secs(2);
const QUICK_POLL: Duration = Duration::from_millis(50);
/// How often a longer job is polled, which is also how often a Client can see it go on.
const SLOW_POLL: Duration = Duration::from_millis(250);

impl Driver<'_> {
    pub(super) fn worker(&self) -> Result<WorkerRequestHandle, Failure> {
        let workers = self
            .service
            .workers
            .lock()
            .map_err(|_| Failure::Internal {})?;
        let handle = workers
            .request_handle()
            .ok_or(Failure::WorkerUnavailable {})?;
        if !self.matches_worker(&handle) {
            return Err(Failure::WorkerUnavailable {});
        }
        Ok(handle)
    }
    /// Waits for the Worker the Server starts in place of the one this operation ran on, and goes
    /// on with it.
    pub(super) fn next_worker(&mut self) -> Result<(), Failure> {
        let began = Instant::now();
        loop {
            if self.stop.load(Ordering::Acquire) {
                return Err(Failure::SessionStopping {});
            }
            if self.succeed_worker()? {
                self.deadline += began.elapsed();
                return Ok(());
            }
            if began.elapsed() >= WORKER_REPLACEMENT_BUDGET {
                return Err(Failure::WorkerUnavailable {});
            }
            thread::sleep(Duration::from_millis(100));
        }
    }

    /// Takes up the next generation of the operation's Worker, if it is in service.
    fn succeed_worker(&mut self) -> Result<bool, Failure> {
        let workers = self
            .service
            .workers
            .lock()
            .map_err(|_| Failure::Internal {})?;
        let handle = workers.request_handle();
        let Some((worker, generation)) =
            crate::local_terminal_service::worker_identity(handle.as_ref())
        else {
            return Ok(false);
        };
        if worker != self.plan.source.worker_id || generation == self.plan.worker_generation {
            return Ok(false);
        }
        self.service
            .coordinator
            .lock()
            .map_err(|_| Failure::Internal {})?
            .worktree_authority()
            .ok_or(Failure::Internal {})?
            .continue_worktree_operation(self.plan, generation)
            .then_some(true)
            .ok_or(Failure::Internal {})
    }

    /// Runs `mutation` in the operation's repository.
    pub(super) fn job(&mut self, mutation: WorktreeMutation) -> Result<Completion, Failure> {
        let source = match &self.plan.progress.checkout {
            // The checkout itself may be gone in part.
            Some(checkout) if self.plan.intent.removal().is_some() => {
                checkout.repository_root.clone()
            }
            _ => self.plan.source.path.clone(),
        };
        self.job_from(&source, mutation)
    }

    /// Runs `mutation` in the repository that Git finds from `source`.
    pub(super) fn job_from(
        &mut self,
        source: &WorkbenchDirectoryPath,
        mutation: WorktreeMutation,
    ) -> Result<Completion, Failure> {
        self.check()?;
        let handle = self.worker()?;
        let mutating = matches!(
            mutation,
            WorktreeMutation::Create { .. } | WorktreeMutation::Remove { .. }
        );
        let trust = self.plan.intent.trusts_repository();
        let intent = WorktreeMutationIntent::new(absolute(source)?, trust, mutation)
            .map_err(|_| Failure::Internal {})?;
        let began = Instant::now();
        let result = self.settle(&handle, intent);
        self.deadline += began.elapsed();
        self.plan.progress.files = None;
        if mutating
            && matches!(
                result,
                Err(Failure::WorkerUnavailable {}
                    | Failure::TransportUnknown {}
                    | Failure::PhysicalUnknown {}
                    | Failure::SessionStopping {})
            )
        {
            self.plan.progress.git_effect = WorktreeGitEffect::MayHaveChanged;
        }
        result
    }

    /// Starts a job and waits until it has ended or the Worker no longer answers for it.
    fn settle(
        &mut self,
        handle: &WorkerRequestHandle,
        intent: WorktreeMutationIntent,
    ) -> Result<Completion, Failure> {
        let job_id = operation()?;
        let began = Instant::now();
        let mut answered = began;
        // Whether the Worker said that it has the job. After a request without an answer it is
        // asked, and gets the job again only when it does not know it.
        let mut admitted = false;
        let mut start = true;
        loop {
            if self.stop.load(Ordering::Acquire) {
                let _ended_with_the_session = exchange(handle, Action::Cancel { job_id }, None);
                return Err(Failure::SessionStopping {});
            }
            let outcome = if start {
                exchange(handle, Action::Start(intent.clone()), Some(job_id))
            } else {
                exchange(handle, Action::Poll { job_id }, None)
            };
            let outcome = match outcome? {
                Answer::Outcome(outcome) => outcome,
                // A Worker older than the request did nothing for it.
                Answer::Declined if start => return Err(Failure::Unsupported {}),
                Answer::Declined | Answer::None => {
                    self.worker()?;
                    if answered.elapsed() >= UNANSWERED_BUDGET {
                        let _unanswered_too = exchange(handle, Action::Cancel { job_id }, None);
                        return Err(Failure::TransportUnknown {});
                    }
                    start = false;
                    thread::sleep(SLOW_POLL);
                    continue;
                }
            };
            answered = Instant::now();
            match outcome {
                Outcome::Start(Start::Accepted | Start::Existing) => {
                    admitted = true;
                    start = false;
                }
                Outcome::Start(Start::Busy) => return Err(Failure::WorkerBusy {}),
                Outcome::Start(Start::Full) => return Err(Failure::WorkerCapacity {}),
                Outcome::Start(Start::Unsupported) => return Err(Failure::Unsupported {}),
                Outcome::Start(Start::PhysicalUnknown) => return Err(Failure::PhysicalUnknown {}),
                Outcome::Poll(Poll::Pending(files)) => {
                    admitted = true;
                    self.show(files);
                    thread::sleep(if began.elapsed() < QUICK_JOB {
                        QUICK_POLL
                    } else {
                        SLOW_POLL
                    });
                }
                Outcome::Poll(Poll::Unknown) if !admitted => start = true,
                Outcome::Poll(Poll::Completed(Completion::Failed(failure))) => {
                    if failure.effect == WorktreeMutationEffect::MayHaveChanged {
                        self.plan.progress.git_effect = WorktreeGitEffect::MayHaveChanged;
                    }
                    return Err(git_failure(failure));
                }
                Outcome::Poll(Poll::Completed(completion)) => return Ok(completion),
                Outcome::Poll(Poll::PhysicalUnknown) => return Err(Failure::PhysicalUnknown {}),
                // This step consumes its own physical Worktree job receipt; other job states
                // cannot confirm that effect.
                Outcome::Start(_) => return Err(Failure::WorkerUnavailable {}),
                Outcome::Poll(_) | Outcome::Cancel(_) => return Err(Failure::TransportUnknown {}),
            }
        }
    }

    /// Lets the Clients see how far the running job has come.
    fn show(&mut self, files: Option<WorktreeMutationFiles>) {
        let files = files.map(|files| WorktreeFileCount {
            done: files.done.min(files.total),
            total: files.total,
        });
        if self.plan.progress.files != files {
            self.plan.progress.files = files;
            // A count that cannot be shown never ends the job it counts.
            let _shown = self.advance(self.plan.phase);
        }
    }

    /// What the removal of the worktree at `path` would meet, asked from inside the checkout and,
    /// where nothing answers there any more, from the folders its repository may be found from.
    /// `known` is what an earlier look at it found.
    pub(super) fn inspect_removal(
        &mut self,
        path: &WorkbenchDirectoryPath,
        known: Option<WorktreeCheckoutFacts>,
    ) -> Result<WorktreeCheckoutFacts, Failure> {
        let inspect = || {
            Ok::<_, Failure>(WorktreeMutation::InspectRemove {
                path: absolute(path)?,
            })
        };
        if let Some(known) = known {
            return match self.job_from(&known.repository_root, inspect()?)? {
                // Only the Workspace and perhaps the branch are left.
                Completion::Removed { .. } => Ok(WorktreeCheckoutFacts {
                    dirty: false,
                    ..known
                }),
                completion => facts(completion),
            };
        }
        let mut sources = vec![path.clone()];
        let mut refusal = None;
        let mut without_it = None;
        let mut next = 0;
        while let Some(source) = sources.get(next).cloned() {
            next += 1;
            match self.job_from(&source, inspect()?) {
                Ok(Completion::Removed { .. }) => without_it = without_it.or(Some(source)),
                Ok(completion) => return facts(completion),
                // Outside a repository, or in one that does not know the worktree.
                Err(
                    reason @ Failure::Git {
                        error:
                            WorktreeGitError::InvalidRepository
                            | WorktreeGitError::CheckoutNotFound
                            | WorktreeGitError::GitFailed
                            | WorktreeGitError::SpawnFailed
                            | WorktreeGitError::Io,
                        ..
                    },
                ) => {
                    let knows_it_not = matches!(
                        reason,
                        Failure::Git {
                            error: WorktreeGitError::CheckoutNotFound,
                            ..
                        }
                    );
                    if refusal.is_none() || knows_it_not {
                        refusal = Some(reason);
                    }
                }
                Err(reason) => return Err(reason),
            }
            if next == 1 {
                sources.extend(self.neighbours(path)?);
            }
        }
        if let Some(source) = without_it {
            // No repository has a record of it and its folder is gone, so only the Workspace and
            // perhaps the branch are left, in the repository that was asked.
            let repository = facts(self.job_from(&source, WorktreeMutation::InspectSource)?)?;
            return Ok(WorktreeCheckoutFacts {
                path: path.clone(),
                branch: None,
                dirty: false,
                ..repository
            });
        }
        Err(refusal.unwrap_or(Failure::Internal {}))
    }

    fn neighbours(
        &self,
        path: &WorkbenchDirectoryPath,
    ) -> Result<Vec<WorkbenchDirectoryPath>, Failure> {
        let removal = self.plan.intent.removal().ok_or(Failure::Internal {})?;
        Ok(self
            .service
            .coordinator
            .lock()
            .map_err(|_| Failure::Internal {})?
            .worktree_authority()
            .ok_or(Failure::Internal {})?
            .worktree_neighbours(removal.workspace_id, path))
    }

    pub(super) fn checkout_job(
        &mut self,
        mutation: WorktreeMutation,
    ) -> Result<WorktreeCheckoutFacts, Failure> {
        facts(self.job(mutation)?)
    }
}

pub(super) fn facts(completion: Completion) -> Result<WorktreeCheckoutFacts, Failure> {
    match completion {
        Completion::Checkout(checkout) => public_facts(&checkout).ok_or(Failure::Internal {}),
        Completion::Removed { .. } => Err(Failure::Git {
            stage: WorktreeGitStage::Select,
            error: WorktreeGitError::CheckoutNotFound,
            status: None,
            diagnostics: vec![],
        }),
        Completion::Failed(failure) => Err(git_failure(failure)),
        Completion::CreateInspected(_) => Err(Failure::Internal {}),
    }
}

fn public_facts(checkout: &WorktreeCheckout) -> Option<WorktreeCheckoutFacts> {
    let path = |path: &orchbee_capability_node_protocol::AbsoluteCwd| {
        WorkbenchDirectoryPath::parse(path.as_str()).ok()
    };
    Some(WorktreeCheckoutFacts {
        repository_root: path(checkout.repository_root())?,
        common_directory: path(checkout.common_directory())?,
        path: path(checkout.path())?,
        branch: match checkout.branch() {
            Some(branch) => Some(WorktreeReference::parse(branch.as_str()).ok()?),
            None => None,
        },
        dirty: checkout.dirty(),
    })
}

fn operation() -> Result<OperationId, Failure> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).map_err(|_| Failure::Internal {})?;
    OperationId::from_bytes(bytes).map_err(|_| Failure::Internal {})
}
/// How the Worker answered one request.
enum Answer {
    Outcome(Outcome),
    /// It did nothing for the request, as a Worker that predates it does.
    Declined,
    /// None came.
    None,
}
/// One request to the Worker, under `operation_id` or one of its own.
fn exchange(
    handle: &WorkerRequestHandle,
    action: Action,
    operation_id: Option<OperationId>,
) -> Result<Answer, Failure> {
    let request = WorktreeMutationRequest {
        operation_id: match operation_id {
            Some(operation_id) => operation_id,
            None => operation()?,
        },
        worker_id: WorkerId::from_bytes(handle.worker_id().as_bytes())
            .map_err(|_| Failure::Internal {})?,
        worker_generation: WorkerGeneration::new(handle.generation()),
        action,
    };
    Ok(
        match handle.request(WorkerOperationRequest::WorktreeMutation(request)) {
            Ok(WorkerOperationResult::WorktreeMutation(result)) => Answer::Outcome(result.outcome),
            Err(WorkerRequestError::Declined) => Answer::Declined,
            _ => Answer::None,
        },
    )
}
fn git_failure(failure: orchbee_capability_node_protocol::WorktreeMutationFailure) -> Failure {
    use orchbee_capability_node_protocol::{
        WorktreeMutationError as E, WorktreeMutationStage as S,
    };
    use orchbee_workbench_protocol::{WorktreeGitError as Error, WorktreeGitStage as Stage};
    let stage = match failure.stage {
        S::Probe => Stage::Probe,
        S::Select => Stage::Select,
        S::CheckBranch => Stage::CheckBranch,
        S::DirtyCheck => Stage::DirtyCheck,
        S::Mutate => Stage::Mutate,
        S::Verify => Stage::Verify,
    };
    let named = |path: &orchbee_capability_node_protocol::AbsoluteCwd| {
        WorkbenchDirectoryPath::parse(path.as_str()).map_err(|_| Failure::Internal {})
    };
    let mut exit = None;
    let error = match &failure.error {
        E::InUse(entry) => {
            return Failure::FileInUse {
                path: entry.path().map(str::to_owned),
                program: entry.program().map(str::to_owned),
            };
        }
        E::BranchCheckedOut(path) => {
            return named(path)
                .map_or_else(|failure| failure, |path| Failure::BranchCheckedOut { path });
        }
        E::FolderTaken(path) => {
            return named(path)
                .map_or_else(|failure| failure, |path| Failure::FolderTaken { path });
        }
        E::GitFailed(status) => {
            exit = *status;
            Error::GitFailed
        }
        E::SpawnUnavailable => Error::SpawnUnavailable,
        E::SpawnFailed => Error::SpawnFailed,
        E::InvalidRepository => Error::InvalidRepository,
        E::CheckoutNotFound => Error::CheckoutNotFound,
        E::MainCheckout => Error::MainCheckout,
        E::Dirty => Error::Dirty,
        E::InvalidReference => Error::InvalidReference,
        E::TooLarge => Error::TooLarge,
        E::Timeout => Error::Timeout,
        E::Cancelled => Error::Cancelled,
        E::Io => Error::Io,
        E::RepositoryChanged => Error::RepositoryChanged,
        E::AmbiguousCheckout => Error::AmbiguousCheckout,
    };
    Failure::Git {
        stage,
        error,
        status: exit,
        diagnostics: failure.diagnostics().to_vec(),
    }
}
