//! Validates closed membership and prepares its replacement only after matching
//! close-reconciliation and attachment cleanup evidence. It does not close a terminal or treat
//! disappearance from a snapshot as physical disposal proof.

use super::{
    AttachmentKey, CarrierFailure, ClientPhase, MembershipCleanup, MembershipResultKey,
    OperationDeadlines, PendingMembership, PreparedMembershipCandidate, PreparedMembershipInstall,
    WorkbenchClientState,
};
use crate::workbench_projection::validate_closed_tab;
use crate::workbench_state::CloseReconciliationMarker;
use orchbee_workbench_protocol::WorkbenchSnapshotOutcome;

impl WorkbenchClientState {
    pub(crate) fn prepare_close_membership_candidate(
        &self,
        marker: &CloseReconciliationMarker,
        outcome: WorkbenchSnapshotOutcome,
    ) -> Result<Option<PreparedMembershipCandidate>, CarrierFailure> {
        self.close
            .prepare_consumption(marker)
            .map_err(|_| CarrierFailure::Protocol)?;
        let WorkbenchSnapshotOutcome::Available { snapshot } = outcome else {
            return Ok(None);
        };
        let candidate = self
            .cache
            .project_snapshot(&snapshot)
            .map_err(|_| CarrierFailure::AuthorityDivergence)?;
        let candidate = validate_closed_tab(&self.cache, marker.origin().expectation(), candidate)
            .map_err(|_| CarrierFailure::AuthorityDivergence)?;
        let selected = self.desired.as_ref().map(|key| key.anchor().tab_id());
        let ordinal = selected.and_then(|tab| self.cache.tab_index(tab));
        self.prepare_membership_candidate(candidate, selected, ordinal, None, None)
            .map(Some)
    }

    /// Whether the close `marker` reconciles took a Tab of an Area of Tabs this window does not
    /// keep showing: another Area, which the window left as the close took its Tabs away, or the
    /// one it shows when that Area [leaves with its closes](Self::area_leaves_with_close) and the
    /// keys go beside it. No membership here changes, so the reconciliation only consumes the
    /// close.
    pub(crate) fn close_left_with_area(&self, marker: &CloseReconciliationMarker) -> bool {
        let area = marker.origin().key().target().terminal_context_id();
        self.cache
            .terminal_context_id()
            .is_some_and(|shown| shown != area)
            || self.area_leaves_with_close(area)
    }

    /// Consumes the reconciliation of a close that [left with its Area](Self::close_left_with_area).
    pub(crate) fn consume_left_close_reconciliation(
        &mut self,
        marker: &CloseReconciliationMarker,
    ) -> Result<(), CarrierFailure> {
        let prepared = self
            .close
            .prepare_consumption(marker)
            .map_err(|_| CarrierFailure::Protocol)?;
        self.close.commit_consumption(prepared);
        Ok(())
    }

    pub(crate) fn stage_close_membership_cleanup(
        &mut self,
        marker: &CloseReconciliationMarker,
        prepared: PreparedMembershipCandidate,
        deadlines: OperationDeadlines,
    ) -> Result<MembershipCleanup, CarrierFailure> {
        self.close
            .prepare_consumption(marker)
            .map_err(|_| CarrierFailure::Protocol)?;
        if !self.invariant_holds()
            || self.pending_membership.is_some()
            || self.cache != prepared.baseline
            || self.desired != prepared.baseline_desired
            || prepared.preserves_selection()
            || !self.membership_cleanup_ready()
        {
            return Err(CarrierFailure::Protocol);
        }
        let old = self
            .desired
            .as_ref()
            .map(|key| key.anchor().clone())
            .ok_or(CarrierFailure::Protocol)?;
        let selected = self.active().cloned().ok_or(CarrierFailure::Protocol)?;
        if selected.key().anchor() != &old {
            return Err(CarrierFailure::Protocol);
        }
        let binding = self
            .cache
            .tabs()
            .get(selected.index)
            .ok_or(CarrierFailure::Protocol)?
            .panel(selected.panel_index())
            .ok_or(CarrierFailure::Protocol)?;
        let binding = self
            .selected_presentation(binding)
            .and_then(crate::workbench_projection::ClientPresentation::binding);
        let proof = self
            .definitive_closed_attachment(marker.origin(), &old, binding)
            .map(std::sync::Arc::new);
        let cleanup = MembershipCleanup {
            result: MembershipResultKey::Close(marker.origin().key().clone()),
            old,
            deadlines,
            installs_candidate: true,
            close_marker: Some(Box::new(marker.clone())),
            closed_proof: proof,
        };
        self.pending_membership = Some(PendingMembership {
            cleanup: cleanup.clone(),
            prepared: Some(prepared),
        });
        self.phase = ClientPhase::ReconcilingMembership(selected);
        Ok(cleanup)
    }

    pub(crate) fn prepare_close_membership_install(
        &mut self,
        marker: &CloseReconciliationMarker,
        prepared: PreparedMembershipCandidate,
        desired: Option<AttachmentKey>,
        deadlines: Option<OperationDeadlines>,
    ) -> Result<PreparedMembershipInstall<'_>, CarrierFailure> {
        self.prepare_membership_install_inner(
            prepared,
            desired,
            deadlines,
            None,
            Some(marker),
            false,
        )
    }

    pub(crate) fn validate_membership_gone(
        &self,
        cleanup: &MembershipCleanup,
        proof: &super::super::DefinitiveClosedAttachment,
    ) -> bool {
        cleanup
            .closed_proof()
            .is_some_and(|expected| expected.as_ref() == proof)
            && proof.attachment_key() == cleanup.old()
            && cleanup
                .close_marker()
                .is_some_and(|marker| marker.origin().expectation() == proof.closed_expectation())
            && self
                .pending_membership
                .as_ref()
                .is_some_and(|pending| &pending.cleanup == cleanup)
    }
}
