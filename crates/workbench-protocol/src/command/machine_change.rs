//! Protocol-owned reply admission for a change of the machine a Workspace, a Tab or a terminal
//! uses.
use super::{
    WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome as Outcome,
    WorkbenchCommandUnavailableReason as Unavailable, WorkbenchRejectionReason as Rejection,
};
use crate::TabConfiguration;

/// The level a change of machine applies to.
#[derive(Clone, Copy, Eq, PartialEq)]
enum Level {
    Workspace,
    Tab,
    /// A terminal of a Panel; `asks` while it runs something.
    Terminal {
        asks: bool,
    },
}

impl WorkbenchCommand {
    /// Admits only the receipts a change of machine may answer, including revision and target
    /// echoes. A terminal's change is decided against the current Panel rather than the expected
    /// revision, so its receipt names any later revision.
    #[must_use]
    pub fn admits_machine_change_outcome(&self, outcome: &Outcome) -> bool {
        let level = match &self.action {
            WorkbenchAction::WorkspaceSetMachine { .. } => Level::Workspace,
            WorkbenchAction::TabsConfigure {
                operation: TabConfiguration::SetMachine { .. },
                ..
            } => Level::Tab,
            WorkbenchAction::PanelSetMachine { .. } => Level::Terminal { asks: false },
            WorkbenchAction::PanelSetMachineIfIdle { .. } => Level::Terminal { asks: true },
            _ => return false,
        };
        let terminal = matches!(level, Level::Terminal { .. });
        let Some(next) = self.expected_revision.value().checked_add(1) else {
            return false;
        };
        match outcome {
            Outcome::Denied {} => true,
            Outcome::Unchanged { revision } => {
                if terminal {
                    revision.value() >= self.expected_revision.value()
                } else {
                    *revision == self.expected_revision
                }
            }
            Outcome::Rejected { reason, .. } => match reason {
                Rejection::SessionMismatch
                | Rejection::RevisionMismatch
                | Rejection::RevisionExhausted
                | Rejection::RequestIdentityConflict => true,
                Rejection::WorkspaceUnavailable
                | Rejection::WorkspaceDirectoryUnavailable
                | Rejection::ResourceLimit => level == Level::Workspace || terminal,
                Rejection::TerminalContextUnavailable | Rejection::TabUnavailable => {
                    level != Level::Workspace
                }
                Rejection::PanelUnavailable | Rejection::IdentityExhausted => terminal,
                Rejection::ConfirmationRequired => level == Level::Terminal { asks: true },
                Rejection::LaunchRequestTooLarge => terminal,
                Rejection::ProjectUnavailable
                | Rejection::WorkspaceMoveIndexOutOfBounds
                | Rejection::WorkspaceMoveTargetInBlock
                | Rejection::InvalidNavigationConfiguration
                | Rejection::WorkspaceGroupCloseRequired
                | Rejection::WorkspaceDirectoryConflict
                | Rejection::TabGroupUnavailable
                | Rejection::TabMoveIndexOutOfBounds
                | Rejection::TabMoveOrderConflict
                | Rejection::SplitUnavailable
                | Rejection::SameTab
                | Rejection::ContentUnavailable
                | Rejection::AreaUnavailable
                | Rejection::ContentUnsaved
                | Rejection::LastDockedArea
                | Rejection::PageUnsaved
                | Rejection::ProfileUnavailable
                | Rejection::ProfileInUse
                | Rejection::ProfileNameTaken
                | Rejection::UrlInvalid
                | Rejection::AgentPagesDisabled => false,
            },
            Outcome::Unavailable { reason } => match reason {
                Unavailable::RequestLedgerFull
                | Unavailable::ServiceUnavailable
                | Unavailable::ServerBusy
                | Unavailable::TerminalBusy => true,
                Unavailable::NoCompatibleWorker
                | Unavailable::MachineDisconnected
                | Unavailable::DirectoryUnavailable => level != Level::Tab,
                Unavailable::TerminalLimitReached
                | Unavailable::TerminalRuntimeUnavailable
                | Unavailable::DirectoryMissing
                | Unavailable::NotADirectory
                | Unavailable::DirectoryInaccessible => terminal,
            },
            Outcome::WorkspacePrimaryDirectoryAccepted { revision, .. } => {
                level == Level::Workspace && revision.value() == next
            }
            Outcome::TabsConfigured { revision, group_id } => {
                level == Level::Tab && revision.value() == next && group_id.is_none()
            }
            Outcome::PanelTerminalCreated {
                revision,
                terminal_context_id,
                tab_id,
                panel_id,
                ..
            } => match &self.action {
                WorkbenchAction::PanelSetMachine {
                    terminal_context_id: context,
                    tab_id: tab,
                    panel_id: panel,
                    ..
                }
                | WorkbenchAction::PanelSetMachineIfIdle {
                    terminal_context_id: context,
                    tab_id: tab,
                    panel_id: panel,
                    ..
                } => {
                    revision.value() >= next
                        && terminal_context_id == context
                        && tab_id == tab
                        && panel_id == panel
                }
                _ => false,
            },
            _ => false,
        }
    }
}
