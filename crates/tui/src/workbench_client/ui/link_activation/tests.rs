use super::super::{
    AttachmentKey, CommandMailbox, Geometry, PaneRef, WorkbenchPanelId, WorkbenchTabId,
};
use super::*;
use crate::{
    terminal_content::TerminalScreen,
    terminal_input::PaneAdmission,
    terminal_link_activation::{
        Admission, Notice, PaintedLinkSource, PaintedRows, SnapshotMember,
        driver::{Job, LinkLane, LinkLaneOrigin, Outcome, Refusal},
    },
    time::TestClock,
    workbench_client::{input::PointerSelectionCell, mailbox::QueuedCommand},
};
use std::{
    cell::RefCell,
    io,
    num::NonZeroU64,
    rc::Rc,
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
};

#[test]
fn synchronous_link_rejection_replaces_an_older_lane_notice() {
    let clock = TestClock::new(Arc::new(AtomicU64::new(0)));
    let mailbox = Arc::new(CommandMailbox::new(
        10,
        Geometry::new(80, 24, 8, 16).unwrap(),
    ));
    let mut ui = WorkbenchClientUi::new(mailbox, clock.clock());
    ui.links.set_notice_for_test(Notice::Unknown);
    assert_eq!(
        ui.view().command_notice,
        Some(WorkbenchClientNotice::LinkUnknown)
    );

    assert_eq!(
        ui.pointer_link(source(), PointerSelectionCell { column: 0, row: 0 }),
        PaneAdmission::Rejected
    );
    assert_eq!(
        ui.view().command_notice,
        Some(WorkbenchClientNotice::LinkFailed)
    );
}

#[test]
fn synchronous_link_notice_expiry_requests_one_idle_redraw() {
    let elapsed = Arc::new(AtomicU64::new(0));
    let clock = TestClock::new(Arc::clone(&elapsed));
    let mailbox = Arc::new(CommandMailbox::new(
        10,
        Geometry::new(80, 24, 8, 16).unwrap(),
    ));
    let mut ui = WorkbenchClientUi::new(mailbox, clock.clock());
    assert_eq!(
        ui.pointer_link(source(), PointerSelectionCell { column: 0, row: 0 }),
        PaneAdmission::Rejected
    );
    assert_eq!(
        ui.view().command_notice,
        Some(WorkbenchClientNotice::LinkFailed)
    );

    elapsed.store(3_001, Ordering::Release);
    assert!(ui.tick(), "the expiry edge must wake an idle redraw");
    assert_eq!(ui.view().command_notice, None);
}

#[test]
fn accepted_link_retires_an_older_synchronous_link_notice() {
    let clock = TestClock::new(Arc::new(AtomicU64::new(0)));
    let mailbox = Arc::new(CommandMailbox::new(
        10,
        Geometry::new(80, 24, 8, 16).unwrap(),
    ));
    let mut ui = WorkbenchClientUi::new(mailbox, clock.clock());
    ui.report_link_notice(WorkbenchClientNotice::LinkBusy);
    ui.links.set_notice_for_test(Notice::Unknown);
    assert_eq!(
        ui.view().command_notice,
        Some(WorkbenchClientNotice::LinkUnknown)
    );

    // A successful admission clears the older lane outcome before returning.
    // The UI adapter must also retire the synchronous rejection it supersedes.
    ui.links.clear_notice();
    assert_eq!(
        ui.view().command_notice,
        Some(WorkbenchClientNotice::LinkBusy)
    );
    ui.clear_synchronous_link_notice();
    assert_eq!(ui.view().command_notice, None);

    ui.command_notice.set(
        ui.clock
            .now()
            .checked_add(std::time::Duration::from_secs(3))
            .map(|until| (WorkbenchClientNotice::CommandFailed, until)),
    );
    ui.clear_synchronous_link_notice();
    assert_eq!(
        ui.view().command_notice,
        Some(WorkbenchClientNotice::CommandFailed),
        "admitting a link must preserve a notice owned by another command"
    );
}

/// A link is looked up after its click, in the text this window painted. A claim resizes the
/// terminal, which moves that text, so it waits until the lookup has ended.
#[test]
fn a_claim_waits_for_the_lookup_of_a_clicked_link() {
    #[derive(Clone, Default)]
    struct Lookup(Rc<RefCell<Option<Outcome>>>);
    impl LinkLaneOrigin for Lookup {
        fn link_lane(&self) -> io::Result<Box<dyn LinkLane>> {
            Ok(Box::new(self.clone()))
        }
    }
    impl LinkLane for Lookup {
        fn send(&self, _: Job) -> Result<(), Refusal> {
            Ok(())
        }
        fn take_outcome(&self) -> Option<Outcome> {
            self.0.borrow_mut().take()
        }
        fn finished(&self) -> bool {
            false
        }
        fn interrupt(&mut self) {}
        fn stop_before(&mut self, _: orchbee_client_exchange::time::Instant) -> io::Result<()> {
            Ok(())
        }
        fn close(self: Box<Self>) {}
    }

    let (mut ui, mailbox, _, _) = super::super::tests::ready::ready_ui();
    let lookup = Lookup::default();
    ui.links.set_origin(Rc::new(lookup.clone()));
    ui.observe_pointer_press();
    let web = WebRoute {
        opening: None,
        remote: false,
        browser: true,
    };
    assert_eq!(ui.links.admit(source(), (0, 0), web), Admission::Accepted);
    ui.tick();
    assert!(mailbox.try_recv().unwrap().is_none());

    *lookup.0.borrow_mut() = Some(Notice::Opened.into());
    ui.tick();
    ui.tick();
    let lease = mailbox.try_recv().unwrap().unwrap();
    assert!(
        matches!(lease.record(), QueuedCommand::Refresh(marker) if marker.takeover().is_some())
    );
}

fn source() -> PaintedLinkSource {
    fn id(value: u128) -> String {
        format!("{value:032x}")
    }
    let tab = WorkbenchTabId::parse(&id(1)).unwrap();
    let panel = WorkbenchPanelId::parse(&id(2)).unwrap();
    PaintedLinkSource {
        pane: PaneRef::new(
            crate::workbench_state::PaneKey::new(AttachmentKey::new(1, tab.clone()), panel.clone()),
            0,
        ),
        member: SnapshotMember {
            session: orchbee_workbench_protocol::SessionId::parse(&id(3)).unwrap(),
            context: orchbee_workbench_protocol::WorkbenchTerminalContextId::parse(&id(4)).unwrap(),
            tab,
            panel,
            presentation: orchbee_workbench_protocol::TerminalPresentationId::parse(&id(5))
                .unwrap(),
            worker: orchbee_workbench_protocol::WorkerId::parse(&id(6)).unwrap(),
            terminal: orchbee_workbench_protocol::TerminalId::parse(&id(7)).unwrap(),
        },
        host_terminal: orchbee_client_server_protocol::HostTerminalId::parse(&id(10)).unwrap(),
        screen: TerminalScreen::Primary,
        rows: PaintedRows {
            attachment: orchbee_terminal_protocol::AttachmentId::from_bytes([8; 16]).unwrap(),
            host_epoch: orchbee_terminal_protocol::HostEpoch::from_bytes([9; 16]).unwrap(),
            sequence: NonZeroU64::MIN,
            generation: NonZeroU64::MIN,
            revision: 1,
            columns: 80,
            start_column: 0,
            total_rows: 24,
            start_row: 0,
            row_count: 24,
            history: false,
        },
    }
}
