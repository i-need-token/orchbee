//! Opening, submitting and settling a Workspace Close, for the tests that close a Workspace.

use super::super::{ClientActionDisposition, ModalPresentation, WorkbenchClientUi};
use crate::client_view::ClientKey;
use crate::workbench_client::mailbox::CommandMailbox;
use crate::workbench_state::workspace_close::{
    WorkspaceCloseOperation, WorkspaceCloseResult, WorkspaceCloseTarget,
};
use orchbee_workbench_protocol::{
    WorkbenchRevision, WorkbenchTabCloseAttemptGeneration, WorkbenchTabClosePhase,
    WorkbenchTabCloseStatus, WorkbenchWorkspaceCloseCounts, WorkbenchWorkspaceCloseReadOutcome,
    WorkbenchWorkspaceId,
};

pub(in crate::workbench_client) fn open_confirmation(
    ui: &mut WorkbenchClientUi,
    target: Option<&WorkbenchWorkspaceId>,
) -> ClientActionDisposition {
    let (Some(mailbox), Some(state)) = (ui.mailbox.as_ref(), ui.state.as_mut()) else {
        return ClientActionDisposition::KeepNavigator;
    };
    if mailbox
        .apply_local_for(state, |state| {
            match target {
                Some(target) => state.open_workspace_close_at(target),
                None => state.open_workspace_close(),
            }
            .ok_or(())
        })
        .is_ok()
    {
        ClientActionDisposition::DismissNavigator
    } else {
        ClientActionDisposition::KeepNavigator
    }
}
pub(in crate::workbench_client) fn submit(
    ui: &mut WorkbenchClientUi,
    mailbox: &CommandMailbox,
) -> super::super::super::mailbox::CommandLease {
    assert_eq!(
        open_confirmation(ui, None),
        ClientActionDisposition::DismissNavigator
    );
    let token = ui.view().workspace_close_confirmation().unwrap().token();
    ui.after_workspace_close_draw(Some(ModalPresentation::Presented(token)));
    assert!(ui.capture_confirmation_key(ClientKey::Enter));
    mailbox.try_recv().unwrap().unwrap()
}
pub(in crate::workbench_client::ui) fn receipt(
    operation: &WorkspaceCloseOperation,
    closed: bool,
) -> WorkspaceCloseResult {
    let WorkspaceCloseTarget::Workspace {
        workspace_id,
        terminal_context_id,
    } = &operation.target
    else {
        unreachable!()
    };
    let accepted = orchbee_client_exchange::workbench::WorkbenchWorkspaceCloseAccepted {
        close_request_id: operation.request_id.clone(),
        workspace_id: workspace_id.clone(),
        terminal_context_id: terminal_context_id.clone(),
        accepted_revision: operation.baseline.revision(),
    };
    WorkspaceCloseResult::WorkspaceObserved {
        outcome: Box::new(WorkbenchWorkspaceCloseReadOutcome::Available {
            close_request_id: accepted.close_request_id.clone(),
            workspace_id: accepted.workspace_id.clone(),
            terminal_context_id: accepted.terminal_context_id.clone(),
            attempt_generation: WorkbenchTabCloseAttemptGeneration::new(1).unwrap(),
            status: if closed {
                WorkbenchTabCloseStatus::Closed {
                    revision: WorkbenchRevision::new(2),
                }
            } else {
                WorkbenchTabCloseStatus::Closing {
                    phase: WorkbenchTabClosePhase::Queued,
                }
            },
            counts: WorkbenchWorkspaceCloseCounts::default(),
            members: Vec::new(),
        }),
        accepted,
    }
}
