//! Prepares exact restored presentation bindings against checkpoint topology and commits a
//! validated projection advance, or holds a Presentation unbound when its directory is
//! unavailable or its terminal had ended before the restart. Each Presentation restores on the machine its terminal runs on. One a remote node
//! serves is bound to a terminal that node kept running, or to one started there again once the
//! node serves, in its Workspace's folder when its Workspace is on that machine, else in that
//! machine's home; one that still shows a terminal the node no longer runs gives way to a fresh
//! Presentation bound to the new one. A Presentation this computer serves in a Workspace of another
//! machine starts in this computer's home. It neither reads checkpoint storage nor probes, launches
//! or adopts a physical terminal.

use std::{collections::BTreeMap, fmt};

use orchbee_workbench_protocol::{
    ContractError, Directory, PanelNode, Presentation, PresentationBinding,
    PresentationLaunchFailure, PresentationLaunchProgram, PresentationTerminalEnd, SessionId,
    Snapshot, TerminalPresentationId, WorkbenchDirectoryPath, WorkbenchMachineId, WorkbenchPanelId,
    WorkbenchPlacement, WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId, WorkerId,
};

use super::WorkbenchAuthority;
use crate::workbench_projection::{PreparedProjectionAdvance, ProjectionAdvanceError};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorkbenchRestoreError {
    Unavailable,
    ForeignWorker,
    TargetChanged,
    AlreadyBound,
    RevisionExhausted,
    InvalidProjection(ContractError),
}

impl fmt::Display for WorkbenchRestoreError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unavailable => formatter.write_str("Workbench restoration is unavailable"),
            Self::ForeignWorker => {
                formatter.write_str("restore target belongs to a different Worker")
            }
            Self::TargetChanged => {
                formatter.write_str("restore target membership or directory changed")
            }
            Self::AlreadyBound => {
                formatter.write_str("restore target already has a terminal binding")
            }
            Self::RevisionExhausted => formatter.write_str("Workbench revision is exhausted"),
            Self::InvalidProjection(error) => error.fmt(formatter),
        }
    }
}

impl std::error::Error for WorkbenchRestoreError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::InvalidProjection(error) => Some(error),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WorkbenchRestoreTarget {
    session_id: SessionId,
    /// The Worker the target is bound on: this computer's, or the Worker of the remote node of the
    /// machine its terminal runs on.
    worker: WorkerId,
    /// The machine its terminal runs on.
    placement: WorkbenchPlacement,
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
    presentation_id: TerminalPresentationId,
    working_directory: Option<WorkbenchDirectoryPath>,
    restored_directory: Option<WorkbenchDirectoryPath>,
    restored_output: Option<u64>,
    /// How its terminal had ended before the restart, which keeps it unbound until a person
    /// reopens it.
    restored_end: Option<PresentationTerminalEnd>,
    /// The binding the Presentation still shows of a terminal its node no longer runs, which a
    /// fresh Presentation bound to the new terminal replaces in its place.
    replaces: Option<PresentationBinding>,
}

impl WorkbenchRestoreTarget {
    #[must_use]
    pub fn terminal_context_id(&self) -> &WorkbenchTerminalContextId {
        &self.terminal_context_id
    }
    #[must_use]
    pub fn tab_id(&self) -> &WorkbenchTabId {
        &self.tab_id
    }
    #[must_use]
    pub fn panel_id(&self) -> &WorkbenchPanelId {
        &self.panel_id
    }
    #[must_use]
    pub fn presentation_id(&self) -> &TerminalPresentationId {
        &self.presentation_id
    }
    /// The machine its terminal runs on.
    #[must_use]
    pub const fn placement(&self) -> &WorkbenchPlacement {
        &self.placement
    }
    /// The kept recent output token this Presentation was restored with, if any.
    #[must_use]
    pub const fn restored_output(&self) -> Option<u64> {
        self.restored_output
    }
    /// How this Presentation's terminal had ended before the restart, if it had.
    #[must_use]
    pub const fn restored_end(&self) -> Option<PresentationTerminalEnd> {
        self.restored_end
    }
    /// The binding of a terminal its node no longer runs that this Presentation still shows, which
    /// a fresh Presentation replaces once the new terminal is reserved; none for an unbound one.
    #[must_use]
    pub const fn replaces(&self) -> Option<&PresentationBinding> {
        self.replaces.as_ref()
    }
    #[must_use]
    pub fn working_directory(&self) -> Option<&WorkbenchDirectoryPath> {
        self.restored_directory
            .as_ref()
            .or(self.working_directory.as_ref())
    }
    /// The retained per-Presentation directory alone, without the Workspace default.
    #[must_use]
    pub fn restored_directory(&self) -> Option<&WorkbenchDirectoryPath> {
        self.restored_directory.as_ref()
    }
}

