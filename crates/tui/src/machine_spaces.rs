//! The platform-neutral part of the Client's Workspace checkpoints: the settled Workspace metadata
//! and Git values, and the projection that bridges slow metadata reads. The Workbench Client's
//! `machine_spaces` reads the checkpoints from each machine and re-exports these modules.

// module-layer: workflow

pub mod checkpoint;
pub mod navigation_projection;
#[cfg(any(test, feature = "test-support"))]
pub mod test_support;

pub use checkpoint::Checkpoint;
#[cfg(test)]
pub(crate) use checkpoint::ProjectSummary;
pub(crate) use checkpoint::{Git, HeldRow, Row};
