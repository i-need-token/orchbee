//! Projects validated canonical snapshots into identity-preserving Client contexts, Tabs, and
//! Panels and verifies expected creation or movement results. It owns no live connection or
//! authoritative membership and never derives physical cleanup from a missing projection.

// module-layer: state

use orchbee_workbench_protocol::{
    MAXIMUM_TABS_PER_CONTEXT, MAXIMUM_WORKSPACES, PanelNode, PanelOrientation, SessionId, Snapshot,
    Tab, TerminalId, TerminalPresentationId, WorkbenchLabel, WorkbenchPanelId,
    WorkbenchPanelSlotId, WorkbenchPanelSplitDirection, WorkbenchProjectId, WorkbenchRevision,
    WorkbenchSplitId, WorkbenchTabId, WorkbenchTerminalContextId, WorkerId,
};
use std::collections::{HashMap, HashSet};

mod closed;
mod created;
pub(crate) use created::validate_created_tab;
mod menu_source;
pub(crate) use menu_source::{MenuContextSource, settled_workspace};
mod presentations;
pub(crate) mod renamed;
mod tab_metadata;
pub(crate) use closed::{ClosedTabExpectation, validate_closed_tab};
pub use presentations::{
    ClientContent, ClientFile, ClientPanel, ClientPresentation, ClientTerminal, ShownContent,
};

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClientContextTabs {
    // Retain the bounded input once for exact receipts, including non-selected contexts.
    canonical: std::sync::Arc<Snapshot>,
    canonical_context: Option<usize>,
    session_id: SessionId,
    revision: WorkbenchRevision,
    tabs: Vec<ClientTab>,
    location: ClientContextLocation,
    navigation: std::sync::Arc<[ClientContext]>,
    projects: std::sync::Arc<[orchbee_workbench_protocol::Project]>,
}

pub use crate::client_context::{ClientContextLocation, ClientContextTarget, ClientMemberTarget};

/// An explicit terminal in a Workspace, with a physical Host fence for an Agent.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ClientMemberSelection {
    pub(crate) member: ClientMemberTarget,
    pub(crate) binding: Option<orchbee_workbench_protocol::PresentationBinding>,
    pub(crate) expected_host: Option<orchbee_agent_observation_protocol::AgentLaunchBinding>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ClientContext {
    pub(crate) location: ClientContextLocation,
    pub(crate) project_id: Option<WorkbenchProjectId>,
    pub(crate) project_label: Option<WorkbenchLabel>,
    pub(crate) workspace_label: Option<WorkbenchLabel>,
}

impl ClientContextTabs {
    pub(crate) fn member(&self, target: &ClientMemberTarget) -> Option<&ClientPresentation> {
        let tab = self.tabs.get(self.tab_index(&target.tab)?)?;
        let panel = tab.panel_by_id(&target.panel)?;
        panel.presentation(panel.presentation_index(&target.presentation)?)
    }

    pub(crate) fn canonical_context(&self) -> Option<&orchbee_workbench_protocol::TerminalContext> {
        self.canonical_context
            .and_then(|index| self.canonical.terminal_contexts.get(index))
    }
    pub(crate) fn shared_canonical_snapshot(&self) -> std::sync::Arc<Snapshot> {
        std::sync::Arc::clone(&self.canonical)
    }
    pub(crate) fn canonical_snapshot(&self) -> &Snapshot {
        &self.canonical
    }
    pub(crate) fn groups(&self) -> &[orchbee_workbench_protocol::TabGroup] {
        self.canonical_context()
            .map_or(&[], |context| context.groups.as_slice())
    }

    pub(crate) fn projects(&self) -> &[orchbee_workbench_protocol::Project] {
        &self.projects
    }

    pub fn directory(&self) -> Option<&orchbee_workbench_protocol::Directory> {
        let ClientContextLocation::Workspace { workspace_id, .. } = &self.location else {
            return None;
        };
        self.canonical.navigation.workspace_directory(workspace_id)
    }

    pub(crate) fn project_id(&self) -> Option<&WorkbenchProjectId> {
        let ClientContextLocation::Workspace { workspace_id, .. } = &self.location else {
            return None;
        };
        self.canonical
            .navigation
            .workspace(workspace_id)?
            .project_id
            .as_ref()
    }

    pub(crate) fn location(&self) -> &ClientContextLocation {
        &self.location
    }

    pub(crate) fn navigation(&self) -> &[ClientContext] {
        &self.navigation
    }

    /// The navigation entry's location for the current Workspace: its first Area of Tabs, which
    /// the location is unless this window shows one of the Workspace's floating Areas.
    pub(crate) fn docked_location(&self) -> &ClientContextLocation {
        let ClientContextLocation::Workspace { workspace_id, .. } = &self.location else {
            return &self.location;
        };
        self.navigation
            .iter()
            .map(|entry| &entry.location)
            .find(|location| {
                matches!(
                    location,
                    ClientContextLocation::Workspace { workspace_id: entry, .. }
                        if entry == workspace_id
                )
            })
            .unwrap_or(&self.location)
    }

    /// Whether this window shows one of the current Workspace's floating Areas.
    pub(crate) fn shows_floating_area(&self) -> bool {
        self.docked_location() != &self.location
    }

    /// Whether `location` is a navigation entry, or a floating Area of one of its Workspaces.
    pub(crate) fn holds_location(&self, location: &ClientContextLocation) -> bool {
        self.navigation
            .iter()
            .any(|entry| &entry.location == location)
            || matches!(
                location,
                ClientContextLocation::Workspace { workspace_id, terminal_context_id }
                    if self
                        .canonical
                        .navigation
                        .workspace(workspace_id)
                        .and_then(|workspace| workspace.layout.as_ref())
                        .is_some_and(|layout| layout.floats(terminal_context_id))
            )
    }

    /// Where a window shows the Area of Tabs `terminal_context_id`: a Workspace's first Area, or
    /// one of its floating Areas.
    pub(crate) fn location_of(
        &self,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) -> Option<ClientContextLocation> {
        self.navigation
            .iter()
            .find(|entry| entry.location.terminal_context_id() == Some(terminal_context_id))
            .map(|entry| entry.location.clone())
            .or_else(|| {
                self.canonical
                    .navigation
                    .workspaces
                    .iter()
                    .find(|workspace| {
                        workspace
                            .layout
                            .as_ref()
                            .is_some_and(|layout| layout.floats(terminal_context_id))
                    })
                    .map(|workspace| ClientContextLocation::Workspace {
                        workspace_id: workspace.workspace_id.clone(),
                        terminal_context_id: terminal_context_id.clone(),
                    })
            })
    }

    /// The current Workspace's Areas of Tabs in the order Next Area visits them: its first Area,
    /// then its floating Areas, oldest first.
    pub(crate) fn area_locations(&self) -> Vec<ClientContextLocation> {
        let ClientContextLocation::Workspace { workspace_id, .. } = &self.location else {
            return Vec::new();
        };
        let Some(workspace) = self.canonical.navigation.workspace(workspace_id) else {
            return Vec::new();
        };
        std::iter::once(&workspace.terminal_context_id)
            .chain(
                workspace.layout.iter().flat_map(
                    orchbee_workbench_protocol::WorkspaceLayout::floating_terminal_contexts,
                ),
            )
            .map(|terminal_context_id| ClientContextLocation::Workspace {
                workspace_id: workspace_id.clone(),
                terminal_context_id: terminal_context_id.clone(),
            })
            .collect()
    }

    /// The Tabs of the current Workspace's Area of Tabs `terminal_context_id`, which this window
    /// may not show: its first Area beneath a floating one, or a floating Area as picture-in-picture.
    pub(crate) fn area_tabs(
        &self,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) -> Option<Vec<ClientTab>> {
        if !self
            .area_locations()
            .iter()
            .any(|location| location.terminal_context_id() == Some(terminal_context_id))
        {
            return None;
        }
        self.context_tabs(terminal_context_id)
    }

