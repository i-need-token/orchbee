//! The queue's half of the clipboard scenario that a host's clipboard writer runs.

use super::{Job, Kind, Outcome, Queue};
use crate::workbench_state::{AttachmentKey, PaneKey, PaneRef};
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTabId};
use std::num::NonZeroU64;
use std::thread;
use std::time::{Duration, Instant};

/// One queued selection is dispatched once, and the delivered outcome the host's writer reports
/// settles its attempt. `submit` hands the job to the writer and returns the text the clipboard
/// received.
pub fn a_queued_selection_is_dispatched_once_and_settles_delivered(
    submit: impl FnOnce(Job) -> String,
) {
    let mut queue = Queue::default();
    let pane = PaneRef::new(
        PaneKey::new(
            AttachmentKey::new(
                1,
                WorkbenchTabId::parse("00000000000000000000000000000001").unwrap(),
            ),
            WorkbenchPanelId::parse("00000000000000000000000000000002").unwrap(),
        ),
        1,
    );
    let text = "中文e\u{301}\nnext";
    assert!(queue.enqueue_selection(pane, NonZeroU64::MIN, text.into()));
    assert_eq!(submit(queue.dispatch().unwrap()), text);
    let cutoff = Instant::now() + Duration::from_secs(5);
    let outcome = loop {
        if let Some(outcome) = queue.take_outcome() {
            break outcome;
        }
        assert!(Instant::now() < cutoff, "clipboard attempt did not settle");
        thread::sleep(Duration::from_millis(1));
    };
    assert_eq!(outcome, (Kind::Clipboard, Outcome::Delivered));
    assert!(queue.dispatch().is_none());
}
