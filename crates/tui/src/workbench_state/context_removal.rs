//! Classifies canonical removal of the current context, or an accepted close that takes it out of
//! navigation, and mints a narrowly scoped permit for installing its validated fallback location.
//! It does not grant ordinary navigation authority or bypass outstanding operation and cleanup
//! fences.

use super::recovery_fence::RecoveryFence;
use super::{
    ClientContextTabs, ClientPhase, CreateTerminalProvenance, PreparedRefresh,
    WorkbenchClientState, validate_canonical_refresh,
};
use crate::workbench_projection::{
    ClientContextLocation, preferred_workspace_location, project_native_context_tabs,
};
use orchbee_workbench_protocol::{Snapshot, WorkbenchRevision};

/// Cross-context install authority minted only by the removal classifier: the
/// candidate may land on a navigation location the session never selected
/// because its current context was deleted from canonical membership. It
/// travels as a bounded private field of `PreparedMembershipCandidate`, is
/// bound to the flight generation that minted it, and is spent exactly once
/// by the install it authorizes — never ambient Client state.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ContextRemovalPermit {
    generation: u64,
    removed: ClientContextLocation,
    landing: ClientContextLocation,
    revision: WorkbenchRevision,
}

impl ContextRemovalPermit {
    pub(crate) const fn generation(&self) -> u64 {
        self.generation
    }
    pub(crate) const fn removed(&self) -> &ClientContextLocation {
        &self.removed
    }
    /// The candidate location and revision the permit was minted for — the
    /// provenance guard accepts a cross-context candidate only on this exact
    /// pair against the removed baseline.
    pub(crate) fn authorizes(
        &self,
        baseline: &ClientContextTabs,
        candidate: &ClientContextTabs,
    ) -> bool {
        baseline.location() == &self.removed
            && candidate.location() == &self.landing
            && candidate.revision() == self.revision
    }
}

impl WorkbenchClientState {
    /// The refresh reply's current context no longer projects. A peer
    /// workspace close removes the context: every navigation entry lacks its
    /// id while the preferred surviving Workspace projects — that shape mints the
    /// permit the landing candidate carries. Any other projection failure is
    /// plain divergence and retires without touching canonical state.
    pub(super) fn prepare_context_removal(
        &self,
        generation: u64,
        snapshot: &Snapshot,
    ) -> PreparedRefresh {
        let Some(candidate) = self.removed_context_landing(snapshot) else {
            return PreparedRefresh::Divergent { generation };
        };
        if !self.context_removal_guards_hold() {
            return PreparedRefresh::Divergent { generation };
        }
        // A floating Area that joined its Workspace's first Area took the shown Tab with it, which
        // this window goes on showing there.
        let kept = self
            .active()
            .map(|active| active.key().anchor().tab_id().clone())
            .filter(|tab| candidate.tab_index(tab).is_some());
        let focused = self.focus_panel_id().cloned();
        let permit = self.mint_context_removal_permit(generation, &candidate);
        match self.prepare_membership_candidate(candidate, kept.as_ref(), None, None, Some(permit))
        {
            Ok(mut prepared) => {
                if kept.is_some()
                    && let Some(index) = prepared
                        .selected_tab()
                        .zip(focused.as_ref())
                        .and_then(|(tab, panel)| tab.panel_index(panel))
                {
                    prepared.retarget_selected_panel(index);
                }
                PreparedRefresh::Membership {
                    generation,
                    prepared,
                }
            }
            Err(_) => PreparedRefresh::Divergent { generation },
        }
    }

    /// An accepted close has taken the current Workspace out of navigation while the snapshot
    /// still holds it. The refresh lands on the neighbour the Context strip already marks, under
    /// the same bounded permit as a removal landing, so the neighbour is shown and receives input
    /// before the close settles. `None` leaves the snapshot to the ordinary classifier: it already
    /// removed the Workspace, no shown neighbour remains, or a structural guard is not quiet.
    pub(super) fn prepare_accepted_close_landing(
        &self,
        generation: u64,
        snapshot: &Snapshot,
    ) -> Option<PreparedRefresh> {
        if !self.current_workspace_leaves() {
            return None;
        }
        // The closing Workspace, by its first Area even while this window shows a floating one.
        let closing = self.cache.docked_location().terminal_context_id()?;
        if &snapshot.session_id != self.cache.session_id()
            || snapshot.revision < self.cache.revision()
            || !snapshot
                .navigation
                .workspaces
                .iter()
                .any(|workspace| &workspace.terminal_context_id == closing)
            || !self.context_removal_guards_hold()
        {
            return None;
        }
        // The Workspace being left must still project consistently, as for any Context switch;
        // otherwise the ordinary classifier reports the divergence.
        self.cache
            .project_snapshot(snapshot)
            .ok()
            .and_then(|baseline| validate_canonical_refresh(&self.cache, baseline).ok())?;
        let neighbour = self.accepted_close_neighbour(snapshot)?;
        let candidate = project_native_context_tabs(snapshot, &neighbour).ok()?;
        let permit = self.mint_context_removal_permit(generation, &candidate);
        let preferred = self.navigation_memory.tab(candidate.location());
        Some(
            match self.prepare_membership_candidate(candidate, preferred, None, None, Some(permit))
            {
                Ok(mut prepared) => {
                    if let Some(tab) = prepared.selected_tab() {
                        let panel_index = self.navigation_memory.panel_index(&neighbour, tab);
                        prepared.retarget_selected_panel(panel_index);
                    }
                    PreparedRefresh::Membership {
                        generation,
                        prepared,
                    }
                }
                Err(_) => PreparedRefresh::Divergent { generation },
            },
        )
    }