    /// The Tabs of the Area of Tabs `terminal_context_id`, of any Workspace.
    pub(crate) fn context_tabs(
        &self,
        terminal_context_id: &WorkbenchTerminalContextId,
    ) -> Option<Vec<ClientTab>> {
        let context = self
            .canonical
            .terminal_contexts
            .iter()
            .find(|context| &context.terminal_context_id == terminal_context_id)?;
        context
            .tabs
            .iter()
            .map(|tab| project_tab(tab, &context.groups))
            .collect::<Result<_, _>>()
            .ok()
    }

    pub fn project_snapshot(&self, snapshot: &Snapshot) -> Result<Self, ClientProjectionError> {
        project_native_context_tabs(snapshot, &self.location)
    }
    pub fn session_id(&self) -> &SessionId {
        &self.session_id
    }

    pub const fn revision(&self) -> WorkbenchRevision {
        self.revision
    }

    pub(crate) fn terminal_context_id(&self) -> Option<&WorkbenchTerminalContextId> {
        self.location.terminal_context_id()
    }

    pub(crate) fn tabs(&self) -> &[ClientTab] {
        &self.tabs
    }

    pub(crate) fn tab_index(&self, tab_id: &WorkbenchTabId) -> Option<usize> {
        self.tabs.iter().position(|tab| &tab.tab_id == tab_id)
    }

