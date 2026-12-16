//! Plans the Area requests a person makes of a Panel of the selected Tab, adding a terminal content,
//! moving or closing one of its contents, placing or floating the Panel whole, moving a Tab of its
//! Area, or moving or merging the Area it sits in, and checks a committed one against the layout
//! read after it. Only a Session serving the Area commands takes them; the caller asks that first.

use super::{PanelIntent, PanelOperation, PanelRequestKind, wire_direction};
use crate::client_view::PanelDirection;
use crate::workbench_projection::{ClientContextTabs, ClientProjectionDivergence};
use crate::workbench_state::{ContentChoice, WorkbenchClientState};
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchAction, WorkbenchAreaReference, WorkbenchAreaRelocateDestination,
    WorkbenchCommand, WorkbenchContentId, WorkbenchContentIndex, WorkbenchContentMoveDestination,
    WorkbenchLabel, WorkbenchPanelId, WorkbenchPanelRelocateDestination,
    WorkbenchPanelSplitDirection, WorkbenchPanelTerminalTarget, WorkbenchRequestId,
    WorkbenchTabGroupId, WorkbenchTabId, WorkbenchTabInsertIndex, WorkbenchTabRelocateDestination,
    WorkbenchTerminalContextId, WorkbenchTerminalGeometry,
};

/// What a person asked of one of a Panel's contents, or of the Panel's own place.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum AreaRequest {
    /// Adds a new terminal content at the end of the Panel, which this window then shows.
    NewTerminal,
    /// Moves the content named by `content`, its identity, to `destination`.
    MoveContent {
        content: String,
        destination: ContentDestination,
    },
    /// Closes the content named by `content`; `confirmed` once the person agreed to end what runs
    /// in its terminals.
    CloseContent { content: String, confirmed: bool },
    /// Places the Panel whole as `place` says, among its own Area's Panels and Tabs.
    PlacePanel(PanelPlace),
    /// Floats the Panel whole into a new floating window.
    FloatPanel,
    /// Joins the Tabs of the floating Area this window shows to the end of the Area of Tabs its
    /// Workspace's layout takes the focus back on.
    MergeFloating,
    /// Puts the Panel, all a floating Area this window shows holds, right of the Panels of the Tab
    /// the Area of Tabs its Workspace's layout takes the focus back on shows.
    DockFloating,
    /// Joins the Tabs of the Area of Tabs this window shows to the end of another of its
    /// Workspace's.
    MergeArea(WorkbenchTerminalContextId),
    /// Moves the Tab `tab` of the Area of Tabs this window shows, with all its Panels, to
    /// `destination`; it leaves its group.
    RelocateTab {
        tab: WorkbenchTabId,
        destination: TabDestination,
    },
    /// Moves the Tab Group `group` of the Area of Tabs this window shows, with all its Tabs, to
    /// `destination`; it keeps its name and color.
    RelocateGroup {
        group: WorkbenchTabGroupId,
        destination: TabDestination,
    },
    /// Moves the Area of Tabs this window shows to `destination`.
    RelocateArea(AreaDestination),
    /// Sets the share of the first of the two sides the split `split` of the Workspace's layout
    /// divides, from `previous` to `ratio`.
    SetSplitRatio {
        split: orchbee_workbench_protocol::WorkbenchAreaSplitId,
        previous: orchbee_workbench_protocol::WorkbenchSplitRatio,
        ratio: orchbee_workbench_protocol::WorkbenchSplitRatio,
    },
}

/// Where a moved Tab goes, as the person chose it from this window.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum TabDestination {
    /// Another Area of Tabs, one of its Workspace's or another Workspace's first, at the boundary
    /// `index` among its Tabs, else at the end of the moved Tab's segment.
    Area {
        area: WorkbenchTerminalContextId,
        index: Option<WorkbenchTabInsertIndex>,
    },
    /// A new Area of Tabs on the `direction` side of `beside`, an Area of Tabs the layout splits.
    NewArea {
        beside: WorkbenchTerminalContextId,
        direction: PanelDirection,
    },
    /// A new floating window of its Workspace.
    Float,
}

