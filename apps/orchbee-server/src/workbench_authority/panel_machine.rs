//! Starts a terminal of a Panel again on another machine: its main terminal, whose machine the
//! Panel's is, or one of its child terminals; or again on its own machine when it still runs on a
//! Terminal Host older than its Worker, which a failed move left it on. A fresh Presentation in the
//! same place shows the new terminal and records its machine while that differs from its
//! Workspace's, so no Client takes the new terminal for the one it showed; the Panel's other
//! terminals keep running where they run. It is decided against the terminal's current machine
//! and Host rather than a revision fence, and nothing is journaled: a repeat after success finds
//! the terminal on that machine and its Worker's Host already and changes nothing. It neither
//! reaches a machine nor starts or stops a terminal.

use super::{PlanFailure, WorkbenchAuthority, WorkbenchGrant, result, unavailable};
use crate::workbench_projection::PreparedProjectionAdvance;
use orchbee_workbench_protocol::{
    ContractError, PanelNode, Presentation, PresentationBinding, PresentationLaunchProgram,
    TerminalId, TerminalPresentationId, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
    WorkbenchCommandResult, WorkbenchCommandUnavailableReason, WorkbenchDirectoryPath,
    WorkbenchPanelId, WorkbenchPlacement, WorkbenchProtocolDocument, WorkbenchRejectionReason,
    WorkbenchRevision, WorkbenchTabId, WorkbenchTerminalContextId, serialize_document,
};

/// A terminal of a Panel about to start again on another machine, as the Session stands before
/// that machine is reached.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PanelMachineChange {
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
    presentation_id: TerminalPresentationId,
    replaces: Option<PresentationBinding>,
    current: WorkbenchPlacement,
    target: WorkbenchPlacement,
    workspace: WorkbenchPlacement,
    folder: WorkbenchDirectoryPath,
}

impl PanelMachineChange {
    /// The terminal the Presentation shows now, which the new one replaces; none for one unbound.
    #[must_use]
    pub const fn replaces(&self) -> Option<&PresentationBinding> {
        self.replaces.as_ref()
    }

    /// The Presentation that shows the terminal now, which a fresh one replaces.
    #[must_use]
    pub const fn presentation_id(&self) -> &TerminalPresentationId {
        &self.presentation_id
    }

    /// Whether the terminal starts again on the machine it runs on, as one left on a Host older
    /// than its Worker does.
    #[must_use]
    pub fn in_place(&self) -> bool {
        self.replaces.is_some() && self.current == self.target
    }

    /// The machine the terminal runs on now.
    #[must_use]
    pub const fn current(&self) -> &WorkbenchPlacement {
        &self.current
    }

    /// The machine it goes to.
    #[must_use]
    pub const fn target(&self) -> &WorkbenchPlacement {
        &self.target
    }

    /// The machine its Workspace places terminals on.
    #[must_use]
    pub const fn workspace(&self) -> &WorkbenchPlacement {
        &self.workspace
    }

    /// The Workspace's folder, on the Workspace's machine.
    #[must_use]
    pub const fn folder(&self) -> &WorkbenchDirectoryPath {
        &self.folder
    }

    #[must_use]
    pub const fn terminal_context_id(&self) -> &WorkbenchTerminalContextId {
        &self.terminal_context_id
    }

    #[must_use]
    pub const fn tab_id(&self) -> &WorkbenchTabId {
        &self.tab_id
    }

    #[must_use]
    pub const fn panel_id(&self) -> &WorkbenchPanelId {
        &self.panel_id
    }

    /// Whether `other` starts the same terminal again on the same machine; the Workspace's folder
    /// may have moved meanwhile.
    fn same_terminal(&self, other: &Self) -> bool {
        self.terminal_context_id == other.terminal_context_id
            && self.tab_id == other.tab_id
            && self.panel_id == other.panel_id
            && self.presentation_id == other.presentation_id
            && self.replaces == other.replaces
            && self.current == other.current
            && self.target == other.target
    }
}

/// What a change of a terminal's machine finds before anything reaches a machine.
#[derive(Debug)]
pub enum PanelMachinePreflight {
    /// Its answer, which needs no machine: a refusal, or `unchanged` for a terminal that runs on
    /// that machine already and is not left behind on an older Host.
    Answered(WorkbenchCommandResult),
    /// The change, once the machine it goes to is reached.
    Change(PanelMachineChange),
}

/// The fresh Presentation that shows a terminal started again on another machine, prepared under
/// the Session gate together with that terminal's reservation.
pub struct PreparedPanelMachine<'authority> {
    authority: &'authority mut WorkbenchAuthority,
    advance: PreparedProjectionAdvance,
    revision: WorkbenchRevision,
    last_identity: u128,
    replaced: TerminalPresentationId,
    presentation_id: TerminalPresentationId,
}

