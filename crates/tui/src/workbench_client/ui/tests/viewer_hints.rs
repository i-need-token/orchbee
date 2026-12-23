//! How a Server's viewer hints replace the ordinary poll timer.
use super::super::*;
use super::publication_hint::{attach_split_peer, ready_split_ui, ready_ui_over, split_snapshot};
use crate::terminal_projection::TerminalProjection;
use crate::workbench_client::mailbox::test_support::BlockOn;
use crate::workbench_client::mailbox::{CausalSettlement, EventDeadline};
use orchbee_terminal_protocol::{AttachmentId, HostEpoch};
use orchbee_workbench_protocol::{
    PanelNode, PanelOrientation, PanelSlot, Snapshot, TerminalId, TerminalPresentationId,
    WorkbenchPanelId, WorkbenchPanelSlotId, WorkbenchSplitId,
};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

struct Split {
    ui: WorkbenchClientUi,
    mailbox: Arc<CommandMailbox>,
    clock: TestClock,
    elapsed: Arc<AtomicU64>,
    focus: PaneRef,
    sibling: PaneRef,
}

/// Two attached panes holding frames, on a connection that has proved it sends hints, with the
/// fallback too far off to explain any poll.
fn split() -> Split {
    let (mut ui, mailbox, clock, elapsed) = ready_split_ui();
    attach_split_peer(&mut ui, &mailbox, &clock);
    settled(ui, mailbox, clock, elapsed)
}

/// The split's sibling Panel split again: the focus, the sibling and a third pane, all attached,
/// settled as `split` settles them.
fn three_panes() -> (Split, PaneRef) {
    let (mut ui, mailbox, clock, elapsed) =
        ready_ui_over(&three_pane_snapshot(), ControllerMode::ReadOnly);
    let tab = &ui.state.as_ref().unwrap().cache().tabs()[0];
    let geometry = Geometry::new(80, 24, 8, 16).unwrap();
    let leaves: Vec<_> = (0..3)
        .map(|index| {
            (
                tab.panel(index).unwrap().panel_id().clone(),
                index,
                geometry,
            )
        })
        .collect();
    ui.observe_panes(&leaves);
    while let Some(lease) = mailbox.try_recv().unwrap() {
        mailbox.finish_lease(lease).unwrap();
    }
    for (seed, (panel, ..)) in (4_011_u32..).step_by(2).zip(&leaves[1..]) {
        let state = ui.state.as_ref().unwrap();
        let key = state.pane_by_panel(panel).unwrap().pane_ref();
        for event in [
            WorkerEvent::Attached {
                key: key.clone(),
                projection: TerminalProjection::new(
                    AttachmentId::parse(&format!("{seed:032x}")).unwrap(),
                    HostEpoch::parse(&format!("{:032x}", seed + 1)).unwrap(),
                ),
            },
            WorkerEvent::SetupConfigured {
                key,
                applied_geometry: None,
                mode: ControllerMode::ReadOnly,
            },
        ] {
            let wait = mailbox
                .publish_event_before(
                    event,
                    EventDeadline::Forward(clock.now() + crate::workbench_state::OPERATION_TOTAL),
                    &clock,
                )
                .block_on()
                .unwrap();
            ui.tick();
            assert!(mailbox.take_deposited_reply(&wait).unwrap().is_some());
        }
    }
    let third = ui
        .state
        .as_ref()
        .unwrap()
        .pane_by_panel(&leaves[2].0)
        .unwrap()
        .pane_ref();
    (settled(ui, mailbox, clock, elapsed), third)
}