    /// Allocation-free membership proof for render-only pixels retained from
    /// another context or Client lane. The canonical Snapshot has already
    /// passed the protocol's global identity and tree validation; this lookup
    /// still requires the complete placement and physical binding tuple.
    pub(crate) fn contains_terminal_presentation(
        &self,
        session: &SessionId,
        context: &WorkbenchTerminalContextId,
        tab: &WorkbenchTabId,
        panel: &WorkbenchPanelId,
        presentation: &TerminalPresentationId,
        binding: &ClientTerminalBinding,
    ) -> bool {
        if &self.canonical.session_id != session {
            return false;
        }
        let Some(context) = self
            .canonical
            .terminal_contexts
            .iter()
            .find(|candidate| &candidate.terminal_context_id == context)
        else {
            return false;
        };
        let Some(tab) = context
            .tabs
            .iter()
            .find(|candidate| &candidate.tab_id == tab)
        else {
            return false;
        };
        tab.root.panel(panel).is_some_and(|panel| {
            panel.presentations().any(|candidate| {
                &candidate.presentation_id == presentation
                    && candidate.binding.as_ref().is_some_and(|candidate_binding| {
                        &candidate_binding.worker_id == binding.worker_id()
                            && &candidate_binding.terminal_id == binding.terminal_id()
                    })
            })
        })
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ClientTab {
    tab_id: WorkbenchTabId,
    tab_label: WorkbenchLabel,
    automatic_label: bool,
    pinned: bool,
    group: Option<orchbee_workbench_protocol::TabGroup>,
    /// At least one, in canonical tree order.
    panels: Box<[ClientPanel]>,
    tree: ClientPanelTree,
}

impl ClientTab {
    pub(crate) fn group(&self) -> Option<&orchbee_workbench_protocol::TabGroup> {
        self.group.as_ref()
    }

    pub(crate) const fn pinned(&self) -> bool {
        self.pinned
    }

    pub(crate) fn group_label(&self) -> Option<&str> {
        self.group.as_ref().map(|group| group.label.as_str())
    }

    pub(crate) fn has_replaced_terminals_from(&self, prior: &Self) -> bool {
        self.panels.iter().any(|panel| {
            prior
                .panels
                .iter()
                .find(|old| old.panel_id == panel.panel_id)
                .is_some_and(|old| {
                    old.presentations()
                        .map(|p| (p.presentation_id(), p.binding()))
                        .collect::<Vec<_>>()
                        != panel
                            .presentations()
                            .map(|p| (p.presentation_id(), p.binding()))
                            .collect::<Vec<_>>()
                })
        })
    }
    pub(crate) fn tab_id(&self) -> &WorkbenchTabId {
        &self.tab_id
    }

    pub(crate) fn tab_label(&self) -> &WorkbenchLabel {
        &self.tab_label
    }

    pub(crate) const fn automatic_label(&self) -> bool {
        self.automatic_label
    }

    pub(crate) fn display_label(&self, position: usize) -> std::borrow::Cow<'_, str> {
        orchbee_workbench_protocol::tab_display_label(
            self.tab_label.as_str(),
            self.automatic_label,
            position,
        )
    }

    #[cfg(test)]
    pub(crate) fn panel_id(&self) -> &WorkbenchPanelId {
        &self.panels[0].panel_id
    }

    #[cfg(test)]
    pub(crate) fn presentation_id(&self) -> &TerminalPresentationId {
        self.panels[0].presentation_id()
    }

    #[cfg(test)]
    pub(crate) fn presentation_label(&self) -> &WorkbenchLabel {
        self.panels[0].primary().presentation_label()
    }

    #[cfg(test)]
    pub(crate) fn binding(&self) -> Option<&ClientTerminalBinding> {
        self.panels[0].binding()
    }

    pub(crate) fn panel_count(&self) -> usize {
        self.panels.len()
    }

    pub(crate) fn panel(&self, index: usize) -> Option<&ClientPanel> {
        self.panels.get(index)
    }

    pub(crate) fn panel_index(&self, panel_id: &WorkbenchPanelId) -> Option<usize> {
        self.panels
            .iter()
            .position(|panel| panel.panel_id() == panel_id)
    }

    pub(crate) fn panel_by_id(&self, id: &WorkbenchPanelId) -> Option<&ClientPanel> {
        self.panel(self.panel_index(id)?)
    }

    pub(crate) fn panel_tree(&self) -> &ClientPanelTree {
        &self.tree
    }

    /// The visible leaf panel ids in canonical tree order — the same leaf set
    /// the layout projection draws and the pane sync reconciles.
    pub(crate) fn leaf_panel_ids(&self) -> Vec<WorkbenchPanelId> {
        self.tree
            .leaf_panel_indices()
            .into_iter()
            .filter_map(|index| self.panel(index).map(|panel| panel.panel_id().clone()))
            .collect()
    }

    pub(crate) fn panel_focus_target(
        &self,
        panel_index: usize,
        direction: crate::client_view::PanelDirection,
    ) -> Option<usize> {
        self.tree.neighbor(panel_index, direction)
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum ClientPanelTree {
    Panel {
        panel_index: usize,
    },
    Split {
        first: Box<Self>,
        second: Box<Self>,
        first_slot_id: WorkbenchPanelSlotId,
        second_slot_id: WorkbenchPanelSlotId,
        orientation: PanelOrientation,
        split_id: WorkbenchSplitId,
        ratio: orchbee_workbench_protocol::WorkbenchSplitRatio,
    },
}

#[derive(Clone, Copy)]
struct PanelBounds {
    panel_index: usize,
    left: f64,
    top: f64,
    right: f64,
    bottom: f64,
}

impl ClientPanelTree {
    /// The drawn tree once the Server accepted the close of one leaf: the leaf's parent Split
    /// collapses onto its sibling subtree, as the canonical removal does. `None` when the leaf is
    /// the whole tree, which is a Tab close rather than a Panel close.
    pub(crate) fn without_leaf(&self, panel_index: usize) -> Option<Self> {
        match self {
            Self::Panel { panel_index: index } => (*index != panel_index).then(|| self.clone()),
            Self::Split {
                first,
                second,
                first_slot_id,
                second_slot_id,
                orientation,
                split_id,
                ratio,
            } => match (
                first.without_leaf(panel_index),
                second.without_leaf(panel_index),
            ) {
                (None, None) => None,
                (Some(only), None) | (None, Some(only)) => Some(only),
                (Some(kept_first), Some(kept_second)) => Some(Self::Split {
                    first: Box::new(kept_first),
                    second: Box::new(kept_second),
                    first_slot_id: first_slot_id.clone(),
                    second_slot_id: second_slot_id.clone(),
                    orientation: *orientation,
                    split_id: split_id.clone(),
                    ratio: *ratio,
                }),
            },
        }
    }

    pub(crate) fn leaf_count(&self) -> usize {
        match self {
            Self::Panel { .. } => 1,
            Self::Split { first, second, .. } => first.leaf_count() + second.leaf_count(),
        }
    }

    pub(crate) fn split_ratio(
        &self,
        id: &WorkbenchSplitId,
        first_id: &WorkbenchPanelSlotId,
        second_id: &WorkbenchPanelSlotId,
    ) -> Option<orchbee_workbench_protocol::WorkbenchSplitRatio> {
        let Self::Split {
            split_id,
            first_slot_id,
            second_slot_id,
            first,
            second,
            ratio,
            ..
        } = self
        else {
            return None;
        };
        if split_id == id {
            return (first_slot_id == first_id && second_slot_id == second_id).then_some(*ratio);
        }
        first
            .split_ratio(id, first_id, second_id)
            .or_else(|| second.split_ratio(id, first_id, second_id))
    }
    /// The leaf panel indices in tree order — canonical for layout and sync.
    pub(crate) fn leaf_panel_indices(&self) -> Vec<usize> {
        let mut leaves = Vec::new();
        self.collect_leaves(&mut leaves);
        leaves
    }

    fn collect_leaves(&self, leaves: &mut Vec<usize>) {
        match self {
            Self::Panel { panel_index } => leaves.push(*panel_index),
            Self::Split { first, second, .. } => {
                first.collect_leaves(leaves);
                second.collect_leaves(leaves);
            }
        }
    }

    pub(crate) fn neighbor(
        &self,
        panel_index: usize,
        direction: crate::client_view::PanelDirection,
    ) -> Option<usize> {
        let mut bounds = Vec::new();
        self.collect_bounds(0.0, 0.0, 1.0, 1.0, &mut bounds);
        let current = *bounds
            .iter()
            .find(|candidate| candidate.panel_index == panel_index)?;
        let mut best: Option<(usize, f64, f64)> = None;
        for candidate in bounds {
            if candidate.panel_index == panel_index {
                continue;
            }
            let (gap, offset, overlaps) = match direction {
                crate::client_view::PanelDirection::Left => (
                    current.left - candidate.right,
                    ((candidate.top + candidate.bottom) - (current.top + current.bottom)).abs(),
                    candidate.bottom > current.top && candidate.top < current.bottom,
                ),
                crate::client_view::PanelDirection::Right => (
                    candidate.left - current.right,
                    ((candidate.top + candidate.bottom) - (current.top + current.bottom)).abs(),
                    candidate.bottom > current.top && candidate.top < current.bottom,
                ),
                crate::client_view::PanelDirection::Up => (
                    current.top - candidate.bottom,
                    ((candidate.left + candidate.right) - (current.left + current.right)).abs(),
                    candidate.right > current.left && candidate.left < current.right,
                ),
                crate::client_view::PanelDirection::Down => (
                    candidate.top - current.bottom,
                    ((candidate.left + candidate.right) - (current.left + current.right)).abs(),
                    candidate.right > current.left && candidate.left < current.right,
                ),
            };
            if !overlaps || gap < -f64::EPSILON {
                continue;
            }
            let is_better = best.is_none_or(|(best_index, best_gap, best_offset)| {
                gap < best_gap - f64::EPSILON
                    || ((gap - best_gap).abs() <= f64::EPSILON
                        && (offset < best_offset - f64::EPSILON
                            || ((offset - best_offset).abs() <= f64::EPSILON
                                && candidate.panel_index < best_index)))
            });
            if is_better {
                best = Some((candidate.panel_index, gap, offset));
            }
        }
        best.map(|(index, _, _)| index)
    }

    fn collect_bounds(
        &self,
        left: f64,
        top: f64,
        width: f64,
        height: f64,
        output: &mut Vec<PanelBounds>,
    ) {
        match self {
            Self::Panel { panel_index } => output.push(PanelBounds {
                panel_index: *panel_index,
                left,
                top,
                right: left + width,
                bottom: top + height,
            }),
            Self::Split {
                first,
                second,
                orientation,
                ratio,
                ..
            } => match orientation {
                PanelOrientation::Horizontal => {
                    let first_width = width * ratio.value();
                    first.collect_bounds(left, top, first_width, height, output);
                    second.collect_bounds(
                        left + first_width,
                        top,
                        width - first_width,
                        height,
                        output,
                    );
                }
                PanelOrientation::Vertical => {
                    let first_height = height * ratio.value();
                    first.collect_bounds(left, top, width, first_height, output);
                    second.collect_bounds(
                        left,
                        top + first_height,
                        width,
                        height - first_height,
                        output,
                    );
                }
            },
        }
    }

    fn split_ids(&self, output: &mut Vec<WorkbenchSplitId>) {
        if let Self::Split {
            first,
            second,
            split_id,
            ..
        } = self
        {
            output.push(split_id.clone());
            first.split_ids(output);
            second.split_ids(output);
        }
    }

    fn slot_ids(&self, output: &mut Vec<WorkbenchPanelSlotId>) {
        if let Self::Split {
            first,
            second,
            first_slot_id,
            second_slot_id,
            ..
        } = self
        {
            output.extend([first_slot_id.clone(), second_slot_id.clone()]);
            first.slot_ids(output);
            second.slot_ids(output);
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ClientTerminalBinding {
    worker_id: WorkerId,
    terminal_id: TerminalId,
}

impl ClientTerminalBinding {
    pub(crate) fn worker_id(&self) -> &WorkerId {
        &self.worker_id
    }

    pub(crate) fn terminal_id(&self) -> &TerminalId {
        &self.terminal_id
    }
}

/// The snapshot's binding and the one a `presentation-titles` row names compare as this value.
impl From<&orchbee_workbench_protocol::PresentationBinding> for ClientTerminalBinding {
    fn from(binding: &orchbee_workbench_protocol::PresentationBinding) -> Self {
        Self {
            worker_id: binding.worker_id.clone(),
            terminal_id: binding.terminal_id.clone(),
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct CreatedTabExpectation {
    placement: Option<orchbee_workbench_protocol::TabCreationPlacement>,
    committed_revision: WorkbenchRevision,
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
    presentation_id: TerminalPresentationId,
    requested_label: WorkbenchLabel,
    automatic_label: bool,
}

impl CreatedTabExpectation {
    pub(crate) fn new(
        committed_revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        presentation_id: TerminalPresentationId,
        requested_label: WorkbenchLabel,
        automatic_label: bool,
    ) -> Self {
        Self {
            placement: None,
            committed_revision,
            terminal_context_id,
            tab_id,
            panel_id,
            presentation_id,
            requested_label,
            automatic_label,
        }
    }

    pub(crate) fn with_placement(
        mut self,
        placement: Option<orchbee_workbench_protocol::TabCreationPlacement>,
    ) -> Self {
        self.placement = placement;
        self
    }

    #[cfg(test)]
    pub(crate) const fn committed_revision(&self) -> WorkbenchRevision {
        self.committed_revision
    }

    #[cfg(test)]
    pub(crate) fn terminal_context_id(&self) -> &WorkbenchTerminalContextId {
        &self.terminal_context_id
    }

    #[cfg(test)]
    pub(crate) fn tab_id(&self) -> &WorkbenchTabId {
        &self.tab_id
    }

    pub(crate) fn panel_id(&self) -> &WorkbenchPanelId {
        &self.panel_id
    }

    pub(crate) fn presentation_id(&self) -> &TerminalPresentationId {
        &self.presentation_id
    }

    #[cfg(test)]
    pub(crate) fn requested_label(&self) -> &WorkbenchLabel {
        &self.requested_label
    }
}

/// A canonical context or its visible Workspace projection failed validation.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct ClientProjectionError;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) struct ClientProjectionDivergence;

#[derive(Debug, Eq, PartialEq)]
pub(crate) struct ValidatedCreatedProjection {
    pub(crate) candidate: ClientContextTabs,
    pub(crate) created_index: Option<usize>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct SplitPanelExpectation {
    pub(crate) committed_revision: WorkbenchRevision,
    pub(crate) terminal_context_id: WorkbenchTerminalContextId,
    pub(crate) tab_id: WorkbenchTabId,
    pub(crate) panel_id: WorkbenchPanelId,
    pub(crate) new_panel_id: WorkbenchPanelId,
    pub(crate) split_id: WorkbenchSplitId,
    pub(crate) first_slot_id: WorkbenchPanelSlotId,
    pub(crate) second_slot_id: WorkbenchPanelSlotId,
    pub(crate) presentation_id: TerminalPresentationId,
    pub(crate) direction: WorkbenchPanelSplitDirection,
    pub(crate) requested_label: WorkbenchLabel,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct MovedPanelExpectation {
    committed_revision: WorkbenchRevision,
    terminal_context_id: WorkbenchTerminalContextId,
    tab_id: WorkbenchTabId,
    panel_id: WorkbenchPanelId,
    target_panel_id: WorkbenchPanelId,
    direction: WorkbenchPanelSplitDirection,
}

impl MovedPanelExpectation {
    pub(crate) const fn new(
        committed_revision: WorkbenchRevision,
        terminal_context_id: WorkbenchTerminalContextId,
        tab_id: WorkbenchTabId,
        panel_id: WorkbenchPanelId,
        target_panel_id: WorkbenchPanelId,
        direction: WorkbenchPanelSplitDirection,
    ) -> Self {
        Self {
            committed_revision,
            terminal_context_id,
            tab_id,
            panel_id,
            target_panel_id,
            direction,
        }
    }
}

/// Select a real Workspace, or a UI landing with no terminal Context when none remain.
pub(crate) fn preferred_workspace_location(
    snapshot: &Snapshot,
) -> Result<ClientContextLocation, ClientProjectionError> {
    Ok(snapshot
        .navigation
        .ordered_workspaces()
        .map_err(|_| ClientProjectionError)?
        .first()
        .map_or(ClientContextLocation::NoWorkspace, |(_, workspace)| {
            ClientContextLocation::Workspace {
                workspace_id: workspace.workspace_id.clone(),
                terminal_context_id: workspace.terminal_context_id.clone(),
            }
        }))
}

pub(crate) fn project_preferred_workspace(
    snapshot: &Snapshot,
) -> Result<ClientContextTabs, ClientProjectionError> {
    project_native_context_tabs(snapshot, &preferred_workspace_location(snapshot)?)
}

pub(crate) fn project_native_context_tabs(
    snapshot: &Snapshot,
    location: &ClientContextLocation,
) -> Result<ClientContextTabs, ClientProjectionError> {
    if snapshot.navigation.workspaces.len() > MAXIMUM_WORKSPACES {
        return Err(ClientProjectionError);
    }
    let contexts: HashSet<_> = snapshot
        .terminal_contexts
        .iter()
        .map(|context| &context.terminal_context_id)
        .collect();
    // Each Area of Tabs of each Workspace, docked or floating, is one Terminal Context.
    let areas: Vec<_> = snapshot
        .navigation
        .workspaces
        .iter()
        .flat_map(orchbee_workbench_protocol::Workspace::terminal_contexts)
        .collect();
    if contexts.len() != snapshot.terminal_contexts.len()
        || contexts.len() != areas.len()
        || areas.iter().any(|area| !contexts.contains(area))
        || snapshot.navigation.workspaces.iter().any(|workspace| {
            workspace.layout.as_ref().is_some_and(|layout| {
                layout.first_terminal_context() != Some(&workspace.terminal_context_id)
            })
        })
    {
        return Err(ClientProjectionError);
    }
    let mut navigation = Vec::new();
    for (project, workspace) in snapshot
        .navigation
        .ordered_workspaces()
        .map_err(|_| ClientProjectionError)?
    {
        if workspace.primary_directory_id.as_ref().is_some_and(|id| {
            snapshot
                .navigation
                .directories
                .iter()
                .filter(|directory| &directory.directory_id == id)
                .count()
                != 1
        }) {
            return Err(ClientProjectionError);
        }
        if navigation.len() == MAXIMUM_WORKSPACES {
            return Err(ClientProjectionError);
        }
        navigation.push(ClientContext {
            location: ClientContextLocation::Workspace {
                workspace_id: workspace.workspace_id.clone(),
                terminal_context_id: workspace.terminal_context_id.clone(),
            },
            project_id: workspace.project_id.clone(),
            project_label: project
                .map(|project| WorkbenchLabel::parse(&project.label))
                .transpose()
                .map_err(|_| ClientProjectionError)?,
            workspace_label: Some(
                WorkbenchLabel::parse(&workspace.label).map_err(|_| ClientProjectionError)?,
            ),
        });
    }
    let admitted_location = match location {
        ClientContextLocation::NoWorkspace => snapshot.navigation.workspaces.is_empty(),
        // A window shows a Workspace's first Area of Tabs, or one of its floating Areas instead.
        ClientContextLocation::Workspace {
            workspace_id,
            terminal_context_id,
        } => {
            navigation.iter().any(|entry| &entry.location == location)
                || snapshot
                    .navigation
                    .workspace(workspace_id)
                    .and_then(|workspace| workspace.layout.as_ref())
                    .is_some_and(|layout| layout.floats(terminal_context_id))
        }
    };
    if !admitted_location
        || navigation.iter().enumerate().any(|(index, entry)| {
            navigation[..index].iter().any(|prior| {
                prior.location.terminal_context_id() == entry.location.terminal_context_id()
            })
        })
    {
        return Err(ClientProjectionError);
    }
    let (canonical_context, tabs) = match location.terminal_context_id() {
        Some(context_id) => {
            let mut contexts = snapshot
                .terminal_contexts
                .iter()
                .enumerate()
                .filter(|(_, context)| &context.terminal_context_id == context_id);
            let (index, context) = contexts.next().ok_or(ClientProjectionError)?;
            if contexts.next().is_some() || context.tabs.len() > MAXIMUM_TABS_PER_CONTEXT {
                return Err(ClientProjectionError);
            }
            tab_metadata::validate(context)?;
            let tabs = context
                .tabs
                .iter()
                .map(|tab| project_tab(tab, &context.groups))
                .collect::<Result<Vec<_>, _>>()?;
            (Some(index), tabs)
        }
        None => {
            if !snapshot.terminal_contexts.is_empty() {
                return Err(ClientProjectionError);
            }
            (None, Vec::new())
        }
    };
    if !unique_structural_ids(&tabs) {
        return Err(ClientProjectionError);
    }
    Ok(ClientContextTabs {
        canonical: std::sync::Arc::new(snapshot.clone()),
        canonical_context,
        session_id: snapshot.session_id.clone(),
        revision: snapshot.revision,
        tabs,
        location: location.clone(),
        navigation: navigation.into(),
        projects: snapshot
            .navigation
            .ordered_projects()
            .map_err(|_| ClientProjectionError)?
            .into_iter()
            .cloned()
            .collect::<Vec<_>>()
            .into(),
    })
}

pub(crate) fn validate_canonical_refresh(
    current: &ClientContextTabs,
    candidate: ClientContextTabs,
) -> Result<ClientContextTabs, ClientProjectionDivergence> {
    validate_canonical_candidate(current, &candidate)?;
    Ok(candidate)
}

/// Validates an acknowledged append to one Panel's list of children. Later publications may
/// include additional operations, which pass the normal canonical identity checks.
pub(crate) fn validate_created_child(
    baseline: &ClientContextTabs,
    candidate: ClientContextTabs,
    revision: WorkbenchRevision,
    target: &ClientMemberTarget,
    label: &WorkbenchLabel,
) -> Result<ClientContextTabs, ClientProjectionDivergence> {
    validate_canonical_candidate(baseline, &candidate)?;
    tab_metadata::validate_receipt(baseline, &candidate, revision)?;
    if candidate.revision < revision {
        return Err(ClientProjectionDivergence);
    }
    if candidate.revision == revision {
        let index = baseline
            .tab_index(&target.tab)
            .ok_or(ClientProjectionDivergence)?;
        let updated = candidate
            .tabs
            .get(index)
            .ok_or(ClientProjectionDivergence)?;
        let panel_index = updated
            .panel_index(&target.panel)
            .ok_or(ClientProjectionDivergence)?;
        let mut expected = updated.clone();
        // The new child is the last of the terminal it opened in.
        let terminal = expected.panels[panel_index]
            .terminals_mut()
            .find(|terminal| {
                terminal
                    .children
                    .last()
                    .is_some_and(|child| child.presentation_id() == &target.presentation)
            })
            .ok_or(ClientProjectionDivergence)?;
        let mut children = terminal.children.to_vec();
        let child = children.pop().ok_or(ClientProjectionDivergence)?;
        if child.presentation_label() != label {
            return Err(ClientProjectionDivergence);
        }
        terminal.children = children.into_boxed_slice();
        if expected != baseline.tabs[index]
            || candidate.tabs.len() != baseline.tabs.len()
            || candidate
                .tabs
                .iter()
                .zip(&baseline.tabs)
                .enumerate()
                .any(|(position, (new, old))| position != index && new != old)
        {
            return Err(ClientProjectionDivergence);
        }
    }
    Ok(candidate)
}

/// Checks the layout read after a committed new terminal content: at the commit's revision, the
/// Panel `target` names holds one terminal content more, whose main terminal is `target`'s
/// Presentation, labelled `label` and without children, and nothing else changed.
pub(crate) fn validate_created_content(
    baseline: &ClientContextTabs,
    candidate: ClientContextTabs,
    revision: WorkbenchRevision,
    target: &ClientMemberTarget,
    label: &WorkbenchLabel,
) -> Result<ClientContextTabs, ClientProjectionDivergence> {
    validate_canonical_candidate(baseline, &candidate)?;
    tab_metadata::validate_receipt(baseline, &candidate, revision)?;
    if candidate.revision < revision {
        return Err(ClientProjectionDivergence);
    }
    if candidate.revision == revision {
        let index = baseline
            .tab_index(&target.tab)
            .ok_or(ClientProjectionDivergence)?;
        let updated = candidate
            .tabs
            .get(index)
            .ok_or(ClientProjectionDivergence)?;
        let panel_index = updated
            .panel_index(&target.panel)
            .ok_or(ClientProjectionDivergence)?;
        let mut expected = updated.clone();
        let panel = &mut expected.panels[panel_index];
        let position = panel
            .content_position(target.presentation.as_str())
            .ok_or(ClientProjectionDivergence)?;
        let mut contents = panel.contents.to_vec();
        let ClientContent::Terminal(created) = contents.remove(position) else {
            return Err(ClientProjectionDivergence);
        };
        if created.presentation_id() != &target.presentation
            || !created.children.is_empty()
            || created.primary().presentation_label() != label
        {
            return Err(ClientProjectionDivergence);
        }
        panel.contents = contents.into_boxed_slice();
        if expected != baseline.tabs[index]
            || candidate.tabs.len() != baseline.tabs.len()
            || candidate
                .tabs
                .iter()
                .zip(&baseline.tabs)
                .enumerate()
                .any(|(position, (new, old))| position != index && new != old)
        {
            return Err(ClientProjectionDivergence);
        }
    }
    Ok(candidate)
}

pub(crate) fn validate_split_panel(
    baseline: &ClientContextTabs,
    expected: &SplitPanelExpectation,
    candidate: ClientContextTabs,
) -> Result<ClientContextTabs, ClientProjectionDivergence> {
    validate_canonical_candidate(baseline, &candidate)?;
    tab_metadata::validate_receipt(baseline, &candidate, expected.committed_revision)?;
    if baseline.revision.value().checked_add(1) != Some(expected.committed_revision.value())
        || Some(&expected.terminal_context_id) != baseline.terminal_context_id()
        || candidate.revision < expected.committed_revision
    {
        return Err(ClientProjectionDivergence);
    }
    if candidate.revision == expected.committed_revision {
        let index = baseline
            .tab_index(&expected.tab_id)
            .ok_or(ClientProjectionDivergence)?;
        let baseline_tab = &baseline.tabs[index];
        let candidate_tab = candidate
            .tabs
            .get(index)
            .ok_or(ClientProjectionDivergence)?;
        if candidate.tabs.len() != baseline.tabs.len()
            || candidate_tab.tab_id != expected.tab_id
            || candidate_tab.tab_label != baseline_tab.tab_label
            || candidate_tab.automatic_label != baseline_tab.automatic_label
            || baseline_tab.panel_index(&expected.panel_id).is_none()
            || !split_graft_matches(baseline_tab, candidate_tab, expected)
            || candidate
                .tabs
                .iter()
                .zip(&baseline.tabs)
                .enumerate()
                .any(|(position, (candidate, baseline))| position != index && candidate != baseline)
        {
            return Err(ClientProjectionDivergence);
        }
    }
    Ok(candidate)
}

pub(crate) fn validate_moved_panel(
    baseline: &ClientContextTabs,
    expected: &MovedPanelExpectation,
    candidate: ClientContextTabs,
) -> Result<ClientContextTabs, ClientProjectionDivergence> {
    validate_canonical_candidate(baseline, &candidate)?;
    tab_metadata::validate_receipt(baseline, &candidate, expected.committed_revision)?;
    if baseline.revision.value().checked_add(1) != Some(expected.committed_revision.value())
        || Some(&expected.terminal_context_id) != baseline.terminal_context_id()
        || candidate.revision < expected.committed_revision
    {
        return Err(ClientProjectionDivergence);
    }
    if candidate.revision == expected.committed_revision {
        let index = baseline
            .tab_index(&expected.tab_id)
            .ok_or(ClientProjectionDivergence)?;
        let baseline_tab = &baseline.tabs[index];
        let candidate_tab = candidate
            .tabs
            .get(index)
            .ok_or(ClientProjectionDivergence)?;
        if candidate.tabs.len() != baseline.tabs.len()
            || candidate_tab.tab_id != expected.tab_id
            || candidate_tab.tab_label != baseline_tab.tab_label
            || candidate_tab.automatic_label != baseline_tab.automatic_label
            || baseline_tab.panel_index(&expected.panel_id).is_none()
            || baseline_tab
                .panel_index(&expected.target_panel_id)
                .is_none()
            || !move_graft_matches(baseline_tab, candidate_tab, expected)
            || candidate
                .tabs
                .iter()
                .zip(&baseline.tabs)
                .enumerate()
                .any(|(position, (candidate, baseline))| position != index && candidate != baseline)
        {
            return Err(ClientProjectionDivergence);
        }
    }
    Ok(candidate)
}

/// A comparable tree form keyed on leaf member tuples rather than DFS positions, so a
/// projection that inserted or removed leaves can be reduced back to the baseline shape.
#[derive(Debug, Eq, PartialEq)]
enum TreeShape<'a> {
    Leaf(&'a ClientPanel),
    Split {
        first: Box<TreeShape<'a>>,
        second: Box<TreeShape<'a>>,
        first_slot_id: &'a WorkbenchPanelSlotId,
        second_slot_id: &'a WorkbenchPanelSlotId,
        orientation: PanelOrientation,
        split_id: &'a WorkbenchSplitId,
    },
}

fn tree_shape<'a>(tree: &'a ClientPanelTree, panels: &'a [ClientPanel]) -> Option<TreeShape<'a>> {
    match tree {
        ClientPanelTree::Panel { .. } => leaf_panel(tree, panels).map(TreeShape::Leaf),
        ClientPanelTree::Split {
            first,
            second,
            first_slot_id,
            second_slot_id,
            orientation,
            split_id,
            ..
        } => Some(TreeShape::Split {
            first: Box::new(tree_shape(first, panels)?),
            second: Box::new(tree_shape(second, panels)?),
            first_slot_id,
            second_slot_id,
            orientation: *orientation,
            split_id,
        }),
    }
}

fn find_split<'a>(
    tree: &'a ClientPanelTree,
    split_id: &WorkbenchSplitId,
) -> Option<&'a ClientPanelTree> {
    let ClientPanelTree::Split {
        first,
        second,
        split_id: id,
        ..
    } = tree
    else {
        return None;
    };
    if id == split_id {
        return Some(tree);
    }
    find_split(first, split_id).or_else(|| find_split(second, split_id))
}

fn split_contains_id(tree: &ClientPanelTree, split_id: &WorkbenchSplitId) -> bool {
    find_split(tree, split_id).is_some()
}

fn leaf_panel<'a>(tree: &'a ClientPanelTree, panels: &'a [ClientPanel]) -> Option<&'a ClientPanel> {
    let ClientPanelTree::Panel { panel_index } = tree else {
        return None;
    };
    panels.get(*panel_index)
}

fn leaf_panel_id<'a>(
    tree: &'a ClientPanelTree,
    panels: &'a [ClientPanel],
) -> Option<&'a WorkbenchPanelId> {
    leaf_panel(tree, panels).map(|panel| &panel.panel_id)
}

/// Replaces the committed Split with one of its children and reduces the tree to a shape; the
/// substitute must itself belong to the same tree so the graft is the only difference.
fn ungrafted_shape<'a>(
    tree: &'a ClientPanelTree,
    graft_id: &WorkbenchSplitId,
    replacement: &'a ClientPanelTree,
    panels: &'a [ClientPanel],
) -> Option<TreeShape<'a>> {
    let ClientPanelTree::Split {
        first,
        second,
        first_slot_id,
        second_slot_id,
        orientation,
        split_id,
        ..
    } = tree
    else {
        return tree_shape(tree, panels);
    };
    if split_id == graft_id {
        return tree_shape(replacement, panels);
    }
    Some(TreeShape::Split {
        first: Box::new(ungrafted_shape(first, graft_id, replacement, panels)?),
        second: Box::new(ungrafted_shape(second, graft_id, replacement, panels)?),
        first_slot_id,
        second_slot_id,
        orientation: *orientation,
        split_id,
    })
}

/// Removes the leaf carrying `panel_id` and collapses its parent Split into the surviving
/// sibling subtree, yielding the reduced shape. Absent leaves leave the shape unchanged.
fn removed_leaf_shape<'a>(
    tree: &'a ClientPanelTree,
    panels: &'a [ClientPanel],
    panel_id: &WorkbenchPanelId,
) -> Option<TreeShape<'a>> {
    match tree {
        ClientPanelTree::Panel { .. } => {
            if leaf_panel_id(tree, panels) == Some(panel_id) {
                None
            } else {
                tree_shape(tree, panels)
            }
        }
        ClientPanelTree::Split {
            first,
            second,
            first_slot_id,
            second_slot_id,
            orientation,
            split_id,
            ..
        } => {
            match (
                removed_leaf_shape(first, panels, panel_id),
                removed_leaf_shape(second, panels, panel_id),
            ) {
                (None, None) => None,
                (Some(surviving), None) | (None, Some(surviving)) => Some(surviving),
                (Some(first), Some(second)) => Some(TreeShape::Split {
                    first: Box::new(first),
                    second: Box::new(second),
                    first_slot_id,
                    second_slot_id,
                    orientation: *orientation,
                    split_id,
                }),
            }
        }
    }
}

const fn direction_orientation(direction: WorkbenchPanelSplitDirection) -> PanelOrientation {
    match direction {
        WorkbenchPanelSplitDirection::Left | WorkbenchPanelSplitDirection::Right => {
            PanelOrientation::Horizontal
        }
        WorkbenchPanelSplitDirection::Above | WorkbenchPanelSplitDirection::Below => {
            PanelOrientation::Vertical
        }
    }
}

fn split_graft_matches(
    baseline: &ClientTab,
    candidate: &ClientTab,
    expected: &SplitPanelExpectation,
) -> bool {
    let Some(ClientPanelTree::Split {
        first,
        second,
        first_slot_id,
        second_slot_id,
        orientation,
        ..
    }) = find_split(&candidate.tree, &expected.split_id)
    else {
        return false;
    };
    if *first_slot_id != expected.first_slot_id
        || *second_slot_id != expected.second_slot_id
        || *orientation != direction_orientation(expected.direction)
        || split_contains_id(&baseline.tree, &expected.split_id)
    {
        return false;
    }
    let (source, added) = match expected.direction {
        WorkbenchPanelSplitDirection::Below | WorkbenchPanelSplitDirection::Right => {
            (first.as_ref(), second.as_ref())
        }
        WorkbenchPanelSplitDirection::Above | WorkbenchPanelSplitDirection::Left => {
            (second.as_ref(), first.as_ref())
        }
    };
    let Some(added_panel) = leaf_panel_id(added, &candidate.panels).and_then(|panel_id| {
        let ClientPanelTree::Panel { panel_index } = added else {
            return None;
        };
        candidate
            .panels
            .get(*panel_index)
            .map(|panel| (panel_id, panel))
    }) else {
        return false;
    };
    if added_panel.0 != &expected.new_panel_id
        || added_panel.1.presentation_count() != 1
        || !added_panel.1.is_sole_terminal()
        || added_panel.1.first_terminal().is_none_or(|terminal| {
            terminal.primary.presentation_id != expected.presentation_id
                || terminal.primary.presentation_label != expected.requested_label
        })
    {
        return false;
    }
    if leaf_panel_id(source, &candidate.panels) != Some(&expected.panel_id) {
        return false;
    }
    ungrafted_shape(
        &candidate.tree,
        &expected.split_id,
        source,
        &candidate.panels,
    ) == tree_shape(&baseline.tree, &baseline.panels)
}

fn move_graft_matches(
    baseline: &ClientTab,
    candidate: &ClientTab,
    expected: &MovedPanelExpectation,
) -> bool {
    let orientation = direction_orientation(expected.direction);
    let (first_id, second_id) = match expected.direction {
        WorkbenchPanelSplitDirection::Below | WorkbenchPanelSplitDirection::Right => {
            (&expected.target_panel_id, &expected.panel_id)
        }
        WorkbenchPanelSplitDirection::Above | WorkbenchPanelSplitDirection::Left => {
            (&expected.panel_id, &expected.target_panel_id)
        }
    };
    let mut graft = None;
    find_move_graft(
        &candidate.tree,
        &candidate.panels,
        first_id,
        second_id,
        orientation,
        &expected.target_panel_id,
        &mut graft,
    );
    let Some((graft, target_child)) = graft else {
        return false;
    };
    let ClientPanelTree::Split {
        first,
        second,
        split_id,
        ..
    } = graft
    else {
        return false;
    };
    if split_contains_id(&baseline.tree, split_id) {
        return false;
    }
    let moved_child = if std::ptr::eq(target_child, first.as_ref()) {
        second.as_ref()
    } else {
        first.as_ref()
    };
    if baseline
        .panel_index(&expected.panel_id)
        .and_then(|index| baseline.panel(index))
        != leaf_panel(moved_child, &candidate.panels)
    {
        return false;
    }
    let Some(candidate_reduced) =
        ungrafted_shape(&candidate.tree, split_id, target_child, &candidate.panels)
    else {
        return false;
    };
    let Some(baseline_reduced) =
        removed_leaf_shape(&baseline.tree, &baseline.panels, &expected.panel_id)
    else {
        return false;
    };
    candidate_reduced == baseline_reduced
}

/// Locates the fresh graft Split whose two children are exactly the moved and target leaves in
/// the direction-implied order, returning the Split and the child that restores the target leaf.
fn find_move_graft<'a>(
    tree: &'a ClientPanelTree,
    panels: &'a [ClientPanel],
    first_id: &WorkbenchPanelId,
    second_id: &WorkbenchPanelId,
    orientation: PanelOrientation,
    target_id: &WorkbenchPanelId,
    graft: &mut Option<(&'a ClientPanelTree, &'a ClientPanelTree)>,
) {
    let ClientPanelTree::Split {
        first,
        second,
        orientation: node_orientation,
        ..
    } = tree
    else {
        return;
    };
    if graft.is_none()
        && *node_orientation == orientation
        && leaf_panel_id(first, panels) == Some(first_id)
        && leaf_panel_id(second, panels) == Some(second_id)
    {
        let target_child = if leaf_panel_id(first, panels) == Some(target_id) {
            first.as_ref()
        } else {
            second.as_ref()
        };
        *graft = Some((tree, target_child));
        return;
    }
    find_move_graft(
        first,
        panels,
        first_id,
        second_id,
        orientation,
        target_id,
        graft,
    );
    find_move_graft(
        second,
        panels,
        first_id,
        second_id,
        orientation,
        target_id,
        graft,
    );
}

fn project_tab(
    tab: &Tab,
    groups: &[orchbee_workbench_protocol::TabGroup],
) -> Result<ClientTab, ClientProjectionError> {
    let mut panels = Vec::new();
    let tree = project_panel_tree(&tab.root, &mut panels)?;
    if panels.is_empty() {
        return Err(ClientProjectionError);
    }
    Ok(ClientTab {
        tab_id: tab.tab_id.clone(),
        tab_label: WorkbenchLabel::parse(&tab.label).map_err(|_error| ClientProjectionError)?,
        automatic_label: tab.automatic_label,
        pinned: tab.pinned,
        group: tab
            .group_id
            .as_ref()
            .and_then(|id| groups.iter().find(|group| &group.group_id == id))
            .cloned(),
        panels: panels.into_boxed_slice(),
        tree,
    })
}

fn project_panel_tree(
    node: &PanelNode,
    panels: &mut Vec<ClientPanel>,
) -> Result<ClientPanelTree, ClientProjectionError> {
    match node {
        PanelNode::Panel(panel) => {
            let panel_index = panels.len();
            panels.push(ClientPanel::project(panel)?);
            Ok(ClientPanelTree::Panel { panel_index })
        }
        PanelNode::Split {
            children,
            orientation,
            split_id,
            ratio,
        } => {
            let [first, second] = children.as_ref();
            let first_tree = project_panel_tree(&first.node, panels)?;
            let second_tree = project_panel_tree(&second.node, panels)?;
            Ok(ClientPanelTree::Split {
                first: Box::new(first_tree),
                second: Box::new(second_tree),
                first_slot_id: first.slot_id.clone(),
                second_slot_id: second.slot_id.clone(),
                orientation: *orientation,
                split_id: split_id.clone(),
                ratio: *ratio,
            })
        }
    }
}

pub(crate) fn validate_canonical_candidate(
    current: &ClientContextTabs,
    candidate: &ClientContextTabs,
) -> Result<(), ClientProjectionDivergence> {
    validate_retained_context(
        &current.session_id,
        &current.location,
        current.revision,
        &current.tabs,
        current.groups(),
        candidate,
    )?;
    if candidate.revision == current.revision
        && (candidate.navigation != current.navigation || candidate.projects != current.projects)
    {
        return Err(ClientProjectionDivergence);
    }
    Ok(())
}

/// Historical membership retains no navigation labels; the active snapshot validates navigation.
pub(crate) fn validate_retained_context(
    session_id: &SessionId,
    location: &ClientContextLocation,
    revision: WorkbenchRevision,
    tabs: &[ClientTab],
    groups: &[orchbee_workbench_protocol::TabGroup],
    candidate: &ClientContextTabs,
) -> Result<(), ClientProjectionDivergence> {
    if &candidate.session_id != session_id
        || &candidate.location != location
        || candidate.revision < revision
    {
        return Err(ClientProjectionDivergence);
    }
    if candidate.revision == revision {
        return (candidate.tabs.as_slice() == tabs && candidate.groups() == groups)
            .then_some(())
            .ok_or(ClientProjectionDivergence);
    }
    if candidate.tabs.len() > MAXIMUM_TABS_PER_CONTEXT
        || !unique_structural_ids(&candidate.tabs)
        || !retained_tab_labels(tabs, &candidate.tabs)
        || !retained_member_tuples(
            tabs,
            &candidate.tabs,
            matches!(location, ClientContextLocation::Workspace { .. }),
        )
        || !retained_structure_tuples(tabs, &candidate.tabs)
    {
        return Err(ClientProjectionDivergence);
    }
    Ok(())
}

fn unique_structural_ids(tabs: &[ClientTab]) -> bool {
    let mut tab_ids = std::collections::HashSet::new();
    let mut panels = std::collections::HashSet::new();
    let mut presentations = std::collections::HashSet::new();
    let mut files = std::collections::HashSet::new();
    let mut terminals = std::collections::HashSet::new();
    let mut splits = std::collections::HashSet::new();
    let mut slots = std::collections::HashSet::new();
    tabs.iter().all(|tab| {
        let mut split_ids = Vec::new();
        let mut slot_ids = Vec::new();
        tab.tree.split_ids(&mut split_ids);
        tab.tree.slot_ids(&mut slot_ids);
        !tab.panels.is_empty()
            && tab_ids.insert(&tab.tab_id)
            && split_ids.into_iter().all(|id| splits.insert(id))
            && slot_ids.into_iter().all(|id| slots.insert(id))
            && tab.panels.iter().all(|panel| {
                panels.insert(&panel.panel_id)
                    && panel.presentations().all(|member| {
                        presentations.insert(member.presentation_id())
                            && member
                                .binding()
                                .is_none_or(|binding| terminals.insert(binding.terminal_id()))
                    })
                    && panel
                        .contents()
                        .iter()
                        .filter_map(ClientContent::file)
                        .all(|file| files.insert(file.content_id()))
            })
    })
}

fn retained_tab_labels(before: &[ClientTab], after: &[ClientTab]) -> bool {
    after.iter().all(|next| {
        !next.automatic_label
            || before
                .iter()
                .find(|prior| prior.tab_id == next.tab_id)
                .is_none_or(|prior| prior.automatic_label && prior.tab_label == next.tab_label)
    })
}

/// One member record of a leaf Panel. Overlap on any Panel, Presentation or terminal identity
/// requires every identity-bearing field to match — Panel, Presentation, label, and the complete
/// binding — while the owning Tab field is the one authorized delta: `panel.relocate` moves a
/// member between Tabs inside this same TerminalContext, so a changed Tab identity is the
/// legitimate signature of a cross-Tab relocation, never of identity replacement. A Worker
/// ID alone is still not a member identity.
type MemberTuple<'a> = (
    &'a WorkbenchTabId,
    &'a WorkbenchPanelId,
    &'a TerminalPresentationId,
    &'a WorkbenchLabel,
    &'a Option<ClientTerminalBinding>,
);

fn member_tuples(tab: &ClientTab) -> impl Iterator<Item = MemberTuple<'_>> {
    tab.panels.iter().flat_map(move |panel| {
        panel.presentations().map(move |member| {
            (
                &tab.tab_id,
                &panel.panel_id,
                &member.presentation_id,
                &member.presentation_label,
                &member.binding,
            )
        })
    })
}

