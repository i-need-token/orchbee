//! The Session snapshots, ids, and ready state that unit tests and the Workbench Client's tests
//! build a Workbench Client state from.

use super::{ControllerMode, FrameIdentity, WorkbenchClientState};
use crate::workbench_projection::{ClientContextTabs, ClientMemberTarget};
use orchbee_client_server_protocol::{ControllerId, Geometry};
use orchbee_workbench_protocol::{
    AreaNode, AreaSlot, Navigation, PanelNode, PanelOrientation, PanelSlot, Presentation,
    PresentationBinding, ProtocolVersion, SessionId, Snapshot, Tab, TerminalContext, TerminalId,
    TerminalPresentationId, WorkbenchAreaSlotId, WorkbenchAreaSplitId, WorkbenchPanelId,
    WorkbenchPanelSlotId, WorkbenchRevision, WorkbenchSplitId, WorkbenchSplitRatio, WorkbenchTabId,
    WorkbenchTerminalContextId, WorkerId, WorkspaceLayout,
};

/// A state whose first pane is installed, configured as controlling, drawn, acknowledged, and
/// ready over `cache`.
pub fn ready_with_cache(cache: ClientContextTabs) -> WorkbenchClientState {
    ready_at(cache, None)
}

/// A state ready as `ready_with_cache` makes one, started at `selection` when one is given.
pub fn ready_at(
    cache: ClientContextTabs,
    selection: Option<&ClientMemberTarget>,
) -> WorkbenchClientState {
    let mut state = starting_at(cache, selection);
    settle_start(&mut state);
    state
}

/// A state over `cache` whose start at `selection`, when one is given, has not settled yet.
pub fn starting_at(
    cache: ClientContextTabs,
    selection: Option<&ClientMemberTarget>,
) -> WorkbenchClientState {
    WorkbenchClientState::starting_at(cache, 1, geometry(80), selection)
        .unwrap()
        .0
}

/// Settles the start of `state`: its pane is installed, configured as controlling, drawn,
/// acknowledged, and ready.
pub fn settle_start(state: &mut WorkbenchClientState) {
    let key = state.desired().unwrap().clone();
    assert!(
        state
            .pane_ref_for(&key)
            .is_some_and(|pane| state.install_projection(&pane))
    );
    assert!(state.pane_ref_for(&key).is_some_and(|pane| {
        state.record_setup_configuration(&pane, controlling(), Some(geometry(80)))
    }));
    assert!(
        state
            .pane_ref_for(&key)
            .is_some_and(|pane| state.stage_drawn_frame(&pane, FrameIdentity::new(1)))
    );
    assert!(
        state
            .pane_ref_for(&key)
            .is_some_and(|pane| state.mark_feedback_accepted(&pane, FrameIdentity::new(1)))
    );
    assert!(state.pane_ref_for(&key).is_some_and(|pane| {
        state.publish_ready(
            &pane,
            FrameIdentity::new(1),
            controlling(),
            Some(geometry(80)),
        )
    }));
}

/// The controlling mode of the fixture controller.
pub(crate) fn controlling() -> ControllerMode {
    ControllerMode::Controlling(ControllerId::parse(&id(700)).unwrap())
}

/// [`snapshot`]'s Session of four Tabs with its Workspace's layout split between two docked
/// Areas of Tabs: the first, which the Session focuses and which keeps the first two Tabs, and
/// context 30, which shows the other two as one Tab of two Panels side by side that show no
/// terminal.
pub fn two_docked_areas() -> Snapshot {
    let mut session = snapshot(4, 1, None);
    let mut beside: Vec<_> = session.terminal_contexts[0].tabs.drain(2..).collect();
    let second = beside.pop().unwrap().root;
    let mut tab = beside.pop().unwrap();
    let slots = [(tab.root.clone(), 7_001), (second, 7_002)].map(|(mut node, seed)| {
        let PanelNode::Panel(panel) = &mut node else {
            unreachable!()
        };
        panel
            .sole_terminal_mut()
            .unwrap()
            .primary_presentation
            .binding = None;
        PanelSlot {
            node,
            slot_id: WorkbenchPanelSlotId::parse(&id(seed)).unwrap(),
        }
    });
    tab.root = PanelNode::Split {
        ratio: WorkbenchSplitRatio::HALF,
        children: Box::new(slots),
        orientation: PanelOrientation::Horizontal,
        split_id: WorkbenchSplitId::parse(&id(7_003)).unwrap(),
    };
    session.terminal_contexts.push(TerminalContext {
        groups: Vec::new(),
        tabs: vec![tab],
        terminal_context_id: context_id(30),
    });
    let slot = |area, seed| AreaSlot {
        node: AreaNode::Tabs {
            terminal_context_id: context_id(area),
        },
        slot_id: WorkbenchAreaSlotId::parse(&id(seed)).unwrap(),
    };
    session.navigation.workspaces[0].layout = Some(WorkspaceLayout {
        floating: Vec::new(),
        root: AreaNode::Split {
            children: Box::new([slot(2, 501), slot(30, 502)]),
            orientation: PanelOrientation::Horizontal,
            split_id: WorkbenchAreaSplitId::parse(&id(506)).unwrap(),
            ratio: WorkbenchSplitRatio::HALF,
        },
    });
    session
}

