//! Builds the retained Git intent of a create or open from its resolved source.
use crate::{
    cli::{Failure, FailureKind},
    invocation::{WorktreeOpenSelector, WorktreeStartCommand, WorktreeStartKind},
};
use orchbee_workbench_protocol::{
    WorktreeIntent, WorktreeSelector, WorktreeSetRepository, WorktreeSource,
};

/// `repositories` are those the create's own were settled to.
pub(super) fn intent(
    command: &WorktreeStartCommand,
    source: WorktreeSource,
    repositories: Vec<WorktreeSetRepository>,
) -> Result<WorktreeIntent, Failure> {
    Ok(match &command.kind {
        WorktreeStartKind::Create {
            branch, base, path, ..
        } => WorktreeIntent::Create {
            source,
            branch: branch.clone(),
            base: base.clone(),
            path: path.clone(),
            label: command.label.clone(),
            geometry: command.geometry,
            trust_repository: command.trust_repository,
            agent_start: None,
            agent_choices: None,
            agent_message: None,
            repositories,
        },
        WorktreeStartKind::Open { selector } => WorktreeIntent::Open {
            source,
            selector: match selector {
                WorktreeOpenSelector::Path { path } => {
                    WorktreeSelector::Path { path: path.clone() }
                }
                WorktreeOpenSelector::Branch { branch } => WorktreeSelector::Branch {
                    branch: branch.clone(),
                },
            },
            label: command.label.clone(),
            geometry: command.geometry,
            trust_repository: command.trust_repository,
        },
        // `removal` settles one, which has no source.
        WorktreeStartKind::Remove(_) => return Err(Failure::new(FailureKind::InvalidUsage)),
    })
}
