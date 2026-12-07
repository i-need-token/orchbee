//! Complete canonical Workspace metadata and local Git checkpoints, read over this Client's own
//! connection to each machine. No paint-time I/O.

// module-layer: workflow

use crate::local_client::LocalClient;
use crate::local_client::cancellation::Cancellation;
use crate::machine_observation::NativeObservation;
pub use checkpoint::Checkpoint;
pub(crate) use orchbee_tui::machine_spaces::checkpoint;
use orchbee_tui::machine_spaces::read::GitDemand;
use orchbee_workbench_protocol::WorkbenchWorkspaceId;
use std::{collections::BTreeSet, sync::Arc, time::Instant};
pub type Collector = crate::machine_observation::Collector<Checkpoint>;

fn read(
    client: &mut LocalClient,
    deadline: Instant,
    cancel: Cancellation<'_>,
    demand: GitDemand<'_>,
) -> Result<Arc<Checkpoint>, ()> {
    orchbee_tui::machine_spaces::read::read(
        &mut NativeObservation::new(client, cancel),
        deadline,
        demand,
    )
}
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn read_with_git(
    client: &mut LocalClient,
    deadline: Instant,
    cancel: Cancellation<'_>,
) -> Result<Arc<Checkpoint>, ()> {
    read(client, deadline, cancel, GitDemand::All)
}
#[expect(
    clippy::result_unit_err,
    reason = "application-private boundary whose callers only branch on failure"
)]
pub fn read_metadata(
    client: &mut LocalClient,
    deadline: Instant,
    cancel: Cancellation<'_>,
) -> Result<Arc<Checkpoint>, ()> {
    read(client, deadline, cancel, GitDemand::None)
}
/// A complete metadata read that asks Git only about `workspaces`, for a directory change whose
/// Git facts are unknown. One Git request per changed Workspace, not a round of all of them.
#[must_use]
pub fn read_git_of(
    workspaces: BTreeSet<WorkbenchWorkspaceId>,
) -> crate::machine_observation::ExpeditedRead<Checkpoint> {
    Box::new(move |client, deadline, cancel| {
        read(client, deadline, cancel, GitDemand::Only(&workspaces))
    })
}
#[cfg(test)]
mod tests;
