//! What a creation or a change of machine that the Server refused because a person disconnected
//! the machine it needs hands the machine manager: the task, which says what did not happen, and
//! the machine, which the notice names with how to connect it. Drawing-free: the machine picker
//! shows it and `localization` words it. `apps/orchbee/docs/machines.md#disconnected-machines`
//! owns the rules.

// module-layer: values

use orchbee_workbench_protocol::WorkbenchMachineId;

/// The task the Server refused.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Refused {
    NewWorkspace,
    NewTab,
    /// A split's new Panel.
    SplitPanel,
    NewChildTerminal,
    /// A new terminal content of a Panel, which runs on its Tab's machine.
    NewTerminal,
    /// A level's Change machine. A Workspace's goes to a disconnected machine only where it used a
    /// folder before, and a terminal's starts it again there.
    ChangeMachine {
        workspace: bool,
    },
}

/// A task refused because a person disconnected the machine it needs.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Refusal {
    pub refused: Refused,
    /// The machine, which the picker names by its saved name; none where the Client cannot tell.
    pub machine: Option<WorkbenchMachineId>,
}