    /// Shared evidence core for both entries: envelope checks, the current
    /// context's id absent from every canonical navigation owner, and the preferred
    /// surviving Workspace projecting cleanly. No remaining Workspace yields an identity-free landing.
    pub(super) fn removed_context_landing(&self, snapshot: &Snapshot) -> Option<ClientContextTabs> {
        if &snapshot.session_id != self.cache.session_id()
            || snapshot.revision < self.cache.revision()
        {
            return None;
        }
        if self.cache.terminal_context_id().is_some_and(|removed_id| {
            snapshot
                .navigation
                .workspaces
                .iter()
                .any(|workspace| workspace.holds_terminal_context(removed_id))
        }) {
            return None;
        }
        // An Area of Tabs that left its Workspace, merged into another, emptied by a move or
        // closed, lands on the Area of that Workspace nearest it in the layout this window showed,
        // by the splits between them; a floating one on the Area this window focused last in the
        // layout; else on the first Area.
        if let ClientContextLocation::Workspace {
            workspace_id,
            terminal_context_id,
        } = self.cache.location()
            && let Some(workspace) = snapshot.navigation.workspace(workspace_id)
        {
            let remaining = workspace.terminal_contexts();
            let nearest = self.cache.docked_tree().and_then(|tree| {
                tree.areas()
                    .into_iter()
                    .filter(|area| remaining.contains(area))
                    .filter_map(|area| Some((tree.distance(terminal_context_id, area)?, area)))
                    .min_by_key(|(splits, _)| *splits)
                    .map(|(_, area)| area.clone())
            });
            let kept = self
                .layout_focus()
                .filter(|area| remaining.contains(area))
                .cloned();
            return project_native_context_tabs(
                snapshot,
                &ClientContextLocation::Workspace {
                    workspace_id: workspace_id.clone(),
                    terminal_context_id: nearest
                        .or(kept)
                        .unwrap_or_else(|| workspace.terminal_context_id.clone()),
                },
            )
            .ok();
        }
        let landing = match self.accepted_close_neighbour(snapshot) {
            Some(neighbour) => neighbour,
            None => preferred_workspace_location(snapshot).ok()?,
        };
        project_native_context_tabs(snapshot, &landing).ok()
    }

    /// Every structural guard must be quiet before the permit mints: no pending
    /// mutation, membership, setup, recovery or Close flight owns the session,
    /// and the removed context's own creation evidence is fully settled —
    /// uncertain provenance is preserved by retiring, never erased to land.
    /// The retired entry adds its own phase discipline on top.
    pub(super) fn context_removal_evidence_hold(&self) -> bool {
        self.invariant_holds()
            && self.pending_mutation.is_none()
            && !self.setup_blocks_structure()
            && !self.workspace_close_blocks_membership()
            && self.pending_membership.is_none()
            && !self.recovery_fences(RecoveryFence::Removal)
            && !self.rename_draft_blocks_structure()
            && self.close.permits_retired_membership()
            && self.panel_close.confirmation().is_none()
            && self.committed_target().is_none()
            && self.provenance.iter().all(|provenance| {
                !matches!(
                    provenance,
                    CreateTerminalProvenance::Pending | CreateTerminalProvenance::OutcomeUnknown
                )
            })
    }

    /// The ordinary entry additionally requires a phase that admits a
    /// membership install directly or through the staged cleanup.
    fn context_removal_guards_hold(&self) -> bool {
        self.context_removal_evidence_hold()
            && matches!(
                self.phase,
                ClientPhase::Empty
                    | ClientPhase::Ready(_)
                    | ClientPhase::SelectedWithoutAttachment(_)
                    | ClientPhase::RetryableAttachUnavailable(_)
            )
    }

    /// Mint the bounded private permit the landing candidate carries.
    pub(super) fn mint_context_removal_permit(
        &self,
        generation: u64,
        candidate: &ClientContextTabs,
    ) -> ContextRemovalPermit {
        ContextRemovalPermit {
            generation,
            removed: self.cache.location().clone(),
            landing: candidate.location().clone(),
            revision: candidate.revision(),
        }
    }
}
