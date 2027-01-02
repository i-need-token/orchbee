//! Coordinates source association, Workspace attachment, exclusive checkout admission, and
//! retained Workspace close progress for the Worktree driver. It does not execute Git or
//! decide physical terminal cleanup from layout state alone.

use super::{Driver, identity};
use crate::local_terminal_service::{create_reference, lease_expiry};
use crate::terminal_coordinator::CreateInputs;
use orchbee_server::{
    WorkbenchAuthority, WorkbenchGrant, WorkbenchReadOrNavigationRequest, WorktreeOperationPlan,
};
use orchbee_workbench_protocol::{
    LaunchOptions, ProtocolVersion, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchDirectoryPath, WorkbenchLabel, WorkbenchRequest, WorkbenchResponse,
    WorkbenchTabCloseStatus, WorkbenchTerminalOutcome, WorkbenchWorkspaceCloseRead,
    WorkbenchWorkspaceCloseReadOutcome, WorkbenchWorkspaceCloseResume, WorkbenchWorkspaceId,
    WorkspacePlacement, WorktreeCheckoutFacts, WorktreeIntent, WorktreeOperationFailure as Failure,
    WorktreeOperationStatus as Status, WorktreeWorkspaceDisposition, repository_name,
};
use std::{
    path::Path,
    thread,
    time::{Duration, Instant},
};

/// What the operation opens a Workspace for.
struct Place {
    /// The Workspace's own folder: its one checkout, or the folder that holds several.
    path: WorkbenchDirectoryPath,
    first: WorktreeCheckoutFacts,
    /// Every checkout, where the create named its repositories.
    members: Vec<WorktreeCheckoutFacts>,
}

impl Place {
    /// Whether the folder holds the worktrees of several repositories.
    fn gathers(&self) -> bool {
        self.members.len() > 1
    }

    /// The Workspace that is there already.
    fn workspace(
        &self,
        authority: &WorkbenchAuthority,
        plan: &WorktreeOperationPlan,
    ) -> Result<Option<WorkbenchWorkspaceId>, Failure> {
        let worker = &plan.source.worker_id;
        if self.gathers() {
            return Ok(authority.gathering_workspace(
                &self.path,
                &self.members,
                plan.source_workspace_id.as_ref(),
                worker,
            ));
        }
        match authority
            .checkout_workspaces(&self.path, worker)
            .as_mut_slice()
        {
            [] => Ok(None),
            [only] => Ok(Some(only.clone())),
            _ => Err(Failure::CheckoutInUse {}),
        }
    }

    /// Retains that the Workspace has the checkouts, after giving it the folder that holds them.
    fn associate(
        &self,
        authority: &mut WorkbenchAuthority,
        plan: &WorktreeOperationPlan,
        workspace_id: &WorkbenchWorkspaceId,
    ) -> Result<(), Failure> {
        if self.gathers() {
            authority.gather_worktrees(workspace_id, &self.path, self.members.clone())
        } else {
            authority.associate_worktree(plan, workspace_id, self.first.clone())
        }
        .then_some(())
        .ok_or(Failure::AssociationFailed {})
    }

    /// The name of a Project that is made for the Workspace and the one it was opened from: the
    /// repository's, or that of the folder in which several lie.
    fn project_label(&self) -> WorkbenchLabel {
        let root = &self.first.repository_root;
        let holder = Path::new(root.as_str())
            .parent()
            .and_then(Path::file_name)
            .and_then(|name| name.to_str())
            .filter(|_| self.gathers());
        WorkbenchLabel::parse(holder.unwrap_or_else(|| repository_name(root)))
            .unwrap_or_else(|_| WorkbenchLabel::parse("Git").expect("fixed repository label"))
    }

    fn opened(
        self,
        workspace_id: WorkbenchWorkspaceId,
        terminal_outcome: Option<WorkbenchTerminalOutcome>,
    ) -> Status {
        Status::Opened {
            checkout: self.first,
            workspace_id,
            reused: terminal_outcome.is_none(),
            terminal_outcome,
            members: self.members,
        }
    }
}

