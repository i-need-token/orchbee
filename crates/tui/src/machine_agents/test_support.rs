//! Shared Agent checkpoint fixtures for unit tests and the owning application's tests.

use super::{Checkpoint, PlacementOrder, Row, Target};
use crate::workbench_projection::{ClientContextLocation, ClientContextTarget};
use orchbee_agent_observation_protocol::AgentLaunchBinding;
use orchbee_workbench_protocol::{
    AgentViewSnapshot, MetadataTokens, Navigation, PanelAgentState, PanelMetadataEffective,
    PanelNode, Presentation, PresentationBinding, ProtocolVersion, SessionId, Snapshot, Tab,
    TerminalContext, TerminalId, TerminalPresentationId, WorkbenchPanelId, WorkbenchRevision,
    WorkbenchTabId, WorkbenchTerminalContextId, WorkerId,
};
use std::sync::Arc;

pub fn id(n: u64) -> String {
    format!("{n:032x}")
}

pub fn fixture() -> Snapshot {
    Snapshot {
        protocol_version: ProtocolVersion,
        session_id: SessionId::parse(&id(1)).unwrap(),
        revision: WorkbenchRevision::new(1),
        navigation: {
            let fixture_context_id = WorkbenchTerminalContextId::parse(&id(2)).unwrap();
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
                projects: Vec::new(),
                workspace_order: Vec::new(),
                browser_profiles: Vec::new(),
            }
        },
        terminal_contexts: vec![TerminalContext {
            terminal_context_id: WorkbenchTerminalContextId::parse(&id(2)).unwrap(),
            groups: Vec::new(),
            tabs: [10, 20]
                .into_iter()
                .map(|n| Tab {
                    machine: None,
                    automatic_label: false,
                    group_id: None,
                    label: "tab".into(),
                    pinned: false,
                    tab_id: WorkbenchTabId::parse(&id(n)).unwrap(),
                    root: PanelNode::terminal_panel(
                        WorkbenchPanelId::parse(&id(n + 1)).unwrap(),
                        presentation(n + 2),
                        vec![presentation(n + 3)],
                    ),
                })
                .collect(),
        }],
    }
}

pub fn presentation(n: u64) -> Presentation {
    Presentation {
        conversation_title: None,
        new_conversation: None,
        machine: None,
        custom_label: None,
        label: "terminal\u{202e}label".into(),
        presentation_id: TerminalPresentationId::parse(&id(n)).unwrap(),
        binding: Some(PresentationBinding {
            worker_id: WorkerId::parse(&id(99)).unwrap(),
            terminal_id: TerminalId::parse(&id(n + 100)).unwrap(),
        }),
        launch_failure: None,
        agent_draft: None,
        agent_not_resumed: None,
        agent_start_failure: None,
        launch_program: None,
    }
}

pub fn physical(n: u64) -> AgentLaunchBinding {
    use orchbee_agent_observation_protocol::{
        AgentAttachmentGeneration, AgentHostEpoch, AgentHostTerminalId, AgentLaunchBinding,
        AgentPresentationId,
    };
    AgentLaunchBinding {
        presentation_id: AgentPresentationId::parse(&id(n)).unwrap(),
        generation: AgentAttachmentGeneration::parse(&id(1)).unwrap(),
        host_epoch: AgentHostEpoch::parse(&id(2)).unwrap(),
        host_terminal_id: AgentHostTerminalId::parse(&id(n + 100)).unwrap(),
    }
}

pub fn row(n: u64) -> Row {
    let mut target = target();
    target.member = TerminalPresentationId::parse(&id(n)).unwrap();
    target.terminal = presentation(n).binding.unwrap();
    target.physical = physical(n);
    Row {
        primary: None,
        completion: Default::default(),
        since: None,
        seen: true,
        name: None,
        order: PlacementOrder::default(),
        target,
        label: "build".into(),
        label_custom: false,
        conversation_title: None,
        workspace: "space".into(),
        tab_label: Some("Task".into()),
        terminal_title: orchbee_workbench_protocol::TerminalTitleObservation::Unavailable {},
        state: PanelAgentState::Working,
        sequence: WorkbenchRevision::new(1),
        metadata: PanelMetadataEffective::default(),
        tokens: MetadataTokens::default(),
        mark: None,
    }
}

/// An Agent in a child's terminal whose main terminal has no Agent row.
#[cfg(test)]
pub fn child_of_plain_main(mut row: Row) -> Row {
    row.primary = Some(Arc::new(crate::machine_agents::checkpoint::MainTerminal {
        presentation: TerminalPresentationId::parse(&id(77001)).unwrap(),
        label: None,
        program: None,
        mark: None,
    }));
    row
}

/// The fixture Workbench's Agent target: the second tab's panel, its child terminal and its
/// physical launch.
pub fn target() -> Target {
    Target {
        context: ClientContextTarget {
            session_id: SessionId::parse(&id(1)).unwrap(),
            location: {
                let fixture_context_id = WorkbenchTerminalContextId::parse(&id(2)).unwrap();
                ClientContextLocation::Workspace {
                    workspace_id: orchbee_workbench_protocol::WorkbenchWorkspaceId::parse(
                        fixture_context_id.as_str(),
                    )
                    .unwrap(),
                    terminal_context_id: fixture_context_id,
                }
            },
        },
        tab: WorkbenchTabId::parse(&id(20)).unwrap(),
        panel: WorkbenchPanelId::parse(&id(21)).unwrap(),
        member: TerminalPresentationId::parse(&id(23)).unwrap(),
        terminal: presentation(23).binding.unwrap(),
        physical: physical(23),
        agent: "codex".into(),
    }
}

/// Rounds in which `rows`' Agents work and then finish turns that nobody has read, so a Client's
/// attention shows each row done and unread; observe them in order.
#[cfg(test)]
pub fn finished_unread_turns(rows: Vec<Row>) -> [Arc<Checkpoint>; 2] {
    let working = rows
        .iter()
        .map(|row| Row {
            state: PanelAgentState::Working,
            sequence: WorkbenchRevision::new(
                row.sequence
                    .value()
                    .checked_sub(1)
                    .expect("an earlier sequence"),
            ),
            ..row.clone()
        })
        .collect();
    let finished = rows
        .into_iter()
        .map(|row| Row {
            state: PanelAgentState::Done,
            ..row
        })
        .collect();
    [checkpoint(working), checkpoint(finished)]
}

pub fn checkpoint(rows: Vec<Row>) -> Arc<Checkpoint> {
    Arc::new(Checkpoint {
        session_id: SessionId::parse(&id(1)).unwrap(),
        report_revision: WorkbenchRevision::new(2),
        contexts: std::iter::once(target().context)
            .chain(rows.iter().map(|r| r.target.context.clone()))
            .collect::<Vec<_>>()
            .into(),
        view: AgentViewSnapshot {
            revision: WorkbenchRevision::new(0),
            spec: None,
        },
        rows: rows.into(),
    })
}
