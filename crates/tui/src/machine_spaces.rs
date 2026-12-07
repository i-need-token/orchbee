//! The platform-neutral part of the Client's Workspace checkpoints: the settled Workspace metadata
//! and Git values, the read that takes them from a machine's Session, and the projection that
//! bridges slow metadata reads. The Workbench Client's `machine_spaces` runs the reads for each
//! machine and re-exports these modules.

// module-layer: workflow

pub mod checkpoint;
pub mod navigation_projection;
pub mod read;
#[cfg(any(test, feature = "test-support"))]
pub mod test_support;

pub use checkpoint::Checkpoint;
#[cfg(test)]
pub(crate) use checkpoint::ProjectSummary;
pub(crate) use checkpoint::{Git, HeldRow, Row};
