//! Answers which branch a checkout is on and, where asked, how many lines its uncommitted changes
//! add and remove: from what the slot remembers of the checkout while that stands, otherwise from
//! Git. A folder in no checkout is told without Git.

use super::{
    JobOutcome, OwnerReport, STDOUT_CAP, Stage, StageOutput, StageRun, TestHooks,
    changes::{self, Git, Listing, Short},
    checkouts::{self, Apart, Changes, Checkouts, Found, Reading, Recall, Said},
    owner_report,
};
use std::{
    path::{Path, PathBuf},
    sync::{Arc, atomic::AtomicBool},
    time::Instant,
};

/// The exit code of a Git that refuses to work, as it does outside a checkout.
const REFUSED: i32 = 128;

/// One question about the checkout that holds a folder.
pub(super) struct Question {
    directory: PathBuf,
    /// Count the lines of its uncommitted changes too.
    counted: bool,
    checkouts: Arc<Checkouts>,
    pub(super) test_hooks: Option<TestHooks>,
}

impl Question {
    pub(super) fn new(directory: &Path, counted: bool, checkouts: &Arc<Checkouts>) -> Self {
        Self {
            directory: directory.to_owned(),
            counted,
            checkouts: Arc::clone(checkouts),
            test_hooks: None,
        }
    }

    pub(super) fn answer(&self, cancel: &AtomicBool, deadline: Instant) -> OwnerReport {
        let place = match checkouts::find(&self.directory) {
            Some(Found::Checkout(place)) => place,
            Some(Found::Nowhere) => return owner_report(failed(Some(REFUSED), Vec::new())),
            None => {
                return owner_report(JobOutcome::SpawnFailed {
                    stage: Stage::Probe,
                });
            }
        };
        let root = place.root.as_path();
        let sources = place.sources(&self.checkouts.names(root));
        let count = match self.checkouts.recall(root, &sources, self.counted) {
            Recall::Stands(said) => return owner_report(said.outcome(self.counted)),
            Recall::Ask { count } => count,
        };
        let git = Git {
            root,
            cancel,
            hooks: self.test_hooks.as_ref(),
        };
        let began = Instant::now();
        let rested = self.counted && !count;
        let read = if count {
            read_counted(&git, deadline)
        } else {
            let changes = if rested {
                Changes::Overran
            } else {
                Changes::Uncounted
            };
            read_branch(&git, deadline, changes).map(|said| (said, None))
        };
        let (said, apart) = match read {
            Ok(read) => read,
            Err(report) => return *report,
        };
        let reading = Reading {
            sources,
            began,
            ended: Instant::now(),
            said: said.clone(),
            apart,
            rested,
        };
        self.checkouts.remember(root, reading);
        owner_report(said.outcome(self.counted))
    }
}

fn failed(status: Option<i32>, stderr: Vec<u8>) -> JobOutcome {
    JobOutcome::GitFailed {
        stage: Stage::Probe,
        status,
        stderr,
    }
}

/// Reads the branch, the changed files and what is ignored in one start, and counts. Where that
/// fails, the branch is still read alone.
fn read_counted(
    git: &Git<'_>,
    deadline: Instant,
) -> Result<(Said, Option<Apart>), Box<OwnerReport>> {
    let budget = deadline.min(Instant::now() + changes::BUDGET);
    let listed = match changes::list(git, budget) {
        Ok(listed) => listed,
        Err(Short::Ended(report)) => return Err(report),
        Err(Short::Without(changes)) => {
            return read_branch(git, deadline, changes).map(|said| (said, None));
        }
    };
    let Some(listing) = Listing::parse(&listed) else {
        return read_branch(git, deadline, Changes::Unknown).map(|said| (said, None));
    };
    let status = listing.branch();
    let changes = match changes::count(git, &listing, budget) {
        Ok(lines) => Changes::Lines(lines),
        Err(Short::Without(changes)) => changes,
        Err(Short::Ended(report)) => return Err(ended(report, status)),
    };
    let said = Said::Status {
        status,
        stderr: Vec::new(),
        changes,
    };
    Ok((said, Some(listing.apart())))
}

/// A count that ends its job: cancelled, or with a Git start whose end is unproven. Once that start
/// is proven ended, the job still reports its status, without counts.
fn ended(mut report: Box<OwnerReport>, status: Vec<u8>) -> Box<OwnerReport> {
    if report.outcome != JobOutcome::Cancelled {
        report.outcome = JobOutcome::StatusWithChangesCompleted {
            status,
            stderr: Vec::new(),
            changes: None,
        };
    }
    report
}

/// Reads the branch without looking at any file, beside line counts already settled.
fn read_branch(
    git: &Git<'_>,
    deadline: Instant,
    changes: Changes,
) -> Result<Said, Box<OwnerReport>> {
    let args = [
        "status",
        "--porcelain=v2",
        "--branch",
        "-z",
        "--untracked-files=no",
        "--ignore-submodules=all",
        "--",
        ":(top,exclude)**",
    ];
    let (mut room, mut stderr) = (STDOUT_CAP, Vec::new());
    let mut output = StageOutput {
        room: &mut room,
        stderr: &mut stderr,
    };
    match git.run(Stage::Probe, args, deadline, &mut output) {
        StageRun::Exited {
            status_code: Some(0),
            stdout,
        } => Ok(match Listing::parse(&stdout) {
            Some(listing) => Said::Status {
                status: listing.branch(),
                stderr,
                changes,
            },
            None => Said::Failed(failed(Some(0), stderr)),
        }),
        StageRun::Exited { status_code, .. } => Ok(Said::Failed(failed(status_code, stderr))),
        StageRun::Ended(report) => match report.outcome {
            // It would take as long again.
            JobOutcome::Timeout | JobOutcome::TooLarge { .. } if report.child_reaped => {
                Ok(Said::Failed(report.outcome))
            }
            _ => Err(Box::new(report)),
        },
    }
}
