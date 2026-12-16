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
use orchbee_workbench_protocol::{
    Snapshot, WorkbenchRevision, WorkbenchTerminalContextId, Workspace,
};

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
        // Else the Area the window lands on shows the Tab it showed there beside the one that left.
        let landed = candidate.location().clone();
        let preferred = kept
            .as_ref()
            .or_else(|| self.navigation_memory.tab(&landed));
        let permit = self.mint_context_removal_permit(generation, &candidate);
        match self.prepare_membership_candidate(candidate, preferred, None, None, Some(permit)) {
            Ok(mut prepared) => {
                if kept.is_some() {
                    if let Some(index) = prepared
                        .selected_tab()
                        .zip(focused.as_ref())
                        .and_then(|(tab, panel)| tab.panel_index(panel))
                    {
                        prepared.retarget_selected_panel(index);
                    }
                } else if let Some(tab) = prepared.selected_tab() {
                    let panel_index = self.navigation_memory.panel_index(&landed, tab);
                    prepared.retarget_selected_panel(panel_index);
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
            let landing = self.neighbour_area(workspace, terminal_context_id, |area| {
                remaining.contains(&area)
            })?;
            return project_native_context_tabs(
                snapshot,
                &ClientContextLocation::Workspace {
                    workspace_id: workspace_id.clone(),
                    terminal_context_id: landing,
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

    /// The Area of `workspace` that takes the keys when the Area of Tabs `from` leaves: the one
    /// nearest it in the layout this window showed, by the splits between them; for a floating
    /// one, the Area this window focused last in the layout; else the Workspace's first Area. Only
    /// Areas `remains` admits count.
    fn neighbour_area(
        &self,
        workspace: &Workspace,
        from: &WorkbenchTerminalContextId,
        remains: impl Fn(&WorkbenchTerminalContextId) -> bool,
    ) -> Option<WorkbenchTerminalContextId> {
        let nearest = self.cache.docked_tree().and_then(|tree| {
            tree.areas()
                .into_iter()
                .filter(|area| remains(area))
                .filter_map(|area| Some((tree.distance(from, area)?, area)))
                .min_by_key(|(splits, _)| *splits)
                .map(|(_, area)| area.clone())
        });
        let kept = self.layout_focus().filter(|area| remains(area)).cloned();
        nearest.or(kept).or_else(|| {
            std::iter::once(&workspace.terminal_context_id)
                .chain(workspace.terminal_contexts())
                .find(|area| remains(area))
                .cloned()
        })
    }

    /// Whether the Area of Tabs `area` leaves with this window's closes: it holds Tabs, the
    /// Server accepted the close of each, and it floats or shares its Workspace's layout with
    /// another; a Workspace's lone docked Area stays, empty. It leaves the layout and the keys
    /// then, before the Session takes it away, and comes back when a close fails.
    pub(crate) fn area_leaves_with_close(&self, area: &WorkbenchTerminalContextId) -> bool {
        let snapshot = self.cache.canonical_snapshot();
        let Some(context) = snapshot
            .terminal_contexts
            .iter()
            .find(|context| &context.terminal_context_id == area)
        else {
            return false;
        };
        !context.tabs.is_empty()
            && context
                .tabs
                .iter()
                .all(|tab| self.close.tab_close_accepted(&tab.tab_id))
            && snapshot
                .navigation
                .workspaces
                .iter()
                .find(|workspace| workspace.holds_terminal_context(area))
                .and_then(|workspace| workspace.layout.as_ref())
                .is_some_and(|layout| {
                    layout
                        .floating_terminal_contexts()
                        .any(|floating| floating == area)
                        || layout.docked_terminal_contexts().len() > 1
                })
    }

    /// The current Workspace's split tree of Areas of Tabs as this window draws it: an Area that
    /// [leaves with this window's closes](Self::area_leaves_with_close) is gone, its sibling
    /// taking the split's place.
    pub(crate) fn shown_docked_tree(&self) -> Option<crate::workbench_projection::DockedNode> {
        let mut tree = self.cache.docked_tree()?;
        let areas: Vec<_> = tree.areas().into_iter().cloned().collect();
        for area in areas {
            if self.area_leaves_with_close(&area)
                && let Some(rest) = tree.without(&area)
            {
                tree = rest;
            }
        }
        Some(tree)
    }

    /// Where the keys go once the Area of Tabs this window shows [leaves with its
    /// closes](Self::area_leaves_with_close): the Area beside it, as for an Area the Session
    /// takes away.
    pub(crate) fn leaving_area_neighbour(&self) -> Option<ClientContextLocation> {
        let ClientContextLocation::Workspace {
            workspace_id,
            terminal_context_id,
        } = self.cache.location()
        else {
            return None;
        };
        if !self.area_leaves_with_close(terminal_context_id) {
            return None;
        }
        let workspace = self
            .cache
            .canonical_snapshot()
            .navigation
            .workspace(workspace_id)?;
        let held = workspace.terminal_contexts();
        let landing = self.neighbour_area(workspace, terminal_context_id, |area| {
            area != terminal_context_id
                && held.contains(&area)
                && !self.area_leaves_with_close(area)
        })?;
        Some(ClientContextLocation::Workspace {
            workspace_id: workspace_id.clone(),
            terminal_context_id: landing,
        })
    }

    /// Whether this window's close work leaves the membership of the Area of Tabs it shows free:
    /// the close of a Tab in any other Area holds none of it, and with `leaving`, nor does the
    /// close of its own Tabs once it [leaves with them](Self::area_leaves_with_close), so the
    /// window can leave it for another.
    pub(super) fn close_permits_membership(&self, leaving: bool) -> bool {
        let shown = self.cache.terminal_context_id();
        let left = leaving && shown.is_some_and(|area| self.area_leaves_with_close(area));
        self.close
            .permits_membership_of(|area| !left && shown.is_none_or(|shown| shown == area))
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
            && self.close_permits_membership(true)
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