pub struct PreparedWorkbenchRestoreBinding<'authority> {
    authority: &'authority mut WorkbenchAuthority,
    advance: PreparedProjectionAdvance,
    revision: WorkbenchRevision,
    /// The identity a fresh Presentation took, which the commit makes the last one issued.
    last_identity: Option<u128>,
    /// The Presentation the new terminal starts for, whose earlier end leaves with the binding.
    presentation_id: TerminalPresentationId,
}

impl PreparedWorkbenchRestoreBinding<'_> {
    pub fn commit(self) -> WorkbenchRevision {
        self.authority.projection.commit_prepared(self.advance);
        if let Some(last) = self.last_identity {
            self.authority.last_identity = last;
        }
        self.authority.restart_ends.remove(&self.presentation_id);
        self.revision
    }
}

/// Where a restore starts terminals again: the machine, the Worker that serves it there, and the
/// terminals that Worker no longer runs, whose Presentations fresh ones replace.
#[derive(Clone, Copy)]
struct RestoreSource<'a> {
    placement: &'a WorkbenchPlacement,
    worker: &'a WorkerId,
    gone: &'a [PresentationBinding],
}

impl WorkbenchAuthority {
    /// The unbound Presentations whose terminals run on this computer, each to start again on
    /// `local_worker`: in its Workspace's folder when its Workspace is on this computer, else in
    /// this computer's home.
    pub fn restoration_targets(
        &self,
        local_worker: &WorkerId,
    ) -> Result<Vec<WorkbenchRestoreTarget>, WorkbenchRestoreError> {
        if self.retired {
            return Err(WorkbenchRestoreError::Unavailable);
        }
        let snapshot = self.snapshot();
        let directories = context_directories(snapshot, local_worker)?;
        let mut targets = Vec::new();
        for context in &snapshot.terminal_contexts {
            let workspace = snapshot
                .navigation
                .context_placement(&context.terminal_context_id);
            let working_directory = match workspace {
                WorkbenchPlacement::Local => directories
                    .get(&context.terminal_context_id)
                    .ok_or(WorkbenchRestoreError::TargetChanged)?
                    .clone(),
                WorkbenchPlacement::Machine(_) => None,
            };
            self.push_targets(
                &mut targets,
                &RestoreSource {
                    placement: &WorkbenchPlacement::Local,
                    worker: local_worker,
                    gone: &[],
                },
                context,
                &workspace,
                working_directory.as_ref(),
            );
        }
        Ok(targets)
    }

    /// The unbound Presentations whose terminals run on `machine`, whose remote node's Worker
    /// connects as `worker`: those a Server binds again to the terminals that node kept running,
    /// and then those it starts there again once the node serves, with each Presentation that
    /// still shows one of `gone`, a terminal the node no longer runs, which a fresh Presentation
    /// replaces. Each names its Workspace's folder on the machine when its Workspace is there. A
    /// Presentation whose terminal a machine stopped is none of them.
    pub fn node_restoration_targets(
        &self,
        machine: &WorkbenchMachineId,
        worker: &WorkerId,
        gone: &[PresentationBinding],
    ) -> Result<Vec<WorkbenchRestoreTarget>, WorkbenchRestoreError> {
        if self.retired {
            return Err(WorkbenchRestoreError::Unavailable);
        }
        let snapshot = self.snapshot();
        let placement = WorkbenchPlacement::Machine(machine.clone());
        let mut targets = Vec::new();
        for context in &snapshot.terminal_contexts {
            let workspace = snapshot
                .navigation
                .context_placement(&context.terminal_context_id);
            let folder = node_directory(snapshot, &context.terminal_context_id)
                .filter(|directory| directory.machine.as_ref() == Some(machine))
                .map(|directory| &directory.path);
            self.push_targets(
                &mut targets,
                &RestoreSource {
                    placement: &placement,
                    worker,
                    gone,
                },
                context,
                &workspace,
                folder,
            );
        }
        Ok(targets)
    }