/// Where a moved Area of Tabs goes in its Workspace.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum AreaDestination {
    /// A floating window, from the layout.
    Float,
    /// Back into the layout, from a floating window.
    Layout,
}

/// Where a moved content goes, as the person chose it from this window.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ContentDestination {
    /// A Panel of the same Tab, at its content boundary `index`, else after its last content. In
    /// its own Panel only a boundary that moves it.
    Panel {
        panel: WorkbenchPanelId,
        index: Option<usize>,
    },
    /// A new Panel on the `direction` side of `beside`, a Panel of the same Tab; beside its own
    /// only while that keeps other contents.
    Split {
        beside: WorkbenchPanelId,
        direction: PanelDirection,
    },
    /// A new Tab of the same Area at the boundary `index` among its Tabs, else at their end.
    NewTab {
        index: Option<WorkbenchTabInsertIndex>,
    },
    /// A new Panel at the right end of another Tab of the same Area.
    Tab(WorkbenchTabId),
    /// A new floating window of the Workspace.
    Float,
    /// A new Tab in another Area of Tabs: one of the same Workspace's, or another Workspace's
    /// first.
    Area(WorkbenchTerminalContextId),
}

/// Where a Panel moved whole goes among its own Area's Panels and Tabs.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum PanelPlace {
    /// Every content joins `panel`, another Panel of the same Tab, at its content boundary
    /// `index`, else after its last content.
    Join {
        panel: WorkbenchPanelId,
        index: Option<usize>,
    },
    /// The Panel moves to the `direction` side of `panel`, another Panel of the same Tab.
    Beside {
        panel: WorkbenchPanelId,
        direction: PanelDirection,
    },
    /// The Panel moves to a new Tab of the same Area at the boundary `index` among its Tabs, else
    /// at their end.
    NewTab {
        index: Option<WorkbenchTabInsertIndex>,
    },
}

/// Where a committed `content.move`, `panel.relocate`, `tab.relocate`, `area.relocate` or
/// `area.merge` put what it moved.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) struct ContentLanding {
    pub(crate) terminal_context_id: WorkbenchTerminalContextId,
    pub(crate) tab_id: WorkbenchTabId,
    pub(crate) panel_id: WorkbenchPanelId,
}

