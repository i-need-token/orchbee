//! Finds the repositories that folders stand in, or hold one level below them, with their checkouts
//! and newest branches. Which folders are in one repository is read from the file system; each
//! repository is then asked a few questions at once, and one that Git refuses is left out.

use super::{
    CommandSpec, JobOutcome, OwnerReport, Program, Stage, StageOutput, StageRun,
    checkouts::{self, Found, Held, Place},
    owner_report, run_stage, together,
};
use crate::{
    git_repository::canonical_path,
    worktree_listing::{self, Entry},
    worktree_remotes::{self, Remotes},
};
use orchbee_capability_node_protocol::{
    AbsoluteCwd, GitReference, MAXIMUM_SURVEYED_BRANCHES, MAXIMUM_SURVEYED_REPOSITORIES,
    WorktreeSurvey, WorktreeSurveyBranch, WorktreeSurveyCheckout, WorktreeSurveyRepository,
    WorktreeSurveyScope,
};
use std::{
    collections::HashMap,
    ffi::OsString,
    path::Path,
    sync::atomic::AtomicBool,
    time::{Duration, Instant},
};

/// The branches read of one repository, the newest first.
const READ_BRANCHES: usize = 20_000;
/// The most bytes one read takes, which those branches stay far below.
const OUTPUT_CAP: usize = 8 * 1024 * 1024;
/// How long the reads may take within the job's own deadline, so that what is known is still told.
const BUDGET: Duration = Duration::from_secs(4);

/// A repository on the way to its answer.
struct Candidate {
    /// A checkout of it, in which Git is asked.
    place: Place,
    common: AbsoluteCwd,
    /// Whether the folders one stands in lead to `place`.
    stood_in: bool,
}

/// The questions about one repository.
#[derive(Clone, Copy)]
enum Ask {
    Checkouts,
    Branches,
    Remotes,
    Base,
}

pub(super) fn run(
    scope: &WorktreeSurveyScope,
    cancel: &AtomicBool,
    deadline: Instant,
) -> OwnerReport {
    let candidates = candidates(scope);
    let asked: Vec<_> = (0..candidates.len())
        .flat_map(|index| {
            [Ask::Checkouts, Ask::Branches, Ask::Remotes]
                .into_iter()
                .chain(scope.base.is_some().then_some(Ask::Base))
                .map(move |ask| (index, ask))
        })
        .collect();
    let budget = deadline.min(Instant::now() + BUDGET);
    let answers = together::each(&asked, |(index, ask)| {
        let at = &candidates[*index].place.root;
        read(&command(at, *ask, scope), cancel, budget)
    });
    let mut facts: Vec<_> = candidates.iter().map(|_| Facts::default()).collect();
    let (mut refused, mut ended) = (None, Vec::new());
    for ((index, ask), answer) in asked.into_iter().zip(answers) {
        let facts = &mut facts[index];
        match (ask, answer) {
            (_, Err(report)) if !report.child_reaped || report.outcome == JobOutcome::Cancelled => {
                ended.push(*report);
            }
            (Ask::Checkouts, Ok(Some(answer))) => facts.checkouts = Some(answer),
            (Ask::Checkouts, Ok(None)) => {
                refused.get_or_insert(JobOutcome::GitFailed {
                    stage: Stage::List,
                    status: None,
                    stderr: Vec::new(),
                });
            }
            (Ask::Checkouts, Err(report)) => {
                refused.get_or_insert(report.outcome);
            }
            (Ask::Branches, answer) => facts.branches = answer.ok().flatten(),
            (Ask::Remotes, answer) => {
                facts.remotes = Remotes::parse(&answer.ok().flatten().unwrap_or_default());
            }
            (Ask::Base, answer) => facts.has_base = matches!(answer, Ok(Some(_))),
        }
    }
    if !ended.is_empty() {
        return together::ended(ended);
    }
    let like = scope.like.as_ref().map(|like| like.as_str().to_lowercase());
    let repositories: Vec<_> = candidates
        .iter()
        .zip(facts)
        .filter_map(|(candidate, facts)| facts.repository(candidate, like.as_deref()))
        .collect();
    if let Some(refused) = refused.filter(|_| repositories.is_empty()) {
        return owner_report(refused);
    }
    owner_report(match encode(repositories) {
        Some(survey) => JobOutcome::SurveyCompleted(survey.into()),
        None => JobOutcome::TooLarge { stage: Stage::List },
    })
}

