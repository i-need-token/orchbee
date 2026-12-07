//! What a physical attention read returns: the Session's terminal Agent states at one report
//! revision, within the read's bounds.

mod read;

pub use read::read;

use orchbee_workbench_protocol::{TerminalAgentStateSnapshot, WorkbenchRevision};

pub const MAXIMUM_PHYSICAL_ENTRIES: usize = 4096;
pub const MAXIMUM_PHYSICAL_BYTES: usize = 8 * 1024 * 1024;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PhysicalRound {
    pub report_revision: WorkbenchRevision,
    pub states: Vec<TerminalAgentStateSnapshot>,
}