impl WorkbenchClientState {
    /// Plans `request` against the Panel `panel_id` of the selected Tab, or nothing when the
    /// Session is not settled or the request names what the Panel or its Tab does not hold.
    pub(crate) fn plan_area(
        &self,
        request_id: WorkbenchRequestId,
        panel_id: &WorkbenchPanelId,
        request: &AreaRequest,
        deadline: Instant,
    ) -> Option<PanelOperation> {
        if !self.panel_structure_admits() {
            return None;
        }
        let active = self.active()?;
        let tab = self.cache.tabs().get(active.index())?;
        let panel = tab.panel(tab.panel_index(panel_id)?)?;
        let mut child_close = None;
        // A Panel moved whole, or the floating Area it sits in, shows where it lands what it showed.
        let mut shown = self.shown_content(panel).map(ContentChoice::shown);
        let intent = match request {
            AreaRequest::NewTerminal => {
                // A folder names a place on one machine, so the new terminal, which runs on its
                // Tab's machine, starts in the shown terminal's only while that runs there too.
                let context = self.cache.terminal_context_id()?;
                let placements =
                    crate::machine_marks::Placements::of(self.cache.canonical_snapshot(), context);
                let source = match self.shown_content(panel) {
                    Some(crate::workbench_projection::ShownContent::Terminal {
                        terminal, ..
                    }) => Some(terminal.presentation_id()),
                    _ => None,
                }
                .filter(|main| placements.terminal_mark(main).is_none())
                .cloned();
                PanelIntent::CreateContent {
                    label: WorkbenchLabel::next_child(
                        panel
                            .presentations()
                            .map(|member| member.presentation_label().as_str()),
                    ),
                    geometry: WorkbenchTerminalGeometry::new(
                        self.latest_geometry.columns(),
                        self.latest_geometry.rows(),
                        self.latest_geometry.cell_pixel_width(),
                        self.latest_geometry.cell_pixel_height(),
                    )
                    .ok()?,
                    source,
                }
            }
            AreaRequest::MoveContent {
                content,
                destination,
            } => {
                let from = panel.content_position(content)?;
                // A moved content shows where it lands: a terminal's main terminal, or the file.
                shown = ContentChoice::of(panel, content);
                let destination = match destination {
                    ContentDestination::Panel {
                        panel: panel_id,
                        index,
                    } => {
                        let target = tab.panel(tab.panel_index(panel_id)?)?;
                        (*index)
                            .is_none_or(|index| index <= target.contents().len())
                            .then_some(())?;
                        // Within its own Panel only a boundary away from its own place moves it.
                        (panel_id != panel.panel_id()
                            || index.is_some_and(|index| index != from && index != from + 1))
                        .then_some(())?;
                        WorkbenchContentMoveDestination::Panel {
                            terminal_context_id: None,
                            tab_id: tab.tab_id().clone(),
                            panel_id: panel_id.clone(),
                            index: index.map(WorkbenchContentIndex::new).transpose().ok()?,
                        }
                    }
                    // Split from a Panel holding nothing else would only move the Panel.
                    ContentDestination::Split { beside, direction } => {
                        tab.panel_index(beside)?;
                        (beside != panel.panel_id() || panel.contents().len() > 1).then_some(())?;
                        WorkbenchContentMoveDestination::Split {
                            terminal_context_id: None,
                            tab_id: tab.tab_id().clone(),
                            target_panel_id: Some(beside.clone()),
                            direction: wire_direction(*direction),
                        }
                    }
                    ContentDestination::NewTab { index } => {
                        WorkbenchContentMoveDestination::NewTab {
                            terminal_context_id: None,
                            label: None,
                            index: *index,
                        }
                    }
                    ContentDestination::Tab(tab_id) => {
                        (tab_id != tab.tab_id()).then_some(())?;
                        self.cache.tab_index(tab_id)?;
                        WorkbenchContentMoveDestination::Split {
                            terminal_context_id: None,
                            tab_id: tab_id.clone(),
                            target_panel_id: None,
                            direction: WorkbenchPanelSplitDirection::Right,
                        }
                    }
                    ContentDestination::Float => WorkbenchContentMoveDestination::Float {},
                    ContentDestination::Area(context) => {
                        (Some(context) != self.cache.terminal_context_id()).then_some(())?;
                        WorkbenchContentMoveDestination::NewTab {
                            terminal_context_id: Some(context.clone()),
                            label: None,
                            index: None,
                        }
                    }
                };
                PanelIntent::ContentMove {
                    content_id: WorkbenchContentId::parse(content).ok()?,
                    destination,
                }
            }
            AreaRequest::CloseContent { content, confirmed } => {
                let held = panel.contents().get(panel.content_position(content)?)?;
                // A terminal content's close is followed as its main terminal's.
                if let Some(terminal) = held.terminal() {
                    child_close = Some(terminal.presentation_id().clone());
                }
                PanelIntent::ContentClose {
                    content_id: WorkbenchContentId::parse(content).ok()?,
                    if_idle: !confirmed,
                }
            }
            AreaRequest::PlacePanel(place) => match place {
                PanelPlace::Join {
                    panel: target,
                    index,
                } => {
                    (target != panel.panel_id()).then_some(())?;
                    let held = tab.panel(tab.panel_index(target)?)?.contents().len();
                    (*index).is_none_or(|index| index <= held).then_some(())?;
                    PanelIntent::Relocate {
                        destination: WorkbenchPanelRelocateDestination::Panel {
                            terminal_context_id: None,
                            tab_id: tab.tab_id().clone(),
                            panel_id: target.clone(),
                            index: index.map(WorkbenchContentIndex::new).transpose().ok()?,
                        },
                    }
                }
                // Within its Tab a Panel moves by `panel.move`.
                PanelPlace::Beside {
                    panel: target,
                    direction,
                } => {
                    (target != panel.panel_id()).then_some(())?;
                    tab.panel_index(target)?;
                    PanelIntent::Move {
                        target_panel_id: target.clone(),
                        direction: wire_direction(*direction),
                    }
                }
                PanelPlace::NewTab { index } => PanelIntent::Relocate {
                    destination: WorkbenchPanelRelocateDestination::NewTab {
                        terminal_context_id: None,
                        label: None,
                        index: *index,
                    },
                },
            },
            AreaRequest::FloatPanel => PanelIntent::Relocate {
                destination: WorkbenchPanelRelocateDestination::Float {},
            },
            AreaRequest::MergeFloating => {
                (self.cache.shows_floating_area()).then_some(())?;
                PanelIntent::Merge {
                    target: self.layout_location().terminal_context_id()?.clone(),
                }
            }
            AreaRequest::DockFloating => {
                let docked = self.floating_dock()?;
                PanelIntent::Relocate {
                    destination: WorkbenchPanelRelocateDestination::Tab {
                        terminal_context_id: Some(docked.terminal_context_id),
                        tab_id: docked.tab_id,
                        target_panel_id: None,
                        direction: WorkbenchPanelSplitDirection::Right,
                    },
                }
            }
            AreaRequest::MergeArea(target) => {
                (Some(target) != self.cache.terminal_context_id()).then_some(())?;
                self.cache.location_of(target)?;
                PanelIntent::Merge {
                    target: target.clone(),
                }
            }
            AreaRequest::RelocateTab { destination, .. }
            | AreaRequest::RelocateGroup { destination, .. } => {
                // A group lands where the Server puts its first Tab, which the window shows there.
                let (moved, group) = match request {
                    AreaRequest::RelocateGroup { group, .. } => (
                        self.cache
                            .tabs()
                            .iter()
                            .find(|tab| {
                                tab.group().is_some_and(|member| &member.group_id == group)
                            })?
                            .tab_id(),
                        Some(group),
                    ),
                    AreaRequest::RelocateTab { tab, .. } => (tab, None),
                    _ => return None,
                };
                let moved_tab = self.cache.tabs().get(self.cache.tab_index(moved)?)?;
                // The moved Tab shows where it lands at the Panel this window focuses there.
                let landing_panel = if moved == tab.tab_id() {
                    panel.panel_id().clone()
                } else {
                    shown = None;
                    let index = self
                        .navigation_memory
                        .panel_index(self.cache.location(), moved_tab);
                    moved_tab
                        .panel(index)
                        .or_else(|| moved_tab.panel(0))?
                        .panel_id()
                        .clone()
                };
                let destination = match destination {
                    TabDestination::Area {
                        area: context,
                        index,
                    } => {
                        (Some(context) != self.cache.terminal_context_id()).then_some(())?;
                        WorkbenchTabRelocateDestination::Area {
                            terminal_context_id: context.clone(),
                            index: *index,
                        }
                    }
                    TabDestination::NewArea { beside, direction } => {
                        WorkbenchTabRelocateDestination::NewArea {
                            target: Some(WorkbenchAreaReference::Tabs {
                                terminal_context_id: beside.clone(),
                            }),
                            direction: wire_direction(*direction),
                        }
                    }
                    TabDestination::Float => WorkbenchTabRelocateDestination::Float {},
                };
                PanelIntent::TabRelocate {
                    tab_id: moved.clone(),
                    group_id: group.cloned(),
                    panel_id: landing_panel,
                    destination,
                }
            }
            AreaRequest::SetSplitRatio {
                split,
                previous,
                ratio,
            } => {
                (previous != ratio).then_some(())?;
                PanelIntent::AreaSplitRatio {
                    split_id: split.clone(),
                    previous_ratio: *previous,
                    ratio: *ratio,
                }
            }
            AreaRequest::RelocateArea(destination) => {
                let floating = self.cache.shows_floating_area();
                PanelIntent::AreaRelocate {
                    destination: match destination {
                        AreaDestination::Float => {
                            (!floating).then_some(())?;
                            WorkbenchAreaRelocateDestination::Float {}
                        }
                        AreaDestination::Layout => {
                            floating.then_some(())?;
                            WorkbenchAreaRelocateDestination::Layout {}
                        }
                    },
                }
            }
        };
        let mut operation = PanelOperation::new(
            request_id,
            self.desired.as_ref()?.anchor().clone(),
            panel.panel_id().clone(),
            self.cache.clone(),
            PanelRequestKind::Area,
            intent,
            deadline,
        );
        operation.child_close = child_close;
        operation.shown = shown;
        operation.area = Some(Box::new(request.clone()));
        Some(operation)
    }
}

