//! Client-local Presentation choice, resolved independently of canonical Panel geometry.
use super::{
    AttachTarget, AttachmentKey, ClientPhase, CreateTerminalProvenance, OperationDeadlines,
    PaneKey, PaneRef, WorkbenchClientState, WorkbenchPanelId,
};
use crate::workbench_projection::{ClientMemberTarget, ClientPanel, ClientPresentation};
use orchbee_workbench_protocol::TerminalPresentationId;

/// One presentation control exactly as it was drawn for a live pane source.
///
/// The destination alone is not authority. Attached controls retain the
/// physical pane incarnation that owned the header; unbound controls retain
/// the current logical pane and selected member. Release revalidates both the
/// source and the destination against current membership before switching.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DrawnPresentationTarget {
    Attached {
        pane: PaneRef,
        presentation: TerminalPresentationId,
    },
    Unbound {
        selected: PointerUnboundPane,
        presentation: TerminalPresentationId,
    },
}

impl DrawnPresentationTarget {
    pub(crate) const fn presentation(&self) -> &TerminalPresentationId {
        match self {
            Self::Attached { presentation, .. } | Self::Unbound { presentation, .. } => {
                presentation
            }
        }
    }

    pub(crate) fn showing(&self, presentation: &TerminalPresentationId) -> Self {
        let mut target = self.clone();
        match &mut target {
            Self::Attached {
                presentation: id, ..
            }
            | Self::Unbound {
                presentation: id, ..
            } => {
                id.clone_from(presentation);
            }
        }
        target
    }

