//! Painted Workbench presentation selector targets.

/// The menu a painted Panel control opens on its exact terminal.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum PanelMenuKind {
    Terminals,
    CreateChild,
    /// The `@machine` mark of the Panel's main terminal: its Change machine list.
    Machine,
}

/// One painted action of a Panel a restore held for an unavailable directory, by stable Panel and
/// Presentation identity. The owner refuses it once that Presentation is no longer held there.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HeldRestoreTarget {
    pub(crate) panel: orchbee_workbench_protocol::WorkbenchPanelId,
    pub(crate) presentation: orchbee_workbench_protocol::TerminalPresentationId,
    pub(crate) action: crate::localization::HeldRestoreAction,
}
