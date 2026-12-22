//! What the ledger keeps and gives up as requests come and settle, and the helpers with which the
//! authority's tests read its accounting and fill its room.

use super::*;

impl<T> RequestLedger<T> {
    pub(in crate::workbench_authority) const MAXIMUM_ENTRIES: usize = MAXIMUM_ENTRIES;

    pub(in crate::workbench_authority) fn len(&self) -> usize {
        self.in_flight.len() + self.settled.len()
    }

    pub(in crate::workbench_authority) fn is_empty(&self) -> bool {
        self.len() == 0
    }

    pub(in crate::workbench_authority) fn bytes(&self) -> usize {
        self.in_flight_bytes + self.settled_bytes
    }

    pub(in crate::workbench_authority) fn ids(&self) -> impl Iterator<Item = &WorkbenchRequestId> {
        self.in_flight.keys().chain(self.settled.keys())
    }

    /// Each retained request and what it charges.
    pub(in crate::workbench_authority) fn charges(&self) -> impl Iterator<Item = (&T, usize)> {
        self.in_flight
            .values()
            .chain(self.settled.values())
            .map(|entry| (&entry.request, entry.charge))
    }

    /// Leaves room for `bytes` more, as if requests in flight charged all the rest.
    pub(in crate::workbench_authority) fn leave_room(&mut self, bytes: usize) {
        self.in_flight_bytes = MAXIMUM_BYTES - bytes;
    }

    /// Lets every settled request give way, as enough newer ones make them.
    pub(in crate::workbench_authority) fn settled_give_way(&mut self, current: WorkbenchRevision) {
        while self.longest_settled_gives_way(current) {}
    }

    /// Charges what the requests in flight do and no more, after [`leave_room`](Self::leave_room).
    pub(in crate::workbench_authority) fn free_room(&mut self) {
        self.in_flight_bytes = self.in_flight.values().map(|entry| entry.charge).sum();
    }
}

fn id(value: usize) -> WorkbenchRequestId {
    WorkbenchRequestId::parse(&format!("{:032x}", value + 1)).unwrap()
}

/// Settles request `value`, which named revision `value` and advanced the Session past it.
fn settled(ledger: &mut RequestLedger<usize>, value: usize, charge: usize) {
    let named = u64::try_from(value).unwrap();
    assert!(ledger.admits(charge));
    ledger.insert(
        id(value),
        value,
        WorkbenchRevision::new(named),
        charge,
        WorkbenchRevision::new(named + 1),
    );
    ledger.settle(&id(value));
}

#[test]
fn a_new_request_takes_the_room_of_the_longest_settled_ones() {
    for (maximum, charge) in [(MAXIMUM_ENTRIES, 1), (8, MAXIMUM_BYTES / 8)] {
        let mut ledger = RequestLedger::default();
        for value in 0..maximum {
            settled(&mut ledger, value, charge);
        }
        assert!((0..maximum).all(|value| ledger.get(&id(value)) == Some(&value)));
        assert!(!ledger.may_replay(WorkbenchRevision::new(0)));

        for value in maximum..maximum + 3 {
            settled(&mut ledger, value, charge);
        }
        assert!((0..3).all(|value| ledger.get(&id(value)).is_none()));
        assert!((3..maximum + 3).all(|value| ledger.get(&id(value)) == Some(&value)));
        assert_eq!(ledger.bytes(), maximum * charge);
        assert!(ledger.may_replay(WorkbenchRevision::new(2)));
        assert!(!ledger.may_replay(WorkbenchRevision::new(3)));
    }
}

#[test]
fn a_request_in_flight_keeps_its_room_until_it_settles() {
    let mut ledger = RequestLedger::default();
    let revision = WorkbenchRevision::new(7);
    ledger.insert(id(0), 0, revision, 100, revision);
    for value in 1..2 * MAXIMUM_ENTRIES {
        settled(&mut ledger, value, 1);
    }
    assert_eq!(ledger.get(&id(0)), Some(&0));
    assert!(ledger.admits(MAXIMUM_BYTES - 100));
    assert!(!ledger.admits(MAXIMUM_BYTES - 99));

    // It settles as its outcome, charging what that takes, as the newest of the settled ones.
    ledger.settle_as(&id(0), 42, 10);
    assert_eq!(ledger.get(&id(0)), Some(&42));
    assert!(ledger.admits(MAXIMUM_BYTES));
    assert_eq!(ledger.in_flight().count(), 0);
    assert_eq!(ledger.bytes(), MAXIMUM_ENTRIES - 1 + 10);

    let mut ledger = RequestLedger::default();
    for value in 0..MAXIMUM_ENTRIES {
        assert!(ledger.admits(0));
        ledger.insert(id(value), value, revision, 0, revision);
    }
    assert!(!ledger.admits(0));
    ledger.settle(&id(5));
    assert!(ledger.admits(0));
}

#[test]
fn a_request_at_the_current_revision_leaves_no_replay_to_refuse() {
    let mut ledger = RequestLedger::default();
    let current = WorkbenchRevision::new(9);
    for value in 0..=MAXIMUM_ENTRIES {
        ledger.insert(id(value), value, current, 0, current);
        ledger.settle(&id(value));
    }
    assert!(!ledger.contains(&id(0)));
    assert!(!ledger.may_replay(current));
}
