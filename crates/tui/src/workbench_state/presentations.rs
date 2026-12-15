//! Client-local Presentation choice, resolved independently of canonical Panel geometry.
use super::{
    AttachTarget, AttachmentKey, ClientPhase, CreateTerminalProvenance, OperationDeadlines,
    PaneKey, PaneRef, WorkbenchClientState, WorkbenchPanelId,
};
use crate::workbench_projection::{
    ClientMemberTarget, ClientPanel, ClientPresentation, ShownContent,
};
use orchbee_workbench_protocol::{TerminalPresentationId, WorkbenchTabId};

/// One content tab exactly as it was drawn: the Tab and Panel it was drawn on, the content it
/// names, and the content the Panel showed then. Release revalidates all of them against the
/// current membership before switching, so a tab drawn over an older layout does nothing.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DrawnContentTarget {
    pub(crate) tab: WorkbenchTabId,
    pub(crate) panel: WorkbenchPanelId,
    /// The content's identity, as [`crate::workbench_projection::ClientContent::identity`] names it.
    pub(crate) content: String,
    /// The identity of the content the Panel showed when the tab was drawn.
    pub(crate) shown: String,
}

/// Which content of a Panel a Switch shows: a terminal by the member it shows, or a file by its
/// identity.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ContentChoice {
    Terminal(TerminalPresentationId),
    File(String),
}

impl ContentChoice {
    /// What showing `identity` in `panel` shows: a terminal's main terminal, or the file.
    pub(crate) fn of(panel: &ClientPanel, identity: &str) -> Option<Self> {
        let content = panel.contents().get(panel.content_position(identity)?)?;
        Some(content.terminal().map_or_else(
            || Self::File(identity.to_owned()),
            |terminal| Self::Terminal(terminal.presentation_id().clone()),
        ))
    }

    /// What `shown` shows: the terminal member, or the file.
    pub(crate) fn shown(shown: ShownContent<'_>) -> Self {
        match shown {
            ShownContent::Terminal { member, .. } => {
                Self::Terminal(member.presentation_id().clone())
            }
            ShownContent::File(_) => Self::File(shown.identity().to_owned()),
        }
    }

    /// Whether `panel` holds what it names.
    pub(crate) fn held_by(&self, panel: &ClientPanel) -> bool {
        match self {
            Self::Terminal(presentation) => panel.presentation_index(presentation).is_some(),
            Self::File(identity) => panel
                .content_position(identity)
                .and_then(|position| panel.contents().get(position))
                .is_some_and(|content| content.file().is_some()),
        }
    }

