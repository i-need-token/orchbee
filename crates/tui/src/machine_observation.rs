//! The settled outcome of one machine observation, the port through which a checkpoint read
//! reaches a machine's Session, and when the Client reads again. The Workbench Client's
//! `machine_observation` runs the bounded, cancellable observation jobs over its own connections
//! and re-exports them.

// module-layer: workflow

pub mod outcome;
pub mod port;
pub mod schedule;

pub use outcome::Observation;