fn three_pane_snapshot() -> Snapshot {
    let id = |value: u32| format!("{value:032x}");
    let mut snapshot = split_snapshot(1);
    let PanelNode::Split { children, .. } = &mut snapshot.terminal_contexts[0].tabs[0].root else {
        unreachable!("the split fixture splits its first Tab");
    };
    let sibling = children[1].node.clone();
    let mut third = sibling.clone();
    if let PanelNode::Panel(panel) = &mut third {
        panel.panel_id = WorkbenchPanelId::parse(&id(3_030)).unwrap();
    }
    third.visit_presentations_mut(&mut |presentation| {
        presentation.presentation_id = TerminalPresentationId::parse(&id(3_033)).unwrap();
        if let Some(binding) = &mut presentation.binding {
            binding.terminal_id = TerminalId::parse(&id(3_032)).unwrap();
        }
    });
    children[1].node = PanelNode::Split {
        children: Box::new([
            PanelSlot {
                node: sibling,
                slot_id: WorkbenchPanelSlotId::parse(&id(3_034)).unwrap(),
            },
            PanelSlot {
                node: third,
                slot_id: WorkbenchPanelSlotId::parse(&id(3_035)).unwrap(),
            },
        ]),
        orientation: PanelOrientation::Vertical,
        split_id: WorkbenchSplitId::parse(&id(3_040)).unwrap(),
        ratio: Default::default(),
    };
    snapshot
}

fn settled(
    mut ui: WorkbenchClientUi,
    mailbox: Arc<CommandMailbox>,
    clock: TestClock,
    elapsed: Arc<AtomicU64>,
) -> Split {
    // Setup can leave its own poll queued, and a hint must not be credited with serving it.
    while let Some(lease) = mailbox.try_recv().unwrap() {
        mailbox.finish_lease(lease).unwrap();
    }
    ui.ordinary_poll_serial = None;
    ui.next_fallback_poll = clock.now().checked_add(Duration::from_secs(3_600));
    for projection in &mut ui.projections {
        projection.status = ClientProjectionStatus::FrameAvailable;
        // A new projection starts marked, because its first record can precede its hint route.
        projection.record_ready = false;
    }
    let state = ui.state.as_ref().unwrap();
    let focus = state.focus_pane_ref().unwrap();
    let sibling = state
        .pane_by_panel(state.cache().tabs()[0].panel(1).unwrap().panel_id())
        .unwrap()
        .pane_ref();
    let mut split = Split {
        ui,
        mailbox,
        clock,
        elapsed,
        focus,
        sibling,
    };
    let focus = split.focus.clone();
    split.mailbox.note_viewer_ready(split.viewer(&focus));
    assert_eq!(split.poll_now(), Some(focus));
    split
}

impl Split {
    fn viewer(&self, key: &PaneRef) -> u128 {
        let projection = self
            .ui
            .projections
            .iter()
            .find(|projection| projection.key == *key)
            .unwrap();
        u128::from_be_bytes(*projection.value.attachment().as_bytes())
    }

    /// Asks the scheduler for a poll and settles it empty, returning the pane it served.
    fn poll_now(&mut self) -> Option<PaneRef> {
        self.ui.schedule_poll(&self.mailbox);
        let lease = self.mailbox.try_recv().unwrap()?;
        let poll = lease.poll_key().unwrap();
        let cutoff = self.clock.now() + Duration::from_secs(1);
        self.mailbox
            .publish_poll_result_before(poll.clone(), None, false, cutoff, &self.clock)
            .block_on()
            .unwrap();
        self.ui.tick();
        assert!(matches!(
            self.mailbox
                .take_causal_before(&poll, cutoff, &self.clock)
                .block_on()
                .unwrap(),
            Some(CausalSettlement::NoFeedback)
        ));
        self.mailbox.finish_lease(lease).unwrap();
        Some(poll.pane_ref().clone())
    }

    fn advance(&self, milliseconds: u64) {
        self.elapsed.fetch_add(milliseconds, Ordering::SeqCst);
    }
}

#[test]
fn a_hint_needs_no_timer_and_the_focused_pane_polls_first() {
    let mut split = split();
    let (focus, sibling) = (split.focus.clone(), split.sibling.clone());

    assert_eq!(split.poll_now(), None, "nothing is due without a hint");
    split.mailbox.note_viewer_ready(split.viewer(&sibling));
    assert_eq!(split.poll_now(), Some(sibling.clone()));

    // Arrival order does not outrank the pane the user is watching.
    split.mailbox.note_viewer_ready(split.viewer(&sibling));
    split.mailbox.note_viewer_ready(split.viewer(&focus));
    assert_eq!(split.poll_now(), Some(focus));
    assert_eq!(split.poll_now(), Some(sibling));
    assert_eq!(split.poll_now(), None);
}

