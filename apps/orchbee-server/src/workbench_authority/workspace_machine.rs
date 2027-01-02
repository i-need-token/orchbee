//! Changes the machine a Workspace places its later terminals on. Its primary Directory becomes one
//! on that machine, in the folder the caller found there, and every terminal keeps running where it
//! runs: each records its machine while that differs from its Workspace's new one, and a Tab whose
//! own machine is the new one takes its Workspace's again. The Workspace's folder on the machine it
//! leaves is kept for a later change back. It reaches no machine and checks no folder.

use super::{
    CommitPlan, PlanFailure, WorkbenchAuthority, WorkbenchGrant, allocate,
    creation_machine::rehome, identity, result, unavailable,
};
use orchbee_workbench_protocol::{
    Directory, MAXIMUM_DIRECTORIES, Navigation, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchCommandResult, WorkbenchCommandUnavailableReason,
    WorkbenchDirectoryId, WorkbenchDirectoryPath, WorkbenchMachineId, WorkbenchPlacement,
    WorkbenchRejectionReason, WorkbenchTerminalContextId, WorkbenchWorkspaceId, WorkerId,
};

/// A Workspace's machine change, as the Workspace stands before it.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkspaceMachineChange {
    pub workspace_id: WorkbenchWorkspaceId,
    /// The machine the Workspace goes to.
    pub target: WorkbenchPlacement,
    /// The machine it places its terminals on now.
    pub current: WorkbenchPlacement,
    /// Its folder now, on its current machine.
    pub folder: WorkbenchDirectoryPath,
    /// The folder it last used on the machine it goes to, which it has left since; none the first
    /// time it goes there.
    pub last_folder: Option<WorkbenchDirectoryPath>,
    /// The Terminal Contexts that hold its Tabs, one for each of its Areas of Tabs.
    pub terminal_contexts: Vec<WorkbenchTerminalContextId>,
}

/// What a Workspace's machine change finds before anything reaches a machine.
#[derive(Debug)]
pub enum WorkspaceMachinePreflight {
    /// Its answer, which needs no machine.
    Answered(Box<WorkbenchCommandResult>),
    /// The Workspace places its terminals there already.
    Same,
    /// The change, once its folder on the machine it goes to is found.
    Change(WorkspaceMachineChange),
}

/// The primary Directory a Workspace takes on the machine it goes to: the Worker that serves that
/// machine and the Workspace's folder there.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkspaceMachineDirectory {
    pub worker_id: WorkerId,
    pub path: WorkbenchDirectoryPath,
}

impl WorkbenchAuthority {
    /// What `command`, a `workspace.set-machine`, would change. The Session releases its gates
    /// while the caller reaches the machine and repeats this at commit.
    #[must_use]
    pub fn preflight_workspace_machine(
        &self,
        grant: Option<&WorkbenchGrant>,
        command: &WorkbenchCommand,
    ) -> WorkspaceMachinePreflight {
        if !grant.is_some_and(|grant| {
            grant.session_id == *self.session_id()
                && grant.mutate_navigation
                && grant.associate_directory
        }) {
            return WorkspaceMachinePreflight::Answered(Box::new(result(
                command,
                WorkbenchCommandOutcome::Denied {},
            )));
        }
        if let Some(response) = self.command_preflight(command) {
            return WorkspaceMachinePreflight::Answered(Box::new(response));
        }
        let change = match self.machine_change(command) {
            Ok(change) => change,
            Err(PlanFailure::Rejected(reason)) => {
                return WorkspaceMachinePreflight::Answered(Box::new(result(
                    command,
                    self.rejected(reason),
                )));
            }
            Err(PlanFailure::Internal) => {
                return WorkspaceMachinePreflight::Answered(Box::new(result(
                    command,
                    unavailable(WorkbenchCommandUnavailableReason::ServiceUnavailable),
                )));
            }
        };
        // A Close or a worktree removal decides over the Workspace's terminals and folder first,
        // and a creation still settling records its terminal's machine against the Workspace's.
        if self.worktree_removal_closes(&change.workspace_id)
            || change
                .last_folder
                .as_ref()
                .is_some_and(|folder| self.worktree_removal_deletes(folder))
            || change.terminal_contexts.iter().any(|context| {
                self.open_close_fences_context(context)
                    || self.pending_terminal_covers_context(context)
            })
        {
            return WorkspaceMachinePreflight::Answered(Box::new(result(
                command,
                unavailable(WorkbenchCommandUnavailableReason::TerminalBusy),
            )));
        }
        if change.target == change.current {
            WorkspaceMachinePreflight::Same
        } else {
            WorkspaceMachinePreflight::Change(change)
        }
    }

    /// Commits `command`'s change with `directory`, the Workspace's new primary Directory, which
    /// a change to the machine the Workspace is on already does without. The caller holds the
    /// Session gate.
    #[must_use]
    pub fn set_workspace_machine(
        &mut self,
        grant: Option<&WorkbenchGrant>,
        command: WorkbenchCommand,
        directory: Option<WorkspaceMachineDirectory>,
    ) -> WorkbenchCommandResult {
        let (plan, change) = match (self.preflight_workspace_machine(grant, &command), directory) {
            (WorkspaceMachinePreflight::Answered(response), _) => return *response,
            (WorkspaceMachinePreflight::Same, _) => (Ok(self.unchanged()), None),
            (WorkspaceMachinePreflight::Change(change), Some(directory)) => (
                self.machine_plan(&command, &change, directory),
                Some(change),
            ),
            // The machine changed since the caller found a folder for none.
            (WorkspaceMachinePreflight::Change(_), None) => {
                return result(
                    &command,
                    unavailable(WorkbenchCommandUnavailableReason::ServerBusy),
                );
            }
        };
        let plan = match plan {
            Ok(plan) => plan,
            Err(PlanFailure::Rejected(reason)) => return result(&command, self.rejected(reason)),
            Err(PlanFailure::Internal) => return self.retire(&command),
        };
        let response = match self.prepare_command_commit(command, plan) {
            Ok(prepared) => prepared.commit(),
            Err(response) => return *response,
        };
        if let Some(change) = change {
            self.workspace_folders.moved(
                self.projection.snapshot(),
                &change.workspace_id,
                &change.current,
                change.folder,
                &change.target,
            );
        }
        response
    }