    pub(crate) fn panel(&self) -> &WorkbenchPanelId {
        match self {
            Self::Attached { pane, .. } => pane.pane().panel(),
            Self::Unbound { selected, .. } => selected.key.panel(),
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PointerUnboundPane {
    pub(crate) key: PaneKey,
    pub(crate) presentation: TerminalPresentationId,
}

impl WorkbenchClientState {
    /// The focused Panel and the Presentation this Client shows in it.
    pub(crate) fn focused_member(&self) -> Option<ClientMemberTarget> {
        let active = self.active()?;
        let tab = self.cache().tabs().get(active.index())?;
        let panel = tab.panel(active.panel_index())?;
        Some(ClientMemberTarget {
            tab: tab.tab_id().clone(),
            panel: panel.panel_id().clone(),
            presentation: self.selected_presentation(panel).presentation_id().clone(),
        })
    }
    pub(crate) fn selected_presentation<'a>(
        &self,
        panel: &'a ClientPanel,
    ) -> &'a ClientPresentation {
        if let ClientPhase::Switching(setup) = &self.phase
            && setup.target.selected.key().panel() == panel.panel_id()
            && let Some(member) = panel
                .presentation_index(&setup.target.presentation_id)
                .and_then(|i| panel.presentation(i))
        {
            return member;
        }
        self.pane_by_panel(panel.panel_id())
            .and_then(|record| panel.bound_presentation(record.binding()))
            .unwrap_or_else(|| {
                let remembered = self
                    .navigation_memory
                    .presentation(self.cache.location(), panel);
                if self.child_leaving(panel, remembered) {
                    panel.primary()
                } else {
                    remembered
                }
            })
    }

    /// Whether `member` is a child terminal leaving `panel` with the close the Server accepted. As a
    /// closing Tab leaves the strip, the child leaves its Panel's count, list and member keys from
    /// that acceptance, and a Panel that shows it shows its main terminal instead; a close that
    /// stops shows it again with its report, and the publication that removes it ends its follow.
    pub(crate) fn child_leaving(&self, panel: &ClientPanel, member: &ClientPresentation) -> bool {
        member.presentation_id() != panel.presentation_id()
            && self
                .close
                .child_leaving(panel.panel_id(), member.presentation_id())
    }

    /// The terminals of `panel` this Client lists, in canonical order: its main terminal and each
    /// child terminal but those leaving, unless the Panel still shows one.
    pub(crate) fn listed_members<'p>(&self, panel: &'p ClientPanel) -> Vec<&'p ClientPresentation> {
        let shown = self.selected_presentation(panel).presentation_id();
        panel
            .presentations()
            .filter(|member| {
                member.presentation_id() == shown || !self.child_leaving(panel, member)
            })
            .collect()
    }

    /// A Panel of the active Tab that still shows a child terminal leaving with its accepted close,
    /// the focused Panel first, with that Panel's main terminal, which it shows instead.
    pub(crate) fn leaving_child_shown(
        &self,
    ) -> Option<(usize, WorkbenchPanelId, TerminalPresentationId)> {
        let active = self.active()?;
        let tab = self.cache.tabs().get(active.index())?;
        let focused = active.panel_index();
        std::iter::once(focused)
            .chain((0..tab.panel_count()).filter(|index| *index != focused))
            .filter_map(|index| tab.panel(index))
            .find(|panel| self.child_leaving(panel, self.selected_presentation(panel)))
            .map(|panel| {
                (
                    active.index(),
                    panel.panel_id().clone(),
                    panel.presentation_id().clone(),
                )
            })
    }

    pub(crate) fn panel_is_unbound(&self, id: &WorkbenchPanelId) -> bool {
        self.active_tab_panel(id)
            .is_some_and(|panel| self.selected_presentation(panel).binding().is_none())
    }

    /// Why a restore holds the member shown in `id`, if one does: its saved directory was
    /// unavailable, or its terminal had ended before the restart.
    pub(crate) fn panel_hold(
        &self,
        id: &WorkbenchPanelId,
    ) -> Option<orchbee_workbench_protocol::PresentationHold<'_>> {
        let panel = self.active_tab_panel(id)?;
        self.selected_presentation(panel)
            .hold()
            .map(|(hold, _)| hold)
    }

    /// The Presentation the active Tab's Panel `id` shows.
    pub(crate) fn shown_presentation_id(
        &self,
        id: &WorkbenchPanelId,
    ) -> Option<&orchbee_workbench_protocol::TerminalPresentationId> {
        self.active_tab_panel(id)
            .map(|panel| self.selected_presentation(panel).presentation_id())
    }

    /// Whether the active Tab's Panel `id` shows one of its child terminals, in the drawer over its
    /// main terminal.
    pub(crate) fn shows_child(&self, id: &WorkbenchPanelId) -> bool {
        self.active_tab_panel(id).is_some_and(|panel| {
            self.selected_presentation(panel).presentation_id() != panel.presentation_id()
        })
    }

    fn active_tab_panel(&self, id: &WorkbenchPanelId) -> Option<&ClientPanel> {
        self.active()
            .and_then(|active| self.cache.tabs().get(active.index()))
            .and_then(|tab| tab.panel_index(id).and_then(|index| tab.panel(index)))
    }

    pub(crate) fn selected_is_unbound(&self) -> bool {
        self.active()
            .is_some_and(|active| self.panel_is_unbound(active.key().panel()))
    }

    pub(super) fn member_provenance(
        &self,
        tab_index: usize,
        panel: &ClientPanel,
        member: &ClientPresentation,
    ) -> CreateTerminalProvenance {
        if member.presentation_id() == panel.presentation_id() {
            self.provenance
                .get(tab_index)
                .cloned()
                .unwrap_or(CreateTerminalProvenance::BindingOnly)
        } else {
            CreateTerminalProvenance::BindingOnly
        }
        .observed_for(member)
    }

    pub(super) fn target_provenance_valid(&self, target: &AttachTarget) -> bool {
        self.cache
            .tabs()
            .get(target.selected.index())
            .and_then(|tab| tab.panel(target.selected.panel_index()))
            .filter(|panel| panel.panel_id() == target.selected.key().panel())
            .and_then(|panel| {
                panel
                    .presentation_index(&target.presentation_id)
                    .and_then(|index| panel.presentation(index))
                    .filter(|member| member.binding() == target.binding.as_ref())
                    .map(|member| (panel, member))
            })
            .is_some_and(|(panel, member)| {
                self.member_provenance(target.selected.index(), panel, member) == target.provenance
            })
    }

    pub(super) fn pane_provenance_matches(
        &self,
        key: &PaneRef,
        index: usize,
        provenance: &CreateTerminalProvenance,
    ) -> bool {
        self.live_pane_record(key).map_or_else(
            || self.provenance.get(index) == Some(provenance),
            |record| record.index == index && &record.provenance == provenance,
        )
    }

    pub(crate) fn target_for_presentation(
        &mut self,
        tab_index: usize,
        panel_id: &WorkbenchPanelId,
        presentation_id: &TerminalPresentationId,
        generation: u64,
        deadlines: OperationDeadlines,
    ) -> Option<AttachTarget> {
        let tab = self.cache.tabs().get(tab_index)?;
        let panel_index = tab.panel_index(panel_id)?;
        let panel = tab.panel(panel_index)?;
        let member = panel.presentation(panel.presentation_index(presentation_id)?)?;
        if self.child_leaving(panel, member) {
            return None;
        }
        let binding = member.binding().cloned();
        let provenance = self.member_provenance(tab_index, panel, member);
        let key = AttachmentKey::new(generation, tab.tab_id().clone());
        let mut target = self.target_for_switch_for_panel(tab_index, key, deadlines, panel_id)?;
        target.binding = binding;
        target.presentation_id = Box::new(presentation_id.clone());
        target.provenance = provenance;
        Some(target)
    }

    pub(crate) fn next_presentation(
        &self,
        forward: bool,
    ) -> Option<(usize, WorkbenchPanelId, TerminalPresentationId)> {
        let active = self.active()?;
        let panel = self
            .cache
            .tabs()
            .get(active.index())?
            .panel(active.panel_index())?;
        let members = self.listed_members(panel);
        let count = members.len();
        if count < 2 {
            return None;
        }
        let shown = self.selected_presentation(panel).presentation_id();
        let current = members
            .iter()
            .position(|member| member.presentation_id() == shown)?;
        let next = if forward {
            (current + 1) % count
        } else {
            (current + count - 1) % count
        };
        Some((
            active.index(),
            panel.panel_id().clone(),
            members.get(next)?.presentation_id().clone(),
        ))
    }
}