/// Surviving Presentation and Terminal identities retain their Panel, label and binding.
/// A Workspace Panel may instead acquire a fresh Presentation and Terminal on any Worker;
/// unreplaced Panels retain the original complete tuple. The owning Tab field may differ
/// — exactly the authorized same-context relocation delta, expressed per member identity
/// rather than per Tab roster. A Tab whose identity survives must still own at least one of
/// its own original members inside that same Tab, a terminal or a file, as a Tab whose
/// terminals moved away keeps its files: genuinely removed members and entirely fresh
/// identities need no comparison. This surviving-Tab floor is a conservative consumer
/// boundary, not a complete characterization of every reachable producer history — a folded
/// history that relocates all of a Tab's members elsewhere (for example a two-Tab full member
/// exchange, which legal command steps can produce) is still rejected as divergence.
fn retained_member_tuples(
    current: &[ClientTab],
    candidate: &[ClientTab],
    allow_replacement: bool,
) -> bool {
    let current_presentations: std::collections::HashSet<_> = current
        .iter()
        .flat_map(member_tuples)
        .map(|member| member.2)
        .collect();
    let current_terminals: std::collections::HashSet<_> = current
        .iter()
        .flat_map(member_tuples)
        .filter_map(|member| member.4.as_ref().map(|binding| &binding.terminal_id))
        .collect();
    // Only a Panel whose only content is one terminal may replace its main terminal: one that
    // stacks several contents names each by its own identity.
    let mut primary_panels: HashMap<&WorkbenchPanelId, MemberTuple> = HashMap::new();
    let mut presentations: HashMap<&TerminalPresentationId, Vec<MemberTuple>> = HashMap::new();
    let mut terminals: HashMap<&TerminalId, Vec<MemberTuple>> = HashMap::new();
    for tab in candidate {
        for panel in &tab.panels {
            let Some(terminal) = panel.first_terminal().filter(|_| panel.is_sole_terminal()) else {
                continue;
            };
            primary_panels.insert(
                &panel.panel_id,
                (
                    &tab.tab_id,
                    &panel.panel_id,
                    &terminal.primary.presentation_id,
                    &terminal.primary.presentation_label,
                    &terminal.primary.binding,
                ),
            );
        }
        for member in member_tuples(tab) {
            presentations.entry(member.2).or_default().push(member);
            if let Some(binding) = member.4 {
                terminals
                    .entry(&binding.terminal_id)
                    .or_default()
                    .push(member);
            }
        }
    }
    current.iter().all(|tab| {
        // A surviving Tab identity must still own at least one of its own
        // current members under the same Tab identity. This consumer-side
        // continuity check is independent of command rejection reasons.
        let mut retains_member = false;
        for member in member_tuples(tab) {
            let primary = tab
                .panels
                .iter()
                .any(|panel| panel.is_sole_terminal() && panel.is_main(member.2));
            for hit in primary_panels
                .get(member.1)
                .into_iter()
                .filter(|_| primary)
                .chain(presentations.get(member.2).into_iter().flatten())
                .chain(
                    member
                        .4
                        .as_ref()
                        .and_then(|binding| terminals.get(&binding.terminal_id))
                        .into_iter()
                        .flatten(),
                )
            {
                // A terminal keeps its Presentations as `content.move` takes it to another Panel,
                // so the Panel may differ as the Tab may.
                let exact = hit.2 == member.2 && hit.3 == member.3 && hit.4 == member.4;
                let newly_bound = member.4.is_none()
                    && hit.2 == member.2
                    && hit.3 == member.3
                    && hit
                        .4
                        .as_ref()
                        .is_some_and(|binding| !current_terminals.contains(&binding.terminal_id));
                // The machine's Worker runs the terminal, so a move to another machine changes
                // the Worker along with the Presentation and the terminal.
                let replacement = allow_replacement
                    && hit.1 == member.1
                    && hit.3 == member.3
                    && member.4.is_some()
                    && hit
                        .4
                        .as_ref()
                        .is_some_and(|next| !current_terminals.contains(&next.terminal_id))
                    && !current_presentations.contains(hit.2);
                if !exact && !newly_bound && !replacement {
                    return false;
                }
                retains_member = retains_member || hit.0 == member.0;
            }
        }
        let surviving = candidate.iter().find(|entry| entry.tab_id == tab.tab_id);
        retains_member
            || surviving.is_none_or(|next| {
                tab_files(tab).any(|file| tab_files(next).any(|kept| kept == file))
            })
    })
}

