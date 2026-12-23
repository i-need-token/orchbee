//! Painted targets of what a Panel shows in a terminal's place.

/// One painted action of a Panel a restore held for an unavailable directory, by stable Panel and
/// Presentation identity. The owner refuses it once that Presentation is no longer held there.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct HeldRestoreTarget {
    pub(crate) panel: orchbee_workbench_protocol::WorkbenchPanelId,
    pub(crate) presentation: orchbee_workbench_protocol::TerminalPresentationId,
    pub(crate) action: crate::localization::HeldRestoreAction,
}

/// One part of a drawn Ports & Processes page.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProcessesPageTarget {
    pub(crate) page: super::DrawnContentTarget,
    /// The Area of Tabs that holds it, while this window draws that Area without the focus.
    pub(crate) area: Option<orchbee_workbench_protocol::WorkbenchTerminalContextId>,
    pub(crate) part: ProcessesPart,
}

/// What a press on a Ports & Processes page reaches.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum ProcessesPart {
    Category(orchbee_workbench_protocol::ProcessesView),
    Filter,
    /// The head of a column, which orders the list by it.
    Sort(crate::processes_page::values::Sort),
    Row(crate::processes_page::values::RowKey),
    /// The button of a notice about a machine.
    Connect(crate::processes_page::Connect),
    /// The rest of the page, which a press focuses its Panel from.
    Body,
}