impl PanelOperation {
    /// The command an Area request sends at its baseline's revision: `panel.create-terminal` of a
    /// new terminal content, `content.move`, `content.close`, `content.close-if-idle`,
    /// `panel.relocate`, `tab.relocate`, `area.relocate`, or `area.merge` of its Area. A Panel
    /// moved within its Tab sends `panel.move` instead, as a keyboard move does. A new terminal
    /// content's directory is the sender's to add.
    pub(crate) fn area_command(&self) -> Option<WorkbenchCommand> {
        let terminal_context_id = self.baseline.terminal_context_id()?.clone();
        let tab_id = self.target.tab_id().clone();
        let panel_id = self.panel_id.clone();
        let action = match &self.intent {
            PanelIntent::CreateContent {
                label, geometry, ..
            } => WorkbenchAction::PanelCreateTerminal {
                terminal_context_id,
                tab_id,
                panel_id,
                target: WorkbenchPanelTerminalTarget::Content {
                    label: label.clone(),
                    custom_label: None,
                    agent_start: None,
                    index: None,
                },
                geometry: *geometry,
                launch: self.child_launch().cloned(),
                profile: None,
                options: Box::default(),
            },
            PanelIntent::ContentMove {
                content_id,
                destination,
            } => WorkbenchAction::ContentMove {
                terminal_context_id,
                tab_id,
                panel_id,
                content_id: content_id.clone(),
                destination: destination.clone(),
            },
            PanelIntent::ContentClose {
                content_id,
                if_idle: true,
            } => WorkbenchAction::ContentCloseIfIdle {
                terminal_context_id,
                tab_id,
                panel_id,
                content_id: content_id.clone(),
            },
            PanelIntent::ContentClose {
                content_id,
                if_idle: false,
            } => WorkbenchAction::ContentClose {
                terminal_context_id,
                tab_id,
                panel_id,
                content_id: content_id.clone(),
            },
            PanelIntent::Relocate { destination } => WorkbenchAction::PanelRelocate {
                terminal_context_id,
                tab_id,
                panel_id,
                destination: destination.clone(),
            },
            PanelIntent::Merge { target } => WorkbenchAction::AreaMerge {
                terminal_context_id,
                target_terminal_context_id: target.clone(),
            },
            PanelIntent::TabRelocate {
                tab_id: moved,
                group_id,
                destination,
                ..
            } => WorkbenchAction::TabRelocate {
                terminal_context_id,
                tab_id: group_id.is_none().then(|| moved.clone()),
                group_id: group_id.clone(),
                destination: destination.clone(),
            },
            PanelIntent::AreaRelocate { destination } => {
                let crate::workbench_projection::ClientContextLocation::Workspace {
                    workspace_id,
                    ..
                } = self.baseline.location()
                else {
                    return None;
                };
                WorkbenchAction::AreaRelocate {
                    workspace_id: workspace_id.clone(),
                    area: WorkbenchAreaReference::Tabs {
                        terminal_context_id,
                    },
                    destination: destination.clone(),
                }
            }
            PanelIntent::AreaSplitRatio {
                split_id,
                previous_ratio,
                ratio,
            } => {
                let crate::workbench_projection::ClientContextLocation::Workspace {
                    workspace_id,
                    ..
                } = self.baseline.location()
                else {
                    return None;
                };
                WorkbenchAction::AreaSplitRatioSet {
                    workspace_id: workspace_id.clone(),
                    split_id: split_id.clone(),
                    previous_ratio: *previous_ratio,
                    ratio: *ratio,
                }
            }
            _ => return None,
        };
        Some(WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id: self.request_id.clone(),
            session_id: self.baseline.session_id().clone(),
            expected_revision: self.baseline.revision(),
            action,
        })
    }
}

