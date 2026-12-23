//! Bounded physical Agent checkpoints and UI-owned cross-machine observation jobs.

// module-layer: workflow

use crate::local_client::LocalClient;
use crate::local_client::cancellation::Cancellation;
use crate::machine_observation::NativeObservation;
#[cfg(any(test, feature = "test-support"))]
use crate::workbench_projection::ClientContextTarget;
use orchbee_workbench_protocol::{
    PanelAgentView, Snapshot, TerminalPresentationId, WorkbenchRevision,
};
#[cfg(any(test, feature = "test-support"))]
use orchbee_workbench_protocol::{WorkbenchPanelId, WorkbenchTabId};
use std::{collections::BTreeMap, sync::Arc, time::Instant};

pub(crate) use orchbee_tui::machine_agents::checkpoint;
use orchbee_tui::machine_agents::read as shared;

#[cfg(any(test, feature = "test-support"))]
use checkpoint::Row;
pub use checkpoint::{Checkpoint, Target};
pub use shared::StateCheckpoint;
#[cfg(any(test, feature = "test-support"))]
pub use shared::state_checkpoint;

pub type Collector = crate::machine_observation::Collector<Checkpoint>;

#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn read(
    client: &mut LocalClient,
    deadline: Instant,
    cancel: Cancellation<'_>,
) -> Result<Arc<Checkpoint>, ()> {
    shared::read(&mut NativeObservation::new(client, cancel), deadline)
}

#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn read_states_at(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    deadline: Instant,
    cancel: Cancellation<'_>,
) -> Result<StateCheckpoint, ()> {
    shared::read_states_at(
        &mut NativeObservation::new(client, cancel),
        snapshot,
        deadline,
    )
}

/// What the terminals no Worker serves in `states` last reported of their Agents.
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn read_last_heard_at(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    states: &StateCheckpoint,
    deadline: Instant,
    cancel: Cancellation<'_>,
) -> Result<BTreeMap<TerminalPresentationId, PanelAgentView>, ()> {
    shared::read_last_heard_at(
        &mut NativeObservation::new(client, cancel),
        snapshot,
        states,
        deadline,
    )
}

/// A final report fence lets a composite read prove overlap with another source.
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn confirm(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    revision: WorkbenchRevision,
    deadline: Instant,
    cancel: Cancellation<'_>,
) -> Result<(), ()> {
    shared::confirm(
        &mut NativeObservation::new(client, cancel),
        snapshot,
        revision,
        deadline,
    )
}
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn verify(
    client: &mut LocalClient,
    snapshot: &Snapshot,
    target: &Target,
    deadline: Instant,
    cancel: Cancellation<'_>,
) -> Result<(), ()> {
    shared::verify(
        &mut NativeObservation::new(client, cancel),
        snapshot,
        target,
        deadline,
    )
}

#[cfg(any(test, feature = "test-support"))]
pub(crate) use orchbee_tui::machine_agents::test_support;
#[cfg(test)]
pub(crate) mod tests;

/// Crate-internal `Row` placement the application's tests read.
#[cfg(any(test, feature = "test-support"))]
pub trait RowTestAccess {
    fn target(&self) -> &Target;
}

#[cfg(any(test, feature = "test-support"))]
impl RowTestAccess for Row {
    fn target(&self) -> &Target {
        &self.target
    }
}

/// Crate-internal `Target` identity the application's tests read.
#[cfg(any(test, feature = "test-support"))]
pub trait TargetTestAccess {
    fn context(&self) -> &ClientContextTarget;
    fn tab(&self) -> &WorkbenchTabId;
    fn panel(&self) -> &WorkbenchPanelId;
    fn member(&self) -> &TerminalPresentationId;
}

#[cfg(any(test, feature = "test-support"))]
impl TargetTestAccess for Target {
    fn context(&self) -> &ClientContextTarget {
        &self.context
    }
    fn tab(&self) -> &WorkbenchTabId {
        &self.tab
    }
    fn panel(&self) -> &WorkbenchPanelId {
        &self.panel
    }
    fn member(&self) -> &TerminalPresentationId {
        &self.member
    }
}
