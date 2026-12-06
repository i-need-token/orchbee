//! The settled outcome of one machine observation. The Workbench Client's `machine_observation`
//! runs the bounded, cancellable observation jobs and re-exports it.

// module-layer: workflow

pub mod outcome;

pub use outcome::Observation;
