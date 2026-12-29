//! Protocol-owned reply admission for the opaque layout and terminal creation operations: a Tab's
//! layout, a Workspace's, and one Panel terminal.
use super::{
    WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome as Outcome,
    WorkbenchCommandUnavailableReason as Unavailable, WorkbenchPanelTerminalTarget,
    WorkbenchRejectionReason as Rejection, WorkbenchTerminalOutcome, WorkbenchWorkspaceId,
};
use crate::WorkbenchWorkspaceLayoutTemplate;

impl WorkbenchCommand {
    /// Admits only layout/terminal creation receipts, including revision and target echoes.
    #[must_use]
    pub fn admits_creation_outcome(&self, outcome: &Outcome) -> bool {
        let structure = match &self.action {
            WorkbenchAction::TabCreateLayout { .. } => true,
            WorkbenchAction::PanelCreateTerminal { .. } => false,
            WorkbenchAction::WorkspaceReplaceLayout {
                workspace_id,
                layout,
                ..
            } => return self.admits_layout_replacement_outcome(workspace_id, layout, outcome),
            WorkbenchAction::ProjectCreate { .. }
            | WorkbenchAction::ProjectRename { .. }
            | WorkbenchAction::ProjectDissolve { .. }
            | WorkbenchAction::ProjectDissolveIfIdle { .. }
            | WorkbenchAction::WorkspaceCreate { .. }
            | WorkbenchAction::WorkspaceLaunch { .. }
            | WorkbenchAction::WorkspaceRename { .. }
            | WorkbenchAction::WorkspaceSetProject { .. }
            | WorkbenchAction::WorkspaceCreateProject { .. }
            | WorkbenchAction::WorkspaceMove { .. }
            | WorkbenchAction::WorkspaceMoveBlock { .. }
            | WorkbenchAction::WorkspaceClose { .. }
            | WorkbenchAction::WorkspaceCloseIfIdle { .. }
            | WorkbenchAction::WorkspacePrimaryDirectoryAccept { .. }
            | WorkbenchAction::WorkspaceSetMachine { .. }
            | WorkbenchAction::TabRename { .. }
            | WorkbenchAction::NavigationConfigure { .. }
            | WorkbenchAction::TabsConfigure { .. }
            | WorkbenchAction::PanelRename { .. }
            | WorkbenchAction::SplitRatioSet { .. }
            | WorkbenchAction::TabMove { .. }
            | WorkbenchAction::TabMoveIndex { .. }
            | WorkbenchAction::TabClose { .. }
            | WorkbenchAction::TabCloseIfIdle { .. }
            | WorkbenchAction::TabCreate { .. }
            | WorkbenchAction::PanelSplit { .. }
            | WorkbenchAction::PanelRestoreTerminal { .. }
            | WorkbenchAction::PanelClose { .. }
            | WorkbenchAction::PanelCloseIfIdle { .. }
            | WorkbenchAction::PanelSetMachine { .. }
            | WorkbenchAction::PanelSetMachineIfIdle { .. }
            | WorkbenchAction::PanelUpdateAgentDraft { .. }
            | WorkbenchAction::PanelStartAgentDraft { .. }
            | WorkbenchAction::PanelMove { .. }
            | WorkbenchAction::PanelSwap { .. }
            | WorkbenchAction::PanelRelocate { .. }
            | WorkbenchAction::ContentMove { .. }
            | WorkbenchAction::ContentClose { .. }
            | WorkbenchAction::ContentCloseIfIdle { .. }
            | WorkbenchAction::AreaMerge { .. }
            | WorkbenchAction::TabRelocate { .. }
            | WorkbenchAction::AreaRelocate { .. }
            | WorkbenchAction::AreaSplitRatioSet { .. }
            | WorkbenchAction::FileContentOpen { .. }
            | WorkbenchAction::FileContentUpdate { .. }
            | WorkbenchAction::ProcessesContentOpen { .. }
            | WorkbenchAction::ProcessesContentUpdate { .. }
            | WorkbenchAction::UsageContentOpen { .. }
            | WorkbenchAction::LaunchProfileCreate { .. }
            | WorkbenchAction::LaunchProfileDelete { .. }
            | WorkbenchAction::WebContentOpen { .. }
            | WorkbenchAction::WebContentUpdate { .. }
            | WorkbenchAction::WebContentSetMachine { .. }
            | WorkbenchAction::WebContentSetProfile { .. }
            | WorkbenchAction::BrowserProfileCreate { .. }
            | WorkbenchAction::BrowserProfileDelete { .. }
            | WorkbenchAction::BrowserProfileDeleteComplete { .. } => return false,
        };
        match outcome {
            Outcome::Denied {} => return true,
            Outcome::LaunchProfileUnavailable {} | Outcome::LaunchProfileAmbiguous { .. } => {
                return matches!(
                    self.action,
                    WorkbenchAction::PanelCreateTerminal {
                        profile: Some(_),
                        ..
                    }
                );
            }
            Outcome::Rejected { reason, .. } => {
                return match reason {
                    Rejection::SessionMismatch
                    | Rejection::RevisionMismatch
                    | Rejection::TerminalContextUnavailable
                    | Rejection::ResourceLimit
                    | Rejection::RevisionExhausted
                    | Rejection::RequestIdentityConflict => true,
                    Rejection::IdentityExhausted => {
                        structure
                            || matches!(
                                self.action,
                                WorkbenchAction::PanelCreateTerminal {
                                    target: WorkbenchPanelTerminalTarget::Child { .. },
                                    ..
                                }
                            )
                    }
                    Rejection::TabUnavailable
                    | Rejection::LaunchRequestTooLarge
                    | Rejection::PanelUnavailable
                    | Rejection::ContentUnavailable
                    | Rejection::WorkspaceDirectoryUnavailable => !structure,
                    Rejection::ProjectUnavailable
                    | Rejection::WorkspaceUnavailable
                    | Rejection::WorkspaceMoveIndexOutOfBounds
                    | Rejection::WorkspaceMoveTargetInBlock
                    | Rejection::InvalidNavigationConfiguration
                    | Rejection::WorkspaceGroupCloseRequired
                    | Rejection::WorkspaceDirectoryConflict
                    | Rejection::TabGroupUnavailable
                    | Rejection::TabMoveIndexOutOfBounds
                    | Rejection::TabMoveOrderConflict
                    | Rejection::SplitUnavailable
                    | Rejection::ConfirmationRequired
                    | Rejection::SameTab
                    | Rejection::AreaUnavailable
                    | Rejection::ContentUnsaved
                    | Rejection::LastDockedArea
                    | Rejection::PageUnsaved
                    | Rejection::ProfileUnavailable
                    | Rejection::ProfileInUse
                    | Rejection::ProfileNameTaken => false,
                    // Only a template that holds a page opens one.
                    Rejection::UrlInvalid | Rejection::AgentPagesDisabled => matches!(
                        &self.action,
                        WorkbenchAction::TabCreateLayout { layout, .. } if layout.root().holds_page()
                    ),
                };
            }
            Outcome::Unavailable { reason } => {
                return match reason {
                    Unavailable::RequestLedgerFull
                    | Unavailable::ServiceUnavailable
                    | Unavailable::TerminalBusy => true,
                    Unavailable::NoCompatibleWorker
                    | Unavailable::ServerBusy
                    | Unavailable::TerminalLimitReached
                    | Unavailable::MachineDisconnected
                    | Unavailable::TerminalRuntimeUnavailable
                    | Unavailable::DirectoryUnavailable
                    | Unavailable::DirectoryMissing
                    | Unavailable::NotADirectory
                    | Unavailable::DirectoryInaccessible => !structure,
                };
            }
            // Failure classes above are shared; success receipts still require exact action echoes.
            _ => {}
        }
        let Some(next) = self.expected_revision.value().checked_add(1) else {
            return false;
        };
        match (&self.action, outcome) {
            (
                WorkbenchAction::TabCreateLayout {
                    terminal_context_id: expected,
                    ..
                },
                Outcome::TabLayoutCreated {
                    revision,
                    terminal_context_id,
                    ..
                },
            ) => revision.value() == next && terminal_context_id == expected,
            (
                WorkbenchAction::PanelCreateTerminal {
                    terminal_context_id: context,
                    tab_id: tab,
                    panel_id: panel,
                    target,
                    geometry,
                    ..
                },
                Outcome::PanelTerminalPending {
                    revision,
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    presentation_id,
                }
                | Outcome::PanelTerminalCreated {
                    revision,
                    terminal_context_id,
                    tab_id,
                    panel_id,
                    presentation_id,
                    ..
                },
            ) => {
                revision.value() == next
                    && terminal_context_id == context
                    && tab_id == tab
                    && panel_id == panel
                    && match target {
                        WorkbenchPanelTerminalTarget::Unbound {
                            presentation_id: expected,
                        } => presentation_id == expected,
                        WorkbenchPanelTerminalTarget::Child { .. } => true,
                    }
                    && !matches!(outcome,
                    Outcome::PanelTerminalCreated { terminal_outcome: WorkbenchTerminalOutcome::Started { geometry: actual }, .. } if actual != geometry)
            }
            // Creation admits only the two success classes above; other result classes are invalid.
            _ => false,
        }
    }

