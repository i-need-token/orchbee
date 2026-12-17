use std::{
    num::NonZeroU64,
    sync::{Arc, atomic::AtomicU64},
};

use super::{Admission, Driver, WebRoute};
use crate::terminal_link_activation::{PaintedLinkSource, PaintedRows, SnapshotMember};
use crate::workbench_state::{AttachmentKey, PaneKey, PaneRef};

#[test]
fn busy_driver_refuses_without_spawning_or_queueing_another_lane_job() {
    let elapsed = Arc::new(AtomicU64::new(0));
    let clock = crate::time::TestClock::new(elapsed);
    let mut driver = Driver::new(clock.clock());
    driver.inflight = true;
    let web = WebRoute {
        opening: None,
        remote: false,
        browser: true,
    };
    assert_eq!(driver.admit(source(), (0, 0), web), Admission::Busy);
    assert!(driver.lane.is_none());
    assert!(driver.inflight);
}

fn source() -> PaintedLinkSource {
    fn id(value: u128) -> String {
        format!("{value:032x}")
    }
    let tab = orchbee_workbench_protocol::WorkbenchTabId::parse(&id(1)).unwrap();
    let panel = orchbee_workbench_protocol::WorkbenchPanelId::parse(&id(2)).unwrap();
    PaintedLinkSource {
        pane: PaneRef::new(
            PaneKey::new(AttachmentKey::new(1, tab.clone()), panel.clone()),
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
        screen: crate::terminal_content::TerminalScreen::Primary,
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
