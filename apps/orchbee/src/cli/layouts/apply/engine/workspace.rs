//! Puts a Workspace's whole layout in place of its current one, and proves it stays there.
use super::{Change, Destination, Engine, Owned, error, internal, ownership};
use crate::cli::{Failure, FailureKind, query};
use orchbee_workbench_protocol::{
    CloseOperationOutcome, CloseOperationRead, CloseOperationTarget, ProtocolVersion,
    WorkbenchAction, WorkbenchCommandOutcome, WorkbenchRequestId, WorkbenchTabCloseStatus,
    WorkbenchWorkspaceId,
};
use serde_json::json;

impl Engine<'_> {
    /// Replaces the whole layout in one step of the Session and takes its new Tabs as the
    /// workflow's own. The old Tabs close as a Workspace Close does, and the new layout stands in
    /// the revision that finishes it.
    pub(super) fn replace_layout(&mut self) -> Result<(), Failure> {
        let Destination::Workspace {
            workspace_id,
            layout,
        } = &self.destination
        else {
            return Err(internal());
        };
        let (workspace_id, layout) = (workspace_id.clone(), *layout);
        let outcome = self.layout_command(
            "replace",
            WorkbenchAction::WorkspaceReplaceLayout {
                workspace_id: workspace_id.clone(),
                layout: layout.clone(),
                leave_confirmed: false,
            },
        )?;
        let WorkbenchCommandOutcome::WorkspaceCloseAccepted {
            close_request_id, ..
        } = outcome
        else {
            return Err(internal());
        };
        self.receipt.recovery = json!({"outcome":"preserved"});
        let revision = self.closed(&close_request_id, |engine| {
            engine.read_replacement(&workspace_id, &close_request_id)
        })?;
        self.refresh(revision)?;
        let placed = ownership::placed(&self.snapshot, &workspace_id, layout)?;
        if let Change::Workspace { tabs, .. } = &mut self.receipt.change {
            *tabs = placed.iter().map(|(_, tab)| tab.tab_id.clone()).collect();
        }
        self.owned = self
            .plans
            .iter()
            .zip(placed)
            .map(|(plan, (context, tab))| Owned::prove(plan, context, tab))
            .collect::<Result<_, _>>()?;
        self.check()
    }

    /// The replacement's own Close, which the Session keeps by its request once the Workspace it
    /// ran in is no longer closing.
    fn read_replacement(
        &mut self,
        workspace_id: &WorkbenchWorkspaceId,
        close: &WorkbenchRequestId,
    ) -> Result<WorkbenchTabCloseStatus, Failure> {
        let read = CloseOperationRead {
            protocol_version: ProtocolVersion,
            request_id: query::request_id()?,
            session_id: self.snapshot.session_id.clone(),
            operation_id: close.clone(),
        };
        match self
            .client
            .close_operation(read, self.deadline, self.signals.poll_fd())
            .map(|reply| reply.outcome)
        {
            Ok(CloseOperationOutcome::Available {
                target: CloseOperationTarget::Workspace { workspace_id: read },
                status,
                ..
            }) if &read == workspace_id => Ok(status),
            _ => Err(error(FailureKind::ServiceUnavailable, "close-incomplete")),
        }
    }

    /// Refuses once the Workspace's layout, or a Tab of it, is no longer the one put in place.
    pub(super) fn still_placed(&self) -> Result<(), Failure> {
        let Destination::Workspace {
            workspace_id,
            layout,
        } = &self.destination
        else {
            return Err(internal());
        };
        let placed = ownership::placed(&self.snapshot, workspace_id, layout)?;
        if placed
            .iter()
            .map(|(_, tab)| &tab.tab_id)
            .eq(self.owned.iter().map(|owned| &owned.tab.tab_id))
        {
            Ok(())
        } else {
            Err(ownership::changed())
        }
    }
}
