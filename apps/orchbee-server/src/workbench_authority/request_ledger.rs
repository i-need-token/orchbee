//! Retains each request the authority answered or still runs, by its identity, so an identical
//! replay gets the retained answer. A settled request gives way, the longest settled first, once a
//! new one needs its room, so a Session's own history never refuses a request; one still in flight
//! never gives way. Of a request it knows only the revision it named and the bytes it charges, and
//! it decides no admission beyond that room.

use std::collections::{BTreeMap, VecDeque};

use orchbee_workbench_protocol::{WorkbenchRequestId, WorkbenchRevision};

const MAXIMUM_ENTRIES: usize = 4096;
const MAXIMUM_BYTES: usize = 8 * 1024 * 1024;

struct Entry<T> {
    request: T,
    named: WorkbenchRevision,
    charge: usize,
}

pub(super) struct RequestLedger<T> {
    in_flight: BTreeMap<WorkbenchRequestId, Entry<T>>,
    in_flight_bytes: usize,
    settled: BTreeMap<WorkbenchRequestId, Entry<T>>,
    settled_bytes: usize,
    /// The identities of the settled requests, the longest settled first.
    settled_order: VecDeque<WorkbenchRequestId>,
    /// The newest revision a request that gave way named, but for one that named the Session's
    /// revision of that moment.
    replay_floor: Option<WorkbenchRevision>,
}

impl<T> Default for RequestLedger<T> {
    fn default() -> Self {
        Self {
            in_flight: BTreeMap::new(),
            in_flight_bytes: 0,
            settled: BTreeMap::new(),
            settled_bytes: 0,
            settled_order: VecDeque::new(),
            replay_floor: None,
        }
    }
}

impl<T> RequestLedger<T> {
    /// Whether a new request charging `charge` bytes finds room once every settled one gave way.
    pub(super) fn admits(&self, charge: usize) -> bool {
        self.in_flight.len() < MAXIMUM_ENTRIES
            && self
                .in_flight_bytes
                .checked_add(charge)
                .is_some_and(|bytes| bytes <= MAXIMUM_BYTES)
    }

    /// Retains a new request that [`admits`](Self::admits) found room for as one in flight, the
    /// longest settled giving way for it. `current` is the Session's revision with the request's
    /// own effect committed.
    pub(super) fn insert(
        &mut self,
        id: WorkbenchRequestId,
        request: T,
        named: WorkbenchRevision,
        charge: usize,
        current: WorkbenchRevision,
    ) {
        self.in_flight_bytes += charge;
        self.in_flight.insert(
            id,
            Entry {
                request,
                named,
                charge,
            },
        );
        while self.in_flight.len() + self.settled.len() > MAXIMUM_ENTRIES
            || self.in_flight_bytes + self.settled_bytes > MAXIMUM_BYTES
        {
            if !self.longest_settled_gives_way(current) {
                break;
            }
        }
    }

    /// Lets go of the longest settled request, at the Session's revision `current`; whether there
    /// was one.
    fn longest_settled_gives_way(&mut self, current: WorkbenchRevision) -> bool {
        let Some(oldest) = self.settled_order.pop_front() else {
            return false;
        };
        if let Some(entry) = self.settled.remove(&oldest) {
            self.settled_bytes -= entry.charge;
            if entry.named < current {
                self.replay_floor = self.replay_floor.max(Some(entry.named));
            }
        }
        true
    }

    /// Settles the request `id` in flight: from now on its entry may give way.
    pub(super) fn settle(&mut self, id: &WorkbenchRequestId) {
        if let Some(entry) = self.take_in_flight(id) {
            self.retain_settled(id, entry);
        }
    }

    /// Settles the request `id` in flight as `request`, whose `charge` is no more than the room
    /// kept for it.
    pub(super) fn settle_as(&mut self, id: &WorkbenchRequestId, request: T, charge: usize) {
        if let Some(entry) = self.take_in_flight(id) {
            self.retain_settled(
                id,
                Entry {
                    request,
                    named: entry.named,
                    charge,
                },
            );
        }
    }

    /// Whether a request naming the revision `named` may be a replay of one that gave way. Every
    /// request with an effect advanced the Session past the revision it named, so one that names
    /// the Session's current revision never is.
    pub(super) fn may_replay(&self, named: WorkbenchRevision) -> bool {
        self.replay_floor.is_some_and(|floor| named <= floor)
    }

    pub(super) fn get(&self, id: &WorkbenchRequestId) -> Option<&T> {
        self.in_flight
            .get(id)
            .or_else(|| self.settled.get(id))
            .map(|entry| &entry.request)
    }

    /// The request `id`, to change in place without changing its charge.
    pub(super) fn get_mut(&mut self, id: &WorkbenchRequestId) -> Option<&mut T> {
        self.in_flight
            .get_mut(id)
            .or_else(|| self.settled.get_mut(id))
            .map(|entry| &mut entry.request)
    }

    pub(super) fn contains(&self, id: &WorkbenchRequestId) -> bool {
        self.get(id).is_some()
    }

    /// Every retained request, the settled ones included.
    pub(super) fn requests(&self) -> impl Iterator<Item = &T> {
        self.in_flight
            .values()
            .chain(self.settled.values())
            .map(|entry| &entry.request)
    }

    /// Every request still in flight, by its identity.
    pub(super) fn in_flight(&self) -> impl Iterator<Item = (&WorkbenchRequestId, &T)> {
        self.in_flight
            .iter()
            .map(|(id, entry)| (id, &entry.request))
    }

    /// Every request still in flight, to change in place without changing its charge.
    pub(super) fn in_flight_mut(&mut self) -> impl Iterator<Item = &mut T> {
        self.in_flight.values_mut().map(|entry| &mut entry.request)
    }

    fn take_in_flight(&mut self, id: &WorkbenchRequestId) -> Option<Entry<T>> {
        let entry = self.in_flight.remove(id)?;
        self.in_flight_bytes -= entry.charge;
        Some(entry)
    }

    fn retain_settled(&mut self, id: &WorkbenchRequestId, entry: Entry<T>) {
        self.settled_bytes += entry.charge;
        self.settled.insert(id.clone(), entry);
        self.settled_order.push_back(id.clone());
    }
}

#[cfg(test)]
mod tests;
