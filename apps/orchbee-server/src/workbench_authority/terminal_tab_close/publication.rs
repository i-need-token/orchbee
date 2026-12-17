//! Prepares exact membership removal and projection publication only after captured close
//! targets satisfy cleanup requirements. It commits logical closure without terminating a
//! process or fabricating disposal evidence.

use std::time::Instant;

use orchbee_workbench_protocol::{
    WorkbenchAction, WorkbenchRequestId, WorkbenchRevision, WorkbenchTabClosePublicationReason,
    WorkbenchTabCloseStatus,
};

use super::super::terminal_membership::{WorkbenchTerminalInvariantError, workspace_membership};
use super::super::{
    RetainedRequest, WorkbenchAuthority, WorkbenchTerminalMembership, WorkbenchTerminalTab,
};
use super::super::{layout_replace, panel_contents};
use super::{CloseRecord, CloseScope};
use crate::workbench_projection::{PreparedProjectionAdvance, WorkbenchProjectionStore};
use orchbee_workbench_protocol::{PanelNode, TerminalPresentationId, WorkbenchPanelId};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorkbenchTabClosePublicationError {
    OperationUnavailable,
    NotReady,
    AuthorityRetired,
    CompositionMismatch,
    PreparationFailed,
}

pub struct PreparedWorkbenchTabClosePublication<'a> {
    projection: &'a mut WorkbenchProjectionStore,
    record: &'a mut CloseRecord,
    retired: &'a mut bool,
    last_identity: &'a mut u128,
    /// The last identity a layout replacement's new Areas take.
    next_identity: Option<u128>,
    prepared: PreparedProjectionAdvance,
    before: WorkbenchTerminalMembership,
    after: WorkbenchTerminalMembership,
    removed_members: Vec<WorkbenchTerminalTab>,
    revision: WorkbenchRevision,
    status: WorkbenchTabCloseStatus,
}

impl PreparedWorkbenchTabClosePublication<'_> {
    #[must_use]
    pub fn before_membership(&self) -> &WorkbenchTerminalMembership {
        &self.before
    }
    #[must_use]
    pub fn after_membership(&self) -> &WorkbenchTerminalMembership {
        &self.after
    }
    #[must_use]
    pub fn exact_removed_members(&self) -> &[WorkbenchTerminalTab] {
        &self.removed_members
    }
    #[must_use]
    pub fn status(&self) -> &WorkbenchTabCloseStatus {
        &self.status
    }
    #[must_use]
    pub const fn revision(&self) -> WorkbenchRevision {
        self.revision
    }

    /// Session composition failure retains known disposal; it cannot become a pre-effect rejection.
    pub fn retire_composition_failure(self) {
        *self.retired = true;
        self.record
            .publication_failed(WorkbenchTabClosePublicationReason::AuthorityRetired);
    }

    /// Commit together with Session's separately prepared reference update under the same gate.
    #[must_use]
    pub fn commit(self) -> WorkbenchTabCloseStatus {
        self.projection.commit_prepared(self.prepared);
        if let Some(next_identity) = self.next_identity {
            *self.last_identity = next_identity;
        }
        self.record.commit_closed(self.revision);
        self.status
    }
}

