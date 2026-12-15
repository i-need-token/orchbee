//! A read-only local geometry proposal; the pointer or acknowledgement owner retains its lease.
use crate::client_view::SidebarSurface;
use orchbee_workbench_protocol::{
    ClientSplitRatio, WorkbenchPanelSlotId, WorkbenchSplitId, WorkbenchTabId,
};

#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub enum ResizeProjection {
    #[default]
    Canonical,
    Divider {
        source: super::DrawnDivider,
        ratio: ClientSplitRatio,
    },
    Sidebar {
        source: super::DrawnSidebarWidth,
        width: super::SidebarWidth,
    },
    /// A drag moves one drawer's top edge; every other drawer keeps its start.
    ChildDrawer {
        source: super::DrawnDrawerEdge,
        start: crate::child_drawer::DrawerStart,
    },
    /// A drag moves or sizes the focused floating window's box.
    FloatingBox {
        source: super::DrawnFloatingBox,
        area: ratatui::layout::Rect,
    },
}

impl ResizeProjection {
    pub fn divider(&self) -> Option<super::DrawnDivider> {
        let Self::Divider { source, ratio } = self else {
            return None;
        };
        let mut drawn = source.clone();
        drawn.ratio = *ratio;
        drawn.divider = super::divide_panes(source.area, source.orientation, *ratio)?.divider;
        Some(drawn)
    }

    pub fn child_drawer_target(&self) -> Option<super::DrawnDrawerEdge> {
        match self {
            Self::ChildDrawer { source, start } => Some(source.with_start(*start)),
            _ => None,
        }
    }

    /// Where a drag has the drawer over `panel` start, while one moves that drawer's top edge.
    pub(crate) fn child_drawer_start(
        &self,
        panel: &orchbee_workbench_protocol::WorkbenchPanelId,
    ) -> Option<crate::child_drawer::DrawerStart> {
        match self {
            Self::ChildDrawer { source, start } if &source.panel == panel => Some(*start),
            _ => None,
        }
    }

    /// Where a drag has the box of the floating window `terminal_context_id` stand, while one
    /// moves or sizes it.
    pub(crate) fn floating_box(
        &self,
        terminal_context_id: &orchbee_workbench_protocol::WorkbenchTerminalContextId,
    ) -> Option<ratatui::layout::Rect> {
        match self {
            Self::FloatingBox { source, area }
                if &source.terminal_context_id == terminal_context_id =>
            {
                Some(*area)
            }
            _ => None,
        }
    }

    pub fn sidebar_target(&self) -> Option<super::DrawnSidebarWidth> {
        match self {
            Self::Sidebar { source, width } => Some(source.with_width(*width)),
            _ => None,
        }
    }

    pub(crate) fn sidebar(&self, canonical: SidebarSurface) -> SidebarSurface {
        match self {
            Self::Sidebar { source, width } => source.with_width(*width).surface,
            _ => canonical,
        }
    }

    pub(crate) fn ratio(
        &self,
        _tab: &WorkbenchTabId,
        _split: &WorkbenchSplitId,
        _first: &WorkbenchPanelSlotId,
        _second: &WorkbenchPanelSlotId,
        canonical: ClientSplitRatio,
    ) -> ClientSplitRatio {
        match self {
            Self::Divider { source, ratio }
                if &source.source.tab == _tab
                    && &source.split == _split
                    && &source.first == _first
                    && &source.second == _second =>
            {
                *ratio
            }
            _ => canonical,
        }
    }
}