    /// Adds to `targets` each Presentation of `context`, whose Workspace places terminals on
    /// `workspace`, that runs where `source` restores and is unbound or shows one of its gone
    /// terminals, bound on its Worker in `folder`; never one whose terminal a machine stopped, nor
    /// a draft of an Agent's start.
    fn push_targets(
        &self,
        targets: &mut Vec<WorkbenchRestoreTarget>,
        source: &RestoreSource<'_>,
        context: &orchbee_workbench_protocol::TerminalContext,
        workspace: &WorkbenchPlacement,
        folder: Option<&WorkbenchDirectoryPath>,
    ) {
        let RestoreSource {
            placement,
            worker,
            gone,
        } = *source;
        let snapshot = self.snapshot();
        for tab in &context.tabs {
            super::super::terminal_membership::visit_panel_presentations(
                &tab.root,
                &mut |panel_id, presentation| {
                    if presentation.placement(workspace) != *placement {
                        return;
                    }
                    let replaces = presentation
                        .binding
                        .as_ref()
                        .filter(|shown| gone.contains(shown));
                    // A draft of an Agent's start never starts by itself.
                    if (presentation.binding.is_none() || replaces.is_some())
                        && presentation.agent_draft.is_none()
                        && !self.machine_stopped(&presentation.presentation_id)
                    {
                        targets.push(WorkbenchRestoreTarget {
                            session_id: snapshot.session_id.clone(),
                            worker: worker.clone(),
                            placement: placement.clone(),
                            terminal_context_id: context.terminal_context_id.clone(),
                            tab_id: tab.tab_id.clone(),
                            panel_id: panel_id.clone(),
                            presentation_id: presentation.presentation_id.clone(),
                            working_directory: folder.cloned(),
                            restored_directory: self
                                .restart_directories
                                .get(&presentation.presentation_id)
                                .cloned(),
                            restored_output: self
                                .restart_outputs
                                .get(&presentation.presentation_id)
                                .copied(),
                            restored_end: self
                                .restart_ends
                                .get(&presentation.presentation_id)
                                .copied(),
                            replaces: replaces.cloned(),
                        });
                    }
                },
            );
        }
    }

    /// Each remote machine some unbound Presentation, not a draft, whose terminal no machine
    /// stopped runs its terminal on, a terminal the Session no longer runs there, which it starts
    /// there again once the node serves; with the Worker id the Session's Directories name for that
    /// machine's node, if any.
    #[must_use]
    pub fn nodes_to_reopen(&self) -> Vec<(WorkbenchMachineId, Option<WorkerId>)> {
        let snapshot = self.snapshot();
        let mut machines = std::collections::BTreeSet::new();
        for context in &snapshot.terminal_contexts {
            let workspace = snapshot
                .navigation
                .context_placement(&context.terminal_context_id);
            for tab in &context.tabs {
                super::super::terminal_membership::visit_panel_presentations(
                    &tab.root,
                    &mut |_, presentation| {
                        if presentation.binding.is_none()
                            && presentation.agent_draft.is_none()
                            && !self.machine_stopped(&presentation.presentation_id)
                            && let WorkbenchPlacement::Machine(machine) =
                                presentation.placement(&workspace)
                        {
                            machines.insert(machine);
                        }
                    },
                );
            }
        }
        machines
            .into_iter()
            .map(|machine| {
                let worker = snapshot
                    .navigation
                    .directories
                    .iter()
                    .find(|directory| directory.machine.as_ref() == Some(&machine))
                    .map(|directory| directory.worker_id.clone());
                (machine, worker)
            })
            .collect()
    }

    /// The one restore target naming `presentation_id`, if that Presentation is still unbound.
    pub fn restoration_target(
        &self,
        local_worker: &WorkerId,
        presentation_id: &TerminalPresentationId,
    ) -> Result<Option<WorkbenchRestoreTarget>, WorkbenchRestoreError> {
        Ok(self
            .restoration_targets(local_worker)?
            .into_iter()
            .find(|target| &target.presentation_id == presentation_id))
    }