impl WorkbenchAuthority {
    pub fn prepare_terminal_tab_close_publication(
        &mut self,
        close_request_id: &WorkbenchRequestId,
        now: Instant,
    ) -> Result<PreparedWorkbenchTabClosePublication<'_>, WorkbenchTabClosePublicationError> {
        if self.worktree_holds_close(close_request_id) {
            return Err(WorkbenchTabClosePublicationError::NotReady);
        }
        let Some(record) = self.close_record_mut(close_request_id) else {
            return Err(WorkbenchTabClosePublicationError::OperationUnavailable);
        };
        if record.next_step(now).next() != super::continuation::CloseContinuationNext::Publication
            || !record.publication_ready()
        {
            record.renew_if_parked(now);
            return Err(WorkbenchTabClosePublicationError::NotReady);
        }
        let record = self
            .close_record(close_request_id)
            .ok_or(WorkbenchTabClosePublicationError::OperationUnavailable)?;
        if self.retired {
            return self.fail_close_publication(
                now,
                close_request_id,
                WorkbenchTabClosePublicationError::AuthorityRetired,
            );
        }
        let targets: Vec<_> = record.targets().cloned().collect();
        let scope = record.scope.clone();
        let replacement = match &record.command.action {
            WorkbenchAction::WorkspaceReplaceLayout { layout, .. } => Some(layout.clone()),
            _ => None,
        };
        // The scope-level Context identity — never a member — is the
        // publication address; a zero-member Context scope has no first leaf.
        let context_id = record.terminal_context_id.clone();
        let tab_id = record.tab_id().cloned();
        let panel_id = record.panel_id().cloned();
        let presentation_id = record.presentation_id().cloned();
        if self.ledger_bytes < record.reserved_bytes {
            return self.fail_close_publication(
                now,
                close_request_id,
                WorkbenchTabClosePublicationError::CompositionMismatch,
            );
        }
        if (matches!(
            scope,
            CloseScope::Tab | CloseScope::Panel | CloseScope::Child
        ) && tab_id.is_none())
            || (matches!(scope, CloseScope::Panel | CloseScope::Child) && panel_id.is_none())
            || (matches!(scope, CloseScope::Child) && presentation_id.is_none())
        {
            return self.fail_close_publication(
                now,
                close_request_id,
                WorkbenchTabClosePublicationError::CompositionMismatch,
            );
        }
        // A Workspace Close re-proves every Area of Tabs of its Workspace.
        let before = match &scope {
            CloseScope::Context { workspace_id, .. } => {
                let snapshot = self.projection.snapshot();
                snapshot
                    .navigation
                    .workspace(workspace_id)
                    .ok_or(WorkbenchTerminalInvariantError)
                    .and_then(|workspace| workspace_membership(snapshot, workspace))
            }
            CloseScope::Tab | CloseScope::Panel | CloseScope::Child => {
                self.presentation_membership(&context_id)
            }
        };
        let before = match before {
            Ok(membership) => membership,
            Err(_error) => {
                return self.fail_close_publication(
                    now,
                    close_request_id,
                    WorkbenchTabClosePublicationError::CompositionMismatch,
                );
            }
        };
        // Compare every captured Presentation, not only the Panel's primary.
        // Exact order also detects child reordering while disposal was in flight.
        let actual_members = before.members().iter().filter(|member| match &scope {
            CloseScope::Context { .. } => true,
            CloseScope::Tab => Some(member.tab_id()) == tab_id.as_ref(),
            CloseScope::Panel => {
                Some(member.tab_id()) == tab_id.as_ref()
                    && Some(member.panel_id()) == panel_id.as_ref()
            }
            CloseScope::Child => {
                Some(member.tab_id()) == tab_id.as_ref()
                    && Some(member.panel_id()) == panel_id.as_ref()
                    && Some(member.presentation_id()) == presentation_id.as_ref()
            }
        });
        if before.terminal_context_id() != &context_id
            || !actual_members.eq(targets.iter().map(|target| &target.member))
        {
            return self.fail_close_publication(
                now,
                close_request_id,
                WorkbenchTabClosePublicationError::CompositionMismatch,
            );
        }
        let mut candidate = self.projection.snapshot().clone();
        let mut next_identity = None;
        let Some(revision) = candidate
            .revision
            .value()
            .checked_add(1)
            .map(WorkbenchRevision::new)
        else {
            return self.fail_close_publication(
                now,
                close_request_id,
                WorkbenchTabClosePublicationError::CompositionMismatch,
            );
        };
        match &scope {
            // Strict membership proved the exact Tab/Panel/Presentation/binding tuple above.
            CloseScope::Tab => {
                let Some(context) = candidate
                    .terminal_contexts
                    .iter_mut()
                    .find(|context| context.terminal_context_id == context_id)
                else {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                };
                let Some(index) = context
                    .tabs
                    .iter()
                    .position(|tab| Some(&tab.tab_id) == tab_id.as_ref())
                else {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                };
                // Only the vacated source group belongs to this Close. Unrelated groups,
                // including empty groups created by another Client, remain authoritative.
                panel_contents::remove_tab(context, index);
            }
            CloseScope::Panel => {
                let panel_id = panel_id
                    .as_ref()
                    .ok_or(WorkbenchTabClosePublicationError::CompositionMismatch)?;
                let Some(context) = candidate
                    .terminal_contexts
                    .iter_mut()
                    .find(|context| context.terminal_context_id == context_id)
                else {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                };
                let Some(tab_index) = context
                    .tabs
                    .iter()
                    .position(|tab| Some(&tab.tab_id) == tab_id.as_ref())
                else {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                };
                // Every content of the Panel closes with it, files included. Sibling Closes may
                // already have collapsed the tree, so the leaf can be the whole Tab.
                if !panel_contents::close_panel(context, tab_index, panel_id) {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                }
            }
            CloseScope::Child => {
                let (Some(panel_id), Some(presentation_id)) =
                    (panel_id.as_ref(), presentation_id.as_ref())
                else {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                };
                // Only the child leaves; its Panel, primary, other children and Tab stay.
                let removed = candidate
                    .terminal_contexts
                    .iter_mut()
                    .find(|context| context.terminal_context_id == context_id)
                    .and_then(|context| {
                        context
                            .tabs
                            .iter_mut()
                            .find(|tab| Some(&tab.tab_id) == tab_id.as_ref())
                    })
                    .is_some_and(|tab| remove_leaf_child(&mut tab.root, panel_id, presentation_id));
                if !removed {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                }
            }
            CloseScope::Context { workspace_id, .. } if let Some(layout) = &replacement => {
                // One authoritative projection commit replaces the Areas of the Workspace, which
                // stays with its File Bar; the template's Areas take the identities free now.
                if candidate
                    .navigation
                    .workspace(workspace_id)
                    .is_none_or(|workspace| workspace.terminal_context_id != context_id)
                {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                }
                let mut cursor = self.last_identity;
                let installed = layout_replace::admit_pages(
                    &candidate,
                    workspace_id,
                    layout,
                    self.peek_pages().count(),
                )
                .and_then(|()| {
                    layout_replace::install(&mut candidate, workspace_id, layout, &mut cursor)
                });
                // The Session may hold more pages or Terminal Contexts than it did when the
                // replacement was accepted; the old Areas then stay until it is resumed.
                if installed.is_err() {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::PreparationFailed,
                    );
                }
                next_identity = Some(cursor);
            }
            CloseScope::Context { workspace_id, .. } => {
                // One authoritative projection commit removes the Workspace
                // with the Terminal Context of each of its Areas of Tabs;
                // Project, Directories, checkout, and branch are not touched by
                // construction.
                let Some(workspace_index) =
                    candidate
                        .navigation
                        .workspaces
                        .iter()
                        .position(|workspace| {
                            workspace.workspace_id == *workspace_id
                                && workspace.terminal_context_id == context_id
                        })
                else {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                };
                let removed = candidate.navigation.workspaces.remove(workspace_index);
                candidate
                    .navigation
                    .workspace_order
                    .retain(|id| id != workspace_id);
                let contexts = removed.terminal_contexts();
                let remaining = candidate.terminal_contexts.len();
                candidate
                    .terminal_contexts
                    .retain(|context| !contexts.contains(&&context.terminal_context_id));
                if candidate.terminal_contexts.len() + contexts.len() != remaining {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                }
            }
        }
        candidate.revision = revision;
        let after = if let CloseScope::Context { workspace_id, .. } = &scope
            && replacement.is_some()
        {
            // A replaced layout's terminals have not started, so none is a member yet.
            match candidate
                .navigation
                .workspace(workspace_id)
                .ok_or(WorkbenchTerminalInvariantError)
                .and_then(|workspace| workspace_membership(&candidate, workspace))
            {
                Ok(membership) => membership,
                Err(_error) => {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                }
            }
        } else if matches!(scope, CloseScope::Context { .. }) {
            WorkbenchTerminalMembership::removed_workspace(context_id.clone())
        } else {
            match super::super::terminal_membership::presentation_membership(
                &candidate,
                &context_id,
            ) {
                Ok(membership) => membership,
                Err(_error) => {
                    return self.fail_close_publication(
                        now,
                        close_request_id,
                        WorkbenchTabClosePublicationError::CompositionMismatch,
                    );
                }
            }
        };
        let Ok(prepared) = self.projection.prepare_candidate(candidate) else {
            return self.fail_close_publication(
                now,
                close_request_id,
                WorkbenchTabClosePublicationError::PreparationFailed,
            );
        };
        let status = WorkbenchTabCloseStatus::Closed { revision };
        let Some(RetainedRequest::TabClose(record)) = self.ledger.get_mut(close_request_id) else {
            return Err(WorkbenchTabClosePublicationError::OperationUnavailable);
        };
        Ok(PreparedWorkbenchTabClosePublication {
            projection: &mut self.projection,
            record,
            retired: &mut self.retired,
            last_identity: &mut self.last_identity,
            next_identity,
            prepared,
            before,
            after,
            removed_members: targets.into_iter().map(|target| target.member).collect(),
            revision,
            status,
        })
    }

    fn fail_close_publication<T>(
        &mut self,
        now: Instant,
        close_request_id: &WorkbenchRequestId,
        failure: WorkbenchTabClosePublicationError,
    ) -> Result<T, WorkbenchTabClosePublicationError> {
        if matches!(
            failure,
            WorkbenchTabClosePublicationError::CompositionMismatch
        ) {
            self.retired = true;
        }
        let reason = if self.retired {
            WorkbenchTabClosePublicationReason::AuthorityRetired
        } else {
            WorkbenchTabClosePublicationReason::PreparationFailed
        };
        if let Some(record) = self.close_record_mut(close_request_id) {
            record.publication_failed(reason);
            record.renew_if_parked(now);
        }
        Err(failure)
    }
}

/// Removes the child Presentation `presentation_id` from the leaf Panel `panel_id`.
fn remove_leaf_child(
    node: &mut PanelNode,
    panel_id: &WorkbenchPanelId,
    presentation_id: &TerminalPresentationId,
) -> bool {
    match node {
        PanelNode::Panel(panel) if &panel.panel_id == panel_id => {
            panel.terminals_mut().any(|terminal| {
                let Some(index) = terminal
                    .child_presentations
                    .iter()
                    .position(|child| &child.presentation_id == presentation_id)
                else {
                    return false;
                };
                terminal.child_presentations.remove(index);
                true
            })
        }
        PanelNode::Split { children, .. } => children
            .iter_mut()
            .any(|slot| remove_leaf_child(&mut slot.node, panel_id, presentation_id)),
        PanelNode::Panel(_) => false,
    }
}