    /// A layout replacement answers as the Workspace Close it runs as. It joins no other Close, so
    /// the accepted one is its own, at the revision it was sent at or the later one current once
    /// the pages it closes passed their leave checks.
    fn admits_layout_replacement_outcome(
        &self,
        workspace_id: &WorkbenchWorkspaceId,
        layout: &WorkbenchWorkspaceLayoutTemplate,
        outcome: &Outcome,
    ) -> bool {
        match outcome {
            Outcome::Denied {} => true,
            Outcome::WorkspaceCloseAccepted {
                close_request_id,
                workspace_id: closed,
                accepted_revision,
                ..
            } => {
                close_request_id == &self.request_id
                    && closed == workspace_id
                    && *accepted_revision >= self.expected_revision
                    && accepted_revision.value() != u64::MAX
            }
            Outcome::Rejected { reason, .. } => match reason {
                Rejection::UrlInvalid | Rejection::AgentPagesDisabled => layout.holds_page(),
                reason => matches!(
                    reason,
                    Rejection::SessionMismatch
                        | Rejection::RevisionMismatch
                        | Rejection::WorkspaceUnavailable
                        | Rejection::ContentUnsaved
                        | Rejection::PageUnsaved
                        | Rejection::ResourceLimit
                        | Rejection::IdentityExhausted
                        | Rejection::RevisionExhausted
                        | Rejection::RequestIdentityConflict
                ),
            },
            Outcome::Unavailable { reason } => matches!(
                reason,
                Unavailable::RequestLedgerFull
                    | Unavailable::TerminalBusy
                    | Unavailable::TerminalRuntimeUnavailable
                    | Unavailable::ServerBusy
                    | Unavailable::ServiceUnavailable
            ),
            // Every other result class answers another command.
            _ => false,
        }
    }
}