impl Driver<'_> {
    fn place(&self) -> Result<Place, Failure> {
        let together = self
            .creation
            .as_ref()
            .and_then(|creation| Some((creation, creation.folder.clone()?)));
        let Some((creation, folder)) = together else {
            let first = self
                .plan
                .progress
                .checkout
                .clone()
                .ok_or(Failure::Internal {})?;
            let named = matches!(&self.plan.intent, WorktreeIntent::Create { repositories, .. }
                if !repositories.is_empty());
            return Ok(Place {
                path: first.path.clone(),
                members: if named { vec![first.clone()] } else { vec![] },
                first,
            });
        };
        let members: Vec<_> = creation
            .members
            .iter()
            .map(|member| member.checkout.clone().ok_or(Failure::Internal {}))
            .collect::<Result<_, _>>()?;
        let first = members.first().cloned().ok_or(Failure::Internal {})?;
        Ok(Place {
            // One worktree alone is the Workspace's folder, also where others may join it later.
            path: if members.len() > 1 {
                folder
            } else {
                first.path.clone()
            },
            first,
            members,
        })
    }

    pub(super) fn associate_source(
        &self,
        checkout: orchbee_workbench_protocol::WorktreeCheckoutFacts,
    ) -> Result<(), Failure> {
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
        let mut coordinator = self
            .service
            .coordinator
            .lock()
            .map_err(|_| Failure::Internal {})?;
        if !coordinator
            .worktree_authority()
            .ok_or(Failure::Internal {})?
            .associate_worktree_source(self.plan, checkout)
        {
            return Err(Failure::SourceChanged {});
        }
        Ok(())
    }

    pub(super) fn recheck_source(&self) -> Result<(), Failure> {
        let _handle = self.worker()?;
        let mut coordinator = self
            .service
            .coordinator
            .lock()
            .map_err(|_| Failure::Internal {})?;
        if !coordinator
            .worktree_authority()
            .ok_or(Failure::Internal {})?
            .worktree_source_matches(self.plan)
        {
            return Err(Failure::SourceChanged {});
        }
        Ok(())
    }
    pub(super) fn attach(&mut self) -> Result<Status, Failure> {
        let place = self.place()?;
        let (label, geometry, agent_start, agent_choices, agent_message) = match &self.plan.intent {
            WorktreeIntent::Create {
                label,
                geometry,
                agent_start,
                agent_choices,
                agent_message,
                ..
            } => (
                label.clone(),
                *geometry,
                *agent_start,
                agent_choices.clone(),
                agent_message.clone(),
            ),
            WorktreeIntent::Open {
                label, geometry, ..
            } => (label.clone(), *geometry, None, None, None),
            WorktreeIntent::Remove { .. } | WorktreeIntent::Delete { .. } => {
                return Err(Failure::Internal {});
            }
        };
        let request_id = identity()?;
        let candidate = create_reference();
        let expiry = lease_expiry();
        let capture = self.service.launch_capture();
        let (prepared, handle, workspace_id) = {
            let workers = self
                .service
                .workers
                .lock()
                .map_err(|_| Failure::Internal {})?;
            let handle = workers
                .request_handle()
                .ok_or(Failure::WorkerUnavailable {})?;
            let inputs = CreateInputs::admitted_by(candidate, expiry, Some(&handle), capture);
            if inputs.worker().is_none() {
                return Err(Failure::WorkerUnavailable {});
            }
            if !self.matches_worker(&handle) {
                return Err(Failure::WorkerUnavailable {});
            }
            let mut coordinator = self
                .service
                .coordinator
                .lock()
                .map_err(|_| Failure::Internal {})?;
            let authority = coordinator
                .worktree_authority()
                .ok_or(Failure::Internal {})?;
            if !authority.worktree_source_matches(self.plan) {
                return Err(Failure::SourceChanged {});
            }
            if authority.worktree_removal_deletes(&place.path)
                || place
                    .members
                    .iter()
                    .any(|member| authority.worktree_removal_deletes(&member.path))
            {
                return Err(Failure::CheckoutInUse {});
            }
            if let Some(workspace_id) = place.workspace(authority, self.plan)? {
                if !authority.worktree_workspace_available(&workspace_id) {
                    return Err(Failure::CheckoutInUse {});
                }
                if let Some(label) = label {
                    let command = WorkbenchCommand {
                        protocol_version: ProtocolVersion,
                        request_id,
                        session_id: authority.session_id().clone(),
                        expected_revision: authority.snapshot().revision,
                        action: WorkbenchAction::WorkspaceRename {
                            workspace_id: workspace_id.clone(),
                            label,
                        },
                    };
                    let request = WorkbenchReadOrNavigationRequest::try_from(
                        WorkbenchRequest::Command(command),
                    )
                    .map_err(|_| Failure::Internal {})?;
                    let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone());
                    if !matches!(authority.execute(Some(&grant), request), WorkbenchResponse::Command(result)
                        if matches!(result.outcome, WorkbenchCommandOutcome::Renamed { .. } | WorkbenchCommandOutcome::Unchanged { .. }))
                    {
                        return Err(Failure::AssociationFailed {});
                    }
                }
                place.associate(authority, self.plan, &workspace_id)?;
                group_reused(authority, self.plan, &workspace_id, place.project_label())?;
                self.plan.progress.workspace = WorktreeWorkspaceDisposition::Open {
                    workspace_id: workspace_id.clone(),
                };
                return Ok(place.opened(workspace_id, None));
            }
            let label = label
                .or_else(|| {
                    place
                        .first
                        .branch
                        .as_ref()
                        .and_then(|branch| WorkbenchLabel::parse(branch.as_str()).ok())
                })
                .unwrap_or_else(|| WorkbenchLabel::parse("Worktree").expect("fixed label"));
            let command = WorkbenchCommand {
                protocol_version: ProtocolVersion,
                request_id,
                session_id: authority.session_id().clone(),
                expected_revision: authority.snapshot().revision,
                action: WorkbenchAction::WorkspaceLaunch {
                    automatic_label: false,
                    placement: match &self.plan.source_workspace_id {
                        Some(workspace_id) => WorkspacePlacement::Alongside {
                            workspace_id: workspace_id.clone(),
                            project_label: place.project_label(),
                        },
                        // A Directory source groups only into an explicitly requested
                        // Project; without one the new Workspace stays ungrouped.
                        None => match &self.plan.project_id {
                            Some(project_id) => WorkspacePlacement::Project {
                                project_id: project_id.clone(),
                            },
                            None => WorkspacePlacement::Ungrouped {},
                        },
                    },
                    label,
                    geometry,
                    launch: None,
                    profile: None,
                    options: Box::new(LaunchOptions {
                        plugin_panel: None,
                        // Git reports Windows checkouts with `/`; the Workspace records the
                        // spelling Windows reports, as its terminals' directories do.
                        cwd: Some(place.path.with_native_separators()),
                        // The first shell runs the requested Agent first, with the person's
                        // choices and first message, delivered like a new Tab's start; a reused
                        // Workspace above starts nothing.
                        agent_start,
                        agent_choices,
                        agent_message,
                        ..LaunchOptions::default()
                    }),
                },
            };
            let prepared = coordinator.prepare_workspace_launch(command, inputs);
            if matches!(
                &prepared,
                crate::session_coordinator::PreparedTerminalTabCreate::Ready(result)
                    if matches!(result.outcome, WorkbenchCommandOutcome::Rejected {
                        reason: orchbee_workbench_protocol::WorkbenchRejectionReason::LaunchRequestTooLarge,
                        ..
                    })
            ) {
                return Err(Failure::LaunchRequestTooLarge {});
            }
            let authority = coordinator
                .worktree_authority()
                .ok_or(Failure::Internal {})?;
            let committed = authority.checkout_workspaces(&place.path, &self.plan.source.worker_id);
            let [workspace_id] = committed.as_slice() else {
                return Err(Failure::AssociationFailed {});
            };
            place.associate(authority, self.plan, workspace_id)?;
            self.plan.progress.workspace = WorktreeWorkspaceDisposition::Open {
                workspace_id: workspace_id.clone(),
            };
            if !authority.publish_worktree_operation(
                self.plan,
                Status::Pending {
                    phase: self.plan.phase,
                    progress: self.plan.progress.clone(),
                },
            ) {
                return Err(Failure::Internal {});
            }
            (prepared, handle, workspace_id.clone())
        };
        // Workspace identity/association is committed before terminal launch crosses IPC.
        let terminal_outcome = match self
            .service
            .dispatch_terminal_tab_create(prepared, Some(handle))
        {
            Ok(result) => match result.outcome {
                WorkbenchCommandOutcome::WorkspaceLaunched {
                    terminal_outcome, ..
                } => terminal_outcome,
                // This step consumes its specific mutation receipt; other command results cannot confirm the requested postcondition.
                _ => WorkbenchTerminalOutcome::OutcomeUnknown {},
            },
            Err(_) => WorkbenchTerminalOutcome::OutcomeUnknown {},
        };
        Ok(place.opened(workspace_id, Some(terminal_outcome)))
    }
    /// Refuses a removal that would take a folder among `paths` from another Workspace, or from any
    /// where its own is closed or it has none.
    pub(super) fn require_exclusive(
        &self,
        paths: &[&WorkbenchDirectoryPath],
    ) -> Result<(), Failure> {
        let _worker = self.worker()?;
        let mut coordinator = self
            .service
            .coordinator
            .lock()
            .map_err(|_| Failure::Internal {})?;
        let authority = coordinator
            .worktree_authority()
            .ok_or(Failure::Internal {})?;
        let closed = matches!(
            self.plan.progress.workspace,
            WorktreeWorkspaceDisposition::Closed { .. }
        );
        let removal = self.plan.intent.removal().ok_or(Failure::Internal {})?;
        let own = removal.workspace_id;
        if paths
            .iter()
            .flat_map(|path| authority.checkout_holders(path, &self.plan.source.worker_id))
            .any(|workspace| closed || Some(&workspace) != own)
        {
            return Err(Failure::CheckoutInUse {});
        }
        if let (Some(previous), Some(checkout)) = (
            own.and_then(|workspace_id| authority.worktree_checkout(workspace_id)),
            &self.plan.progress.checkout,
        ) && previous.common_directory != checkout.common_directory
        {
            return Err(Failure::SourceChanged {});
        }
        Ok(())
    }
    pub(super) fn begin_close(&mut self) -> Result<(), Failure> {
        self.require_exclusive(&self.removal_paths())?;
        let WorktreeIntent::Remove { workspace_id, .. } = &self.plan.intent else {
            return Err(Failure::Internal {});
        };
        let request_id = identity()?;
        let result = {
            let workers = self
                .service
                .workers
                .lock()
                .map_err(|_| Failure::Internal {})?;
            let handle = workers
                .request_handle()
                .ok_or(Failure::WorkerUnavailable {})?;
            if handle.generation() != self.plan.worker_generation {
                return Err(Failure::WorkerUnavailable {});
            }
            let mut coordinator = self
                .service
                .coordinator
                .lock()
                .map_err(|_| Failure::Internal {})?;
            let authority = coordinator
                .worktree_authority()
                .ok_or(Failure::Internal {})?;
            if !authority.worktree_source_matches(self.plan) {
                return Err(Failure::SourceChanged {});
            }
            let command = WorkbenchCommand {
                protocol_version: ProtocolVersion,
                request_id,
                session_id: authority.session_id().clone(),
                expected_revision: authority.snapshot().revision,
                action: WorkbenchAction::WorkspaceClose {
                    workspace_id: workspace_id.clone(),
                    leave_confirmed: false,
                },
            };
            let result = coordinator
                .execute_workspace_close(
                    command,
                    &crate::local_terminal_service::serving_placements(&workers),
                    self.service.close_maintenance.available(),
                    Instant::now(),
                )
                .ok_or(Failure::CloseIncomplete {})?;
            if let WorkbenchCommandOutcome::WorkspaceCloseAccepted {
                close_request_id, ..
            } = &result.outcome
                && !coordinator
                    .worktree_authority()
                    .ok_or(Failure::Internal {})?
                    .hold_worktree_close(self.plan, close_request_id)
            {
                return Err(Failure::Internal {});
            }
            result
        };
        self.service.close_maintenance.notify();
        let WorkbenchCommandOutcome::WorkspaceCloseAccepted {
            close_request_id, ..
        } = result.outcome
        else {
            return Err(Failure::CloseIncomplete {});
        };
        self.began_close = true;
        self.plan.progress.workspace = WorktreeWorkspaceDisposition::Closing {
            workspace_id: workspace_id.clone(),
            close_request_id,
        };
        Ok(())
    }
    pub(super) fn wait_close(&mut self, quiesce: bool) -> Result<(), Failure> {
        if matches!(
            self.plan.progress.workspace,
            WorktreeWorkspaceDisposition::Closed { .. }
        ) {
            return Ok(());
        }
        let WorktreeWorkspaceDisposition::Closing {
            workspace_id,
            close_request_id,
        } = self.plan.progress.workspace.clone()
        else {
            return Err(Failure::Internal {});
        };
        let (session_id, present) = {
            let mut coordinator = self
                .service
                .coordinator
                .lock()
                .map_err(|_| Failure::Internal {})?;
            let authority = coordinator
                .worktree_authority()
                .ok_or(Failure::Internal {})?;
            (
                authority.session_id().clone(),
                authority
                    .snapshot()
                    .navigation
                    .workspace(&workspace_id)
                    .is_some(),
            )
        };
        // A Close from before this attempt may have been left waiting for a retry.
        let mut may_resume = self.plan.attempt > 1 || !self.began_close;
        loop {
            self.check()?;
            let result = self
                .service
                .read_workspace_close(WorkbenchWorkspaceCloseRead {
                    protocol_version: ProtocolVersion,
                    request_id: identity()?,
                    session_id: session_id.clone(),
                    workspace_id: workspace_id.clone(),
                })
                .ok_or(Failure::CloseIncomplete {})?;
            let (observed, attempt_generation, status) = match result.outcome {
                WorkbenchWorkspaceCloseReadOutcome::Available {
                    close_request_id,
                    attempt_generation,
                    status,
                    ..
                } => (close_request_id, attempt_generation, status),
                // Only a Close takes a Workspace away, and one that is no longer retained finished.
                WorkbenchWorkspaceCloseReadOutcome::NotClosing {} if !present => {
                    self.plan.progress.workspace = WorktreeWorkspaceDisposition::Closed {
                        workspace_id,
                        close_request_id,
                    };
                    return Ok(());
                }
                _ => return Err(Failure::CloseIncomplete {}),
            };
            if observed != close_request_id {
                return Err(Failure::CloseIncomplete {});
            }
            if quiesce
                && self
                    .service
                    .coordinator
                    .lock()
                    .map_err(|_| Failure::Internal {})?
                    .worktree_authority()
                    .ok_or(Failure::Internal {})?
                    .worktree_close_quiesced(self.plan, &close_request_id)
            {
                return Ok(());
            }
            match status {
                WorkbenchTabCloseStatus::Closed { .. } => {
                    self.plan.progress.workspace = WorktreeWorkspaceDisposition::Closed {
                        workspace_id,
                        close_request_id,
                    };
                    return Ok(());
                }
                // Only an active Close is progress; a parked one waits for resume.
                WorkbenchTabCloseStatus::Closing { .. }
                | WorkbenchTabCloseStatus::DisposedAwaitingPublication {
                    reason:
                        orchbee_workbench_protocol::WorkbenchTabClosePublicationReason::Preparing
                        | orchbee_workbench_protocol::WorkbenchTabClosePublicationReason::TargetCleanupPending,
                    resumable: false,
                } => thread::sleep(Duration::from_millis(50)),
                WorkbenchTabCloseStatus::CleanupBlocked {
                    resumable: true, ..
                }
                | WorkbenchTabCloseStatus::DisposedAwaitingPublication {
                    resumable: true, ..
                } if may_resume => {
                    may_resume = false;
                    let _result =
                        self.service
                            .resume_workspace_close(WorkbenchWorkspaceCloseResume {
                                protocol_version: ProtocolVersion,
                                request_id: identity()?,
                                session_id: session_id.clone(),
                                workspace_id: workspace_id.clone(),
                                close_request_id: close_request_id.clone(),
                                expected_attempt_generation: attempt_generation,
                            });
                }
                // This Close continuation requires the corresponding published receipt; other child states cannot prove final disposal.
                _ => {
                    self.worker()?;
                    return Err(Failure::CloseIncomplete {});
                }
            }
        }
    }
}

