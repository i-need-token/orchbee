//! The retained operations of one kind, each under its request ID, in the order they were admitted.
//! Once as many are retained as may be, the oldest one that may gives way to a new one, and its ID
//! stays known, so that a Start sent again never runs its operation a second time. What an
//! operation does and when it is settled are its owner's to say.

use std::collections::VecDeque;

use orchbee_workbench_protocol::WorkbenchRequestId;

/// The most operations of one kind that are retained.
const MAXIMUM_OPERATIONS: usize = 64;
/// The most IDs known of operations that gave way.
const MAXIMUM_KNOWN: usize = 4096;

/// The record of a retained operation.
pub(super) trait RetainedOperation {
    /// Whether the record may give way to a newer operation: its operation settled and holds
    /// nothing any more.
    fn may_give_way(&self) -> bool;
}

/// The retained operations of one kind.
pub(super) struct RetainedOperations<R> {
    /// The records, the oldest first.
    records: VecDeque<(WorkbenchRequestId, R)>,
    /// The IDs of the operations whose records gave way, the oldest first.
    gave_way: VecDeque<WorkbenchRequestId>,
}

impl<R> Default for RetainedOperations<R> {
    fn default() -> Self {
        Self {
            records: VecDeque::new(),
            gave_way: VecDeque::new(),
        }
    }
}

impl<R: RetainedOperation> RetainedOperations<R> {
    /// The record of the operation `id`, if one is retained.
    pub(super) fn get(&self, id: &WorkbenchRequestId) -> Option<&R> {
        self.records
            .iter()
            .find_map(|(known, record)| (known == id).then_some(record))
    }

    /// The record of the operation `id`, if one is retained.
    pub(super) fn get_mut(&mut self, id: &WorkbenchRequestId) -> Option<&mut R> {
        self.records
            .iter_mut()
            .find_map(|(known, record)| (known == id).then_some(record))
    }

    /// Every retained record, the oldest first.
    pub(super) fn iter(&self) -> impl Iterator<Item = &R> {
        self.records.iter().map(|(_, record)| record)
    }

    /// Every retained record, the oldest first.
    pub(super) fn iter_mut(&mut self) -> impl Iterator<Item = &mut R> {
        self.records.iter_mut().map(|(_, record)| record)
    }

    /// Whether the operation `id` was admitted, and its record gave way since.
    pub(super) fn gave_way(&self, id: &WorkbenchRequestId) -> bool {
        self.gave_way.contains(id)
    }

    /// Whether the operation `id` was admitted, its record retained or not.
    pub(super) fn admitted(&self, id: &WorkbenchRequestId) -> bool {
        self.get(id).is_some() || self.gave_way(id)
    }

    /// Whether one more operation may be retained.
    pub(super) fn has_room(&self) -> bool {
        self.records.len() < MAXIMUM_OPERATIONS || self.iter().any(R::may_give_way)
    }

    /// Retains the record of the new operation `id`. The caller checked that there `has_room`.
    pub(super) fn insert(&mut self, id: WorkbenchRequestId, record: R) {
        if self.records.len() >= MAXIMUM_OPERATIONS
            && let Some(oldest) = self
                .records
                .iter()
                .position(|(_, record)| record.may_give_way())
            && let Some((gone, _)) = self.records.remove(oldest)
        {
            if self.gave_way.len() >= MAXIMUM_KNOWN {
                self.gave_way.pop_front();
            }
            self.gave_way.push_back(gone);
        }
        self.records.push_back((id, record));
    }
}

#[cfg(test)]
mod tests;
