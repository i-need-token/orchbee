//! The diagnostics port: the records the UI writes to the diagnostic log its host supplies. Without
//! a log, the UI records nothing.

// module-layer: workflow

use super::mailbox::ClosedSite;
use crate::workbench_state::CarrierFailure;

/// The host's diagnostic log.
pub(super) trait Diagnostics {
    /// Records the class of a projection record the Client refused (the record family and the
    /// validation stage) and how it contained the refusal to the Panel.
    fn record_contained(
        &self,
        operation: &'static str,
        stage: &'static str,
        containment: RecordContainment,
    );
    /// Records the failure that retired the connection, the command the worker held then, and
    /// where the mailbox closed.
    fn connection_retired(&self, failure: CarrierFailure, site: ClosedSite);
}

/// What the Client did with one projection record it refused.
#[derive(Clone, Copy, Eq, PartialEq)]
pub(super) enum RecordContainment {
    /// The record was dropped alone; a program effect never touches the frame.
    Dropped,
    /// The record was dropped and the Panel's frame invalidated until a snapshot replaces it.
    Resynced,
    /// The Panel alone stopped updating: past its resync bound, or on a record it could not read.
    Stopped,
}

impl RecordContainment {
    /// The record's word for the containment in the diagnostic log.
    pub(super) const fn token(self) -> &'static str {
        match self {
            Self::Dropped => "dropped",
            Self::Resynced => "resynced",
            Self::Stopped => "stopped",
        }
    }
}
