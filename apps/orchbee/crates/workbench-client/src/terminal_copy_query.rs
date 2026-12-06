//! The native lane behind [`orchbee_tui::terminal_copy_query`]'s query driver. It re-exports the
//! query values its lane and the Client's lane origin name.

// module-layer: state

pub(crate) mod lane;

pub(crate) use orchbee_tui::terminal_copy_query::driver;
use orchbee_tui::terminal_copy_query::{Action, Failure, Outcome, Value};