/// The repositories of all folders, those stood in first.
fn candidates(scope: &WorktreeSurveyScope) -> Vec<Candidate> {
    let look = |folder: &AbsoluteCwd| match checkouts::find(Path::new(folder.as_str())) {
        Some(Found::Checkout(place)) => {
            let stands = true;
            (false, vec![Held { place, stands }])
        }
        Some(Found::Nowhere) => {
            let held = checkouts::held(Path::new(folder.as_str()), MAXIMUM_SURVEYED_REPOSITORIES);
            let together = !held.is_empty()
                && held
                    .iter()
                    .all(|held| held.stands && held.place.is_linked());
            (together, held)
        }
        None => (false, Vec::new()),
    };
    let mut own: Vec<_> = scope.own().iter().map(look).collect();
    // The worktrees made together for one feature count before the folder a terminal is in. Nothing
    // else takes its place, so one in no repository is stood in none.
    if let Some(together) = own.iter().position(|(together, _)| *together) {
        own[..=together].rotate_right(1);
    }
    let mut candidates = Vec::<Candidate>::new();
    for (index, (_, held)) in own
        .into_iter()
        .chain(scope.others().iter().map(look))
        .enumerate()
    {
        for Held { place, stands } in held {
            let Ok(common) = canonical_path(place.common_folder()) else {
                continue;
            };
            let known = candidates.iter().any(|other| other.common == common);
            if !known && candidates.len() < MAXIMUM_SURVEYED_REPOSITORIES {
                candidates.push(Candidate {
                    place,
                    common,
                    stood_in: stands && index == 0 && !scope.own().is_empty(),
                });
            }
        }
    }
    candidates
}

fn command(at: &Path, ask: Ask, scope: &WorktreeSurveyScope) -> CommandSpec {
    let args: Vec<OsString> = match ask {
        Ask::Checkouts => vec![
            "worktree".into(),
            "list".into(),
            "--porcelain".into(),
            "-z".into(),
        ],
        Ask::Branches => vec![
            "for-each-ref".into(),
            "--sort=-committerdate".into(),
            format!("--count={READ_BRANCHES}").into(),
            "--format=%(refname)%00%(symref)%00%(committerdate:unix)".into(),
            "refs/heads".into(),
            "refs/remotes".into(),
        ],
        Ask::Remotes => worktree_remotes::ASK.map(OsString::from).to_vec(),
        Ask::Base => {
            let base = scope.base.as_ref().map_or("HEAD", GitReference::as_str);
            vec![
                "rev-parse".into(),
                "--verify".into(),
                "--quiet".into(),
                "--end-of-options".into(),
                format!("{base}^{{commit}}").into(),
            ]
        }
    };
    CommandSpec {
        git_context: Some((at.to_owned(), scope.trust_repository)),
        program: Program::GitRead,
        args,
    }
}

/// What Git printed, and nothing where it refused.
fn read(
    command: &CommandSpec,
    cancel: &AtomicBool,
    deadline: Instant,
) -> Result<Option<Vec<u8>>, Box<OwnerReport>> {
    let (mut room, mut stderr) = (OUTPUT_CAP, Vec::new());
    let mut output = StageOutput {
        room: &mut room,
        stderr: &mut stderr,
    };
    match run_stage(command, Stage::List, cancel, deadline, &mut output, None) {
        StageRun::Exited {
            status_code,
            stdout,
        } => Ok((status_code == Some(0)).then_some(stdout)),
        StageRun::Ended(report) => Err(Box::new(report)),
    }
}

/// What Git said about one repository.
#[derive(Default)]
struct Facts {
    checkouts: Option<Vec<u8>>,
    /// None where Git did not get to them.
    branches: Option<Vec<u8>>,
    remotes: Remotes,
    has_base: bool,
}

