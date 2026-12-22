//! Prepares exact membership removal and projection publication only after captured close
//! targets satisfy cleanup requirements. It commits logical closure without terminating a
//! process or fabricating disposal evidence.

use std::time::Instant;

use orchbee_workbench_protocol::{
    PanelNode, Snapshot, TerminalPresentationId, WorkbenchAction, WorkbenchRequestId,
    WorkbenchRevision, WorkbenchTabClosePublicationReason, WorkbenchTabCloseStatus,
    WorkbenchWorkspaceId,
};

use super::super::terminal_membership::{presentation_membership, workspace_membership};
use super::super::{RetainedRequest, WorkbenchAuthority, WorkbenchTerminalTab};
use super::super::{layout_replace, panel_contents};
use super::{CloseRecord, CloseScope};
use crate::workbench_projection::{PreparedProjectionAdvance, WorkbenchProjectionStore};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum WorkbenchTabClosePublicationError {
    OperationUnavailable,
    NotReady,
    AuthorityRetired,
    CompositionMismatch,
    PreparationFailed,
}

/// What a ready Close publishes.
struct Removal {
    /// The projection without what the Close removes; absent when the Closes inside it already
    /// removed all of it.
    candidate: Option<Snapshot>,
    /// The last identity a layout replacement's new Areas take.
    next_identity: Option<u128>,
}

pub struct PreparedWorkbenchTabClosePublication<'a> {
    projection: &'a mut WorkbenchProjectionStore,
    record: &'a mut CloseRecord,
    retired: &'a mut bool,
    last_identity: &'a mut u128,
    next_identity: Option<u128>,
    prepared: Option<PreparedProjectionAdvance>,
    revision: WorkbenchRevision,
    status: WorkbenchTabCloseStatus,
}