impl PreparedPanelMachine<'_> {
    /// The fresh Presentation's id.
    #[must_use]
    pub const fn presentation_id(&self) -> &TerminalPresentationId {
        &self.presentation_id
    }

    /// Commits the fresh Presentation; the replaced one's restart intent leaves with it.
    pub fn commit(self) -> WorkbenchRevision {
        let authority = self.authority;
        authority.projection.commit_prepared(self.advance);
        authority.last_identity = self.last_identity;
        authority.restart_directories.remove(&self.replaced);
        authority.restart_outputs.remove(&self.replaced);
        authority.restart_agent_sessions.remove(&self.replaced);
        authority.restart_ends.remove(&self.replaced);
        self.revision
    }
}

impl WorkbenchAuthority {
    /// What `command`, a `panel.set-machine` or `panel.set-machine-if-idle`, would change. `left`
    /// names the terminals that still run on a Host older than their Worker, which start again on
    /// the machine they run on. The Session releases its gates while the caller reaches the
    /// machine and repeats this at commit.
    #[must_use]
    pub fn preflight_panel_machine(
        &self,
        grant: Option<&WorkbenchGrant>,
        command: &WorkbenchCommand,
        left: &[TerminalId],
    ) -> PanelMachinePreflight {
        if !grant.is_some_and(|grant| {
            grant.session_id == *self.session_id()
                && grant.mutate_navigation
                && grant.create_terminal
                && grant.close_terminal
        }) {
            return PanelMachinePreflight::Answered(result(
                command,
                WorkbenchCommandOutcome::Denied {},
            ));
        }
        if let Some(response) = self.command_preflight(command) {
            return PanelMachinePreflight::Answered(response);
        }
        match self.panel_machine_change(command, left) {
            Ok(change) => PanelMachinePreflight::Change(change),
            Err(outcome) => PanelMachinePreflight::Answered(result(command, *outcome)),
        }
    }

