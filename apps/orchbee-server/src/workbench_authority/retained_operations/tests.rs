//! What gives way as operations are admitted, and what stays known of it.

use super::*;

impl<R> RetainedOperations<R> {
    pub(in crate::workbench_authority) const MAXIMUM: usize = MAXIMUM_OPERATIONS;
}

/// A record that may give way once it is settled.
struct Record {
    settled: bool,
}

impl RetainedOperation for Record {
    fn may_give_way(&self) -> bool {
        self.settled
    }
}

fn id(value: usize) -> WorkbenchRequestId {
    WorkbenchRequestId::parse(&format!("{:032x}", value + 1)).unwrap()
}

#[test]
fn the_oldest_settled_operation_gives_way_and_its_id_stays_known() {
    let mut operations = RetainedOperations::default();
    for value in 0..MAXIMUM_OPERATIONS {
        assert!(operations.has_room());
        operations.insert(id(value), Record { settled: false });
    }
    // Every retained operation still runs, so none more is taken.
    assert!(!operations.has_room());

    for value in [2, 1] {
        operations.get_mut(&id(value)).unwrap().settled = true;
    }
    assert!(operations.has_room());
    operations.insert(id(MAXIMUM_OPERATIONS), Record { settled: false });
    assert!(operations.get(&id(1)).is_none());
    assert!(operations.gave_way(&id(1)) && operations.admitted(&id(1)));
    assert!(operations.get(&id(0)).is_some());
    assert!(operations.get(&id(2)).is_some());
    assert_eq!(operations.iter().count(), MAXIMUM_OPERATIONS);
    assert!(!operations.admitted(&id(MAXIMUM_OPERATIONS + 1)));
}
