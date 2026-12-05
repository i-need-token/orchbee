//! The native lane origin: the UI's lanes and change watch over this Session's Client Connection.

// module-layer: composition

use super::lane_origin::{ChangeWatch, LaneOrigin};
use super::worktree_lane;
use super::worktree_port::WorktreeLane;
use crate::local_client::{
    LocalClientOrigin, LocalOperationClock, subscription::ChangeSubscription,
};
use std::io;

pub(super) struct NativeLaneOrigin(LocalClientOrigin);

impl NativeLaneOrigin {
    pub(super) fn new(origin: LocalClientOrigin) -> Self {
        Self(origin)
    }
}

impl LaneOrigin for NativeLaneOrigin {
    fn watch_changes(&self) -> io::Result<Box<dyn ChangeWatch>> {
        Ok(Box::new(NativeChangeWatch(self.0.watch_changes()?)))
    }

    fn worktree_lane(&self, clock: &LocalOperationClock) -> io::Result<Box<dyn WorktreeLane>> {
        Ok(Box::new(worktree_lane::Lane::spawn(
            self.0.clone(),
            clock.clone(),
        )?))
    }
}

struct NativeChangeWatch(ChangeSubscription);

impl ChangeWatch for NativeChangeWatch {
    fn changed(&self) -> io::Result<bool> {
        self.0.changed()
    }
}