    /// The runtime composes this effect-free projection preparation with a fresh terminal
    /// reservation; dispatch happens only after both owners have committed under one lock. A held
    /// restore's unavailable-directory fact leaves with the new binding.
    pub fn prepare_restored_terminal(
        &mut self,
        target: &WorkbenchRestoreTarget,
        binding: PresentationBinding,
        launch_program: Option<PresentationLaunchProgram>,
    ) -> Result<PreparedWorkbenchRestoreBinding<'_>, WorkbenchRestoreError> {
        if self.retired {
            return Err(WorkbenchRestoreError::Unavailable);
        }
        if self.session_id() != &target.session_id {
            return Err(WorkbenchRestoreError::TargetChanged);
        }
        if binding.worker_id != target.worker {
            return Err(WorkbenchRestoreError::ForeignWorker);
        }
        // A replaced Presentation gives way to a fresh one in its place, so that no Client takes
        // the new terminal for the one it showed.
        let fresh = match target.replaces {
            None => None,
            Some(_) => {
                let last = super::super::allocate(self.last_identity, 1)
                    .map_err(|_| WorkbenchRestoreError::Unavailable)?;
                let id = TerminalPresentationId::parse(&super::super::identity(last))
                    .map_err(|_| WorkbenchRestoreError::Unavailable)?;
                Some((last, id))
            }
        };
        let (advance, revision) = self.prepare_target_change(target, |presentation| {
            presentation.binding = Some(binding);
            presentation.launch_program = launch_program;
            presentation.launch_failure = None;
            presentation.agent_not_resumed = None;
            presentation.agent_start_failure = None;
            presentation.new_conversation = None;
            if let Some((_, id)) = &fresh {
                presentation.presentation_id = id.clone();
            }
        })?;
        Ok(PreparedWorkbenchRestoreBinding {
            authority: self,
            advance,
            revision,
            last_identity: fresh.map(|(last, _)| last),
            presentation_id: target.presentation_id.clone(),
        })
    }

    /// Keeps `target` unbound in its place, naming the unavailable `directory` it would have
    /// started in. Its restart directory and Agent reference stay as retained, so later captures
    /// keep them; nothing retries the launch.
    pub fn hold_restored_terminal(
        &mut self,
        target: &WorkbenchRestoreTarget,
        directory: WorkbenchDirectoryPath,
        agent_resume: bool,
    ) -> Result<WorkbenchRevision, WorkbenchRestoreError> {
        let (advance, revision) = self.prepare_target_change(target, |presentation| {
            presentation.launch_failure = Some(Box::new(
                PresentationLaunchFailure::directory_unavailable(directory, agent_resume),
            ));
        })?;
        self.projection.commit_prepared(advance);
        Ok(revision)
    }

    /// Keeps `target` unbound in its place, naming how its terminal had ended before the restart
    /// and the directory a reopened shell starts in: the one it retained, else its Workspace's
    /// folder, as a restore would start it. Its restart directory and kept output stay as retained,
    /// so later captures keep them; nothing starts on its own.
    pub fn hold_ended_terminal(
        &mut self,
        target: &WorkbenchRestoreTarget,
        end: PresentationTerminalEnd,
    ) -> Result<WorkbenchRevision, WorkbenchRestoreError> {
        let directory = target.working_directory().cloned();
        let (advance, revision) = self.prepare_target_change(target, |presentation| {
            presentation.launch_failure = Some(Box::new(
                PresentationLaunchFailure::ended_before_restart(end, directory),
            ));
        })?;
        self.projection.commit_prepared(advance);
        Ok(revision)
    }

    /// Drops the restart directory and Agent reference a Presentation retained, once its terminal
    /// started somewhere else. Reports whether an Agent reference was dropped.
    pub fn forget_restart_intent(&mut self, presentation_id: &TerminalPresentationId) -> bool {
        self.restart_directories.remove(presentation_id);
        self.restart_agent_sessions
            .remove(presentation_id)
            .is_some()
    }

    /// Rechecks the target against current topology and retained directories, then validates the
    /// complete projection with `change` applied to the still unbound Presentation, or to the one
    /// that still shows the binding the target replaces.
    fn prepare_target_change(
        &self,
        target: &WorkbenchRestoreTarget,
        change: impl FnOnce(&mut Presentation),
    ) -> Result<(PreparedProjectionAdvance, WorkbenchRevision), WorkbenchRestoreError> {
        if self.retired {
            return Err(WorkbenchRestoreError::Unavailable);
        }
        if self.session_id() != &target.session_id {
            return Err(WorkbenchRestoreError::TargetChanged);
        }
        if self.restart_directories.get(&target.presentation_id)
            != target.restored_directory.as_ref()
        {
            return Err(WorkbenchRestoreError::TargetChanged);
        }
        let current = self.snapshot();
        let workspace = current
            .navigation
            .context_placement(&target.terminal_context_id);
        match node_directory(current, &target.terminal_context_id) {
            // A terminal of its Workspace's machine restores in the Workspace's folder; on a node
            // the same node must still serve it from that folder.
            _ if target.placement != workspace => {
                if target.working_directory.is_some() {
                    return Err(WorkbenchRestoreError::TargetChanged);
                }
            }
            Some(directory)
                if directory.worker_id == target.worker
                    && target.working_directory.as_ref() == Some(&directory.path) => {}
            Some(_) => return Err(WorkbenchRestoreError::TargetChanged),
            None => {
                let directories = context_directories(current, &target.worker)?;
                if directories.get(&target.terminal_context_id) != Some(&target.working_directory) {
                    return Err(WorkbenchRestoreError::TargetChanged);
                }
            }
        }
        let mut candidate = current.clone();
        let tab = candidate
            .terminal_contexts
            .iter_mut()
            .find(|context| context.terminal_context_id == target.terminal_context_id)
            .and_then(|context| {
                context
                    .tabs
                    .iter_mut()
                    .find(|tab| tab.tab_id == target.tab_id)
            })
            .ok_or(WorkbenchRestoreError::TargetChanged)?;
        let presentation =
            find_presentation(&mut tab.root, target).ok_or(WorkbenchRestoreError::TargetChanged)?;
        // The terminal must still run on the machine the target restores it on.
        if presentation.placement(&workspace) != target.placement {
            return Err(WorkbenchRestoreError::TargetChanged);
        }
        match (&presentation.binding, &target.replaces) {
            (None, None) => {}
            (Some(shown), Some(replaced)) if shown == replaced => {}
            (Some(_), None) => return Err(WorkbenchRestoreError::AlreadyBound),
            _ => return Err(WorkbenchRestoreError::TargetChanged),
        }
        change(presentation);
        let revision = WorkbenchRevision::new(
            current
                .revision
                .value()
                .checked_add(1)
                .ok_or(WorkbenchRestoreError::RevisionExhausted)?,
        );
        candidate.revision = revision;
        let advance = self
            .projection
            .prepare_candidate(candidate)
            .map_err(|error| {
                WorkbenchRestoreError::InvalidProjection(match error {
                    ProjectionAdvanceError::Contract(error) => error,
                    ProjectionAdvanceError::SessionMismatch
                    | ProjectionAdvanceError::NonIncreasingRevision
                    | ProjectionAdvanceError::PublicationInvariant => {
                        ContractError::InvalidDocument
                    }
                })
            })?;
        Ok((advance, revision))
    }
}