    /// Prepares the fresh Presentation that shows `binding`, the terminal reserved on the machine
    /// `change` names, in place of the one it replaces, when `command` still makes that change;
    /// the answer otherwise. The caller holds the Session gate and commits the reservation and this
    /// together.
    pub fn prepare_panel_machine(
        &mut self,
        grant: Option<&WorkbenchGrant>,
        command: &WorkbenchCommand,
        change: &PanelMachineChange,
        binding: PresentationBinding,
        launch_program: Option<PresentationLaunchProgram>,
    ) -> Result<PreparedPanelMachine<'_>, Box<WorkbenchCommandResult>> {
        let busy = || {
            Box::new(result(
                command,
                unavailable(WorkbenchCommandUnavailableReason::ServerBusy),
            ))
        };
        // A restart in place stays admitted for the terminal the caller found left behind.
        let left = change
            .replaces
            .as_ref()
            .filter(|_| change.in_place())
            .map_or(&[][..], |binding| {
                std::slice::from_ref(&binding.terminal_id)
            });
        match self.preflight_panel_machine(grant, command, left) {
            PanelMachinePreflight::Answered(response) => return Err(Box::new(response)),
            PanelMachinePreflight::Change(current) if current.same_terminal(change) => {}
            // The terminal or its machine changed since the caller reached the machine.
            PanelMachinePreflight::Change(_) => return Err(busy()),
        }
        let (last_identity, presentation_id) = super::allocate(self.last_identity, 1)
            .ok()
            .and_then(|last| {
                TerminalPresentationId::parse(&super::identity(last))
                    .ok()
                    .map(|id| (last, id))
            })
            .ok_or_else(busy)?;
        let snapshot = self.projection.snapshot();
        let workspace = snapshot
            .navigation
            .context_placement(&change.terminal_context_id);
        let mut candidate = snapshot.clone();
        let presentation = candidate
            .terminal_contexts
            .iter_mut()
            .find(|context| context.terminal_context_id == change.terminal_context_id)
            .and_then(|context| {
                context
                    .tabs
                    .iter_mut()
                    .find(|tab| tab.tab_id == change.tab_id)
            })
            .and_then(|tab| {
                presentation_mut(&mut tab.root, &change.panel_id, &change.presentation_id)
            })
            .ok_or_else(busy)?;
        presentation.presentation_id = presentation_id.clone();
        presentation.binding = Some(binding);
        presentation.machine = (change.target != workspace).then(|| change.target.clone());
        presentation.launch_program = launch_program;
        presentation.launch_failure = None;
        presentation.agent_not_resumed = None;
        presentation.agent_start_failure = None;
        let revision = self.next_revision().map_err(|failure| match failure {
            PlanFailure::Rejected(reason) => Box::new(result(command, self.rejected(reason))),
            PlanFailure::Internal => busy(),
        })?;
        candidate.revision = revision;
        let encoded = serialize_document(&WorkbenchProtocolDocument::Snapshot(candidate)).map_err(
            |error| match error {
                ContractError::EncodedValueTooLarge { .. } => Box::new(result(
                    command,
                    self.rejected(WorkbenchRejectionReason::ResourceLimit),
                )),
                ContractError::InvalidDocument | ContractError::WrongDocumentKind => busy(),
            },
        )?;
        let advance = self
            .projection
            .prepare_advance(&encoded)
            .map_err(|_error| busy())?;
        Ok(PreparedPanelMachine {
            authority: self,
            advance,
            revision,
            last_identity,
            replaced: change.presentation_id.clone(),
            presentation_id,
        })
    }

    fn panel_machine_change(
        &self,
        command: &WorkbenchCommand,
        left: &[TerminalId],
    ) -> Result<PanelMachineChange, Box<WorkbenchCommandOutcome>> {
        let (WorkbenchAction::PanelSetMachine {
            terminal_context_id,
            tab_id,
            panel_id,
            presentation_id,
            machine,
            ..
        }
        | WorkbenchAction::PanelSetMachineIfIdle {
            terminal_context_id,
            tab_id,
            panel_id,
            presentation_id,
            machine,
            ..
        }) = &command.action
        else {
            return Err(Box::new(unavailable(
                WorkbenchCommandUnavailableReason::ServiceUnavailable,
            )));
        };
        let reject = |reason| Box::new(self.rejected(reason));
        let snapshot = self.projection.snapshot();
        if command.session_id != snapshot.session_id {
            return Err(reject(WorkbenchRejectionReason::SessionMismatch));
        }
        let workspace = snapshot
            .navigation
            .workspaces
            .iter()
            .find(|workspace| &workspace.terminal_context_id == terminal_context_id)
            .ok_or_else(|| reject(WorkbenchRejectionReason::TerminalContextUnavailable))?;
        let directory = workspace
            .primary_directory_id
            .as_ref()
            .and_then(|id| snapshot.navigation.directory(id))
            .ok_or_else(|| reject(WorkbenchRejectionReason::WorkspaceDirectoryUnavailable))?;
        let placement = WorkbenchPlacement::of(directory.machine.as_ref());
        let tab = snapshot
            .terminal_contexts
            .iter()
            .find(|context| &context.terminal_context_id == terminal_context_id)
            .and_then(|context| context.tabs.iter().find(|tab| &tab.tab_id == tab_id))
            .ok_or_else(|| reject(WorkbenchRejectionReason::TabUnavailable))?;
        let presentation = presentation(&tab.root, panel_id, presentation_id.as_ref())
            .ok_or_else(|| reject(WorkbenchRejectionReason::PanelUnavailable))?;
        // A Close or a creation still settling decides over the Panel's terminals first.
        if self.worktree_removal_active()
            || self.open_close_covers_context(terminal_context_id)
            || self.pending_terminal_covers_context(terminal_context_id)
        {
            return Err(Box::new(unavailable(
                WorkbenchCommandUnavailableReason::TerminalBusy,
            )));
        }
        let current = presentation.placement(&placement);
        let left_behind = presentation
            .binding
            .as_ref()
            .is_some_and(|binding| left.contains(&binding.terminal_id));
        if current == *machine && !left_behind {
            return Err(Box::new(WorkbenchCommandOutcome::Unchanged {
                revision: snapshot.revision,
            }));
        }
        Ok(PanelMachineChange {
            terminal_context_id: terminal_context_id.clone(),
            tab_id: tab_id.clone(),
            panel_id: panel_id.clone(),
            presentation_id: presentation.presentation_id.clone(),
            replaces: presentation.binding.clone(),
            current,
            target: machine.clone(),
            workspace: placement,
            folder: workspace
                .terminal_directory
                .clone()
                .unwrap_or_else(|| directory.path.clone()),
        })
    }
}

/// The Presentation of the Panel `panel` under `node` that `member` names, its main one for none.
fn presentation<'node>(
    node: &'node PanelNode,
    panel: &WorkbenchPanelId,
    member: Option<&TerminalPresentationId>,
) -> Option<&'node Presentation> {
    match node {
        PanelNode::Panel {
            panel_id,
            primary_presentation,
            child_presentations,
            ..
        } => {
            if panel_id != panel {
                return None;
            }
            let Some(member) = member else {
                return Some(primary_presentation);
            };
            std::iter::once(primary_presentation)
                .chain(child_presentations)
                .find(|presentation| &presentation.presentation_id == member)
        }
        PanelNode::Split { children, .. } => children
            .iter()
            .find_map(|slot| presentation(&slot.node, panel, member)),
    }
}

fn presentation_mut<'node>(
    node: &'node mut PanelNode,
    panel: &WorkbenchPanelId,
    member: &TerminalPresentationId,
) -> Option<&'node mut Presentation> {
    match node {
        PanelNode::Panel {
            panel_id,
            primary_presentation,
            child_presentations,
            ..
        } => {
            if panel_id != panel {
                return None;
            }
            std::iter::once(primary_presentation)
                .chain(child_presentations)
                .find(|presentation| &presentation.presentation_id == member)
        }
        PanelNode::Split { children, .. } => children
            .iter_mut()
            .find_map(|slot| presentation_mut(&mut slot.node, panel, member)),
    }
}
