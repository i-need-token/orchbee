//! Painted targets of what a Panel shows in a terminal's place.

use crate::usage_page::count::{Dimension, Length, ListKey, Metric, Preset, Span, Split};
use crate::usage_page::layout::Section;
use crate::usage_page::quota::Column;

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

/// One part of a drawn usage page.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct UsagePageTarget {
    pub(crate) page: super::DrawnContentTarget,
    /// The Area of Tabs that holds it, while this window draws that Area without the focus.
    pub(crate) area: Option<orchbee_workbench_protocol::WorkbenchTerminalContextId>,
    pub(crate) part: UsagePart,
}

/// What a press on a usage page reaches.
#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum UsagePart {
    Preset(Preset),
    /// Shows the time before the one shown, or after it.
    Step {
        later: bool,
    },
    /// Goes back from a time that is shown alone.
    Leave,
    /// One of the five numbers, which the curve and the lists then show.
    Metric(Metric),
    /// The point of the curve that stands for these minutes.
    Point(Span),
    /// The part of the curve that stands for a member, by its key.
    Series(Dimension, String),
    /// One thing the page is narrowed to, which a press takes back.
    Chip(Dimension, String),
    /// Takes back all of them.
    ShowAll,
    /// A row of a list, by the key of its member.
    Row(ListKey, String),
    /// Colors the curve by a list.
    Split(Split),
    /// The head of a column, which orders the accounts by it.
    Order(Column),
    /// What an account may use in such a time, by its key.
    Allowance(String, Length),
    /// The line after a part of the page that shows all of it, or its first rows again.
    Fold(Section),
    /// The rest of the page, which a press focuses its Panel from.
    Body,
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