/// The working directory of each Terminal Context this computer serves. A context whose Workspace a
/// remote node serves has none, since its terminals start again only on that node; a Directory of
/// any other Worker refuses.
fn context_directories(
    snapshot: &Snapshot,
    local_worker: &WorkerId,
) -> Result<
    BTreeMap<WorkbenchTerminalContextId, Option<WorkbenchDirectoryPath>>,
    WorkbenchRestoreError,
> {
    let mut directories = BTreeMap::new();
    if snapshot
        .navigation
        .directories
        .iter()
        .any(|directory| directory.machine.is_none() && directory.worker_id != *local_worker)
    {
        return Err(WorkbenchRestoreError::ForeignWorker);
    }
    for workspace in &snapshot.navigation.workspaces {
        let directory = workspace
            .primary_directory_id
            .as_ref()
            .map(|id| {
                snapshot
                    .navigation
                    .directory(id)
                    .ok_or(WorkbenchRestoreError::TargetChanged)
            })
            .transpose()?;
        if directory.is_some_and(|directory| directory.machine.is_some()) {
            continue;
        }
        let directory = directory.map(|directory| directory.path.clone());
        // Every Area of Tabs of the Workspace starts its terminals in the Workspace's folder.
        for context in workspace.terminal_contexts() {
            if directories
                .insert(context.clone(), directory.clone())
                .is_some()
            {
                return Err(WorkbenchRestoreError::TargetChanged);
            }
        }
    }
    Ok(directories)
}

/// The primary Directory of `context`'s Workspace when a remote node serves it, which names that
/// node's Worker and the Workspace's folder on the machine; none for a context this computer
/// serves.
pub(super) fn node_directory<'snapshot>(
    snapshot: &'snapshot Snapshot,
    context: &WorkbenchTerminalContextId,
) -> Option<&'snapshot Directory> {
    snapshot
        .navigation
        .context_workspace(context)
        .and_then(|workspace| workspace.primary_directory_id.as_ref())
        .and_then(|id| snapshot.navigation.directory(id))
        .filter(|directory| directory.machine.is_some())
}

fn find_presentation<'node>(
    node: &'node mut PanelNode,
    target: &WorkbenchRestoreTarget,
) -> Option<&'node mut Presentation> {
    match node {
        PanelNode::Panel(panel) => {
            if panel.panel_id != target.panel_id {
                return None;
            }
            panel
                .presentations_mut()
                .find(|presentation| presentation.presentation_id == target.presentation_id)
        }
        PanelNode::Split { children, .. } => children
            .iter_mut()
            .find_map(|child| find_presentation(&mut child.node, target)),
    }
}