#[test]
fn a_busy_pane_cannot_keep_a_hinted_sibling_waiting() {
    let (mut split, third) = three_panes();
    let sibling = split.sibling.clone();
    split.mailbox.note_viewer_ready(split.viewer(&sibling));
    split.mailbox.note_viewer_ready(split.viewer(&third));
    let first = split.poll_now().expect("both siblings are hinted");
    let other = if first == sibling { third } else { sibling };

    // The pane served first has more by the time its Poll settles; the other waited longer.
    split.mailbox.note_viewer_ready(split.viewer(&first));
    assert_eq!(split.poll_now(), Some(other));
    assert_eq!(split.poll_now(), Some(first));
    assert_eq!(split.poll_now(), None);
}

#[test]
fn a_lost_hint_recovers_at_the_fallback_shared_among_the_panes() {
    let mut split = split();
    let round = FALLBACK_POLL_INTERVAL / 2;
    split.ui.next_fallback_poll = None;
    let first = split.poll_now().expect("no fallback is armed");
    assert_eq!(split.ui.next_poll_delay(), Some(round));
    assert_eq!(split.poll_now(), None);

    split.advance(u64::try_from(round.as_millis()).unwrap() - 1);
    assert_eq!(split.ui.next_poll_delay(), Some(Duration::from_millis(1)));
    assert_eq!(split.poll_now(), None);

    split.advance(1);
    let second = split.poll_now().expect("the fallback round elapsed");
    assert_ne!(first, second, "the fallback visits every pane in turn");
}

/// The Server replaces its Worker and every pane loses its viewer: nothing is left to poll, so the
/// fallback that comes due meanwhile keeps no loop awake.
#[test]
fn a_window_without_viewers_has_no_poll_to_wake_for() {
    let mut split = split();
    split
        .ui
        .terminal_runtime
        .observe(orchbee_workbench_protocol::TerminalRuntimeState::Reconnecting);
    let fallback = split.ui.next_poll_delay().expect("a pane has its viewer");
    for key in [split.focus.clone(), split.sibling.clone()] {
        split
            .mailbox
            .publish_notice_before(
                WorkerEvent::PaneFailed {
                    key,
                    fault: crate::workbench_state::PaneFault::ViewerLost,
                },
                split.clock.now() + Duration::from_secs(1),
                &split.clock,
            )
            .block_on()
            .unwrap();
        split.ui.tick();
    }
    let due = u64::try_from(fallback.as_millis()).unwrap() + 1;
    split.elapsed.fetch_add(due, Ordering::SeqCst);
    assert_eq!(split.ui.next_poll_delay(), None);
}

#[test]
fn a_hinted_poll_leaves_the_fallback_armed_for_its_sibling() {
    let mut split = split();
    let focus = split.focus.clone();
    let fallback = split.ui.next_fallback_poll;

    // However busy the focused pane is, it cannot keep a sibling's lost hint from being noticed.
    split.mailbox.note_viewer_ready(split.viewer(&focus));
    assert_eq!(split.poll_now(), Some(focus));
    assert_eq!(split.ui.next_fallback_poll, fallback);
}

#[test]
fn a_pane_owed_a_full_frame_keeps_the_short_deadline() {
    let mut split = split();
    let sibling = split.sibling.clone();
    split
        .ui
        .projections
        .iter_mut()
        .find(|projection| projection.key == sibling)
        .unwrap()
        .status = ClientProjectionStatus::WaitingForFullFrame;
    assert_eq!(split.ui.next_poll_delay(), Some(UNHINTED_POLL_INTERVAL));
    assert_eq!(split.poll_now(), None);
    split.advance(u64::try_from(UNHINTED_POLL_INTERVAL.as_millis()).unwrap());
    assert!(split.poll_now().is_some());
}
