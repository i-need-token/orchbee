//! Plans the Area requests a person makes of a Panel of the selected Tab, adding a terminal content,
//! moving or closing one of its contents, floating the Panel whole or merging the floating Area it
//! sits in, and checks a committed one against the layout read after it. Only a Session serving
//! the Area commands takes them; the caller asks that first.

use super::{PanelIntent, PanelOperation, PanelRequestKind, wire_direction};
use crate::client_view::PanelDirection;
use crate::workbench_projection::{ClientContextTabs, ClientProjectionDivergence};
use crate::workbench_state::WorkbenchClientState;
use orchbee_client_exchange::time::Instant;
use orchbee_workbench_protocol::{
    ProtocolVersion, WorkbenchAction, WorkbenchCommand, WorkbenchContentId,
    WorkbenchContentMoveDestination, WorkbenchLabel, WorkbenchPanelId,
    WorkbenchPanelRelocateDestination, WorkbenchPanelSplitDirection, WorkbenchPanelTerminalTarget,
    WorkbenchRequestId, WorkbenchTabId, WorkbenchTerminalContextId, WorkbenchTerminalGeometry,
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
    /// Floats the Panel whole into a new floating window.
    FloatPanel,
    /// Joins the Tabs of the floating Area this window shows to the end of its Workspace's first
    /// Area of Tabs.
    MergeFloating,
}

/// Where a moved content goes, as the person chose it from this window.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ContentDestination {
    /// The end of another Panel of the same Tab.
    Panel(WorkbenchPanelId),
    /// A new Panel on one side of its own; its Panel keeps its other contents.
    Split(PanelDirection),
    /// A new Tab at the end of the same Area.
    NewTab,
    /// A new Panel at the right end of another Tab of the same Area.
    Tab(WorkbenchTabId),
    /// A new floating window of the Workspace.
    Float,
    /// A new Tab in another Workspace's Area of Tabs.
    Workspace(WorkbenchTerminalContextId),
}

/// Where a committed `content.move` put the content.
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
                panel.content_position(content)?;
                let destination = match destination {
                    ContentDestination::Panel(panel_id) => {
                        (panel_id != panel.panel_id()).then_some(())?;
                        tab.panel_index(panel_id)?;
                        WorkbenchContentMoveDestination::Panel {
                            terminal_context_id: None,
                            tab_id: tab.tab_id().clone(),
                            panel_id: panel_id.clone(),
                            index: None,
                        }
                    }
                    // Split from a Panel holding nothing else would only move the Panel.
                    ContentDestination::Split(direction) => {
                        (panel.contents().len() > 1).then_some(())?;
                        WorkbenchContentMoveDestination::Split {
                            terminal_context_id: None,
                            tab_id: tab.tab_id().clone(),
                            target_panel_id: Some(panel.panel_id().clone()),
                            direction: wire_direction(*direction),
                        }
                    }
                    ContentDestination::NewTab => WorkbenchContentMoveDestination::NewTab {
                        terminal_context_id: None,
                        label: None,
                        index: None,
                    },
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
                    ContentDestination::Workspace(context) => {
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
            AreaRequest::FloatPanel => PanelIntent::Float,
            AreaRequest::MergeFloating => {
                (self.cache.shows_floating_area()).then_some(())?;
                PanelIntent::Merge {
                    target: self.cache.docked_location().terminal_context_id()?.clone(),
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
        operation.area = Some(Box::new(request.clone()));
        Some(operation)
    }
}

impl PanelOperation {
    /// The command an Area request sends at its baseline's revision: `panel.create-terminal` of a
    /// new terminal content, `content.move`, `content.close`, `content.close-if-idle`,
    /// `panel.relocate` to a new floating window, or `area.merge` of the floating Area. A new
    /// terminal content's directory is the sender's to add.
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
            PanelIntent::Float => WorkbenchAction::PanelRelocate {
                terminal_context_id,
                tab_id,
                panel_id,
                destination: WorkbenchPanelRelocateDestination::Float {},
            },
            PanelIntent::Merge { target } => WorkbenchAction::AreaMerge {
                terminal_context_id,
                target_terminal_context_id: target.clone(),
            },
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
/// Panel unless it only reordered there; a closed file gone; a floated Panel gone from its Tab. A
/// merged floating Area is gone, so no read of it shows the merge.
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
        (PanelIntent::Float, Some(_)) => candidate
            .tab_index(source_tab)
            .and_then(|index| candidate.tabs().get(index))
            .is_none_or(|tab| tab.panel_index(source_panel).is_none()),
        _ => false,
    };
    if shown {
        Ok(candidate)
    } else {
        Err(ClientProjectionDivergence)
    }
}