/// Puts a reused ungrouped Workspace where a new one would land: the requested Project, the source's
/// Project, or a new one the two found together. A Workspace that already has a Project stays in it,
/// and a Directory source without a Project leaves it ungrouped.
fn group_reused(
    authority: &mut WorkbenchAuthority,
    plan: &WorktreeOperationPlan,
    reused: &WorkbenchWorkspaceId,
    project_label: WorkbenchLabel,
) -> Result<(), Failure> {
    let navigation = &authority.snapshot().navigation;
    if !navigation
        .workspace(reused)
        .is_some_and(|workspace| workspace.project_id.is_none())
    {
        return Ok(());
    }
    let project_id = match (&plan.source_workspace_id, &plan.project_id) {
        (Some(source), _) if source == reused => return Ok(()),
        (Some(source), _) => {
            let grouped = navigation
                .workspace(source)
                .ok_or(Failure::AssociationFailed {})?
                .project_id
                .clone();
            match grouped {
                Some(project_id) => project_id,
                None => {
                    let outcome = organize(
                        authority,
                        WorkbenchAction::WorkspaceCreateProject {
                            workspace_id: source.clone(),
                            label: project_label,
                        },
                    )?;
                    let WorkbenchCommandOutcome::WorkspaceProjectChanged {
                        project_id: Some(project_id),
                        ..
                    } = outcome
                    else {
                        return Err(Failure::AssociationFailed {});
                    };
                    project_id
                }
            }
        }
        (None, Some(project_id)) => project_id.clone(),
        (None, None) => return Ok(()),
    };
    let outcome = organize(
        authority,
        WorkbenchAction::WorkspaceSetProject {
            workspace_id: reused.clone(),
            project_id: Some(project_id),
        },
    )?;
    if matches!(
        outcome,
        WorkbenchCommandOutcome::WorkspaceProjectChanged { .. }
    ) {
        Ok(())
    } else {
        Err(Failure::AssociationFailed {})
    }
}

/// One organization command at the current revision, under the gate the caller already holds.
fn organize(
    authority: &mut WorkbenchAuthority,
    action: WorkbenchAction,
) -> Result<WorkbenchCommandOutcome, Failure> {
    let command = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: identity()?,
        session_id: authority.session_id().clone(),
        expected_revision: authority.snapshot().revision,
        action,
    };
    let request = WorkbenchReadOrNavigationRequest::try_from(WorkbenchRequest::Command(command))
        .map_err(|_| Failure::Internal {})?;
    let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone());
    match authority.execute(Some(&grant), request) {
        WorkbenchResponse::Command(result) => Ok(result.outcome),
        _ => Err(Failure::AssociationFailed {}),
    }
}
