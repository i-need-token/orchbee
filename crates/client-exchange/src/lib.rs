//! The Client's typed exchanges with its Session, shared by every carrier that connects one: the
//! send-once [`Exchange`] contract and, for each terminal, Workbench and Agent exchange, the request
//! it encodes, the answer it accepts, and the receipt or failure that keeps non-submission, a known
//! answer and an unknown outcome apart. It also builds for `wasm32-unknown-unknown`, so it performs
//! no I/O and reads no clock or environment of its own; a carrier brings the transport, the clock
//! and any cancellation. Its `time` module holds the instant that every crate the browser builds
//! measures time in.

pub mod agent;
mod exchange;
pub mod terminal;
pub mod time;
pub mod workbench;

pub use exchange::{Exchange, ExchangeAttempt, Exchanges, Response, SubmissionDeadline};
