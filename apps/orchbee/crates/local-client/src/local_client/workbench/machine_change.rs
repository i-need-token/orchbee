//! Send-once transport for a change of the machine a Workspace, a Tab or a terminal uses, answered
//! as a creation is: the outcome of an admitted receipt, a request that was never sent, or one
//! whose delivery is unknown.
use crate::local_client::LocalClient;
use crate::local_client::workbench::creation::CreationSubmission;
use orchbee_workbench_protocol::{TabConfiguration, WorkbenchAction, WorkbenchCommand};
use std::time::Instant;

pub struct MachineChangeRequest(WorkbenchCommand);
impl TryFrom<WorkbenchCommand> for MachineChangeRequest {
    type Error = WorkbenchCommand;
    fn try_from(command: WorkbenchCommand) -> Result<Self, Self::Error> {
        if matches!(
            command.action,
            WorkbenchAction::WorkspaceSetMachine { .. }
                | WorkbenchAction::TabsConfigure {
                    operation: TabConfiguration::SetMachine { .. },
                    ..
                }
                | WorkbenchAction::PanelSetMachine { .. }
                | WorkbenchAction::PanelSetMachineIfIdle { .. }
        ) {
            Ok(Self(command))
        } else {
            Err(command)
        }
    }
}

impl LocalClient {
    pub fn submit_workbench_machine_change(
        &mut self,
        request: MachineChangeRequest,
        deadline: Instant,
        wake: Option<orchbee_local_ipc::LocalIo<'_>>,
    ) -> CreationSubmission {
        self.submit_once(
            request.0,
            deadline,
            wake,
            WorkbenchCommand::admits_machine_change_outcome,
        )
    }
}