    /// Whether `shown` is what it names.
    pub(crate) fn is(&self, shown: ShownContent<'_>) -> bool {
        match (self, shown) {
            (Self::Terminal(presentation), ShownContent::Terminal { member, .. }) => {
                member.presentation_id() == presentation
            }
            (Self::File(identity), ShownContent::File(_)) => shown.identity() == identity,
            _ => false,
        }
    }
}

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
    /// The focused Panel and the Presentation this Client shows in it; `None` while it shows a
    /// file.
    pub(crate) fn focused_member(&self) -> Option<ClientMemberTarget> {
        let active = self.active()?;
        let tab = self.cache().tabs().get(active.index())?;
        let panel = tab.panel(active.panel_index())?;
        Some(ClientMemberTarget {
            tab: tab.tab_id().clone(),
            panel: panel.panel_id().clone(),
            presentation: self.selected_presentation(panel)?.presentation_id().clone(),
        })
    }

    /// What `panel` shows in this Client: the member a Switch in it targets, else the member its
    /// viewer is bound to, else the content this Client chose there. A Panel that showed a child
    /// terminal leaving with its accepted close shows that terminal's main terminal instead.
    pub(crate) fn shown_content<'a>(&self, panel: &'a ClientPanel) -> Option<ShownContent<'a>> {
        if let ClientPhase::Switching(setup) = &self.phase
            && setup.target.selected.key().panel() == panel.panel_id()
            && let Some(shown) = setup
                .target
                .presentation_id
                .as_deref()
                .and_then(|id| ShownContent::member_of(panel, id))
        {
            return Some(shown);
        }
        if let Some(shown) = self
            .pane_by_panel(panel.panel_id())
            .and_then(|record| panel.bound_presentation(record.binding()))
            .and_then(|member| ShownContent::member_of(panel, member.presentation_id()))
        {
            return Some(shown);
        }
        match self.navigation_memory.shown(self.cache.location(), panel)? {
            ShownContent::Terminal { terminal, member } if self.child_leaving(panel, member) => {
                Some(ShownContent::Terminal {
                    terminal,
                    member: terminal.primary(),
                })
            }
            shown => Some(shown),
        }
    }

    /// The terminal member `panel` shows in this Client; `None` while it shows a file.
    pub(crate) fn selected_presentation<'a>(
        &self,
        panel: &'a ClientPanel,
    ) -> Option<&'a ClientPresentation> {
        self.shown_content(panel).and_then(ShownContent::member)
    }

    /// Whether `member` is a child terminal leaving `panel` with the close the Server accepted. As a
    /// closing Tab leaves the strip, the child leaves its Panel's count, list and member keys from
    /// that acceptance, and a Panel that shows it shows its main terminal instead; a close that
    /// stops shows it again with its report, and the publication that removes it ends its follow.
    pub(crate) fn child_leaving(&self, panel: &ClientPanel, member: &ClientPresentation) -> bool {
        !panel.is_main(member.presentation_id())
            && self
                .close
                .child_leaving(panel.panel_id(), member.presentation_id())
    }

    /// The members this Client lists for the terminal `panel` shows, in canonical order: its main
    /// terminal and each child terminal but those leaving, unless the Panel still shows one. A
    /// Panel that shows a file lists none.
    pub(crate) fn listed_members<'p>(&self, panel: &'p ClientPanel) -> Vec<&'p ClientPresentation> {
        let Some(ShownContent::Terminal {
            terminal,
            member: shown,
        }) = self.shown_content(panel)
        else {
            return Vec::new();
        };
        terminal
            .presentations()
            .filter(|member| {
                member.presentation_id() == shown.presentation_id()
                    || !self.child_leaving(panel, member)
            })
            .collect()
    }

    /// A Panel of the active Tab that still shows a child terminal leaving with its accepted close,
    /// the focused Panel first, with the main terminal of that child, which it shows instead.
    pub(crate) fn leaving_child_shown(
        &self,
    ) -> Option<(usize, WorkbenchPanelId, TerminalPresentationId)> {
        let active = self.active()?;
        let tab = self.cache.tabs().get(active.index())?;
        let focused = active.panel_index();
        std::iter::once(focused)
            .chain((0..tab.panel_count()).filter(|index| *index != focused))
            .filter_map(|index| tab.panel(index))
            .find_map(|panel| {
                let member = self
                    .selected_presentation(panel)
                    .filter(|member| self.child_leaving(panel, member))?;
                Some((
                    active.index(),
                    panel.panel_id().clone(),
                    panel
                        .main_of(member.presentation_id())?
                        .presentation_id()
                        .clone(),
                ))
            })
    }

    /// The focused Panel while it shows a terminal its focus holds no viewer for, though one can
    /// attach: another window or an Agent moved away the file it showed, and the terminal at its
    /// place shows instead. The pane record the leaf report minted for it holds no fault, so no
    /// attach was refused or lost there.
    pub(crate) fn focus_shows_unattached_terminal(&self) -> Option<WorkbenchPanelId> {
        let ClientPhase::SelectedWithoutAttachment(selected) = &self.phase else {
            return None;
        };
        if self.desired.as_ref() != Some(&selected.key) {
            return None;
        }
        let panel = self
            .cache
            .tabs()
            .get(selected.index)?
            .panel(selected.panel_index)?;
        let member = self.selected_presentation(panel)?;
        let record = self.focus_record()?;
        (member.binding() == Some(record.binding())
            && record.attachable()
            && !record.attached()
            && record.fault.is_none())
        .then(|| panel.panel_id().clone())
    }

    pub(crate) fn panel_is_unbound(&self, id: &WorkbenchPanelId) -> bool {
        self.active_tab_panel(id).is_some_and(|panel| {
            self.selected_presentation(panel)
                .is_none_or(|member| member.binding().is_none())
        })
    }

    /// Why a restore holds the member shown in `id`, if one does: its saved directory was
    /// unavailable, or its terminal had ended before the restart.
    pub(crate) fn panel_hold(
        &self,
        id: &WorkbenchPanelId,
    ) -> Option<orchbee_workbench_protocol::PresentationHold<'_>> {
        let panel = self.active_tab_panel(id)?;
        self.selected_presentation(panel)?
            .hold()
            .map(|(hold, _)| hold)
    }

    /// The Presentation the active Tab's Panel `id` shows.
    pub(crate) fn shown_presentation_id(
        &self,
        id: &WorkbenchPanelId,
    ) -> Option<&orchbee_workbench_protocol::TerminalPresentationId> {
        self.active_tab_panel(id)
            .and_then(|panel| self.selected_presentation(panel))
            .map(ClientPresentation::presentation_id)
    }

    /// Whether the active Tab's Panel `id` shows one of its child terminals, in the drawer over its
    /// main terminal.
    pub(crate) fn shows_child(&self, id: &WorkbenchPanelId) -> bool {
        self.active_tab_panel(id).is_some_and(|panel| {
            self.selected_presentation(panel)
                .is_some_and(|member| !panel.is_main(member.presentation_id()))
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
        if panel.is_main(member.presentation_id()) {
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
            .is_some_and(|panel| match target.presentation_id.as_deref() {
                // A Panel that shows a file attaches nothing.
                None => {
                    target.binding.is_none()
                        && target.provenance == CreateTerminalProvenance::BindingOnly
                }
                Some(id) => panel
                    .presentation_index(id)
                    .and_then(|index| panel.presentation(index))
                    .filter(|member| member.binding() == target.binding.as_ref())
                    .is_some_and(|member| {
                        self.member_provenance(target.selected.index(), panel, member)
                            == target.provenance
                    }),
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
        target.presentation_id = Some(Box::new(presentation_id.clone()));
        target.provenance = provenance;
        Some(target)
    }

    /// The Switch that shows the file `identity` names in `panel_id`, which attaches no viewer.
    pub(crate) fn target_for_file(
        &mut self,
        tab_index: usize,
        panel_id: &WorkbenchPanelId,
        identity: &str,
        generation: u64,
        deadlines: OperationDeadlines,
    ) -> Option<AttachTarget> {
        let tab = self.cache.tabs().get(tab_index)?;
        let panel = tab.panel(tab.panel_index(panel_id)?)?;
        panel
            .contents()
            .get(panel.content_position(identity)?)?
            .file()?;
        let key = AttachmentKey::new(generation, tab.tab_id().clone());
        let mut target = self.target_for_switch_for_panel(tab_index, key, deadlines, panel_id)?;
        target.binding = None;
        target.presentation_id = None;
        target.provenance = CreateTerminalProvenance::BindingOnly;
        Some(target)
    }

    /// Begins the Switch `target` to a file and remembers the file as what its Panel shows, which
    /// the Switch reads while it lands since no viewer attaches.
    pub(crate) fn begin_file_switch(&mut self, target: AttachTarget, identity: &str) -> bool {
        let selected = target.selected.clone();
        if !self.begin_switch(target) {
            return false;
        }
        self.navigation_memory
            .remember_content(&self.cache, &selected, identity);
        true
    }

    /// The focused Panel's next or previous content after the one it shows, wrapping around.
    pub(crate) fn next_content(
        &self,
        forward: bool,
    ) -> Option<(usize, WorkbenchPanelId, ContentChoice)> {
        let active = self.active()?;
        let panel = self
            .cache
            .tabs()
            .get(active.index())?
            .panel(active.panel_index())?;
        let count = panel.contents().len();
        if count < 2 {
            return None;
        }
        let current = panel.content_position(self.shown_content(panel)?.identity())?;
        let next = if forward {
            (current + 1) % count
        } else {
            (current + count - 1) % count
        };
        let identity = panel.contents().get(next)?.identity();
        Some((
            active.index(),
            panel.panel_id().clone(),
            ContentChoice::of(panel, identity)?,
        ))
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
        let shown = self.selected_presentation(panel)?.presentation_id();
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