/// Whether `candidate`, the layout read after the commit, shows what the committed `intent` did:
/// a moved content in the Panel it landed in when that is in this Area, and gone from its own
/// Panel unless it only reordered there; a closed file gone; a Panel moved whole gone from its Tab,
/// and the Panel it joined or its new Tab there when that is in this Area. A merged floating Area
/// is gone, so no read of it shows the merge.
pub(super) fn validate_projection(
    operation: &PanelOperation,
    intent: &PanelIntent,
    landing: Option<&ContentLanding>,
    candidate: ClientContextTabs,
) -> Result<ClientContextTabs, ClientProjectionDivergence> {
    let holds = |tab: &WorkbenchTabId, panel: &WorkbenchPanelId, content: &WorkbenchContentId| {
        let tab = candidate.tabs().get(candidate.tab_index(tab)?)?;
        let panel = tab.panel(tab.panel_index(panel)?)?;
        Some(panel.content_position(content.as_str()).is_some())
    };
    let source_tab = operation.target.tab_id();
    let source_panel = &operation.panel_id;
    let holds_source = |content| holds(source_tab, source_panel, content) == Some(true);
    let shown = match (intent, landing) {
        (PanelIntent::ContentMove { content_id, .. }, Some(landing)) => {
            let here = candidate.terminal_context_id() == Some(&landing.terminal_context_id);
            let reordered =
                here && &landing.tab_id == source_tab && &landing.panel_id == source_panel;
            (!here || holds(&landing.tab_id, &landing.panel_id, content_id) == Some(true))
                && (reordered || !holds_source(content_id))
        }
        // A terminal content's close is followed as its terminals end; a file closes at once.
        (PanelIntent::ContentClose { content_id, .. }, None) => {
            operation.child_close.is_some() || !holds_source(content_id)
        }
        (PanelIntent::Relocate { .. }, Some(landing)) => {
            let here = candidate.terminal_context_id() == Some(&landing.terminal_context_id);
            let landed = candidate
                .tab_index(&landing.tab_id)
                .and_then(|index| candidate.tabs().get(index))
                .is_some_and(|tab| tab.panel_index(&landing.panel_id).is_some());
            let left = candidate
                .tab_index(source_tab)
                .and_then(|index| candidate.tabs().get(index))
                .is_none_or(|tab| tab.panel_index(source_panel).is_none());
            (!here || landed) && left
        }
        // The Tab left the Area for another.
        (PanelIntent::TabRelocate { tab_id, .. }, Some(landing)) => {
            candidate.terminal_context_id() != Some(&landing.terminal_context_id)
                && candidate.tab_index(tab_id).is_none()
        }
        // The Area keeps its Tabs wherever it stands, or whatever its share.
        (PanelIntent::AreaRelocate { .. } | PanelIntent::AreaSplitRatio { .. }, Some(landing)) => {
            candidate.terminal_context_id() == Some(&landing.terminal_context_id)
                && candidate.tab_index(&landing.tab_id).is_some()
        }
        _ => false,
    };
    if shown {
        Ok(candidate)
    } else {
        Err(ClientProjectionDivergence)
    }
}
