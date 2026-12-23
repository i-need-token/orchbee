use super::*;
use crate::workbench_projection::ClientContextLocation;
use crate::workbench_state::{CompanionLeaves, RefreshDecision};
use orchbee_workbench_protocol::{
    AreaNode, AreaSlot, PanelNode, PanelOrientation, Snapshot, TerminalContext, WorkbenchAreaId,
    WorkbenchAreaSlotId, WorkbenchAreaSplitId, WorkbenchRevision, WorkbenchSnapshotOutcome,
    WorkbenchSplitRatio, WorkbenchTerminalContextId, WorkspaceLayout,
};

fn id(value: u128) -> String {
    format!("{value:032x}")
}

/// One Workspace split between the Area the Session focuses, whose Tab shows no terminal, and
/// the Area `beside`, whose Tab shows one.
fn two_areas(beside: &WorkbenchTerminalContextId) -> Snapshot {
    let mut session = setup::snapshot(2, 1);
    let shown = session.terminal_contexts[0].tabs.pop().unwrap();
    let PanelNode::Panel(panel) = &mut session.terminal_contexts[0].tabs[0].root else {
        unreachable!()
    };
    panel
        .sole_terminal_mut()
        .unwrap()
        .primary_presentation
        .binding = None;
    let focused = session.terminal_contexts[0].terminal_context_id.clone();
    session.terminal_contexts.push(TerminalContext {
        groups: Vec::new(),
        tabs: vec![shown],
        terminal_context_id: beside.clone(),
    });
    let tabs = |area: &WorkbenchTerminalContextId| AreaNode::Tabs {
        terminal_context_id: area.clone(),
    };
    let split = |first, second, seed| AreaNode::Split {
        children: Box::new(
            [(first, seed + 1), (second, seed + 2)].map(|(node, slot)| AreaSlot {
                node,
                slot_id: WorkbenchAreaSlotId::parse(&id(slot)).unwrap(),
            }),
        ),
        orientation: PanelOrientation::Horizontal,
        split_id: WorkbenchAreaSplitId::parse(&id(seed)).unwrap(),
        ratio: WorkbenchSplitRatio::HALF,
    };
    let file_bar = AreaNode::FileBar {
        area_id: WorkbenchAreaId::parse(&id(520)).unwrap(),
    };
    session.navigation.workspaces[0].layout = Some(WorkspaceLayout {
        floating: Vec::new(),
        root: split(split(tabs(&focused), tabs(beside), 500), file_bar, 510),
    });
    session
}

/// The Session takes the focused Area away, as when another Client moves the last content out of a
/// floating one, and the focus lands on an Area this window draws beside it: the viewer that Area
/// held for its terminal leaves before the focus attaches the same terminal, which takes one viewer
/// of a window.
#[test]
fn a_focus_landing_on_a_drawn_area_takes_over_its_terminal() -> TestResult {
    let geometry = fixture_geometry()?;
    let beside = WorkbenchTerminalContextId::parse(&id(230))?;
    let before = two_areas(&beside);
    let mut after = before.clone();
    after.revision = WorkbenchRevision::new(2);
    after.terminal_contexts.remove(0);
    after.navigation.workspaces[0].layout = None;
    after.navigation.workspaces[0].terminal_context_id = beside.clone();

    let mut steps = vec![WireKind::Workbench];
    steps.extend([WireKind::Obcs; 4]);
    steps.push(WireKind::Workbench);
    steps.extend([WireKind::Obcs; 6]);
    let mut harness = Harness::start(steps, geometry)?;
    drive_snapshot(&mut harness, before.clone())?;

    let tab = &before.terminal_contexts[1].tabs[0];
    let PanelNode::Panel(panel) = &tab.root else {
        unreachable!()
    };
    harness.ui.observe_companions(&[CompanionLeaves {
        location: ClientContextLocation::Workspace {
            workspace_id: before.navigation.workspaces[0].workspace_id.clone(),
            terminal_context_id: beside,
        },
        tab: tab.tab_id.clone(),
        leaves: vec![(panel.panel_id.clone(), 0, geometry)],
    }])?;
    drive_attach(&mut harness, 1)?;
    drive_read_only_first_frame(&mut harness, geometry)?;

    harness.ui.admit_refresh()?;
    let read = harness.carrier.take_read()?;
    harness.carrier.respond_read(
        &read,
        WorkbenchSnapshotOutcome::Available { snapshot: after },
    )?;
    assert!(matches!(
        harness.ui.settle_next(FrameCut::None)?,
        UiEvent::Refresh {
            decision: RefreshDecision::AttachRecovered(_),
            ..
        }
    ));
    let ClientMessage::TerminalViewer(detach) = harness.carrier.take_obcs()? else {
        return Err(test_error("the drawn Area's viewer must leave"));
    };
    assert_eq!(
        detach.action(),
        &TerminalViewerAction::Detach {
            attachment_id: attached_viewer_id()?,
        }
    );
    harness
        .carrier
        .respond_obcs(ServerMessage::TerminalViewerResult(
            TerminalViewerResult::new(
                detach.request_id().clone(),
                TerminalViewerOutcome::Detached {},
            ),
        ))?;
    let focus = drive_attach(&mut harness, 1)?;
    super::commands::drive_controlling_after_attach(&mut harness, &focus, geometry)?;
    assert!(harness.ui.state().ready().is_some() && harness.ui.state().invariant_holds());
    harness.finish()
}

/// Answers the rest of a viewer's setup once it attached: no control, then one whole frame.
fn drive_read_only_first_frame(harness: &mut Harness, geometry: Geometry) -> TestResult {
    let ClientMessage::TerminalControl(acquire) = harness.carrier.take_obcs()? else {
        return Err(test_error("Attach must be followed by Acquire"));
    };
    harness
        .carrier
        .respond_obcs(ServerMessage::TerminalControlResult(
            TerminalControlResult::new(
                acquire.request_id().clone(),
                TerminalControlOutcome::Rejected {
                    reason: ControlRejectedReason::ControllerBusy,
                },
            ),
        ))?;
    assert!(matches!(
        harness.ui.settle_next(FrameCut::None)?,
        UiEvent::SetupConfigured { .. }
    ));
    for outcome in [
        TerminalViewerOutcome::Record(full_frame_record(1, 1, geometry)?),
        TerminalViewerOutcome::FeedbackAccepted {},
    ] {
        let ClientMessage::TerminalViewer(request) = harness.carrier.take_obcs()? else {
            return Err(test_error("a setup polls and acknowledges its first frame"));
        };
        harness
            .carrier
            .respond_obcs(ServerMessage::TerminalViewerResult(
                TerminalViewerResult::new(request.request_id().clone(), outcome),
            ))?;
        assert!(matches!(
            harness.ui.settle_next(FrameCut::None)?,
            UiEvent::FrameDrawn { .. } | UiEvent::FeedbackAccepted { .. }
        ));
    }
    Ok(())
}
