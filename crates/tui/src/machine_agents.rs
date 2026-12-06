//! The platform-neutral part of the Client's physical Agent checkpoints: the settled checkpoint
//! values, where the canonical Workbench places each bound terminal, and the attention and list
//! state the Client keeps over them. The Workbench Client's `machine_agents` reads the checkpoints
//! from each machine and re-exports these modules.

// module-layer: workflow

pub mod attention;
pub mod checkpoint;
pub mod placement;
#[cfg(any(test, feature = "test-support"))]
pub mod test_support;
pub mod view;

#[cfg(any(test, feature = "test-support"))]
pub(crate) use checkpoint::PlacementOrder;
pub(crate) use checkpoint::settled_states;
pub use checkpoint::{Checkpoint, Observation, Row, Target};
pub use placement::Placement;
pub(crate) use placement::{placements, places};