    /// The Directory of the folder `path` on a machine, which serves again where the Session names
    /// one already, and the identity a new one took.
    pub(super) fn directory_at(
        &self,
        navigation: &mut Navigation,
        worker_id: &WorkerId,
        path: WorkbenchDirectoryPath,
        machine: Option<WorkbenchMachineId>,
    ) -> Result<(WorkbenchDirectoryId, Option<u128>), PlanFailure> {
        let existing = navigation.directories.iter().find(|directory| {
            directory.worker_id == *worker_id
                && directory.path == path
                && directory.machine == machine
        });
        if let Some(directory) = existing {
            return Ok((directory.directory_id.clone(), None));
        }
        if navigation.directories.len() >= MAXIMUM_DIRECTORIES {
            return super::reject(WorkbenchRejectionReason::ResourceLimit);
        }
        let last = allocate(self.last_identity, 1)?;
        let directory_id =
            WorkbenchDirectoryId::parse(&identity(last)).map_err(|_error| PlanFailure::Internal)?;
        navigation.directories.push(Directory {
            directory_id: directory_id.clone(),
            worker_id: worker_id.clone(),
            path,
            machine,
        });
        Ok((directory_id, Some(last)))
    }

    fn machine_change(
        &self,
        command: &WorkbenchCommand,
    ) -> Result<WorkspaceMachineChange, PlanFailure> {
        let WorkbenchAction::WorkspaceSetMachine {
            workspace_id,
            machine,
        } = &command.action
        else {
            return Err(PlanFailure::Internal);
        };
        let snapshot = self.projection.snapshot();
        if command.session_id != snapshot.session_id {
            return super::reject(WorkbenchRejectionReason::SessionMismatch);
        }
        if command.expected_revision != snapshot.revision {
            return super::reject(WorkbenchRejectionReason::RevisionMismatch);
        }
        let workspace =
            snapshot
                .navigation
                .workspace(workspace_id)
                .ok_or(PlanFailure::Rejected(
                    WorkbenchRejectionReason::WorkspaceUnavailable,
                ))?;
        let directory = workspace
            .primary_directory_id
            .as_ref()
            .and_then(|id| snapshot.navigation.directory(id))
            .ok_or(PlanFailure::Rejected(
                WorkbenchRejectionReason::WorkspaceDirectoryUnavailable,
            ))?;
        Ok(WorkspaceMachineChange {
            workspace_id: workspace_id.clone(),
            target: machine.clone(),
            current: WorkbenchPlacement::of(directory.machine.as_ref()),
            folder: workspace
                .terminal_directory
                .clone()
                .unwrap_or_else(|| directory.path.clone()),
            last_folder: self
                .workspace_folders
                .folder(workspace_id, machine)
                .cloned(),
            terminal_contexts: workspace.terminal_contexts().into_iter().cloned().collect(),
        })
    }

    fn machine_plan(
        &self,
        command: &WorkbenchCommand,
        change: &WorkspaceMachineChange,
        directory: WorkspaceMachineDirectory,
    ) -> Result<CommitPlan, PlanFailure> {
        let WorkbenchAction::WorkspaceSetMachine { workspace_id, .. } = &command.action else {
            return Err(PlanFailure::Internal);
        };
        let WorkspaceMachineDirectory { worker_id, path } = directory;
        let machine = change.target.machine().cloned();
        let mut candidate = self.projection.snapshot().clone();
        let (directory_id, last_identity) =
            self.directory_at(&mut candidate.navigation, &worker_id, path, machine)?;
        let workspace = candidate
            .navigation
            .workspaces
            .iter_mut()
            .find(|workspace| &workspace.workspace_id == workspace_id)
            .ok_or(PlanFailure::Internal)?;
        workspace.primary_directory_id = Some(directory_id.clone());
        // The first terminal's folder was one on the machine the Workspace leaves.
        workspace.terminal_directory = None;
        // Every Area of Tabs places its terminals on the Workspace's machine.
        let mut rehomed = 0;
        for context in candidate.terminal_contexts.iter_mut().filter(|context| {
            change
                .terminal_contexts
                .contains(&context.terminal_context_id)
        }) {
            rehomed += 1;
            for tab in &mut context.tabs {
                rehome(&mut tab.root, &change.current, &change.target);
                if tab.machine.as_ref() == Some(&change.target) {
                    tab.machine = None;
                }
            }
        }
        if rehomed != change.terminal_contexts.len() {
            return Err(PlanFailure::Internal);
        }
        let revision = self.next_revision()?;
        candidate.revision = revision;
        let projection = self.prepare_projection(candidate)?;
        Ok(CommitPlan {
            projection: Some(projection),
            last_identity,
            catalog_next: None,
            peek: None,
            outcome: WorkbenchCommandOutcome::WorkspacePrimaryDirectoryAccepted {
                revision,
                directory_id,
                worker_id,
            },
        })
    }
}