/// The identities of the files `tab` holds.
fn tab_files(
    tab: &ClientTab,
) -> impl Iterator<Item = &orchbee_workbench_protocol::WorkbenchContentId> {
    tab.panels.iter().flat_map(|panel| {
        panel
            .contents()
            .iter()
            .filter_map(ClientContent::file)
            .map(ClientFile::content_id)
    })
}

type SplitTuple<'a> = (
    &'a WorkbenchTabId,
    &'a WorkbenchPanelSlotId,
    &'a WorkbenchPanelSlotId,
    PanelOrientation,
);

fn collect_structure_tuples<'a>(
    node: &'a ClientPanelTree,
    tab_id: &'a WorkbenchTabId,
    splits: &mut HashMap<&'a WorkbenchSplitId, SplitTuple<'a>>,
    slots: &mut HashMap<&'a WorkbenchPanelSlotId, &'a WorkbenchSplitId>,
) {
    let ClientPanelTree::Split {
        first,
        second,
        first_slot_id,
        second_slot_id,
        orientation,
        split_id,
        ..
    } = node
    else {
        return;
    };
    splits.insert(
        split_id,
        (tab_id, first_slot_id, second_slot_id, *orientation),
    );
    slots.insert(first_slot_id, split_id);
    slots.insert(second_slot_id, split_id);
    collect_structure_tuples(first, tab_id, splits, slots);
    collect_structure_tuples(second, tab_id, splits, slots);
}

