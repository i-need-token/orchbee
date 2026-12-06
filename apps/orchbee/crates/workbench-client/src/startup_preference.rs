//! The native store of [`orchbee_tui::startup_preference`]: where the remembered position lives
//! and the single background writer. It re-exports the position values the store and the
//! Client name.

// module-layer: state

pub(crate) mod store;

use orchbee_tui::startup_preference::{MAXIMUM_BYTES, Record, Schema, decode, decode_record};
pub(crate) use orchbee_tui::startup_preference::{Position, Startup};
