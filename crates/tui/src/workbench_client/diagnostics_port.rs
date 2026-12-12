//! The diagnostics port: the records the UI and its connection worker write to the diagnostic log
//! their host supplies. Without a log, the UI records nothing.

// module-layer: workflow

use super::mailbox::ClosedSite;
use crate::workbench_state::CarrierFailure;
use orchbee_client_server_protocol::{TerminalControlOutcome, TerminalViewerOutcome};

/// The host's diagnostic log.
pub trait Diagnostics {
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
    /// Records that `command` got `outcome` and the Client dropped the command alone, keeping the
    /// connection and every Panel.
    fn fault_contained(&self, command: ContainedCommand, outcome: &TerminalControlOutcome);
    /// Records that a viewer request for `command` got `outcome` and the Client contained it to
    /// the Panel.
    fn viewer_fault_contained(&self, command: ContainedCommand, outcome: &TerminalViewerOutcome);
}

/// A command whose fault the Client contained to one Panel.
#[derive(Clone, Copy, Eq, PartialEq)]
pub enum ContainedCommand {
    Input,
    Paste,
    Resize,
    HostColors,
    /// A terminal poll the Server refused, which releases the viewer.
    Poll,
    /// Frame feedback the Server refused, which releases the viewer.
    FrameFeedback,
    /// The demand pair that asks for a fresh frame after a takeover.
    ControlFrame,
    Clear,
    /// A projection record the Client refused and contained to its Panel.
    ProjectionRecord,
}

impl ContainedCommand {
    /// The record's word for the command in the diagnostic log.
    pub const fn token(self) -> &'static str {
        match self {
            Self::Input => "input",
            Self::Paste => "paste",
            Self::Resize => "resize",
            Self::HostColors => "host-colors",
            Self::Poll => "poll",
            Self::FrameFeedback => "frame-feedback",
            Self::ControlFrame => "control-frame",
            Self::Clear => "clear",
            Self::ProjectionRecord => "projection-record",
        }
    }
}

/// What the Client did with one projection record it refused.
#[derive(Clone, Copy, Eq, PartialEq)]
pub enum RecordContainment {
    /// The record was dropped alone; a program effect never touches the frame.
    Dropped,
    /// The record was dropped and the Panel's frame invalidated until a snapshot replaces it.
    Resynced,
    /// The Panel alone stopped updating: past its resync bound, or on a record it could not read.
    Stopped,
}

impl RecordContainment {
    /// The record's word for the containment in the diagnostic log.
    pub const fn token(self) -> &'static str {
        match self {
            Self::Dropped => "dropped",
            Self::Resynced => "resynced",
            Self::Stopped => "stopped",
        }
    }
}