fn structure_tuples_retained(
    node: &ClientPanelTree,
    tab_id: &WorkbenchTabId,
    splits: &HashMap<&WorkbenchSplitId, SplitTuple<'_>>,
    slots: &HashMap<&WorkbenchPanelSlotId, &WorkbenchSplitId>,
) -> bool {
    let ClientPanelTree::Split {
        first,
        second,
        first_slot_id,
        second_slot_id,
        orientation,
        split_id,
        ..
    } = node
    else {
        return true;
    };
    if splits
        .get(split_id)
        .is_some_and(|tuple| *tuple != (tab_id, first_slot_id, second_slot_id, *orientation))
        || [first_slot_id, second_slot_id]
            .iter()
            .any(|slot| slots.get(*slot).is_some_and(|parent| *parent != split_id))
    {
        return false;
    }
    structure_tuples_retained(first, tab_id, splits, slots)
        && structure_tuples_retained(second, tab_id, splits, slots)
}

/// A Split identity that survives keeps its owning Tab, both Slot identities and orientation; a
/// Slot identity that survives keeps its parent Split. Removed or entirely fresh structural
/// identities need no comparison.
fn retained_structure_tuples(current: &[ClientTab], candidate: &[ClientTab]) -> bool {
    let mut splits = HashMap::new();
    let mut slots = HashMap::new();
    for tab in candidate {
        collect_structure_tuples(&tab.tree, &tab.tab_id, &mut splits, &mut slots);
    }
    current
        .iter()
        .all(|tab| structure_tuples_retained(&tab.tree, &tab.tab_id, &splits, &slots))
}

#[cfg(test)]
mod tests;
