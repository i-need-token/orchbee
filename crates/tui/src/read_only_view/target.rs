//! The terminal a read-only view reads, which the Areas a window summarizes name before any view
//! holds it.

// module-layer: values

use orchbee_workbench_protocol::{SessionId, TerminalId, WorkerId};

/// The terminal a view reads, by its exact binding.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReadOnlyTarget {
    pub session: SessionId,
    pub worker: WorkerId,
    pub terminal: TerminalId,
}