impl PreparedWorkbenchTabClosePublication<'_> {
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
        if let Some(prepared) = self.prepared {
            self.projection.commit_prepared(prepared);
        }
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
        if self.close_waits(close_request_id) {
            return Err(WorkbenchTabClosePublicationError::NotReady);
        }
        let Some(record) = self.close_record_mut(close_request_id) else {
            return Err(WorkbenchTabClosePublicationError::OperationUnavailable);
        };
        if record.step(false, &[], now).next()
            != super::continuation::CloseContinuationNext::Publication
            || !record.publication_ready()
        {
            record.renew_if_parked(now);
            return Err(WorkbenchTabClosePublicationError::NotReady);
        }
        let record = self
            .close_record(close_request_id)
            .ok_or(WorkbenchTabClosePublicationError::OperationUnavailable)?;
        let removal = if self.retired {
            Err(WorkbenchTabClosePublicationError::AuthorityRetired)
        } else {
            self.close_removal(record)
        };
        let removal = removal.and_then(|removal| {
            // A Close whose removal the Closes inside it made is done at the present revision.
            let Some(candidate) = removal.candidate else {
                return Ok((None, self.projection.snapshot().revision, None));
            };
            let revision = candidate.revision;
            self.projection
                .prepare_candidate(candidate)
                .map(|prepared| (Some(prepared), revision, removal.next_identity))
                .map_err(|_error| WorkbenchTabClosePublicationError::PreparationFailed)
        });
        let (prepared, revision, next_identity) = match removal {
            Ok(removal) => removal,
            Err(failure) => {
                self.fail_close_publication(now, close_request_id, failure);
                return Err(failure);
            }
        };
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
            revision,
            status: WorkbenchTabCloseStatus::Closed { revision },
        })
    }

    /// The projection without what `record` removes, wherever that stands now. Exactly the
    /// terminals the Close ended must stand in it.
    fn close_removal(
        &self,
        record: &CloseRecord,
    ) -> Result<Removal, WorkbenchTabClosePublicationError> {
        let mismatch = WorkbenchTabClosePublicationError::CompositionMismatch;
        let snapshot = self.projection.snapshot();
        let revision = snapshot
            .revision
            .value()
            .checked_add(1)
            .map(WorkbenchRevision::new)
            .ok_or(mismatch)?;
        let reach = record.reach();
        if let CloseScope::Context { workspace_id, .. } = reach.scope {
            return self.workspace_removal(record, workspace_id, revision);
        }
        let Some(standing) = reach.standing(snapshot) else {
            // A Panel's Close takes the Tab it empties, so the Closes inside a Tab's own can leave
            // it nothing to remove.
            return if *reach.scope == CloseScope::Tab && record.target_count() == 0 {
                Ok(Removal {
                    candidate: None,
                    next_identity: None,
                })
            } else {
                Err(mismatch)
            };
        };
        let present = presentation_membership(snapshot, standing.terminal_context_id)
            .map_err(|_error| mismatch)?;
        let present = present.members().iter().filter(|member| match reach.scope {
            CloseScope::Panel => reach.panel_id == Some(member.panel_id()),
            CloseScope::Child => reach.presentation_id == Some(member.presentation_id()),
            CloseScope::Tab | CloseScope::Context { .. } => reach.tab_id == Some(member.tab_id()),
        });
        if !ended_exactly(record, present) {
            return Err(mismatch);
        }
        let mut candidate = snapshot.clone();
        candidate.revision = revision;
        let context = candidate
            .terminal_contexts
            .iter_mut()
            .find(|context| &context.terminal_context_id == standing.terminal_context_id)
            .ok_or(mismatch)?;
        let tab = context
            .tabs
            .iter()
            .position(|tab| tab.tab_id == standing.tab.tab_id)
            .ok_or(mismatch)?;
        let removed = match reach.scope {
            // Every content of the Panel closes with it, files included. Sibling Closes may
            // already have collapsed the tree, so the leaf can be the whole Tab.
            CloseScope::Panel => reach
                .panel_id
                .is_some_and(|panel_id| panel_contents::close_panel(context, tab, panel_id)),
            // Only the child leaves; its Panel, primary, other children and Tab stay.
            CloseScope::Child => reach.presentation_id.is_some_and(|presentation_id| {
                remove_child(&mut context.tabs[tab].root, presentation_id)
            }),
            // Only the vacated source group belongs to this Close. Unrelated groups,
            // including empty groups created by another Client, remain authoritative.
            CloseScope::Tab | CloseScope::Context { .. } => {
                panel_contents::remove_tab(context, tab);
                true
            }
        };
        removed
            .then_some(Removal {
                candidate: Some(candidate),
                next_identity: None,
            })
            .ok_or(mismatch)
    }

    fn workspace_removal(
        &self,
        record: &CloseRecord,
        workspace_id: &WorkbenchWorkspaceId,
        revision: WorkbenchRevision,
    ) -> Result<Removal, WorkbenchTabClosePublicationError> {
        let mismatch = WorkbenchTabClosePublicationError::CompositionMismatch;
        let snapshot = self.projection.snapshot();
        let workspace = snapshot
            .navigation
            .workspace(workspace_id)
            .ok_or(mismatch)?;
        // Every Area of Tabs the Workspace has now: a Close inside it can have taken one along.
        let present = workspace_membership(snapshot, workspace).map_err(|_error| mismatch)?;
        if !ended_exactly(record, present.members().iter()) {
            return Err(mismatch);
        }
        let mut candidate = snapshot.clone();
        candidate.revision = revision;
        if let WorkbenchAction::WorkspaceReplaceLayout { layout, .. } = &record.command.action {
            // One authoritative projection commit replaces the Areas of the Workspace, which
            // stays with its File Bar; the template's Areas take the identities free now.
            let mut cursor = self.last_identity;
            layout_replace::admit_pages(
                &candidate,
                workspace_id,
                layout,
                self.peek_pages().count(),
            )
            .and_then(|()| {
                layout_replace::install(&mut candidate, workspace_id, layout, &mut cursor)
            })
            // The Session may hold more pages or Terminal Contexts than it did when the
            // replacement was accepted; the old Areas then stay until it is resumed.
            .map_err(|_error| WorkbenchTabClosePublicationError::PreparationFailed)?;
            return Ok(Removal {
                candidate: Some(candidate),
                next_identity: Some(cursor),
            });
        }
        // One authoritative projection commit removes the Workspace with the Terminal Context of
        // each of its Areas of Tabs; Project, Directories, checkout, and branch are not touched by
        // construction.
        let contexts = workspace.terminal_contexts();
        candidate
            .terminal_contexts
            .retain(|context| !contexts.contains(&&context.terminal_context_id));
        candidate
            .navigation
            .workspaces
            .retain(|workspace| &workspace.workspace_id != workspace_id);
        candidate
            .navigation
            .workspace_order
            .retain(|id| id != workspace_id);
        Ok(Removal {
            candidate: Some(candidate),
            next_identity: None,
        })
    }

    fn fail_close_publication(
        &mut self,
        now: Instant,
        close_request_id: &WorkbenchRequestId,
        failure: WorkbenchTabClosePublicationError,
    ) {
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
    }
}

/// Whether the terminals `present` in what `record` removes are exactly the ones it ended. A move
/// can have given them another Tab, Panel or place since.
fn ended_exactly<'a>(
    record: &'a CloseRecord,
    present: impl Iterator<Item = &'a WorkbenchTerminalTab>,
) -> bool {
    let sorted = |members: &mut dyn Iterator<Item = &'a WorkbenchTerminalTab>| {
        let mut members: Vec<_> = members
            .map(|member| (member.presentation_id(), member.binding()))
            .collect();
        members.sort_unstable_by_key(|(presentation_id, _)| *presentation_id);
        members
    };
    sorted(&mut { present }) == sorted(&mut record.members())
}

/// Removes the child terminal `presentation_id` from the Panel that holds it.
fn remove_child(root: &mut PanelNode, presentation_id: &TerminalPresentationId) -> bool {
    let mut removed = false;
    root.visit_panels_mut(&mut |panel| {
        for terminal in panel.terminals_mut() {
            let children = terminal.child_presentations.len();
            terminal
                .child_presentations
                .retain(|child| &child.presentation_id != presentation_id);
            removed |= terminal.child_presentations.len() != children;
        }
    });
    removed
}
