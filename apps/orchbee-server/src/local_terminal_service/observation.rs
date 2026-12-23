//! Shared read-only observation, one read at a time on each machine; uncertain cleanup retains the
//! Session's existing owner.
use super::{
    LocalTerminalService,
    viewer_connection::{PendingCleanup, process_sampling::screen},
};
use crate::session_coordinator::ProcessObservationTarget;
use orchbee_capability_node_protocol::WorkerId;
use std::{
    collections::BTreeMap,
    ops::{Deref, DerefMut},
    sync::{Mutex, PoisonError, atomic::AtomicBool},
    time::{Duration, Instant},
};

/// How long a claim waits for a remote node to confirm the end of an earlier read's viewer.
const SETTLE_WAIT: Duration = Duration::from_secs(1);

/// The Workers a read runs at, which hold nothing here meanwhile, and those that owe the end of an
/// earlier read's viewer.
#[derive(Default)]
pub(super) struct Observer(Mutex<BTreeMap<WorkerId, Option<PendingCleanup>>>);
pub(super) enum Failure {
    Busy,
    PhysicalUnknown,
}
/// The one read at its Worker. The cleanup left in it when it drops stays owed there.
pub(super) struct Claim<'observer> {
    observer: &'observer Observer,
    worker: WorkerId,
    owed: Option<PendingCleanup>,
}
impl Deref for Claim<'_> {
    type Target = Option<PendingCleanup>;
    fn deref(&self) -> &Self::Target {
        &self.owed
    }
}
impl DerefMut for Claim<'_> {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.owed
    }
}
impl Drop for Claim<'_> {
    fn drop(&mut self) {
        let mut reads = (self.observer.0.lock()).unwrap_or_else(PoisonError::into_inner);
        match self.owed.take() {
            Some(owed) => reads.insert(self.worker, Some(owed)),
            None => reads.remove(&self.worker),
        };
    }
}
impl Observer {
    /// Claims the Worker of `target` for one read.
    pub(super) fn claim(
        &self,
        service: &LocalTerminalService,
        target: &ProcessObservationTarget,
    ) -> Result<Claim<'_>, Failure> {
        let worker = target.target.worker.worker_id;
        let owed = {
            let mut reads = self.0.lock().map_err(|_| Failure::Busy)?;
            let owed = match reads.get_mut(&worker) {
                Some(owed) => Some(owed.take().ok_or(Failure::Busy)?),
                None => None,
            };
            reads.insert(worker, None);
            owed
        };
        let mut claim = Claim {
            observer: self,
            worker,
            owed,
        };
        if let Some(cleanup) = claim.as_mut() {
            if !cleanup.settle(service, Instant::now() + SETTLE_WAIT) {
                return Err(Failure::PhysicalUnknown);
            }
            *claim = None;
        }
        Ok(claim)
    }
}
impl LocalTerminalService {
    pub(in crate::local_terminal_service) fn configured_command_capture(
        &self,
        target: &ProcessObservationTarget,
        selection: Option<&orchbee_workbench_protocol::ConfiguredCommandSelection>,
    ) -> Result<
        super::configured_commands::Captured,
        orchbee_workbench_protocol::ConfiguredCommandFailure,
    > {
        use orchbee_workbench_protocol::ConfiguredCommandFailure as F;
        let claim = self.observer.claim(self, target);
        let mut pending = claim.map_err(|cause| match cause {
            Failure::Busy => F::Busy,
            Failure::PhysicalUnknown => F::PhysicalUnknown,
        })?;
        let stop = AtomicBool::new(false);
        let mut capture = Err(F::Unavailable);
        *pending = self.with_observation_viewer(target, &stop, None, |viewer, template| {
            capture = screen::configured_capture(viewer, template, &stop, selection);
        });
        if pending.is_some() {
            return Err(F::PhysicalUnknown);
        }
        capture
    }
    /// Only exact known physical Dispose discharges uncertain temporary-viewer ownership.
    pub(in crate::local_terminal_service) fn settle_observation_disposed(
        &self,
        target: crate::terminal_coordinator::BindingViewerTarget,
    ) {
        if let Ok(mut reads) = self.observer.0.lock() {
            reads.retain(|_, owed| {
                !(owed.as_ref()).is_some_and(|cleanup| cleanup.matches_target(target))
            });
        }
    }
}
