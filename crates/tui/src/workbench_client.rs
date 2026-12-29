//! The interactive Workbench Client apart from its host: the composition that holds it together,
//! UI state and draw settlement, input delivery, the command mailbox, the connection worker, the
//! Client's own streams, and the ports through which its lanes run. The Workbench Client crate's
//! `workbench_client` completes the composition with the native host, connection and lanes.

// module-layer: composition

pub mod agent_attention;
pub mod agent_catalog;
pub mod agent_read_port;
pub mod client_control;
pub mod clipboard_port;
pub mod command_notice;
pub mod completion_reminders;
pub mod composition;
pub mod configuration;
pub mod connection;
pub mod copy_episode;
pub mod diagnostics_port;
pub mod host_facts;
pub mod image_pastes;
pub mod image_transfer;
pub mod input;
pub mod lane_origin;
pub mod mailbox;
pub mod normal_exit_hold;
pub mod pane_graphics;
pub mod panel_reports;
pub mod plugin_overlay_port;
pub mod presentation_rows;
mod processes;
pub mod settings_lane;
pub mod settings_notice;
pub mod shell_surface;
pub mod terminal_effects;
pub mod terminal_runtime;
pub mod terminal_selection;
pub mod terminal_tail;
pub mod ui;
mod usage;
pub mod usage_port;
pub mod window_title;
pub mod worktree_port;

#[cfg(test)]
pub(crate) use crate::independent_popup::PopupInputContext;
pub(crate) use crate::independent_popup::resolve_geometry as popup_geometry;
pub use crate::startup_directory::{ClientStartupTarget, StartupDirectory};
pub use input::InputAction;
pub use pane_graphics::Canvas as PaneGraphicsCanvas;
pub(crate) use pane_graphics::Draw as PaneGraphicsDraw;
#[cfg(test)]
pub(crate) use panel_reports::PanelReport;
pub(crate) use panel_reports::PanelReportView;
pub use shell_surface::ShellSurface;
pub(crate) use terminal_tail::TailPresentation;

pub use crate::workbench_projection::{
    ClientContextLocation, ClientContextTarget, ClientMemberTarget,
};
pub(crate) use crate::workbench_projection::{ClientPanel, ClientPanelTree, ClientPresentation};

#[cfg(test)]
pub(crate) use ui::KeyedProjection;
#[cfg(any(test, feature = "test-support"))]
pub use ui::WorkbenchClientViewTestAccess;
#[cfg(test)]
pub(crate) use ui::WorktreeCaptureContext;
#[cfg(test)]
pub(crate) use ui::{
    AgentBoardInputContext, ConfirmationCaptureContext, LaunchProfile, SetupCaptureContext,
    WorkspaceCloseStatus,
};
pub use ui::{
    CaptureContext, ContextNavigationAdmission, DisplayPhase, DrawReceipt, NavigationHold,
    RetainedFrameBank, WorkbenchClientView, notification_available,
};
pub(crate) use ui::{
    CaptureReadiness, ClientTabView, CloseConfirmationView, HeldRestoreView,
    PanelCloseConfirmationView, RenameDraftView, RenameEdit, ViewportSurface,
};
#[cfg(any(test, feature = "test-support"))]
pub use ui::{CloseConfirmationToken, WorkspaceCloseToken};

pub use crate::localization::TerminalStatus;

/// The UI samples the host's clock through the mailbox's clock port.
impl mailbox::MailboxClock for crate::time::Clock {
    fn now(&self) -> orchbee_client_exchange::time::Instant {
        crate::time::Clock::now(self)
    }
}

/// Tests sample their hand-advanced clock through the same port.
#[cfg(any(test, feature = "test-support"))]
impl mailbox::MailboxClock for crate::time::TestClock {
    fn now(&self) -> orchbee_client_exchange::time::Instant {
        crate::time::TestClock::now(self)
    }
}
