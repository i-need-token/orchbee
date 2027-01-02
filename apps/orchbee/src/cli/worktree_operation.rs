//! CLI waiting is separate from the Server's retained Worktree operation.
use super::operation::Probe;
use super::output;
use super::{Failure, FailureKind, Output, failure_output};
use crate::cli_text::{CliText, WorktreeSubject};
use crate::invocation::{WorktreeCommand, WorktreeStartKind};
use crate::{
    invocation::{OutputFormat, ParsedWorktreeCommand},
    localization::Locale,
};
use orchbee_workbench_protocol::{
    SessionId, Snapshot, WorkbenchRequestId, WorkbenchTerminalOutcome, WorkbenchWorktreeOutcome,
    WorkbenchWorktreeResult, WorktreeBranchOutcome, WorktreeIntent, WorktreeOperationStatus,
    WorktreeSelector, directory_spelling_within,
};
use serde_json::json;

mod branch_removal;
mod configured_path;
mod focus;
mod post_open;
mod removal;
mod selection;
mod together;
mod workflow;

#[derive(Debug)]
enum Observation {
    Server { reply: WorkbenchWorktreeResult },
    Unavailable { reason: &'static str },
    Unknown { reason: &'static str },
}
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Wait {
    Detached,
    Cancelled,
    TimedOut,
    TransportLost,
    ObservationFailed,
}
struct Answer {
    operation_id: WorkbenchRequestId,
    observation: Observation,
    wait: Option<Wait>,
    post_open: Option<post_open::Receipt>,
    /// The branches a removal of several leaves although it was to delete them; `None` where this
    /// invocation judged none.
    kept_branches: Option<Vec<branch_removal::KeptBranch>>,
    subject: Option<WorktreeSubject>,
}
impl Answer {
    const fn new(operation_id: WorkbenchRequestId, observation: Observation) -> Self {
        Self {
            operation_id,
            observation,
            wait: None,
            post_open: None,
            kept_branches: None,
            subject: None,
        }
    }
    fn document(&self) -> serde_json::Value {
        let observation = match &self.observation {
            Observation::Server { reply } => json!({"kind":"server","reply":reply}),
            Observation::Unavailable { reason } => json!({"kind":"unavailable","reason":reason}),
            Observation::Unknown { reason } => json!({"kind":"unknown","reason":reason}),
        };
        let wait = self.wait.map(|wait| match wait {
            Wait::Detached => "detached",
            Wait::Cancelled => "cancelled",
            Wait::TimedOut => "timed-out",
            Wait::TransportLost => "transport-lost",
            Wait::ObservationFailed => "observation-failed",
        });
        let kept = self.kept_branches.as_ref().map(|kept| {
            let kept = kept.iter().map(branch_removal::KeptBranch::document);
            kept.collect::<Vec<_>>()
        });
        let mut result = json!({"operationId":self.operation_id,"observation":observation,"wait":wait,"postOpen":null,"keptBranches":kept});
        if let Some(receipt) = &self.post_open {
            result["postOpen"] = receipt.document();
        }
        result
    }
    fn text(&self, locale: Locale) -> String {
        CliText::new(locale).cli_worktree_result(&self.document(), self.subject.as_ref())
    }
    fn pending(&self) -> bool {
        matches!(&self.observation, Observation::Server { reply } if matches!(&reply.outcome,
            WorkbenchWorktreeOutcome::Available {status, ..} if matches!(status.as_ref(), WorktreeOperationStatus::Pending {..})))
    }
    /// Whether the Server keeps the operation, or `None` when this answer cannot say.
    fn held(&self) -> Option<bool> {
        if self.wait.is_some() {
            return None;
        }
        let Observation::Server { reply } = &self.observation else {
            return None;
        };
        match &reply.outcome {
            WorkbenchWorktreeOutcome::NotFound {} => Some(false),
            WorkbenchWorktreeOutcome::Available { .. } => Some(true),
            WorkbenchWorktreeOutcome::Conflict {}
            | WorkbenchWorktreeOutcome::Denied {}
            | WorkbenchWorktreeOutcome::Unavailable { .. } => None,
        }
    }
    fn exit_code(&self) -> u8 {
        let canonical = self.canonical_exit_code();
        if canonical != 0 {
            canonical
        } else {
            self.post_open
                .as_ref()
                .map_or(0, post_open::Receipt::exit_code)
        }
    }
    fn canonical_exit_code(&self) -> u8 {
        match self.wait {
            Some(Wait::Cancelled) => return 130,
            Some(Wait::TimedOut) => return 7,
            Some(Wait::TransportLost) => return 5,
            Some(Wait::ObservationFailed) => return 1,
            _ => {}
        }
        match &self.observation {
            Observation::Unknown { .. } => 8,
            Observation::Unavailable { .. } => 4,
            Observation::Server { reply } => match &reply.outcome {
                WorkbenchWorktreeOutcome::Available { status, .. } => match status.as_ref() {
                    WorktreeOperationStatus::Opened {
                        terminal_outcome, ..
                    } => match terminal_outcome {
                        None | Some(WorkbenchTerminalOutcome::Started { .. }) => 0,
                        // An opened Workspace's terminal never holds a draft.
                        Some(
                            WorkbenchTerminalOutcome::OutcomeUnknown {}
                            | WorkbenchTerminalOutcome::Held {},
                        ) => 8,
                        Some(WorkbenchTerminalOutcome::Unavailable { .. }) => 4,
                        Some(WorkbenchTerminalOutcome::Failed { .. }) => 3,
                    },
                    WorktreeOperationStatus::Pending { .. } => 0,
                    // A branch the removal could not delete as asked is classified like an
                    // opened Workspace's terminal: Git or the moved branch declined, or no one
                    // can say. Of several, one that no one can say outweighs the others.
                    WorktreeOperationStatus::Removed {
                        branch, members, ..
                    }
                    | WorktreeOperationStatus::Deleted {
                        branch, members, ..
                    } => branch
                        .iter()
                        .chain(members.iter().filter_map(|member| member.branch.as_ref()))
                        .map(|branch| match branch {
                            WorktreeBranchOutcome::Deleted {} => 0,
                            WorktreeBranchOutcome::Moved {}
                            | WorktreeBranchOutcome::Failed { .. } => 3,
                            WorktreeBranchOutcome::Unknown {} => 8,
                        })
                        .max()
                        .unwrap_or(0),
                    WorktreeOperationStatus::Failed {
                        reason, progress, ..
                    } => {
                        if progress
                            .restoration
                            .as_ref()
                            .is_some_and(|receipt| receipt.unknown > 0)
                        {
                            return 8;
                        }
                        use orchbee_workbench_protocol::WorktreeOperationFailure as F;
                        match reason {
                            F::PhysicalUnknown {} | F::TransportUnknown {} => 8,
                            F::WorkerUnavailable {}
                            | F::WorkerBusy {}
                            | F::WorkerCapacity {}
                            | F::Unsupported {}
                            | F::SessionStopping {} => 4,
                            F::Internal {} => 1,
                            F::Git { .. }
                            | F::LaunchRequestTooLarge {}
                            | F::SourceChanged { .. }
                            | F::CheckoutInUse { .. }
                            | F::FileInUse { .. }
                            | F::BranchCheckedOut { .. }
                            | F::FolderTaken { .. }
                            | F::AssociationFailed { .. }
                            | F::CloseIncomplete { .. } => 3,
                        }
                    }
                },
                WorkbenchWorktreeOutcome::NotFound {}
                | WorkbenchWorktreeOutcome::Conflict {}
                | WorkbenchWorktreeOutcome::Denied {} => 3,
                WorkbenchWorktreeOutcome::Unavailable { .. } => 4,
            },
        }
    }
}

/// What `intent` is about, as far as a failure does not say it.
fn subject(
    kind: &WorktreeStartKind,
    intent: &WorktreeIntent,
    snapshot: &Snapshot,
) -> Option<WorktreeSubject> {
    match intent {
        WorktreeIntent::Create { branch, .. } => branch.clone().map(match kind {
            WorktreeStartKind::Create {
                into_workspace: true,
                ..
            } => WorktreeSubject::Join,
            _ => WorktreeSubject::Create,
        }),
        WorktreeIntent::Open {
            selector: WorktreeSelector::Branch { branch },
            ..
        } => Some(WorktreeSubject::Open(branch.clone())),
        WorktreeIntent::Delete { path, .. } => {
            let navigation = &snapshot.navigation;
            let taken = navigation.workspaces.iter().find(|workspace| {
                navigation
                    .workspace_directory(&workspace.workspace_id)
                    .is_some_and(|own| {
                        own.machine.is_none()
                            && directory_spelling_within(own.path.as_str(), path.as_str())
                    })
            });
            Some(WorktreeSubject::Folder(
                taken.map(|workspace| workspace.workspace_id.clone()),
            ))
        }
        WorktreeIntent::Open { .. } | WorktreeIntent::Remove { .. } => None,
    }
}

pub(crate) fn run(command: ParsedWorktreeCommand, format: OutputFormat, locale: Locale) -> Output {
    if let Err(failure) = super::execution::admit(super::execution::Capability::WorktreeOperation) {
        return failure_output(failure, Some(format), locale);
    }
    let command = match command.into_resolved(
        format,
        crate::invocation::user_path::HOST_GRAMMAR,
        |name| std::env::var_os(name),
        std::env::current_dir,
        |folder| std::path::Path::new(folder.as_str()).is_dir(),
    ) {
        Ok(command) => command,
        Err(failure) => return super::parse_failure(failure, locale),
    };
    if let WorktreeCommand::Start(start) = &command
        && matches!(
            start.kind,
            WorktreeStartKind::Create { .. } | WorktreeStartKind::Open { .. }
        )
    {
        return super::activating(format, locale, || {
            probe(&command, format, locale).into_output()
        });
    }
    probe(&command, format, locale).into_output()
}

/// The workflow after admission and path resolution, saying also whether the Server keeps the
/// operation.
pub(super) fn probe(command: &WorktreeCommand, format: OutputFormat, locale: Locale) -> Probe {
    let operation_id = match command {
        WorktreeCommand::Start(command) => command
            .operation_id
            .clone()
            .map(Ok)
            .unwrap_or_else(super::query::request_id),
        WorktreeCommand::Status { operation_id } | WorktreeCommand::Resume { operation_id, .. } => {
            Ok(operation_id.clone())
        }
    };
    let operation_id = match operation_id {
        Ok(id) => id,
        Err(failure) => return failure_output(failure, Some(format), locale).into(),
    };
    workflow::run(command, operation_id, format, locale)
}

fn emit(
    session_id: Option<&SessionId>,
    answer: Answer,
    format: OutputFormat,
    locale: Locale,
) -> Output {
    let status = answer.exit_code();
    let encoded = match format {
        OutputFormat::Json => {
            output::encode_document(&json!({"schema":"orchbee.worktree.operation","version":1,
            "source":{"kind":"local-worktree","sessionId":session_id},"result":answer.document()}))
        }
        OutputFormat::Text => output::encode_text(&answer.text(locale)),
    };
    match encoded {
        Ok(stdout) => Output {
            status,
            stdout,
            stderr: String::new(),
            finalization: None,
        },
        Err(_) => failure_output(
            Failure::new(FailureKind::OutputTooLarge),
            Some(format),
            locale,
        ),
    }
}

#[cfg(test)]
mod tests;
