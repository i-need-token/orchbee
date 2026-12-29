//! What the Agents on the Session's machines used and may still use. A question goes to one machine,
//! whose `orchbee-files` process reads it from the records the Agents keep there, and no lock is
//! held here while it does. The answer passes through this Server without being kept or logged.

use super::LocalTerminalService;
use orchbee_files_protocol::UsageQuestion;
use orchbee_workbench_protocol::{
    MAXIMUM_PROCESSES_MACHINES, UsageAction, UsageFailure, UsageOutcome, WorkbenchPlacement,
};
use std::time::{Duration, Instant};

/// How long a machine may take: one that starts `orchbee-files` for the question needs most of it.
const ANSWERS_WITHIN: Duration = Duration::from_secs(10);
/// How long it may take where it first has an Agent's own command run, which it ends itself before.
const RUN_ANSWERS_WITHIN: Duration = Duration::from_secs(110);

impl LocalTerminalService {
    /// Carries out `action` of a Client of this Session. It waits for the machine, so it belongs on
    /// a thread that may.
    pub(crate) fn execute_usage(&self, action: &UsageAction) -> UsageOutcome {
        let UsageAction::Ask { machine, question } = action;
        let deadline = Instant::now()
            + match question {
                UsageQuestion::Ask { .. } => RUN_ANSWERS_WITHIN,
                UsageQuestion::Report { .. }
                | UsageQuestion::Titles { .. }
                | UsageQuestion::Limits { .. } => ANSWERS_WITHIN,
            };
        let answer = match machine {
            // A question starts no node and connects no machine.
            WorkbenchPlacement::Machine(_) if self.serving_carrier(machine).is_none() => {
                Err(UsageFailure::MachineUnreachable)
            }
            WorkbenchPlacement::Local | WorkbenchPlacement::Machine(_) => self
                .file_bar()
                .ok_or(UsageFailure::Unavailable)
                .and_then(|bars| bars.usage(machine, question, deadline)),
        };
        let mut machines = self.session_machines();
        machines.truncate(MAXIMUM_PROCESSES_MACHINES);
        match answer {
            Ok(answer) => UsageOutcome::Answered {
                machines,
                answer: Box::new(answer),
            },
            Err(reason) => UsageOutcome::Failed { machines, reason },
        }
    }
}