impl Facts {
    fn repository(
        self,
        candidate: &Candidate,
        like: Option<&str>,
    ) -> Option<WorktreeSurveyRepository> {
        let mut entries = worktree_listing::parse(&self.checkouts?).ok()?;
        let place = &candidate.place;
        let mut standing = worktree_listing::position(&entries, &place.root);
        // Git names a submodule's main checkout after its Git folder.
        if standing.is_none() && !place.is_linked() && !entries[0].bare {
            entries[0].path = canonical_path(&place.root).ok()?;
            standing = Some(0);
        }
        let bare = usize::from(entries[0].bare);
        let (branches, more_branches) = match &self.branches {
            Some(listed) => branches(listed, &self.remotes, like),
            None => (Vec::new(), true),
        };
        Some(WorktreeSurveyRepository {
            root: entries[0].path.clone(),
            common_directory: candidate.common.clone(),
            standing: standing
                .filter(|_| candidate.stood_in)
                .and_then(|index| u16::try_from(index.checked_sub(bare)?).ok()),
            checkouts: entries
                .into_iter()
                .enumerate()
                .filter(|(_, entry)| !entry.bare)
                .map(|(index, entry)| checkout(index > 0, entry))
                .collect(),
            branches,
            more_branches,
            has_base: self.has_base,
        })
    }
}

fn checkout(linked: bool, entry: Entry) -> WorktreeSurveyCheckout {
    WorktreeSurveyCheckout {
        missing: !Path::new(entry.path.as_str()).exists(),
        path: entry.path,
        branch: entry.branch,
        linked,
    }
}

/// The branches that hold `like`, the newest first, and whether there may be more of them. A branch
/// of the repository and a remote's of the same name are one.
fn branches(
    listed: &[u8],
    remotes: &Remotes,
    like: Option<&str>,
) -> (Vec<WorktreeSurveyBranch>, bool) {
    struct Known {
        local: bool,
        remote: Option<usize>,
        committed_at: u64,
    }
    let listed = String::from_utf8_lossy(listed);
    let mut known = HashMap::<&str, Known>::new();
    let mut read = 0;
    for line in listed.lines() {
        read += 1;
        let mut fields = line.split('\0');
        let (Some(reference), Some(""), Some(time)) = (fields.next(), fields.next(), fields.next())
        else {
            // A symbolic reference, as a remote's default branch is, names no branch of its own.
            continue;
        };
        let (name, remote) = if let Some(name) = reference.strip_prefix("refs/heads/") {
            (name, None)
        } else if let Some((remote, name)) = reference
            .strip_prefix("refs/remotes/")
            .and_then(|reference| remotes.split(reference))
        {
            (name, Some(remote))
        } else {
            continue;
        };
        if like.is_some_and(|like| !name.to_lowercase().contains(like)) {
            continue;
        }
        let branch = known.entry(name).or_insert(Known {
            local: false,
            remote: None,
            committed_at: 0,
        });
        match remote {
            None => branch.local = true,
            // The preferred remote is named first.
            Some(remote) => branch.remote = Some(branch.remote.map_or(remote, |at| at.min(remote))),
        }
        branch.committed_at = branch.committed_at.max(time.parse().unwrap_or(0));
    }
    let mut branches: Vec<_> = known
        .into_iter()
        .filter_map(|(name, known)| {
            Some(WorktreeSurveyBranch {
                name: GitReference::new(name).ok()?,
                local: known.local,
                remote: match known.remote {
                    Some(index) => Some(GitReference::new(&remotes.names()[index]).ok()?),
                    None => None,
                },
                committed_at: known.committed_at,
            })
        })
        .collect();
    branches.sort_by(|left, right| {
        (right.committed_at, left.name.as_str()).cmp(&(left.committed_at, right.name.as_str()))
    });
    (branches, read == READ_BRANCHES)
}

/// The bytes of a survey with as many of the newest branches as fit: a repository with few of them
/// keeps them all, and the others share what is left.
fn encode(mut repositories: Vec<WorktreeSurveyRepository>) -> Option<Vec<u8>> {
    let mut room = MAXIMUM_SURVEYED_BRANCHES;
    loop {
        let mut order: Vec<_> = (0..repositories.len()).collect();
        order.sort_by_key(|index| repositories[*index].branches.len());
        let (mut left, mut waiting) = (room, order.len());
        for index in order {
            let repository = &mut repositories[index];
            let share = left / waiting;
            if repository.branches.len() > share {
                repository.branches.truncate(share);
                repository.more_branches = true;
            }
            left -= repository.branches.len();
            waiting -= 1;
        }
        let survey = WorktreeSurvey { repositories };
        match survey.encode() {
            Ok(bytes) => return Some(bytes),
            Err(_) if room == 0 => return None,
            Err(_) => repositories = survey.repositories,
        }
        room /= 2;
    }
}

#[cfg(test)]
mod tests;
