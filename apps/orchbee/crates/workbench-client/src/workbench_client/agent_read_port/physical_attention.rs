//! What a physical attention read returns: the Session's terminal Agent states at one report
//! revision, within the read's bounds.

use orchbee_workbench_protocol::{TerminalAgentStateSnapshot, WorkbenchRevision};

pub(in crate::workbench_client) const MAXIMUM_PHYSICAL_ENTRIES: usize = 4096;
pub(in crate::workbench_client) const MAXIMUM_PHYSICAL_BYTES: usize = 8 * 1024 * 1024;

#[derive(Clone, Debug, Eq, PartialEq)]
pub(in crate::workbench_client) struct PhysicalRound {
    pub(in crate::workbench_client) report_revision: WorkbenchRevision,
    pub(in crate::workbench_client) states: Vec<TerminalAgentStateSnapshot>,
}