/// One Workspace's Session at `revision` with `tab_count` Tabs; the last Tab and its terminal
/// carry `created_label` when it is given.
pub fn snapshot(tab_count: usize, revision: u64, created_label: Option<&str>) -> Snapshot {
    let mut tabs: Vec<_> = (0..tab_count).map(tab).collect();
    if let Some(label) = created_label {
        let created = tabs.last_mut().unwrap();
        created.label = label.into();
        let PanelNode::Panel(found_panel) = &mut created.root else {
            unreachable!()
        };
        let Some(found_terminal) = found_panel.sole_terminal_mut() else {
            unreachable!()
        };
        let primary_presentation = &mut found_terminal.primary_presentation;
        primary_presentation.label = label.into();
    }
    Snapshot {
        navigation: {
            let fixture_context_id = context_id(2);
            let fixture_workspace_id = orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                fixture_context_id.as_str(),
            )
            .unwrap();
            Navigation {
                project_order: Vec::new(),
                directories: Vec::new(),
                workspaces: std::iter::once(orchbee_workbench_protocol::Workspace {
                    layout: None,
                    terminal_directory: None,
                    automatic_label: false,
                    workspace_id: fixture_workspace_id.clone(),
                    terminal_context_id: fixture_context_id.clone(),
                    project_id: None,
                    primary_directory_id: None,
                    label: "Workspace".into(),
                })
                .chain(Vec::new())
                .collect(),
                workspace_order: Vec::new(),
                projects: Vec::new(),
                browser_profiles: Vec::new(),
            }
        },
        protocol_version: ProtocolVersion,
        revision: WorkbenchRevision::new(revision),
        session_id: session_id(1),
        terminal_contexts: vec![TerminalContext {
            groups: Vec::new(),
            tabs,
            terminal_context_id: context_id(2),
        }],
    }
}

/// The fixture Tab at `index`: one bound terminal Panel labelled with its one-based position.
pub fn tab(index: usize) -> Tab {
    let seed = 1_000 + u128::try_from(index).unwrap() * 10;
    let label = (index + 1).to_string();
    Tab {
        machine: None,
        automatic_label: false,
        group_id: None,
        label: label.clone(),
        pinned: false,
        root: PanelNode::terminal_panel(
            panel_id(seed + 1),
            Presentation {
                conversation_title: None,
                new_conversation: None,
                machine: None,
                custom_label: None,
                binding: Some(PresentationBinding {
                    terminal_id: terminal_id(seed + 4),
                    worker_id: worker_id(seed + 3),
                }),
                label,
                presentation_id: presentation_id(seed + 2),
                launch_failure: None,
                agent_draft: None,
                agent_not_resumed: None,
                agent_start_failure: None,
                launch_program: None,
            },
            Vec::new(),
        ),
        tab_id: tab_id(seed),
    }
}

/// A 24-row cell geometry `columns` wide with 8×16 pixel cells.
pub fn geometry(columns: u16) -> Geometry {
    Geometry::new(columns, 24, 8, 16).unwrap()
}

/// The Session id whose protocol spelling is `id(value)`.
pub fn session_id(value: u128) -> SessionId {
    SessionId::parse(&id(value)).unwrap()
}

/// The terminal context id whose protocol spelling is `id(value)`.
pub fn context_id(value: u128) -> WorkbenchTerminalContextId {
    WorkbenchTerminalContextId::parse(&id(value)).unwrap()
}

/// The Tab id whose protocol spelling is `id(value)`.
pub fn tab_id(value: u128) -> WorkbenchTabId {
    WorkbenchTabId::parse(&id(value)).unwrap()
}

/// The Panel id whose protocol spelling is `id(value)`.
pub fn panel_id(value: u128) -> WorkbenchPanelId {
    WorkbenchPanelId::parse(&id(value)).unwrap()
}

/// The terminal presentation id whose protocol spelling is `id(value)`.
pub fn presentation_id(value: u128) -> TerminalPresentationId {
    TerminalPresentationId::parse(&id(value)).unwrap()
}

/// The Worker id whose protocol spelling is `id(value)`.
pub fn worker_id(value: u128) -> WorkerId {
    WorkerId::parse(&id(value)).unwrap()
}

/// The terminal id whose protocol spelling is `id(value)`.
pub fn terminal_id(value: u128) -> TerminalId {
    TerminalId::parse(&id(value)).unwrap()
}

/// The protocol id string of `value`.
pub fn id(value: u128) -> String {
    format!("{value:032x}")
}
